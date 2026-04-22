import * as vscode from 'vscode'
import type { HistoryService } from '../services/HistoryService'
import type { ConversationMeta, DateRangeOption } from '../core/types'
import { applyFilters } from '../core/filters'
import type { ProviderSession } from '@threadbase/core'

// ─── File path tree (mirrors Electron ResultsList tree mode) ─────────

interface FileTreeNode {
  name: string           // display label (may be 'a/b/c' after compaction)
  fullPath: string       // absolute filesystem path for this node
  children: Map<string, FileTreeNode>
  conversations: ConversationMeta[]
  totalConversations: number
}

function buildFileTree(metas: ConversationMeta[]): FileTreeNode {
  const root: FileTreeNode = {
    name: '',
    fullPath: '',
    children: new Map(),
    conversations: [],
    totalConversations: 0,
  }

  for (const meta of metas) {
    const parts = meta.projectPath.split('/').filter(Boolean)
    let current = root
    let pathSoFar = ''
    for (const part of parts) {
      pathSoFar += '/' + part
      if (!current.children.has(part)) {
        current.children.set(part, {
          name: part,
          fullPath: pathSoFar,
          children: new Map(),
          conversations: [],
          totalConversations: 0,
        })
      }
      current = current.children.get(part)!
    }
    current.conversations.push(meta)
  }

  function count(node: FileTreeNode): number {
    let total = node.conversations.length
    for (const child of node.children.values()) total += count(child)
    node.totalConversations = total
    return total
  }
  count(root)
  return root
}

function compactTree(node: FileTreeNode): FileTreeNode {
  // Recursively compact children first
  const compacted = new Map<string, FileTreeNode>()
  for (const [key, child] of node.children) {
    compacted.set(key, compactTree(child))
  }
  node.children = compacted

  // Collapse single-child chains that have no direct conversations
  if (node.children.size === 1 && node.conversations.length === 0 && node.name !== '') {
    const [, only] = Array.from(node.children.entries())[0]
    node.name = node.name + '/' + only.name
    node.fullPath = only.fullPath
    node.children = only.children
    node.conversations = only.conversations
    node.totalConversations = only.totalConversations
  }
  return node
}

// ─── Provider session path tree ───────────────────────────────────────

interface ProviderTreeNode {
  name: string
  fullPath: string
  children: Map<string, ProviderTreeNode>
  sessions: ProviderSession[]
  totalSessions: number
}

function buildProviderTree(sessions: ProviderSession[]): ProviderTreeNode {
  const root: ProviderTreeNode = {
    name: '',
    fullPath: '',
    children: new Map(),
    sessions: [],
    totalSessions: 0,
  }

  for (const session of sessions) {
    const parts = session.projectPath.split('/').filter(Boolean)
    let current = root
    let pathSoFar = ''
    for (const part of parts) {
      pathSoFar += '/' + part
      if (!current.children.has(part)) {
        current.children.set(part, {
          name: part,
          fullPath: pathSoFar,
          children: new Map(),
          sessions: [],
          totalSessions: 0,
        })
      }
      current = current.children.get(part)!
    }
    current.sessions.push(session)
  }

  function count(node: ProviderTreeNode): number {
    let total = node.sessions.length
    for (const child of node.children.values()) total += count(child)
    node.totalSessions = total
    return total
  }
  count(root)
  return root
}

function compactProviderTree(node: ProviderTreeNode): ProviderTreeNode {
  const compacted = new Map<string, ProviderTreeNode>()
  for (const [key, child] of node.children) {
    compacted.set(key, compactProviderTree(child))
  }
  node.children = compacted

  if (node.children.size === 1 && node.sessions.length === 0 && node.name !== '') {
    const [, only] = Array.from(node.children.entries())[0]
    node.name = node.name + '/' + only.name
    node.fullPath = only.fullPath
    node.children = only.children
    node.sessions = only.sessions
    node.totalSessions = only.totalSessions
  }
  return node
}

function addSubagentCounts(node: FileTreeNode, subagentMap: Map<string, ConversationMeta[]>): number {
  let extra = 0
  for (const meta of node.conversations) {
    extra += (subagentMap.get(meta.id) ?? []).length
  }
  for (const child of node.children.values()) {
    extra += addSubagentCounts(child, subagentMap)
  }
  node.totalConversations += extra
  return extra
}

function nodeHasLive(node: FileTreeNode, liveIds: Set<string>): boolean {
  if (node.conversations.some(c => liveIds.has(c.id))) return true
  for (const child of node.children.values()) {
    if (nodeHasLive(child, liveIds)) return true
  }
  return false
}

// ─── Tree Items ───────────────────────────────────────────────────────

