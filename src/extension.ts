import * as vscode from 'vscode'
import { basename } from 'path'
import { HistoryService } from './services/HistoryService'
import { ConversationTreeProvider, ConversationItem, PathSegmentItem } from './providers/ConversationTreeProvider'
import { ConversationPanel } from './webview/ConversationPanel'
import { ConversationListPanel } from './webview/ConversationListPanel'
import type { SessionInfo } from './webview/listProtocol'
import type { DateRangeOption } from './core/types'
import type { ProviderSession } from '@threadbase/core'

let historyService: HistoryService | undefined

// globalState keys
const KEY_PROJECT_FILTER = 'claudeHistory.projectFilter'
const KEY_DATE_RANGE = 'claudeHistory.dateRange'
const KEY_SEARCH_QUERY = 'claudeHistory.searchQuery'

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const outputChannel = vscode.window.createOutputChannel('Claude History')
  context.subscriptions.push(outputChannel)

  historyService = new HistoryService(context, outputChannel)
  const treeProvider = new ConversationTreeProvider(historyService, context.extensionUri)

  // Restore persisted preferences before first render
  const savedProject = context.globalState.get<string | undefined>(KEY_PROJECT_FILTER, undefined)
  const savedDateRange = context.globalState.get<DateRangeOption>(KEY_DATE_RANGE, 'all')
  const savedSearch = context.globalState.get<string>(KEY_SEARCH_QUERY, '')

  treeProvider.setProjectFilter(savedProject)
  treeProvider.setDateRange(savedDateRange)
  if (savedSearch) {
    treeProvider.setSearchQuery(savedSearch)
    vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', true)
  }
  if (savedProject) {
    vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', true)
  }
  if (savedDateRange !== 'all') {
    vscode.commands.executeCommand('setContext', 'claudeHistoryDateFilterActive', true)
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

  // Initialize index in background — tree refreshes after scan completes
  vscode.commands.executeCommand('setContext', 'claudeHistoryLoading', true)
  treeProvider.setLoading(true)
  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Window,
      title: 'Claude History: Scanning conversations...',
      cancellable: false,
    },
    async () => {
      await historyService!.initialize((count) => {
        treeProvider.setLoadingCount(count)
      })
      treeProvider.setLoading(false)
      treeProvider.refresh()
      updateTreeDescription()
      vscode.commands.executeCommand('setContext', 'claudeHistoryLoading', false)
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
      vscode.commands.executeCommand('setContext', 'claudeHistoryDateFilterActive', picked.value !== 'all')
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.clearDateFilter', async () => {
      treeProvider.setDateRange('all')
      treeProvider.refresh()
      updateTreeDescription()
      await context.globalState.update(KEY_DATE_RANGE, 'all')
      vscode.commands.executeCommand('setContext', 'claudeHistoryDateFilterActive', false)
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.clearAllFilters', async () => {
      activeSearchQuery = ''
      treeProvider.setSearchQuery('')
      treeProvider.setProjectFilter(undefined)
      treeProvider.setDateRange('all')
      treeProvider.refresh()
      updateTreeDescription()
      await Promise.all([
        context.globalState.update(KEY_SEARCH_QUERY, ''),
        context.globalState.update(KEY_PROJECT_FILTER, undefined),
        context.globalState.update(KEY_DATE_RANGE, 'all'),
      ])
      vscode.commands.executeCommand('setContext', 'claudeHistorySearchActive', false)
      vscode.commands.executeCommand('setContext', 'claudeHistoryProjectFilterActive', false)
      vscode.commands.executeCommand('setContext', 'claudeHistoryDateFilterActive', false)
      for (const panel of ConversationPanel.panels.values()) {
        panel.sendHighlightQuery('')
      }
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.showInfo', () => {
      const panel = vscode.window.createWebviewPanel(
        'claudeHistoryInfo',
        'Threadbase — About',
        vscode.ViewColumn.One,
        { enableScripts: false, retainContextWhenHidden: false }
      )
      panel.webview.html = getInfoHtml()
    })
  )

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHistory.openConversation', async (arg: ConversationItem | string) => {
      if (!historyService || treeProvider.isLoading) return
      const id = arg instanceof ConversationItem ? arg.meta.id : arg
      const conversation = await historyService.getConversation(id)
      if (!conversation) {
        vscode.window.showErrorMessage('Conversation not found')
        return
      }
      await ConversationPanel.openConversation(context, conversation, historyService ?? undefined)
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

