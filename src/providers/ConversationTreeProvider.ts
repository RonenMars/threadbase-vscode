import * as vscode from 'vscode'
import type { HistoryService } from '../services/HistoryService'
import type { ConversationMeta, SortOption, DateRangeOption } from '../core/types'
import { applyFilters } from '../core/filters'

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

function nodeHasLive(node: FileTreeNode, liveIds: Set<string>): boolean {
  if (node.conversations.some(c => liveIds.has(c.id))) return true
  for (const child of node.children.values()) {
    if (nodeHasLive(child, liveIds)) return true
  }
  return false
}

// ─── Tree Items ───────────────────────────────────────────────────────

export class ConversationItem extends vscode.TreeItem {
  constructor(public readonly meta: ConversationMeta) {
    const label = meta.preview
      ? meta.preview.replace(/\s+/g, ' ').trim().slice(0, 50)
      : meta.sessionId.slice(0, 8)
    super(label, vscode.TreeItemCollapsibleState.None)

    this.description = formatTimeAgo(meta.timestamp)
    this.tooltip = meta.preview
    this.contextValue = 'conversation'

    // No command on item click — opening is done via the inline action button.
    this.iconPath = meta.lastMessageSender === 'assistant'
      ? new vscode.ThemeIcon('comment')
      : new vscode.ThemeIcon('account')
  }
}

export class PathSegmentItem extends vscode.TreeItem {
  constructor(
    public readonly node: FileTreeNode,
    public readonly depth: number = 0,
    public readonly isLive: boolean = false,
  ) {
    // Leaf nodes (conversations only, no children) are non-expandable; others expand/collapse by depth
    const isLeaf = node.conversations.length > 0 && node.children.size === 0
    const state = isLeaf
      ? vscode.TreeItemCollapsibleState.None
      : depth === 0
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed
    super(node.name, state)

    this.description = isLive ? `[${node.totalConversations}] ●` : `[${node.totalConversations}]`
    this.tooltip = node.fullPath

    if (isLeaf) {
      this.iconPath = isLive
        ? new vscode.ThemeIcon('sync~spin', new vscode.ThemeColor('terminal.ansiGreen'))
        : new vscode.ThemeIcon('comment-discussion', new vscode.ThemeColor('terminal.ansiGreen'))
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

export type TreeNode = ConversationItem | PathSegmentItem | PlaceholderItem

// ─── Provider ─────────────────────────────────────────────────────────

export class ConversationTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private _onDidChangeTreeData = new vscode.EventEmitter<TreeNode | undefined | void>()
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event

  private searchQuery = ''
  private projectFilter: string | undefined
  private sortOrder: SortOption = 'recent'
  private dateRange: DateRangeOption = 'all'
  private _loading = false
  private _totalCount = 0
  private _filteredCount = 0
  private _liveConversationIds = new Set<string>()

  constructor(private readonly service: HistoryService) {}

  refresh(): void {
    this._onDidChangeTreeData.fire()
  }

  setLoading(loading: boolean): void {
    this._loading = loading
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query
  }

  setProjectFilter(projectPath: string | undefined): void {
    this.projectFilter = projectPath
  }

  setSortOrder(order: SortOption): void {
    this.sortOrder = order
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

  getTreeItem(element: TreeNode): vscode.TreeItem {
    return element
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!this.service.isInitialized() || this._loading) {
      return [new PlaceholderItem('Loading conversations...', 'loading~spin')]
    }

    // Children of a path segment — sub-folders only
    if (element instanceof PathSegmentItem) {
      const childDepth = element.depth + 1
      const results: TreeNode[] = []

      const sortedFolders = Array.from(element.node.children.values())
        .sort((a, b) => b.totalConversations - a.totalConversations)
      for (const child of sortedFolders) {
        const live = this._liveConversationIds.size > 0 && nodeHasLive(child, this._liveConversationIds)
        results.push(new PathSegmentItem(child, childDepth, live))
      }

      return results
    }

    // Root level
    if (!element) {
      // Search: build tree from matching conversations and return PathSegmentItems
      if (this.searchQuery) {
        const results = this.service.search(this.searchQuery, 100, this.projectFilter)
        const allMeta = await this.service.getAllMeta()
        const matchingMeta = results
          .map(r => allMeta.find(m => m.id === r.id))
          .filter((m): m is ConversationMeta => m !== undefined)
        if (matchingMeta.length === 0) {
          return [new PlaceholderItem(`No results for "${this.searchQuery}"`, 'search')]
        }
        const tree = compactTree(buildFileTree(matchingMeta))
        return Array.from(tree.children.values())
          .sort((a, b) => b.totalConversations - a.totalConversations)
          .map(node => {
            const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
            return new PathSegmentItem(node, 0, live)
          })
      }

      // Normal: build compacted file-path tree
      const rawMeta = await this.service.getAllMeta(this.projectFilter)
      this._totalCount = rawMeta.length
      const allMeta = applyFilters(rawMeta, {
        dateRange: this.dateRange,
        sortBy: this.sortOrder,
      })
      this._filteredCount = allMeta.length
      if (allMeta.length === 0) {
        return [new PlaceholderItem('No conversations found', 'info')]
      }
      const tree = compactTree(buildFileTree(allMeta))

      return Array.from(tree.children.values())
        .sort((a, b) => b.totalConversations - a.totalConversations)
        .map(node => {
          const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
          return new PathSegmentItem(node, 0, live)
        })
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