export class ConversationItem extends vscode.TreeItem {
  constructor(
    public readonly meta: ConversationMeta,
    public readonly subagents: ConversationMeta[] = [],
  ) {
    const label = meta.preview
      ? meta.preview.replace(/\s+/g, ' ').trim().slice(0, 50)
      : meta.sessionId.slice(0, 8)
    const state = subagents.length > 0
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None
    super(label, state)

    this.description = formatTimeAgo(meta.timestamp)
    let tooltip = meta.preview ?? ''
    if (meta.firstMessage) {
      tooltip += `\nStarted: ${new Date(meta.firstMessage.timestamp).toLocaleString()}`
    }
    if (meta.lastMessage) {
      tooltip += `\nLast activity: ${new Date(meta.lastMessage.timestamp).toLocaleString()}`
    }
    this.tooltip = tooltip
    this.contextValue = meta.isSubagent ? 'subagentConversation' : meta.isTeammate ? 'teammateConversation' : 'conversation'
    this.iconPath = meta.isSubagent
      ? new vscode.ThemeIcon('hubot', new vscode.ThemeColor('terminal.ansiYellow'))
      : meta.isTeammate
        ? new vscode.ThemeIcon('organization', new vscode.ThemeColor('terminal.ansiCyan'))
        : meta.lastMessageSender === 'assistant'
          ? new vscode.ThemeIcon('comment')
          : new vscode.ThemeIcon('account')
    this.command = {
      command: 'claudeHistory.openConversation',
      title: 'Open Conversation',
      arguments: [this],
    }
  }
}

export class PathSegmentItem extends vscode.TreeItem {
  constructor(
    public readonly node: FileTreeNode,
    public readonly depth: number = 0,
    public readonly isLive: boolean = false,
    extensionUri?: vscode.Uri,
  ) {
    const isLeaf = node.conversations.length > 0 && node.children.size === 0
    const state = isLeaf
      ? vscode.TreeItemCollapsibleState.None
      : depth === 0
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed
    super(node.name, state)

    this.id = `path:${node.fullPath}`
    this.description = isLive ? `[${node.totalConversations}] ●` : `[${node.totalConversations}]`
    this.tooltip = node.fullPath

    if (isLeaf) {
      if (isLive) {
        this.iconPath = new vscode.ThemeIcon('sync~spin', new vscode.ThemeColor('terminal.ansiGreen'))
      } else if (extensionUri) {
        this.iconPath = {
          light: vscode.Uri.joinPath(extensionUri, 'icons/chat-list-green-light.svg'),
          dark: vscode.Uri.joinPath(extensionUri, 'icons/chat-list-green-dark.svg'),
        }
      } else {
        this.iconPath = new vscode.ThemeIcon('comment', new vscode.ThemeColor('terminal.ansiGreen'))
      }
      this.contextValue = 'pathSegmentLeaf'
      this.command = {
        command: 'claudeHistory.openLeafFolder',
        title: 'Open Folder History',
        arguments: [this],
      }
    } else if (node.conversations.length > 0) {
      this.iconPath = isLive
        ? new vscode.ThemeIcon('sync~spin')
        : new vscode.ThemeIcon('folder')
      this.contextValue = 'pathSegmentWithConversations'
    } else {
      this.iconPath = new vscode.ThemeIcon('folder')
      this.contextValue = 'pathSegment'
    }
  }
}

export class PlaceholderItem extends vscode.TreeItem {
  constructor(label: string, icon: string) {
    super(label, vscode.TreeItemCollapsibleState.None)
    this.iconPath = new vscode.ThemeIcon(icon)
    this.contextValue = 'placeholder'
  }
}

export class ClaudeGroupItem extends vscode.TreeItem {
  constructor(state = vscode.TreeItemCollapsibleState.Expanded) {
    super('Claude Code', state)
    this.iconPath = new vscode.ThemeIcon('history')
    this.contextValue = 'claudeGroup'
  }
}

export class ProviderGroupItem extends vscode.TreeItem {
  constructor(
    public readonly providerId: string,
    displayName: string,
    state = vscode.TreeItemCollapsibleState.Expanded,
  ) {
    super(displayName, state)
    this.iconPath = new vscode.ThemeIcon('terminal')
    this.contextValue = 'providerGroup'
  }
}

export class ProviderPathSegmentItem extends vscode.TreeItem {
  constructor(
    public readonly node: ProviderTreeNode,
    public readonly depth: number = 0,
  ) {
    const isLeaf = node.sessions.length > 0 && node.children.size === 0
    const state = isLeaf
      ? vscode.TreeItemCollapsibleState.Collapsed
      : depth === 0
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed
    super(isLeaf ? '\u00A0\u00A0' + node.name : node.name, state)
    this.description = `[${node.totalSessions}]`
    this.tooltip = node.fullPath
    this.iconPath = new vscode.ThemeIcon('folder')
    this.contextValue = isLeaf ? 'providerPathSegmentLeaf' : 'providerPathSegment'
  }
}