function getInfoHtml(): string {
  // Helper: wrap SVG path string(s) in an inline svg element
  const s = (paths: string, color = 'currentColor') =>
    `<svg width="14" height="14" viewBox="0 0 16 16" fill="${color}" style="flex-shrink:0;vertical-align:middle">${paths}</svg>`

  // Paths from app components (exact copies)
  const pChat = `<path d="M14 1H2C1.45 1 1 1.45 1 2v8c0 .55.45 1 1 1h2v3l3-3h7c.55 0 1-.45 1-1V2c0-.55-.45-1-1-1z"/>`
  const pRobot = `<path d="M6 2a1 1 0 0 1 1-1h2a1 1 0 0 1 0 2H8.5v1H10a4 4 0 0 1 4 4v1a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-1a2 2 0 0 1 2-2V8a4 4 0 0 1 4-4h1.5V3H7a1 1 0 0 1-1-1zm1.5 4.5A2.5 2.5 0 0 0 5 9v1h6V9a2.5 2.5 0 0 0-2.5-2.5h-1zM6 10.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1zm4 0a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1z"/>`
  const pTeam = `<path d="M7 14s-1 0-1-1 1-4 5-4 5 3 5 4-1 1-1 1H7zm4-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-5.784 6A2.238 2.238 0 0 1 5 13c0-1.355.68-2.75 1.936-3.72A6.325 6.325 0 0 0 5 9c-4 0-5 3-5 4s1 1 1 1h4.216zM4.5 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/>`

  // Additional paths approximating codicons for WebView display
  const pHistory = `<path fill-rule="evenodd" d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8zm7.5-4.5a.5.5 0 0 1 .5.5v3.793l2.146 2.147a.5.5 0 0 1-.708.707L7.146 8.354A.5.5 0 0 1 7 8V4.5a.5.5 0 0 1 .5-.5z"/>`
  const pTerminal = `<path d="M1.5 2A1.5 1.5 0 0 0 0 3.5v9A1.5 1.5 0 0 0 1.5 14h13A1.5 1.5 0 0 0 16 12.5v-9A1.5 1.5 0 0 0 14.5 2h-13zm3.354 3.146a.5.5 0 0 0-.708.708L6.793 7.5l-1.94 1.94a.5.5 0 0 0 .708.707l2.5-2.5a.5.5 0 0 0 0-.708l-2.5-2.5zM9 9.5a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 0 1h-3A.5.5 0 0 1 9 9.5z"/>`
  const pFolder = `<path d="M1 3.5C1 2.67 1.67 2 2.5 2H6l1.5 2H13.5C14.33 4 15 4.67 15 5.5v7c0 .83-.67 1.5-1.5 1.5h-11C1.67 14 1 13.33 1 12.5V3.5z"/>`
  const pAccount = `<path d="M8 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-5.5 8a.5.5 0 0 1-.5-.5C2 11.9 4.7 10 8 10s6 1.9 6 4.5a.5.5 0 0 1-.5.5h-11z"/>`
  const pDiscussion = `<path d="M1 2.5C1 1.67 1.67 1 2.5 1H10C10.83 1 11.5 1.67 11.5 2.5V8C11.5 8.83 10.83 9.5 10 9.5H7.5L5 12V9.5H2.5C1.67 9.5 1 8.83 1 8V2.5z"/><path opacity="0.55" d="M12.5 4H13C13.83 4 14.5 4.67 14.5 5.5V11C14.5 11.83 13.83 12.5 13 12.5H11.5V14L9.5 12.5H9V11H10.5C11.33 11 12 10.33 12 9.5V5.5H12.5V4z"/>`
  const pSearch = `<path fill-rule="evenodd" d="M6.5 1a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM0 6.5a6.5 6.5 0 1 1 11.862 3.68l3.979 3.98-1.414 1.414-3.98-3.98A6.5 6.5 0 0 1 0 6.5z"/>`
  const pInfo = `<path fill-rule="evenodd" d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8zm8-3.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM7 8.5a.5.5 0 0 1 .5-.5H8v-.5a.5.5 0 0 1 1 0V9h.5a.5.5 0 0 1 0 1H9v1.5a.5.5 0 0 1-1 0V10h-.5A.5.5 0 0 1 7 9.5v-1z"/>`

  const teamBadgeSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="hsl(200,70%,65%)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <style>
    body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; padding: 20px 28px 48px; max-width: 720px; }
    h1 { font-size: 16px; font-weight: 700; margin: 0 0 2px; }
    .subtitle { color: var(--vscode-descriptionForeground); margin: 0 0 22px; }
    h2 { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--vscode-descriptionForeground); border-bottom: 1px solid var(--vscode-widget-border); padding-bottom: 5px; margin: 26px 0 10px; }
    ul { margin: 0; padding-left: 18px; }
    ul li { line-height: 1.8; }
    table { width: 100%; border-collapse: collapse; }
    th { font-size: 10px; text-transform: uppercase; letter-spacing: .05em; color: var(--vscode-descriptionForeground); text-align: left; padding: 4px 12px 4px 0; border-bottom: 1px solid var(--vscode-widget-border); }
    td { padding: 6px 12px 6px 0; border-bottom: 1px solid var(--vscode-widget-border); vertical-align: middle; }
    td:first-child { white-space: nowrap; }
    tr:last-child td { border-bottom: none; }
    .row { display: inline-flex; align-items: center; gap: 7px; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .spin { display: inline-flex; animation: spin 1.5s linear infinite; }
  </style>
</head>
<body>
  <h1>Threadbase</h1>
  <p class="subtitle">Claude Code &amp; Codex CLI conversation browser for VS Code</p>

  <h2>Features</h2>
  <ul>
    <li>Browse Claude Code and Codex CLI conversation history organised by project path</li>
    <li>Full-text search with result highlighting across all conversation messages</li>
    <li>Filter conversations by project folder or date range</li>
    <li>Inline tool result rendering — diffs, bash output, file reads, glob/grep results</li>
    <li>Export conversations as Markdown, JSON, or plain text</li>
    <li>Resume and continue sessions directly from the conversation view</li>
    <li>Live session tracking — active terminals appear in the list panel</li>
    <li>Subagent conversation grouping (collapsible tree nodes)</li>
    <li>Multi-agent / teammate session display with per-team color badges</li>
  </ul>

  <h2>Sidebar Tree Icons</h2>
  <table>
    <thead><tr><th>Icon</th><th>Color</th><th>Meaning</th></tr></thead>
    <tbody>
      <tr>
        <td><span class="row">${s(pHistory)} history</span></td>
        <td>default</td>
        <td>Claude Code group header</td>
      </tr>
      <tr>
        <td><span class="row">${s(pTerminal)} terminal</span></td>
        <td>default</td>
        <td>Codex CLI group header</td>
      </tr>
      <tr>
        <td><span class="row"><span class="spin">${s(pHistory, 'var(--vscode-terminal-ansiGreen)')}</span> sync</span></td>
        <td style="color: var(--vscode-terminal-ansiGreen);">green</td>
        <td>Active / live project folder (session running)</td>
      </tr>
      <tr>
        <td><span class="row">${s(pChat, 'var(--vscode-terminal-ansiGreen)')} chat bubble</span></td>
        <td style="color: var(--vscode-terminal-ansiGreen);">green</td>
        <td>Static leaf folder — project with conversations</td>
      </tr>
      <tr>
        <td><span class="row">${s(pFolder)} folder</span></td>
        <td>default</td>
        <td>Path segment / non-leaf folder</td>
      </tr>
      <tr>
        <td><span class="row">${s(pRobot, 'var(--vscode-terminal-ansiYellow)')} robot</span></td>
        <td style="color: var(--vscode-terminal-ansiYellow);">yellow</td>
        <td>Subagent conversation</td>
      </tr>
      <tr>
        <td><span class="row">${s(pTeam, 'var(--vscode-terminal-ansiCyan)')} organization</span></td>
        <td style="color: var(--vscode-terminal-ansiCyan);">cyan</td>
        <td>Teammate conversation</td>
      </tr>
      <tr>
        <td><span class="row">${s(pChat)} comment</span></td>
        <td>default</td>
        <td>Conversation — last reply from assistant</td>
      </tr>
      <tr>
        <td><span class="row">${s(pAccount)} account</span></td>
        <td>default</td>
        <td>Conversation — last reply from user</td>
      </tr>
      <tr>
        <td><span class="row">${s(pDiscussion)} comment-discussion</span></td>
        <td>default</td>
        <td>Codex session (normal)</td>
      </tr>
      <tr>
        <td><span class="row"><span class="spin">${s(pHistory)}</span> loading</span></td>
        <td>default</td>
        <td>Loading placeholder</td>
      </tr>
      <tr>
        <td><span class="row">${s(pSearch)} search &nbsp;/&nbsp; ${s(pInfo)} info</span></td>
        <td>default</td>
        <td>No results placeholder</td>
      </tr>
    </tbody>
  </table>

  <h2>Chat View Icons</h2>
  <table>
    <thead><tr><th>Icon / Symbol</th><th>Color</th><th>Meaning</th></tr></thead>
    <tbody>
      <tr>
        <td><span style="color: var(--vscode-terminal-ansiBlue); font-weight: 700;">&#9654; USER</span></td>
        <td style="color: var(--vscode-terminal-ansiBlue);">blue</td>
        <td>User message role label</td>
      </tr>
      <tr>
        <td><span style="color: var(--vscode-terminal-ansiGreen); font-weight: 700;">&#9670; ASSISTANT</span></td>
        <td style="color: var(--vscode-terminal-ansiGreen);">green</td>
        <td>Assistant message role label</td>
      </tr>
      <tr>
        <td><span class="row">${teamBadgeSvg} team badge</span></td>
        <td>hue-based per team name</td>
        <td>Team badge — color derived from team name hash</td>
      </tr>
      <tr>
        <td><span style="color: var(--vscode-descriptionForeground); opacity: 0.6;">&#9656; / &#9662;</span></td>
        <td>muted</td>
        <td>Thinking block expand / collapse toggle</td>
      </tr>
      <tr>
        <td><span class="row">${s(pChat)} Resume chat</span></td>
        <td>button foreground</td>
        <td>"Resume chat" action button</td>
      </tr>
    </tbody>
  </table>

  <h2>List Panel Icons</h2>
  <table>
    <thead><tr><th>Icon / Symbol</th><th>Color</th><th>Meaning</th></tr></thead>
    <tbody>
      <tr>
        <td><span style="color: var(--vscode-terminal-ansiGreen); font-size: 18px; line-height: 1;">&#9679;</span></td>
        <td style="color: var(--vscode-terminal-ansiGreen);">green</td>
        <td>Active session indicator (SessionCard)</td>
      </tr>
      <tr>
        <td><span class="row">${s(pRobot, 'var(--vscode-terminal-ansiYellow)')} robot</span></td>
        <td style="color: var(--vscode-terminal-ansiYellow);">yellow</td>
        <td>Subagent conversation card</td>
      </tr>
      <tr>
        <td><span class="row">${s(pTeam, 'var(--vscode-terminal-ansiCyan)')} team</span></td>
        <td style="color: var(--vscode-terminal-ansiCyan);">cyan</td>
        <td>Teammate conversation card</td>
      </tr>
    </tbody>
  </table>
</body>
</html>`
}
