import * as vscode from 'vscode'
import { HistoryService } from './services/HistoryService'
import { ConversationTreeProvider, ConversationItem } from './providers/ConversationTreeProvider'
import { ConversationPanel } from './webview/ConversationPanel'

let historyService: HistoryService | undefined

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const outputChannel = vscode.window.createOutputChannel('Claude History')
  context.subscriptions.push(outputChannel)

  historyService = new HistoryService(context, outputChannel)
  const treeProvider = new ConversationTreeProvider(historyService)

  const treeView = vscode.window.createTreeView('claudeHistoryView', {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
  })
  context.subscriptions.push(treeView)

  // Initialize index in background
  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Window,
      title: 'Claude History: Scanning conversations...',
      cancellable: false,
    },
    async () => {
      await historyService!.initialize()
      treeProvider.refresh()
    }
  )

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
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.refresh', async () => {
      if (!historyService) return
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'Claude History: Refreshing...' },
        async () => {
          await historyService!.rebuild()
          treeProvider.refresh()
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
      ConversationPanel.createOrShow(context, conversation)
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
}

export function deactivate(): void {
  historyService = undefined
}