export class ProviderSessionItem extends vscode.TreeItem {
  constructor(public readonly session: ProviderSession) {
    const label = session.title
      ? session.title.replace(/\s+/g, ' ').trim().slice(0, 50)
      : session.id.slice(0, 8)
    super('\u00A0\u00A0' + label, vscode.TreeItemCollapsibleState.None)
    this.description = formatTimeAgo(session.lastModified.toISOString()) + ` [${session.messageCount}]`
    this.tooltip = session.projectPath
    this.iconPath = session.isSubagent
      ? new vscode.ThemeIcon('hubot', new vscode.ThemeColor('terminal.ansiYellow'))
      : session.isTeammate
        ? new vscode.ThemeIcon('organization', new vscode.ThemeColor('terminal.ansiCyan'))
        : new vscode.ThemeIcon('comment-discussion')
    this.contextValue = session.isSubagent ? 'providerSessionSubagent' : session.isTeammate ? 'providerSessionTeammate' : 'providerSession'
    this.command = {
      command: 'claudeHistory.resumeProviderSession',
      title: 'Resume Session',
      arguments: [session],
    }
  }
}

export type TreeNode = ConversationItem | PathSegmentItem | PlaceholderItem | ClaudeGroupItem | ProviderGroupItem | ProviderPathSegmentItem | ProviderSessionItem

// ─── Provider ─────────────────────────────────────────────────────────

