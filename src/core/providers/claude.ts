import { access } from "fs/promises";
import { join } from "path";
import { homedir } from "os";
import type { AssistantProvider } from "@threadbase/core";
import type { ProviderSession, ProviderMessage } from "@threadbase/core";
import { ConversationScanner } from "../scanner";
import type { Profile, Conversation, ConversationMessage } from "../types";

export class ClaudeProvider implements AssistantProvider {
  readonly id = "claude";
  readonly displayName = "Claude Code";

  private scanner: ConversationScanner;

  constructor(profiles: Profile[]) {
    this.scanner = new ConversationScanner(profiles);
  }

  async isAvailable(): Promise<boolean> {
    try {
      await access(join(homedir(), ".claude"));
      return true;
    } catch {
      return false;
    }
  }

  async scanSessions(): Promise<ProviderSession[]> {
    const metas = await this.scanner.scanAllMeta();
    return metas.map((meta) => ({
      id: meta.id,
      provider: "claude",
      projectPath: meta.projectPath,
      title: meta.preview || meta.sessionId.slice(0, 8),
      messageCount: meta.messageCount,
      lastModified: new Date(meta.timestamp),
      model: undefined,
      gitBranch: undefined,
    }));
  }

  async loadSession(session: ProviderSession): Promise<ProviderSession> {
    const conversation = await this.scanner.getConversation(session.id);
    if (!conversation) return session;

    const messages: ProviderMessage[] = conversation.messages
      .filter((m) => m.type === "user" || m.type === "assistant")
      .map((m) => ({
        role: m.type as "user" | "assistant",
        content: m.content,
        toolNames: m.metadata?.toolUses,
        inputTokens: m.metadata?.inputTokens,
        outputTokens: m.metadata?.outputTokens,
        model: m.metadata?.model,
      }));

    return {
      ...session,
      messages,
      model: conversation.messages
        .map((m) => m.metadata?.model)
        .find(Boolean),
      gitBranch: conversation.messages
        .map((m) => m.metadata?.gitBranch)
        .find(Boolean),
    };
  }

  resumeCommand(session: ProviderSession): string | null {
    const uuid = session.id.split("/").pop()?.replace(".jsonl", "");
    if (!uuid) return null;
    return `claude --resume ${uuid}`;
  }
}
