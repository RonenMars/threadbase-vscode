import * as vscode from 'vscode'
import { basename } from 'path'
import { HistoryService } from './services/HistoryService'
import { ConversationTreeProvider, ConversationItem, PathSegmentItem } from './providers/ConversationTreeProvider'
import { ConversationPanel } from './webview/ConversationPanel'
import { ConversationListPanel } from './webview/ConversationListPanel'
import type { SessionInfo } from './webview/listProtocol'

let historyService: HistoryService | undefined

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const outputChannel = vscode.window.createOutputChannel('Claude History')
  context.subscriptions.push(outputChannel)

  historyService = new HistoryService(context, outputChannel)
  PathSegmentItem.extensionUri = context.extensionUri
  const treeProvider = new ConversationTreeProvider(historyService)

  const treeView = vscode.window.createTreeView('claudeHistoryView', {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
  })
  context.subscriptions.push(treeView)

  // Initialize index in background — tree refreshes after each project directory is scanned
  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Window,
      title: 'Claude History: Scanning conversations...',
      cancellable: false,
    },
    async () => {
      await historyService!.initialize(() => treeProvider.refresh())
    }
  )

  const sessions = new Map<vscode.Terminal, SessionInfo>()

  async function startSession(folderPath: string): Promise<void> {
    const name = `Claude — ${basename(folderPath)}`
    const terminal = vscode.window.createTerminal({ name, cwd: folderPath })
    terminal.sendText('claude')
    terminal.show()
    const terminalId = (await terminal.processId) ?? Date.now()
    const session: SessionInfo = { terminalId, name, folderPath, startedAt: new Date().toISOString() }
    sessions.set(terminal, session)
    for (const panel of ConversationListPanel.panels.values()) {
      if (panel.folderPath === folderPath) {
        panel.sendMessage({ type: 'sessionOpened', session })
      }
    }
  }

  function focusSession(terminalId: number): void {
    for (const [terminal, session] of sessions) {
      if (session.terminalId === terminalId) {
        terminal.show()
        break
      }
    }
  }

  // Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.search', async () => {
      if (!historyService) return
      const query = await vscode.window.showInputBox({
        placeHolder: 'Search conversations...',
        prompt: 'Enter search query',
      })
      if (query === undefined) return
      treeProvider.setSearchQuery(query)
      treeProvider.refresh()
      vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', query.length > 0)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.clearSearch', () => {
      treeProvider.setSearchQuery('')
      treeProvider.refresh()
      vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', false)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.refresh', async () => {
      if (!historyService) return
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'Claude History: Refreshing...' },
        async () => {
          await historyService!.rebuild(() => treeProvider.refresh())
        }
      )
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.openConversation', async (arg: ConversationItem | string) => {
      if (!historyService) return
      const id = arg instanceof ConversationItem ? arg.meta.id : arg
      const conversation = await historyService.getConversation(id)
      if (!conversation) {
        vscode.window.showErrorMessage('Conversation not found')
        return
      }
      ConversationPanel.openConversation(context, conversation)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.openWorkspace', async () => {
      if (!historyService) return
      const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
      if (!workspacePath) {
        vscode.window.showInformationMessage('No workspace open')
        return
      }
      treeProvider.setProjectFilter(workspacePath)
      treeProvider.refresh()
    })
  )

  context.subscriptions.push(
    vscode.window.onDidCloseTerminal(terminal => {
      const session = sessions.get(terminal)
      if (!session) return
      sessions.delete(terminal)
      for (const panel of ConversationListPanel.panels.values()) {
        if (panel.folderPath === session.folderPath) {
          panel.sendMessage({ type: 'sessionClosed', terminalId: session.terminalId })
        }
      }
    }),
    vscode.window.onDidChangeActiveTerminal(terminal => {
      if (!terminal) return
      const session = sessions.get(terminal)
      if (!session) return
      for (const panel of ConversationListPanel.panels.values()) {
        if (panel.folderPath === session.folderPath) {
          panel.sendMessage({ type: 'sessionFocused', terminalId: session.terminalId })
        }
      }
    }),
  )

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'claudeHistory.openFolder',
      async (item: PathSegmentItem | string) => {
        if (!historyService) return
        const folderPath = item instanceof PathSegmentItem ? item.node.fullPath : item
        await ConversationListPanel.openFolder(
          context,
          folderPath,
          historyService,
          startSession,
          focusSession,
        )
      },
    ),
  )

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'claudeHistory.openLeafFolder',
      async (item: PathSegmentItem | string) => {
        if (!historyService) return
        const folderPath = item instanceof PathSegmentItem ? item.node.fullPath : item
        await ConversationListPanel.openFolder(
          context,
          folderPath,
          historyService,
          startSession,
          focusSession,
        )
      },
    ),
  )
}

export function deactivate(): void {
  historyService = undefined
}
