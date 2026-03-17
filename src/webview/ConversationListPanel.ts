import * as vscode from 'vscode'
import { basename } from 'path'
import type { HistoryService } from '../services/HistoryService'
import type { SortOption, DateRangeOption } from '../core/types'
import { ConversationPanel } from './ConversationPanel'
import type { ListExtensionMessage, ListWebviewMessage } from './listProtocol'
import { generateNonce } from './utils'

export class ConversationListPanel {
  static readonly panels = new Map<string, ConversationListPanel>()

  private readonly panel: vscode.WebviewPanel
  private disposables: vscode.Disposable[] = []

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    public readonly folderPath: string,
    private readonly service: HistoryService,
    private readonly onStartSession: (folderPath: string) => void,
    private readonly onFocusSession: (terminalId: number) => void,
  ) {
    this.panel = panel
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables)

    this.panel.webview.onDidReceiveMessage(
      async (message: ListWebviewMessage) => {
        switch (message.type) {
          case 'ready': {
            const prefs = this.context.globalState.get<{ sortBy?: SortOption; dateRange?: DateRangeOption; lockFilters?: boolean }>('listPreferences', {})
            this.panel.webview.postMessage({ type: 'loadPreferences', sortBy: prefs.sortBy ?? 'recent', dateRange: prefs.dateRange ?? 'all', lockFilters: prefs.lockFilters ?? false })
            const all = await this.service.getAllMeta()
            const normalizedFolder = this.folderPath.replace(/\/$/, '')
            const conversations = all.filter(m => m.projectPath.replace(/\/$/, '') === normalizedFolder)
            const msg: ListExtensionMessage = {
              type: 'loadFolder',
              folderPath: this.folderPath,
              conversations,
            }
            this.panel.webview.postMessage(msg)
            break
          }
          case 'openConversation': {
            const conversation = await this.service.getConversation(message.id)
            if (conversation) {
              await ConversationPanel.openConversation(this.context, conversation)
            }
            break
          }
          case 'focusSession':
            this.onFocusSession(message.terminalId)
            break
          case 'startSession':
            this.onStartSession(message.folderPath)
            break
          case 'setPreferences': {
            await this.context.globalState.update('listPreferences', { sortBy: message.sortBy, dateRange: message.dateRange, lockFilters: message.lockFilters })
            break
          }
        }
      },
      null,
      this.disposables,
    )
  }

  static async openFolder(
    context: vscode.ExtensionContext,
    folderPath: string,
    service: HistoryService,
    onStartSession: (folderPath: string) => void,
    onFocusSession: (terminalId: number) => void,
  ): Promise<ConversationListPanel> {
    const existing = ConversationListPanel.panels.get(folderPath)
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.One)
      existing.panel.webview.postMessage({ type: 'reveal' })
      return existing
    }

    const panel = vscode.window.createWebviewPanel(
      'claudeHistoryList',
      `📁 ${basename(folderPath)}`,
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, 'out', 'webview-list'),
        ],
        retainContextWhenHidden: true,
      },
    )

    const listPanel = new ConversationListPanel(
      panel, context, folderPath, service, onStartSession, onFocusSession,
    )
    ConversationListPanel.panels.set(folderPath, listPanel)
    panel.webview.html = listPanel.getHtmlContent(panel.webview)
    return listPanel
  }

  /** Called by extension.ts terminal lifecycle listeners */
  sendMessage(message: ListExtensionMessage): void {
    this.panel.webview.postMessage(message)
  }

  private getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview-list', 'main.js'),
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
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  dispose(): void {
    ConversationListPanel.panels.delete(this.folderPath)
    this.panel.dispose()
    const disposables = this.disposables.splice(0)
    for (const d of disposables) d.dispose()
  }
}
