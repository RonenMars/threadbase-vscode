import * as vscode from 'vscode'
import { basename } from 'path'
import { HistoryService } from './services/HistoryService'
import { ConversationTreeProvider, ConversationItem, PathSegmentItem } from './providers/ConversationTreeProvider'
import { ConversationPanel } from './webview/ConversationPanel'
import { ConversationListPanel } from './webview/ConversationListPanel'
import type { SessionInfo } from './webview/listProtocol'
import type { SortOption, DateRangeOption } from './core/types'
import type { ProviderSession } from '@threadbase/core'

let historyService: HistoryService | undefined

// globalState keys
const KEY_SORT_ORDER = 'claudeHistory.sortOrder'
const KEY_PROJECT_FILTER = 'claudeHistory.projectFilter'
const KEY_DATE_RANGE = 'claudeHistory.dateRange'
const KEY_SEARCH_QUERY = 'claudeHistory.searchQuery'

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const outputChannel = vscode.window.createOutputChannel('Claude History')
  context.subscriptions.push(outputChannel)

  historyService = new HistoryService(context, outputChannel)
  const treeProvider = new ConversationTreeProvider(historyService)

  // Restore persisted preferences before first render
  const savedSort = context.globalState.get<SortOption>(KEY_SORT_ORDER, 'recent')
  const savedProject = context.globalState.get<string | undefined>(KEY_PROJECT_FILTER, undefined)
  const savedDateRange = context.globalState.get<DateRangeOption>(KEY_DATE_RANGE, 'all')
  const savedSearch = context.globalState.get<string>(KEY_SEARCH_QUERY, '')

  treeProvider.setSortOrder(savedSort)
  treeProvider.setProjectFilter(savedProject)
  treeProvider.setDateRange(savedDateRange)
  if (savedSearch) {
    treeProvider.setSearchQuery(savedSearch)
    vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', true)
  }
  if (savedProject) {
    vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', true)
  }

  // Active search query (in-memory, also persisted)
  let activeSearchQuery = savedSearch

  const treeView = vscode.window.createTreeView('claudeHistoryView', {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
  })
  context.subscriptions.push(treeView)

  function updateTreeDescription(): void {
    const { total, filtered } = treeProvider.getConversationCounts()
    if (total === 0) {
      treeView.description = ''
    } else if (filtered < total) {
      treeView.description = `${filtered} of ${total} conversations`
    } else {
      treeView.description = `${total} conversations`
    }
  }

  // Initialize index in background — tree refreshes after each project directory is scanned
  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Window,
      title: 'Claude History: Scanning conversations...',
      cancellable: false,
    },
    async () => {
      await historyService!.initialize(() => {
        treeProvider.refresh()
        updateTreeDescription()
      })
    }
  )

    // Codex auto-detection notification (shown at most once)
    ; (async () => {
      const config = vscode.workspace.getConfiguration('claudeHistory')
      const enabled = config.get<string[]>('enabledProviders', ['claude'])
      if (enabled.includes('codex')) return

      const shown = context.globalState.get<boolean>('threadbase.codexDetectionShown', false)
      if (shown) return

      const { join } = require('path')
      const { homedir } = require('os')
      const { access } = require('fs/promises')
      const codexPath = join(homedir(), '.codex', 'sessions')
      try {
        await access(codexPath)
      } catch {
        return // ~/.codex/sessions doesn't exist
      }

      const choice = await vscode.window.showInformationMessage(
        'Codex CLI sessions detected. Add to Threadbase session browser?',
        'Enable',
        'Not now'
      )
      // Update globalState regardless of choice (including ESC/undefined)
      await context.globalState.update('threadbase.codexDetectionShown', true)
      if (choice === 'Enable') {
        const newEnabled = [...enabled, 'codex']
        await config.update('enabledProviders', newEnabled, vscode.ConfigurationTarget.Global)
        await historyService!.rebuild()
      }
    })()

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
        value: activeSearchQuery,
      })
      if (query === undefined) return
      activeSearchQuery = query
      treeProvider.setSearchQuery(query)
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_SEARCH_QUERY, query)
      vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', query.length > 0)
      // Notify open panels of query change
      for (const panel of ConversationPanel.panels.values()) {
        panel.sendHighlightQuery(query)
      }
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.clearSearch', async () => {
      activeSearchQuery = ''
      treeProvider.setSearchQuery('')
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_SEARCH_QUERY, '')
      vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', false)
      for (const panel of ConversationPanel.panels.values()) {
        panel.sendHighlightQuery('')
      }
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.refresh', async () => {
      if (!historyService) return
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'Claude History: Refreshing...' },
        async () => {
          await historyService!.rebuild(() => {
            treeProvider.refresh()
            updateTreeDescription()
          })
        }
      )
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.sortConversations', async () => {
      const options: Array<{ label: string; value: SortOption; description?: string }> = [
        { label: '$(clock) Most Recent', value: 'recent', description: 'Newest first' },
        { label: '$(history) Oldest First', value: 'oldest', description: 'Oldest first' },
        { label: '$(comment-discussion) Most Messages', value: 'most-messages', description: 'Most messages first' },
        { label: '$(sort-precedence) Alphabetical', value: 'alphabetical', description: 'A–Z by project name' },
      ]
      const currentSort = context.globalState.get<SortOption>(KEY_SORT_ORDER, 'recent')
      const picked = await vscode.window.showQuickPick(
        options.map(o => ({
          ...o,
          picked: o.value === currentSort,
        })),
        { placeHolder: 'Sort conversations by...', title: 'Sort Conversations' },
      )
      if (!picked) return
      treeProvider.setSortOrder(picked.value)
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_SORT_ORDER, picked.value)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.filterByProject', async () => {
      if (!historyService) return
      const projects = historyService.getProjects()
      const currentFilter = context.globalState.get<string | undefined>(KEY_PROJECT_FILTER, undefined)
      const items: Array<{ label: string; value: string | undefined; description?: string }> = [
        { label: '$(list-unordered) All Projects', value: undefined },
        ...projects.map(p => ({
          label: `$(folder) ${p.split('/').pop() ?? p}`,
          value: p,
          description: p,
          picked: p === currentFilter,
        })),
      ]
      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: 'Filter by project...',
        title: 'Filter by Project',
      })
      if (picked === undefined) return
      const newFilter = picked.value
      treeProvider.setProjectFilter(newFilter)
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_PROJECT_FILTER, newFilter)
      vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', newFilter !== undefined)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.clearProjectFilter', async () => {
      treeProvider.setProjectFilter(undefined)
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_PROJECT_FILTER, undefined)
      vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', false)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.filterByDate', async () => {
      const currentRange = context.globalState.get<DateRangeOption>(KEY_DATE_RANGE, 'all')
      const options: Array<{ label: string; value: DateRangeOption; description?: string }> = [
        { label: '$(list-unordered) All Time', value: 'all' },
        { label: '$(calendar) Today', value: 'today', description: 'Conversations from today' },
        { label: '$(calendar) Last 7 Days', value: 'week', description: 'Conversations from the past week' },
        { label: '$(calendar) Last 30 Days', value: 'month', description: 'Conversations from the past month' },
      ]
      const picked = await vscode.window.showQuickPick(
        options.map(o => ({ ...o, picked: o.value === currentRange })),
        { placeHolder: 'Filter by date range...', title: 'Filter by Date' },
      )
      if (!picked) return
      treeProvider.setDateRange(picked.value)
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_DATE_RANGE, picked.value)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.clearAllFilters', async () => {
      activeSearchQuery = ''
      treeProvider.setSearchQuery('')
      treeProvider.setProjectFilter(undefined)
      treeProvider.setDateRange('all')
      treeProvider.setSortOrder('recent')
      treeProvider.refresh()
      updateTreeDescription()
      await Promise.all([
        context.globalState.update(KEY_SEARCH_QUERY, ''),
        context.globalState.update(KEY_PROJECT_FILTER, undefined),
        context.globalState.update(KEY_DATE_RANGE, 'all'),
        context.globalState.update(KEY_SORT_ORDER, 'recent'),
      ])
      vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', false)
      vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', false)
      for (const panel of ConversationPanel.panels.values()) {
        panel.sendHighlightQuery('')
      }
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
      await ConversationPanel.openConversation(context, conversation)
      if (activeSearchQuery) {
        const panel = ConversationPanel.panels.get(conversation.id)
        panel?.sendHighlightQuery(activeSearchQuery)
      }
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
      updateTreeDescription()
      await context.globalState.update(KEY_PROJECT_FILTER, workspacePath)
      vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', true)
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
        if (!folderPath) return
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
        if (!folderPath) return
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
      'claudeHistory.openFolderChildrenOnly',
      async (item: PathSegmentItem | string) => {
        if (!historyService) return
        const folderPath = item instanceof PathSegmentItem ? item.node.fullPath : item
        if (!folderPath) return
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
      'claudeHistory.resumeProviderSession',
      (session: ProviderSession) => {
        const cmd = historyService!.getResumeCommand(session)
        if (!cmd) return
        const terminal = vscode.window.createTerminal('Session Resume')
        context.subscriptions.push(terminal)
        terminal.show()
        terminal.sendText(cmd)
      }
    )
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.configureProviders', async () => {
      const allProviders = [
        { id: 'claude', label: 'Claude Code' },
        { id: 'codex', label: 'Codex CLI' },
      ]
      const config = vscode.workspace.getConfiguration('claudeHistory')
      const current = config.get<string[]>('enabledProviders', ['claude'])

      const picks = await vscode.window.showQuickPick(
        allProviders.map(p => ({
          label: p.label,
          picked: current.includes(p.id),
          id: p.id,
        })),
        { canPickMany: true, placeHolder: 'Select active session providers' }
      )
      if (!picks) return

      const newEnabled = picks.map((p: any) => p.id)
      await config.update('enabledProviders', newEnabled, vscode.ConfigurationTarget.Global)
      await historyService!.rebuild()
    })
  )

  // ─── Live Chat Badge: FileSystemWatcher ────────────────────────────
  // Watch all JSONL files for changes; debounce at 5s; mark conversation live for 30s

  const liveFilePaths = new Map<string, number>() // filePath → timestamp of last change
  const pendingDebounce = new Map<string, ReturnType<typeof setTimeout>>()
  const LIVE_WINDOW_MS = 30_000
  const DEBOUNCE_MS = 5_000
  const CLEANUP_INTERVAL_MS = 35_000

  function updateLiveConversations(): void {
    const now = Date.now()
    for (const [path, ts] of liveFilePaths) {
      if (now - ts > LIVE_WINDOW_MS) {
        liveFilePaths.delete(path)
      }
    }
    treeProvider.setLiveConversations(new Set(liveFilePaths.keys()))
  }

  function onJsonlFileChanged(uri: vscode.Uri): void {
    const filePath = uri.fsPath
    // Only track files known to our index
    if (!historyService?.getFilePaths().includes(filePath)) return

    const existing = pendingDebounce.get(filePath)
    if (existing !== undefined) clearTimeout(existing)

    const timer = setTimeout(() => {
      pendingDebounce.delete(filePath)
      liveFilePaths.set(filePath, Date.now())
      updateLiveConversations()
    }, DEBOUNCE_MS)
    pendingDebounce.set(filePath, timer)
  }

  const jsonlWatcher = vscode.workspace.createFileSystemWatcher('**/*.jsonl')
  context.subscriptions.push(jsonlWatcher)
  context.subscriptions.push(jsonlWatcher.onDidChange(onJsonlFileChanged))
  context.subscriptions.push(jsonlWatcher.onDidCreate(onJsonlFileChanged))

  const cleanupTimer = setInterval(updateLiveConversations, CLEANUP_INTERVAL_MS)
  context.subscriptions.push({ dispose: () => clearInterval(cleanupTimer) })
}

export function deactivate(): void {
  historyService = undefined
}
