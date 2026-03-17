export interface ProviderSession {
  id: string;
  provider: string;               // "claude" | "codex" | future IDs
  projectPath: string;
  title: string;                  // first user message, or filename fallback
  messageCount: number;
  lastModified: Date;
  model?: string;
  gitBranch?: string;
  messages?: ProviderMessage[];   // undefined until loadSession() resolves
}

export interface ProviderMessage {
  role: "user" | "assistant";  // "tool" reserved for Phase 2
  content: string;
  toolNames?: string[];
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
}
