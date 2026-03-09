import * as vscode from 'vscode'
import { writeFile, readFile, stat } from 'fs/promises'
import { existsSync } from 'fs'
import { dirname, join } from 'path'
import type { Conversation } from '../core/types'
import { buildExportContent } from '../core/export'
import type { ExtensionMessage, WebviewMessage } from './protocol'
import { generateNonce } from './utils'

export class ConversationPanel {
  static readonly panels = new Map<string, ConversationPanel>()
  private readonly panel: vscode.WebviewPanel
  private disposables: vscode.Disposable[] = []
  private currentConversation: Conversation | undefined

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
            if (this.currentConversation) {
              await this.ensureSessionIndexed(this.currentConversation)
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
    ConversationPanel.panels.set(conversation.id, cp)
    panel.webview.html = cp.getHtmlContent(panel.webview)
    await cp.loadConversation(conversation)
  }

  private async loadConversation(conversation: Conversation): Promise<void> {
    this.currentConversation = conversation
    const title = conversation.sessionName || conversation.sessionId.slice(0, 8)
    this.panel.title = `Claude: ${title}`

    const message: ExtensionMessage = { type: 'loadConversation', conversation }
    this.panel.webview.postMessage(message)
  }

  /**
   * If the session is missing from sessions-index.json, add it.
   * Claude's --resume flag uses this index for lookup; sessions created before
   * the index existed won't be found without this repair step.
   */
  private async ensureSessionIndexed(conversation: Conversation): Promise<void> {
    const indexPath = join(dirname(conversation.filePath), 'sessions-index.json')
    if (!existsSync(indexPath)) return

    let index: { version: number; entries: Array<{ sessionId: string; [key: string]: unknown }> }
    try {
      const raw = await readFile(indexPath, 'utf-8')
      index = JSON.parse(raw)
    } catch {
      return
    }

    if (!Array.isArray(index.entries)) return
    if (index.entries.some(e => e.sessionId === conversation.sessionId)) return

    // Session exists on disk but is missing from the index — add it
    const fileStat = await stat(conversation.filePath)
    const firstUserMsg = conversation.messages.find(m => m.type === 'user')
    const firstPrompt = (firstUserMsg?.content ?? '').slice(0, 500)
    const created = conversation.messages[0]?.timestamp ?? conversation.timestamp
    let gitBranch = ''
    for (const msg of conversation.messages) {
      if (msg.metadata?.gitBranch) { gitBranch = msg.metadata.gitBranch; break }
    }

    index.entries.push({
      sessionId: conversation.sessionId,
      fullPath: conversation.filePath,
      fileMtime: fileStat.mtimeMs,
      firstPrompt,
      messageCount: conversation.messageCount,
      created,
      modified: fileStat.mtime.toISOString(),
      gitBranch,
      projectPath: conversation.projectPath,
      isSidechain: false,
    })

    try {
      await writeFile(indexPath, JSON.stringify(index), 'utf-8')
    } catch {
      // Non-fatal: if we can't write the index, the resume will fail with Claude's own error
    }
  }

  private getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'main.js'),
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
  <title>Claude Conversation</title>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  dispose(): void {
    ConversationPanel.panels.delete(this.conversationId)
    this.panel.dispose()
    const disposables = this.disposables.splice(0)
    for (const d of disposables) d.dispose()
  }
}
