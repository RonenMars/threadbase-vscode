import * as vscode from 'vscode'
import type { HistoryService } from '../services/HistoryService'
import type { ConversationMeta } from '../core/types'

export class ConversationItem extends vscode.TreeItem {
  constructor(
    public readonly meta: ConversationMeta,
    public readonly collapsibleState = vscode.TreeItemCollapsibleState.None,
  ) {
    super(meta.sessionName || meta.sessionId.slice(0, 8), collapsibleState)

    this.description = `${meta.messageCount} msgs · ${this.formatDate(meta.timestamp)}`
    this.tooltip = meta.preview
    this.contextValue = 'conversation'
    this.command = {
      command: 'claudeHistory.openConversation',
      title: 'Open Conversation',
      arguments: [meta.id],
    }

    // Icon: last message sender indicator
    this.iconPath = meta.lastMessageSender === 'assistant'
      ? new vscode.ThemeIcon('comment')
      : new vscode.ThemeIcon('account')
  }

  private formatDate(iso: string): string {
    const d = new Date(iso)
    const now = new Date()
    const diffMs = now.getTime() - d.getTime()
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffDays === 0) return 'today'
    if (diffDays === 1) return 'yesterday'
    if (diffDays < 7) return `${diffDays}d ago`
    if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
    return d.toLocaleDateString()
  }
}

export class ProjectGroupItem extends vscode.TreeItem {
  constructor(
    public readonly projectName: string,
    public readonly projectPath: string,
    public readonly count: number,
  ) {
    super(projectName, vscode.TreeItemCollapsibleState.Expanded)
    this.description = `${count} conversation${count !== 1 ? 's' : ''}`
    this.contextValue = 'projectGroup'
    this.iconPath = new vscode.ThemeIcon('folder')
    this.tooltip = projectPath
  }
}

export type TreeNode = ConversationItem | ProjectGroupItem

export class ConversationTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private _onDidChangeTreeData = new vscode.EventEmitter<TreeNode | undefined | void>()
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event

  private searchQuery = ''
  private projectFilter: string | undefined
  private readonly groupByProject = true

  constructor(private readonly service: HistoryService) {}

  refresh(): void {
    this._onDidChangeTreeData.fire()
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query
  }

  setProjectFilter(projectPath: string | undefined): void {
    this.projectFilter = projectPath
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    return element
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!this.service.isInitialized()) {
      const loading = new vscode.TreeItem('Loading...')
      loading.iconPath = new vscode.ThemeIcon('loading~spin')
      return [loading as TreeNode]
    }

    // Children of a project group
    if (element instanceof ProjectGroupItem) {
      const allMeta = await this.service.getAllMeta()
      const grouped = allMeta.filter(m => m.projectPath === element.projectPath)
      const filtered = this.searchQuery
        ? this.service.search(this.searchQuery, 10000, element.projectPath)
            .map(r => grouped.find(m => m.id === r.id))
            .filter((m): m is ConversationMeta => m !== undefined)
        : grouped
      return filtered
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .map(m => new ConversationItem(m))
    }

    // Root level
    if (!element) {
      if (this.searchQuery) {
        const results = this.service.search(this.searchQuery, 100, this.projectFilter)
        const allMeta = await this.service.getAllMeta()
        return results
          .map(r => allMeta.find(m => m.id === r.id))
          .filter((m): m is ConversationMeta => m !== undefined)
          .map(m => new ConversationItem(m))
      }

      const allMeta = await this.service.getAllMeta(this.projectFilter)

      if (this.groupByProject) {
        // Group by project path
        const groups = new Map<string, ConversationMeta[]>()
        for (const meta of allMeta) {
          const existing = groups.get(meta.projectPath) ?? []
          existing.push(meta)
          groups.set(meta.projectPath, existing)
        }

        return Array.from(groups.entries())
          .sort(([, a], [, b]) => {
            const latestA = a.reduce((max, m) => Math.max(max, new Date(m.timestamp).getTime()), 0)
            const latestB = b.reduce((max, m) => Math.max(max, new Date(m.timestamp).getTime()), 0)
            return latestB - latestA
          })
          .map(([path, metas]) =>
            new ProjectGroupItem(metas[0].projectName, path, metas.length)
          )
      }

      return allMeta
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 200)
        .map(m => new ConversationItem(m))
    }

    return []
  }
}
