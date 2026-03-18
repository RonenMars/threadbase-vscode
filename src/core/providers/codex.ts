import { access, stat, readdir } from "fs/promises";
import { join } from "path";
import { createReadStream } from "fs";
import { createInterface } from "readline";
import type { AssistantProvider } from "@threadbase/core";
import type { ProviderSession, ProviderMessage } from "@threadbase/core";

const TITLE_MAX = 120;

export class CodexProvider implements AssistantProvider {
  readonly id = "codex";
  readonly displayName = "Codex CLI";

  // sessionId → filePath, populated by scanSessions()
  private sessionFileMap = new Map<string, string>();

  constructor(private readonly sessionsDir: string) { }

  async isAvailable(): Promise<boolean> {
    try {
      await access(this.sessionsDir);
      return true;
    } catch {
      return false;
    }
  }

  async scanSessions(): Promise<ProviderSession[]> {
    this.sessionFileMap.clear();
    const jsonlFiles = await this.findJsonlFiles(this.sessionsDir);
    const allSessions: ProviderSession[] = [];

    for (const filePath of jsonlFiles) {
      try {
        const fileStat = await stat(filePath);
        const sessions = await this.parseFile(filePath, fileStat.mtime, false);
        for (const s of sessions) {
          this.sessionFileMap.set(s.id, filePath);
          allSessions.push(s);
        }
      } catch {
        // Skip files that can't be read
      }
    }

    return allSessions;
  }

  async loadSession(session: ProviderSession): Promise<ProviderSession> {
    const filePath = this.sessionFileMap.get(session.id);
    if (!filePath) {
      throw new Error(
        `CodexProvider: no file mapping for session "${session.id}". Call scanSessions() first.`
      );
    }
    const fileStat = await stat(filePath);
    const sessions = await this.parseFile(filePath, fileStat.mtime, true);
    const full = sessions.find((s) => s.id === session.id);
    return full ?? session;
  }

  resumeCommand(session: ProviderSession): string | null {
    return `codex resume ${session.id}`;
  }

  private async findJsonlFiles(dir: string): Promise<string[]> {
    const results: string[] = [];
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...(await this.findJsonlFiles(fullPath)));
        } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
          results.push(fullPath);
        }
      }
    } catch {
      // dir doesn't exist or can't be read
    }
    return results;
  }

  private async parseFile(
    filePath: string,
    mtime: Date,
    includeMessages: boolean
  ): Promise<ProviderSession[]> {
    // Each session_meta line starts a new session accumulator
    interface Accumulator {
      id: string;
      cwd: string;
      model?: string;
      title?: string;
      messageCount: number;
      messages: ProviderMessage[];
      lastAssistantIdx: number;  // index into messages of last assistant msg
    }

    const sessions: Accumulator[] = [];
    let current: Accumulator | null = null;

    const rl = createInterface({
      input: createReadStream(filePath),
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      if (!line.trim()) continue;
      let parsed: any;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue; // skip malformed lines
      }

      if (parsed.type === "session_meta") {
        if (current) sessions.push(current);
        // Real Codex format wraps fields in payload; old/test format uses top-level fields
        const meta = parsed.payload ?? parsed;
        current = {
          id: meta.id ?? "",
          cwd: meta.cwd ?? "",
          model: meta.model ?? meta.model_provider,
          messageCount: 0,
          messages: [],
          lastAssistantIdx: -1,
        };
        continue;
      }

      if (!current) continue;

      if (parsed.type === "event_msg") {
        // Real format: payload.type === "user_message", content in payload.message (string)
        // Old/test format: event.type === "human", content in event.message.content
        let content: string | undefined;
        if (parsed.payload?.type === "user_message" && typeof parsed.payload.message === "string") {
          content = parsed.payload.message;
        } else if (parsed.event?.type === "human" && parsed.event?.message?.content) {
          content = parsed.event.message.content;
        }
        if (content) {
          if (!current.title) {
            current.title = content.slice(0, TITLE_MAX);
          }
          current.messageCount++;
          if (includeMessages) {
            current.messages.push({ role: "user", content });
            current.lastAssistantIdx = -1;
          }
        }
        continue;
      }

      if (parsed.type === "response_item") {
        // Real format: payload.type === "message" && payload.role === "assistant"
        // Old/test format: item.type === "message" (no role check)
        const isNewAssistant =
          parsed.payload?.type === "message" &&
          parsed.payload?.role === "assistant" &&
          Array.isArray(parsed.payload?.content);
        const isOldFormat =
          parsed.item?.type === "message" &&
          Array.isArray(parsed.item?.content);
        if (isNewAssistant || isOldFormat) {
          const contentArr: any[] = isNewAssistant ? parsed.payload.content : parsed.item.content;
          const texts: string[] = contentArr
            .filter((c: any) => c.text)
            .map((c: any) => c.text as string);
          const content = texts.join("");
          current.messageCount++;
          if (includeMessages) {
            const msg: ProviderMessage = { role: "assistant", content };
            current.messages.push(msg);
            current.lastAssistantIdx = current.messages.length - 1;
          }
        }
        continue;
      }

      if (parsed.type === "TokenCount" && current.lastAssistantIdx >= 0 && includeMessages) {
        const msg = current.messages[current.lastAssistantIdx];
        msg.inputTokens = parsed.inputTokens;
        msg.outputTokens = parsed.outputTokens;
        continue;
      }
    }

    if (current) sessions.push(current);

    return sessions.map((acc) => ({
      id: acc.id,
      provider: "codex",
      projectPath: acc.cwd,
      title: acc.title ?? acc.id,
      messageCount: acc.messageCount,
      lastModified: mtime,
      model: acc.model,
      messages: includeMessages ? acc.messages : undefined,
    }));
  }
}
