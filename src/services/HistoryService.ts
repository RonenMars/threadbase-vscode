import * as vscode from 'vscode'
import { ConversationScanner } from '../core/scanner'
import { SearchIndexer } from '../core/indexer'
import { ensureProfilesExist, loadProfilesConfig } from '../core/profiles'
import type { Conversation, ConversationMeta, SearchResult, Profile } from '../core/types'

export class HistoryService {
  private scanner: ConversationScanner | undefined
  private indexer: SearchIndexer | undefined
  private initialized = false
  private readonly storageDir: string

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly output: vscode.OutputChannel,
  ) {
    this.storageDir = context.globalStorageUri.fsPath
  }

  async initialize(): Promise<void> {
    const config = await ensureProfilesExist(this.storageDir)
    const enabledProfiles = config.profiles.filter(p => p.enabled)
    await this.buildIndex(enabledProfiles)
  }

  async rebuild(): Promise<void> {
    const config = await loadProfilesConfig(this.storageDir)
    const enabledProfiles = config.profiles.filter(p => p.enabled)
    await this.buildIndex(enabledProfiles)
  }

  private async buildIndex(profiles: Profile[]): Promise<void> {
    this.output.appendLine(`Scanning with ${profiles.length} profile(s)...`)

    this.scanner = new ConversationScanner(profiles)
    this.indexer = new SearchIndexer()

    const metas = await this.scanner.scanAllMeta()
    this.output.appendLine(`Found ${metas.length} conversations`)

    await this.indexer.buildIndex(metas)
    this.output.appendLine(`Index built: ${this.indexer.getDocumentCount()} documents`)

    this.initialized = true
  }

  search(query: string, limit = 10000, projectFilter?: string): SearchResult[] {
    if (!this.indexer) return []
    return this.indexer.search(query, limit, projectFilter)
  }

  async getAllMeta(projectFilter?: string): Promise<ConversationMeta[]> {
    if (!this.indexer) return []
    // Use search with empty query to get all indexed docs (with optional project filter)
    const results = this.search('', 10000, projectFilter)
    // Map SearchResult back to ConversationMeta shape for tree provider
    return results.map(r => ({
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
    }))
  }

  async getConversation(id: string): Promise<Conversation | null> {
    if (!this.scanner) return null
    return this.scanner.getConversation(id)
  }

  getProjects(): string[] {
    if (!this.scanner) return []
    return this.scanner.getProjects()
  }

  isInitialized(): boolean {
    return this.initialized
  }
}