export class ConversationTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private _onDidChangeTreeData = new vscode.EventEmitter<TreeNode | undefined | void>()
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event

  private searchQuery = ''
  private projectFilter: string | undefined
  private dateRange: DateRangeOption = 'all'
  private _loading = false
  private _totalCount = 0
  private _filteredCount = 0
  private _liveConversationIds = new Set<string>()
  private showCodex: boolean = false
  private _providerSessionsDisposable: { dispose(): void } | undefined
  private _claudeSubagentMap = new Map<string, ConversationMeta[]>()
  private _loadingCount = 0

  get isLoading(): boolean { return this._loading }

  constructor(private readonly service: HistoryService, private readonly extensionUri?: vscode.Uri) {
    const enabled = vscode.workspace
      .getConfiguration('claudeHistory')
      .get<string[]>('enabledProviders', ['claude'])
    this.showCodex = enabled.includes('codex')
    this._providerSessionsDisposable = service.onDidChangeProviderSessions(() => {
      const e = vscode.workspace
        .getConfiguration('claudeHistory')
        .get<string[]>('enabledProviders', ['claude'])
      this.showCodex = e.includes('codex')
      this._onDidChangeTreeData.fire()
    })
  }

  refresh(): void {
    this._onDidChangeTreeData.fire()
  }

  setLoading(loading: boolean): void {
    this._loading = loading
    if (loading) this._loadingCount = 0
  }

  setLoadingCount(count: number): void {
    this._loadingCount = count
    this._onDidChangeTreeData.fire()
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query
  }

  setProjectFilter(projectPath: string | undefined): void {
    this.projectFilter = projectPath
  }

  setDateRange(range: DateRangeOption): void {
    this.dateRange = range
  }

  getConversationCounts(): { total: number; filtered: number } {
    return { total: this._totalCount, filtered: this._filteredCount }
  }

  setLiveConversations(ids: Set<string>): void {
    this._liveConversationIds = ids
    this._onDidChangeTreeData.fire()
  }

  dispose(): void {
    this._providerSessionsDisposable?.dispose()
    this._onDidChangeTreeData.dispose()
  }

  private shouldShowCodex(): boolean {
    if (!this.showCodex) return false
    const enabled = vscode.workspace
      .getConfiguration('claudeHistory')
      .get<string[]>('enabledProviders', ['claude'])
    return enabled.includes('codex')
  }

  setShowCodex(show: boolean): void {
    this.showCodex = show
    this._onDidChangeTreeData.fire()
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    return element
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!this.service.isInitialized() || this._loading) {
      const label = `Loading... (${this._loadingCount} found)`
      return [new PlaceholderItem(label, 'loading~spin')]
    }

    // Children of a ConversationItem — its subagent conversations
    if (element instanceof ConversationItem && element.subagents.length > 0) {
      return element.subagents
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
        .map(sub => new ConversationItem(sub))
    }

    // Children of a path segment — sub-folders, and conversations for leaf nodes
    if (element instanceof PathSegmentItem) {
      const childDepth = element.depth + 1
      const results: TreeNode[] = []

      const sortedFolders = Array.from(element.node.children.values())
        .sort((a, b) => b.totalConversations - a.totalConversations)
      for (const child of sortedFolders) {
        const live = this._liveConversationIds.size > 0 && nodeHasLive(child, this._liveConversationIds)
        results.push(new PathSegmentItem(child, childDepth, live, this.extensionUri))
      }

      return results
    }

    // Provider path segment children (folder tree for Codex etc.)
    if (element instanceof ProviderPathSegmentItem) {
      const results: TreeNode[] = []
      // Sub-directories sorted by session count
      const sortedFolders = Array.from(element.node.children.values())
        .sort((a, b) => b.totalSessions - a.totalSessions)
      for (const child of sortedFolders) {
        results.push(new ProviderPathSegmentItem(child, element.depth + 1))
      }
      // Sessions at this level (leaf folders expand to show individual sessions)
      const sortedSessions = [...element.node.sessions]
        .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime())
      for (const session of sortedSessions) {
        results.push(new ProviderSessionItem(session))
      }
      return results
    }

    // Codex CLI group → build path tree
    if (element instanceof ProviderGroupItem) {
      const sessions = await this.service.getProviderSessions({ providerIds: [element.providerId] })
      if (sessions.length === 0) {
        return [new PlaceholderItem('No sessions found', 'info')]
      }
      const tree = compactProviderTree(buildProviderTree(sessions))
      return Array.from(tree.children.values())
        .sort((a, b) => b.totalSessions - a.totalSessions)
        .map(node => new ProviderPathSegmentItem(node, 0))
    }

    // Claude Code group → build file-path tree (or search results)
    if (element instanceof ClaudeGroupItem) {
      if (this.searchQuery) {
        const results = this.service.search(this.searchQuery, 100, this.projectFilter)
        const allMeta = await this.service.getAllMeta()
        const matchingMeta = results
          .map(r => allMeta.find(m => m.id === r.id))
          .filter((m): m is ConversationMeta => m !== undefined && !m.isSubagent)
        if (matchingMeta.length === 0) {
          return [new PlaceholderItem(`No results for "${this.searchQuery}"`, 'search')]
        }
        const tree = compactTree(buildFileTree(matchingMeta))
        return Array.from(tree.children.values())
          .sort((a, b) => b.totalConversations - a.totalConversations)
          .map(node => {
            const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
            return new PathSegmentItem(node, 0, live, this.extensionUri)
          })
      }

      const rawMeta = await this.service.getAllMeta(this.projectFilter)

      // Build subagent map and exclude subagents from the main tree
      this._claudeSubagentMap.clear()
      const nonSubagentMeta: ConversationMeta[] = []
      for (const meta of rawMeta) {
        if (meta.isSubagent && meta.parentSessionId) {
          const bucket = this._claudeSubagentMap.get(meta.parentSessionId) ?? []
          bucket.push(meta)
          this._claudeSubagentMap.set(meta.parentSessionId, bucket)
        } else {
          nonSubagentMeta.push(meta)
        }
      }

      this._totalCount = nonSubagentMeta.length
      const allMeta = applyFilters(nonSubagentMeta, {
        dateRange: this.dateRange,
      })
      this._filteredCount = allMeta.length
      if (allMeta.length === 0) {
        return [new PlaceholderItem('No conversations found', 'info')]
      }
      const tree = compactTree(buildFileTree(allMeta))
      addSubagentCounts(tree, this._claudeSubagentMap)
      return Array.from(tree.children.values())
        .sort((a, b) => b.totalConversations - a.totalConversations)
        .map(node => {
          const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
          return new PathSegmentItem(node, 0, live, this.extensionUri)
        })
    }

    // Root level — two top-level group nodes
    if (!element) {
      const showCodex = this.shouldShowCodex()
      const state = showCodex
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.Expanded
      const roots: TreeNode[] = [new ClaudeGroupItem(state)]
      if (showCodex) {
        roots.push(new ProviderGroupItem('codex', 'Codex CLI', state))
      }
      return roots
    }

    return []
  }
}

// ─── Utilities ────────────────────────────────────────────────────────

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const totalSecs = Math.floor(diffMs / 1000)
  const mins = Math.floor(totalSecs / 60)
  const hours = Math.floor(mins / 60)
  const days = Math.floor(hours / 24)

  if (totalSecs < 60) return `${totalSecs}s ago`
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) {
    const remMins = mins % 60
    return remMins > 0 ? `${hours}h ${remMins}m ago` : `${hours}h ago`
  }
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return new Date(iso).toLocaleDateString()
}
