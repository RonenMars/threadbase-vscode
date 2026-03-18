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
      isSubagent: meta.id.includes("/subagents/"),
      isTeammate: meta.isTeammate,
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
        timestamp: m.timestamp || undefined,
        uuid: m.uuid,
        isToolResult: m.isToolResult,
        inputTokens: m.metadata?.inputTokens,
        outputTokens: m.metadata?.outputTokens,
        cacheReadTokens: m.metadata?.cacheReadTokens,
        cacheCreationTokens: m.metadata?.cacheCreationTokens,
        model: m.metadata?.model,
        stopReason: m.metadata?.stopReason,
        gitBranch: m.metadata?.gitBranch,
        version: m.metadata?.version,
        toolNames: m.metadata?.toolUses,
        toolUseBlocks: m.metadata?.toolUseBlocks,
        toolResults: m.metadata?.toolResults,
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
