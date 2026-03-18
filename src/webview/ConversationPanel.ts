import * as vscode from 'vscode'
import { writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import type { Conversation } from '../core/types'
import { buildExportContent } from '../core/export'
import type { ExtensionMessage, WebviewMessage } from './protocol'
import { generateNonce } from './utils'
import type { HistoryService } from '../services/HistoryService'

export class ConversationPanel {
  static readonly panels = new Map<string, ConversationPanel>()
  private readonly panel: vscode.WebviewPanel
  private disposables: vscode.Disposable[] = []
  private currentConversation: Conversation | undefined
  private navigationHistory: Conversation[] = []
  private service: HistoryService | undefined

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    private readonly conversationId: string,
  ) {
    this.panel = panel

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables)

    this.panel.webview.onDidReceiveMessage(
      async (message: WebviewMessage) => {
        switch (message.type) {
          case 'ready':
            // Webview signals it's ready — if we have a pending conversation, send it
            if (this.currentConversation) {
              const msg: ExtensionMessage = { type: 'loadConversation', conversation: this.currentConversation }
              this.panel.webview.postMessage(msg)
            }
            break

          case 'copyMessage':
            await vscode.env.clipboard.writeText(message.content)
            vscode.window.showInformationMessage('Copied to clipboard')
            break

          case 'exportConversation': {
            if (!this.currentConversation) break
            const exported = buildExportContent(this.currentConversation, message.format)
            const uri = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(exported.defaultFilename),
              filters: { [message.format]: [exported.extension] },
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
            vscode.env.openExternal(vscode.Uri.parse(message.url))
            break

          case 'openSubagent': {
            if (!this.service || !this.currentConversation) break
            const subagentPath = this.service.getFilePaths()
              .find(p => p.includes('/subagents/') && p.includes(message.agentId))
            if (!subagentPath) break
            const subagent = await this.service.getConversation(subagentPath)
            if (!subagent) break
            this.navigationHistory.push(this.currentConversation)
            await this.loadConversation(subagent)
            const nav: ExtensionMessage = { type: 'navigationState', canGoBack: true }
            this.panel.webview.postMessage(nav)
            break
          }

          case 'openTeamThread': {
            if (!this.service || !this.currentConversation) break
            // Find a session whose teamName matches
            const allMetas = await this.service.getAllMeta()
            const teamMeta = allMetas.find(m => m.teamName === message.teamName && m.id !== this.currentConversation!.id)
            if (!teamMeta) {
              vscode.window.showInformationMessage(`No separate thread found for team "${message.teamName}"`)
              break
            }
            const teamConv = await this.service.getConversation(teamMeta.id)
            if (!teamConv) break
            this.navigationHistory.push(this.currentConversation)
            await this.loadConversation(teamConv)
            const teamNav: ExtensionMessage = { type: 'navigationState', canGoBack: true }
            this.panel.webview.postMessage(teamNav)
            break
          }

          case 'goBack': {
            const prev = this.navigationHistory.pop()
            if (!prev) break
            await this.loadConversation(prev)
            const nav: ExtensionMessage = { type: 'navigationState', canGoBack: this.navigationHistory.length > 0 }
            this.panel.webview.postMessage(nav)
            break
          }

          case 'continueChat': {
            const terminalName = this.currentConversation?.sessionName || message.sessionId.slice(0, 8)
            let cwd = message.projectPath
            if (!existsSync(cwd)) {
              const picked = await vscode.window.showOpenDialog({
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                title: `Project folder not found: ${cwd}`,
                openLabel: 'Resume here',
              })
              if (!picked || picked.length === 0) break
              cwd = picked[0].fsPath
            }
            const terminal = vscode.window.createTerminal({
              name: `Claude: ${terminalName}`,
              cwd,
            })
            terminal.sendText(`claude --dangerously-skip-permissions --resume ${message.sessionId}`)
            terminal.show()
            break
          }
        }
      },
      null,
      this.disposables,
    )
  }

  static async openConversation(
    context: vscode.ExtensionContext,
    conversation: Conversation,
    service?: HistoryService,
  ): Promise<void> {
    const existing = ConversationPanel.panels.get(conversation.id)
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Beside)
      return
    }

    const panel = vscode.window.createWebviewPanel(
      'claudeHistoryConversation',
      'Claude Conversation',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, 'out', 'webview'),
        ],
        retainContextWhenHidden: true,
      },
    )

    const cp = new ConversationPanel(panel, context, conversation.id)
    cp.service = service
    ConversationPanel.panels.set(conversation.id, cp)
    panel.webview.html = cp.getHtmlContent(panel.webview)
    await cp.loadConversation(conversation)
  }

  private async loadConversation(conversation: Conversation): Promise<void> {
    this.currentConversation = conversation
    const firstUserMessage = conversation.messages.find(m => m.type === 'user')
    const full = firstUserMessage
      ? firstUserMessage.content.replace(/\s+/g, ' ').trim()
      : conversation.sessionId.slice(0, 8)
    const preview = full.length > 14 ? full.slice(0, 14) + '…' : full
    this.panel.title = `🤖 ${preview}`

    const message: ExtensionMessage = { type: 'loadConversation', conversation }
    this.panel.webview.postMessage(message)
  }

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
             style-src ${webview.cspSource};
             img-src ${webview.cspSource} https: data:;
             font-src ${webview.cspSource};" />
  <title>Claude Conversation</title>
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  sendHighlightQuery(query: string): void {
    const msg: ExtensionMessage = { type: 'highlightQuery', query }
    this.panel.webview.postMessage(msg)
  }

  dispose(): void {
    ConversationPanel.panels.delete(this.conversationId)
    this.panel.dispose()
    const disposables = this.disposables.splice(0)
    for (const d of disposables) d.dispose()
  }
}
