// src/webview/ClaudeHistoryPanel.ts
import * as vscode from 'vscode'
import { basename } from 'path'
import { existsSync } from 'fs'
import { writeFile } from 'fs/promises'
import type { HistoryService } from '../services/HistoryService'
import type { Conversation, SortOption, DateRangeOption } from '../core/types'
import { buildExportContent } from '../core/export'
import type { ExtensionMessage, WebviewMessage, SessionInfo } from './unifiedProtocol'
import { generateNonce } from './utils'

export class ClaudeHistoryPanel {
  // sameTab mode: one shared instance
  static instance: ClaudeHistoryPanel | undefined
  // newTab mode: one per folder (or per conversation id for direct opens)
  static readonly panels = new Map<string, ClaudeHistoryPanel>()

  private readonly panel: vscode.WebviewPanel
  private disposables: vscode.Disposable[] = []

  // Navigation state
  private currentFolderPath: string | undefined
  private currentConversation: Conversation | undefined
  private conversationNavHistory: Conversation[] = []
  private mapKey: string | undefined // key used in panels Map

  // Dependencies
  private service: HistoryService | undefined
  private onStartSession: ((folderPath: string) => void) | undefined
  private onFocusSession: ((terminalId: number) => void) | undefined

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
  ) {
    this.panel = panel
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables)
    this.panel.webview.onDidReceiveMessage(
      (msg: WebviewMessage) => this.handleMessage(msg),
      null,
      this.disposables,
    )
  }

  // ── Static factory ────────────────────────────────────────────────────────

  private static getNavSetting(): 'sameTab' | 'newTab' {
    return vscode.workspace
      .getConfiguration('claudeHistory')
      .get<'sameTab' | 'newTab'>('folderNavigation', 'sameTab')
  }

  private static createPanel(context: vscode.ExtensionContext, title: string): ClaudeHistoryPanel {
    const webviewPanel = vscode.window.createWebviewPanel(
      'claudeHistory',
      title,
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'out', 'webview')],
        retainContextWhenHidden: true,
      },
    )
    const instance = new ClaudeHistoryPanel(webviewPanel, context)
    webviewPanel.webview.html = instance.getHtmlContent(webviewPanel.webview)
    return instance
  }

  static async openFolder(
    context: vscode.ExtensionContext,
    folderPath: string,
    service: HistoryService,
    onStartSession: (folderPath: string) => void,
    onFocusSession: (terminalId: number) => void,
  ): Promise<void> {
    const setting = ClaudeHistoryPanel.getNavSetting()
    let p: ClaudeHistoryPanel

    if (setting === 'newTab') {
      const existing = ClaudeHistoryPanel.panels.get(folderPath)
      if (existing) {
        existing.panel.reveal(vscode.ViewColumn.One)
        existing.panel.webview.postMessage({ type: 'reveal' } satisfies ExtensionMessage)
        return
      }
      p = ClaudeHistoryPanel.createPanel(context, `📁 ${basename(folderPath)}`)
      p.mapKey = folderPath
      ClaudeHistoryPanel.panels.set(folderPath, p)
    } else {
      if (!ClaudeHistoryPanel.instance) {
        ClaudeHistoryPanel.instance = ClaudeHistoryPanel.createPanel(context, `📁 ${basename(folderPath)}`)
      } else {
        ClaudeHistoryPanel.instance.panel.reveal(vscode.ViewColumn.One)
      }
      p = ClaudeHistoryPanel.instance
    }

    p.service = service
    p.onStartSession = onStartSession
    p.onFocusSession = onFocusSession
    await p.navigateToFolder(folderPath)
  }

  static async openConversation(
    context: vscode.ExtensionContext,
    conversation: Conversation,
    service: HistoryService,
    fromFolderPath?: string,
  ): Promise<void> {
    const setting = ClaudeHistoryPanel.getNavSetting()
    let p: ClaudeHistoryPanel

    if (setting === 'newTab') {
      const existing = ClaudeHistoryPanel.panels.get(conversation.id)
      if (existing) {
        existing.panel.reveal(vscode.ViewColumn.One)
        return
      }
      const preview = conversation.messages.find(m => m.type === 'user')?.content.slice(0, 14) ?? '…'
      p = ClaudeHistoryPanel.createPanel(context, `🤖 ${preview}`)
      p.mapKey = conversation.id
      ClaudeHistoryPanel.panels.set(conversation.id, p)
    } else {
      if (!ClaudeHistoryPanel.instance) {
        const preview = conversation.messages.find(m => m.type === 'user')?.content.slice(0, 14) ?? '…'
        ClaudeHistoryPanel.instance = ClaudeHistoryPanel.createPanel(context, `🤖 ${preview}`)
      } else {
        ClaudeHistoryPanel.instance.panel.reveal(vscode.ViewColumn.One)
      }
      p = ClaudeHistoryPanel.instance
    }

    p.service = service
    if (fromFolderPath) p.currentFolderPath = fromFolderPath
    await p.navigateToConversation(conversation)
  }

  // ── Navigation ────────────────────────────────────────────────────────────

  private async navigateToFolder(folderPath: string): Promise<void> {
    this.currentFolderPath = folderPath
    this.currentConversation = undefined
    this.conversationNavHistory = []
    this.panel.title = `📁 ${basename(folderPath)}`

    const prefs = this.context.globalState.get<{ sortBy?: SortOption; dateRange?: DateRangeOption; lockFilters?: boolean }>('listPreferences', {})
    this.panel.webview.postMessage({
      type: 'loadPreferences',
      sortBy: prefs.sortBy ?? 'recent',
      dateRange: prefs.dateRange ?? 'all',
      lockFilters: prefs.lockFilters ?? false,
    } satisfies ExtensionMessage)

    const all = await this.service!.getAllMeta()
    const conversations = all.filter(m => m.projectPath.replace(/\/$/, '') === folderPath.replace(/\/$/, ''))
    this.panel.webview.postMessage({
      type: 'navigateToList',
      folderPath,
      conversations,
    } satisfies ExtensionMessage)
  }

  private async navigateToConversation(conversation: Conversation): Promise<void> {
    this.currentConversation = conversation
    const preview = conversation.messages.find(m => m.type === 'user')?.content.replace(/\s+/g, ' ').trim().slice(0, 14) ?? '…'
    this.panel.title = `🤖 ${preview}`
    this.panel.webview.postMessage({
      type: 'navigateToConversation',
      conversation,
      canGoBackToList: this.currentFolderPath !== undefined,
    } satisfies ExtensionMessage)
  }

  // ── Message handling ──────────────────────────────────────────────────────

  private async handleMessage(msg: WebviewMessage): Promise<void> {
    switch (msg.type) {
      case 'ready': {
        if (this.currentConversation) {
          await this.navigateToConversation(this.currentConversation)
          this.panel.webview.postMessage({
            type: 'navigationState',
            canGoBack: this.conversationNavHistory.length > 0,
          } satisfies ExtensionMessage)
        } else if (this.currentFolderPath) {
          await this.navigateToFolder(this.currentFolderPath)
        }
        break
      }

      case 'openConversation': {
        if (!this.service) break
        const conversation = await this.service.getConversation(msg.id)
        if (!conversation) break
        this.conversationNavHistory = []
        await this.navigateToConversation(conversation)
        this.panel.webview.postMessage({ type: 'navigationState', canGoBack: false } satisfies ExtensionMessage)
        break
      }

      case 'goBackToList': {
        if (this.currentFolderPath) {
          this.conversationNavHistory = []
          this.currentConversation = undefined
          await this.navigateToFolder(this.currentFolderPath)
        }
        break
      }

      case 'goBack': {
        const prev = this.conversationNavHistory.pop()
        if (!prev) break
        await this.navigateToConversation(prev)
        this.panel.webview.postMessage({
          type: 'navigationState',
          canGoBack: this.conversationNavHistory.length > 0,
        } satisfies ExtensionMessage)
        break
      }

      case 'openSubagent': {
        if (!this.service || !this.currentConversation) break
        const subagentPath = this.service.getFilePaths()
          .find(p => p.includes('/subagents/') && p.includes(msg.agentId))
        if (!subagentPath) break
        const subagent = await this.service.getConversation(subagentPath)
        if (!subagent) break
        this.conversationNavHistory.push(this.currentConversation)
        await this.navigateToConversation(subagent)
        this.panel.webview.postMessage({ type: 'navigationState', canGoBack: true } satisfies ExtensionMessage)
        break
      }

      case 'openTeamThread': {
        if (!this.service || !this.currentConversation) break
        const allMetas = await this.service.getAllMeta()
        const teamMeta = allMetas.find(m => m.teamName === msg.teamName && m.id !== this.currentConversation!.id)
        if (!teamMeta) {
          vscode.window.showInformationMessage(`No separate thread found for team "${msg.teamName}"`)
          break
        }
        const teamConv = await this.service.getConversation(teamMeta.id)
        if (!teamConv) break
        this.conversationNavHistory.push(this.currentConversation)
        await this.navigateToConversation(teamConv)
        this.panel.webview.postMessage({ type: 'navigationState', canGoBack: true } satisfies ExtensionMessage)
        break
      }

      case 'copyMessage':
        await vscode.env.clipboard.writeText(msg.content)
        vscode.window.showInformationMessage('Copied to clipboard')
        break

      case 'exportConversation': {
        if (!this.currentConversation) break
        const exported = buildExportContent(this.currentConversation, msg.format)
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(exported.defaultFilename),
          filters: { [msg.format]: [exported.extension] },
        })
        if (!uri) break
        try {
          await writeFile(uri.fsPath, exported.content, 'utf-8')
          vscode.window.showInformationMessage(`Exported to ${uri.fsPath}`)
        } catch (err) {
          vscode.window.showErrorMessage(`Export failed: ${String(err)}`)
        }
        break
      }

      case 'openExternal':
        vscode.env.openExternal(vscode.Uri.parse(msg.url))
        break

      case 'continueChat': {
        if (!this.currentConversation) break
        const terminalName = this.currentConversation.sessionName || msg.sessionId.slice(0, 8)
        let cwd = msg.projectPath
        if (!existsSync(cwd)) {
          const picked = await vscode.window.showOpenDialog({
            canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
            title: `Project folder not found: ${cwd}`,
            openLabel: 'Resume here',
          })
          if (!picked || picked.length === 0) break
          cwd = picked[0].fsPath
        }
        const terminal = vscode.window.createTerminal({ name: `Claude: ${terminalName}`, cwd })
        terminal.sendText(`claude --dangerously-skip-permissions --resume ${msg.sessionId}`)
        terminal.show()
        break
      }

      case 'focusSession':
        this.onFocusSession?.(msg.terminalId)
        break

      case 'startSession':
        this.onStartSession?.(msg.folderPath)
        break

      case 'setPreferences':
        await this.context.globalState.update('listPreferences', {
          sortBy: msg.sortBy,
          dateRange: msg.dateRange,
          lockFilters: msg.lockFilters,
        })
        break
    }
  }

  // ── Static broadcast helpers ──────────────────────────────────────────────

  private static getAllInstances(): ClaudeHistoryPanel[] {
    const out: ClaudeHistoryPanel[] = []
    if (ClaudeHistoryPanel.instance) out.push(ClaudeHistoryPanel.instance)
    for (const p of ClaudeHistoryPanel.panels.values()) out.push(p)
    return out
  }

  static notifySessionOpened(folderPath: string, session: SessionInfo): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      if (p.currentFolderPath === folderPath) {
        p.sendMessage({ type: 'sessionOpened', session })
      }
    }
  }

  static notifySessionClosed(folderPath: string, terminalId: number): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      if (p.currentFolderPath === folderPath) {
        p.sendMessage({ type: 'sessionClosed', terminalId })
      }
    }
  }

  static notifySessionFocused(folderPath: string, terminalId: number): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      if (p.currentFolderPath === folderPath) {
        p.sendMessage({ type: 'sessionFocused', terminalId })
      }
    }
  }

  static sendHighlightQueryToAll(query: string): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      p.sendMessage({ type: 'highlightQuery', query })
    }
  }

  sendMessage(message: ExtensionMessage): void {
    this.panel.webview.postMessage(message)
  }

  // ── HTML ──────────────────────────────────────────────────────────────────

  private getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'main.js'),
    )
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'styles.css'),
    )
    const nonce = generateNonce()
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none';
             script-src 'nonce-${nonce}';
             style-src ${webview.cspSource} 'unsafe-inline';
             img-src ${webview.cspSource} https: data:;
             font-src ${webview.cspSource};" />
  <title>Claude History</title>
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  dispose(): void {
    if (ClaudeHistoryPanel.instance === this) {
      ClaudeHistoryPanel.instance = undefined
    }
    if (this.mapKey) ClaudeHistoryPanel.panels.delete(this.mapKey)
    this.panel.dispose()
    const disposables = this.disposables.splice(0)
    for (const d of disposables) d.dispose()
  }
}
