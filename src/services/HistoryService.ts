import * as vscode from "vscode";
import { ConversationScanner } from "../core/scanner";
import { SearchIndexer } from "../core/indexer";
import { ensureProfilesExist, loadProfilesConfig } from "../core/profiles";
import type {
  Conversation,
  ConversationMeta,
  SearchResult,
  Profile,
} from "../core/types";
import { ProviderRegistry } from "@threadbase/core";
import type { SessionFilter, ProviderSession } from "@threadbase/core";
import { ClaudeProvider } from "../core/providers/claude";
import { CodexProvider } from "../core/providers/codex";

export class HistoryService {
  private scanner: ConversationScanner | undefined;
  private indexer: SearchIndexer | undefined;
  private initialized = false;
  private readonly storageDir: string;
  private readonly registry: ProviderRegistry;
  private readonly _onDidChangeProviderSessionsEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeProviderSessions = this._onDidChangeProviderSessionsEmitter.event;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly output: vscode.OutputChannel,
  ) {
    this.storageDir = context.globalStorageUri.fsPath;
    // Set up provider registry — constructed once, never rebuilt
    this.registry = new ProviderRegistry();
    this.registry.register(new ClaudeProvider([]));
    this.registry.register(new CodexProvider(this.getCodexSessionsPath()));
  }

  async initialize(onPartialReady?: () => void): Promise<void> {
    const config = await ensureProfilesExist(this.storageDir);
    const enabledProfiles = config.profiles.filter((p) => p.enabled);
    await this.buildIndex(enabledProfiles, onPartialReady);
  }

  async rebuild(onPartialReady?: () => void): Promise<void> {
    const config = await loadProfilesConfig(this.storageDir);
    const enabledProfiles = config.profiles.filter((p) => p.enabled);
    await this.buildIndex(enabledProfiles, onPartialReady);
    this._onDidChangeProviderSessionsEmitter.fire();
  }

  private async buildIndex(
    profiles: Profile[],
    onPartialReady?: () => void,
  ): Promise<void> {
    this.output.appendLine(`Scanning with ${profiles.length} profile(s)...`);
    this.initialized = false;

    this.scanner = new ConversationScanner(profiles);
    this.indexer = new SearchIndexer();

    const metas = await this.scanner.scanAllMeta((batchMetas) => {
      for (const meta of batchMetas) {
        this.indexer!.addDocument(meta);
      }
      if (!this.initialized) {
        this.initialized = true;
      }
      onPartialReady?.();
    });

    this.output.appendLine(`Found ${metas.length} conversations`);
    this.output.appendLine(
      `Index built: ${this.indexer.getDocumentCount()} documents`,
    );

    this.initialized = true;
    onPartialReady?.();
  }

  search(query: string, limit = 10000, projectFilter?: string): SearchResult[] {
    if (!this.indexer) return [];
    return this.indexer.search(query, limit, projectFilter);
  }

  async getAllMeta(projectFilter?: string): Promise<ConversationMeta[]> {
    if (!this.indexer) return [];
    // Use search with empty query to get all indexed docs (with optional project filter)
    const results = this.search("", 10000, projectFilter);
    // Map SearchResult back to ConversationMeta shape for tree provider
    return results.map((r) => ({
      id: r.id,
      filePath: r.id,
      projectPath: r.projectPath,
      projectName: r.projectName,
      sessionId: r.sessionId,
      sessionName: r.sessionName,
      timestamp: r.timestamp,
      messageCount: r.messageCount,
      preview: r.preview,
      contentSnippet: r.preview,
      lastMessageSender: r.lastMessageSender,
      account: r.account,
    }));
  }

  async getConversation(id: string): Promise<Conversation | null> {
    if (!this.scanner) return null;
    return this.scanner.getConversation(id);
  }

  getProjects(): string[] {
    if (!this.scanner) return [];
    return this.scanner.getProjects();
  }

  getFilePaths(): string[] {
    if (!this.scanner) return [];
    return this.scanner.getFilePaths();
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  private getCodexSessionsPath(): string {
    const override = vscode.workspace
      .getConfiguration("claudeHistory")
      .get<string>("codexSessionsPath", "");
    if (override) return override;
    const path = require("path");
    const os = require("os");
    return path.join(os.homedir(), ".codex", "sessions");
  }

  async getProviderSessions(filter?: SessionFilter): Promise<ProviderSession[]> {
    return this.registry.getSessions(filter);
  }

  getResumeCommand(session: ProviderSession): string | null {
    const provider = this.registry.getProviders().find((p) => p.id === session.provider);
    return provider?.resumeCommand(session) ?? null;
  }
}
