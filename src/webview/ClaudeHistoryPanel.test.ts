// src/webview/ClaudeHistoryPanel.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// vi.hoisted ensures these variables are available inside the hoisted vi.mock() factory.
// Without this, `vi.mock` would be hoisted above variable declarations and reference undefined.
const { postMessageSpy, onReceiveMessageMock, configGetMock, clipboardWriteSpy, globalStateGetMock, globalStateUpdateMock } =
  vi.hoisted(() => {
    let _msgHandler: ((msg: any) => Promise<void>) | undefined

    const onReceiveMessageMock = vi.fn().mockImplementation((handler: any) => {
      _msgHandler = handler
      return { dispose: vi.fn() }
    })
    // Expose the captured handler for tests to invoke directly
    ;(onReceiveMessageMock as any).invoke = (msg: any) => _msgHandler?.(msg)

    return {
      postMessageSpy: vi.fn(),
      onReceiveMessageMock,
      configGetMock: vi.fn().mockReturnValue('sameTab'),
      clipboardWriteSpy: vi.fn(),
      globalStateGetMock: vi.fn().mockReturnValue({}),
      globalStateUpdateMock: vi.fn(),
    }
  })

vi.mock('vscode', () => ({
  window: {
    createWebviewPanel: vi.fn().mockReturnValue({
      webview: {
        postMessage: postMessageSpy,
        html: '',
        onDidReceiveMessage: onReceiveMessageMock,
        asWebviewUri: vi.fn().mockReturnValue({ toString: () => 'mock://uri' }),
        cspSource: 'vscode-webview:',
      },
      onDidDispose: vi.fn().mockReturnValue({ dispose: vi.fn() }),
      reveal: vi.fn(),
      dispose: vi.fn(),
      title: '',
    }),
    showInformationMessage: vi.fn(),
    showErrorMessage: vi.fn(),
    createTerminal: vi.fn().mockReturnValue({ sendText: vi.fn(), show: vi.fn() }),
    showSaveDialog: vi.fn(),
    showOpenDialog: vi.fn(),
  },
  workspace: {
    getConfiguration: vi.fn().mockReturnValue({
      get: configGetMock,
    }),
  },
  env: {
    clipboard: { writeText: clipboardWriteSpy },
    openExternal: vi.fn(),
  },
  ViewColumn: { One: 1 },
  Uri: {
    joinPath: vi.fn().mockReturnValue({ toString: () => 'mock://uri' }),
    file: vi.fn().mockReturnValue({ fsPath: '/mock/path' }),
    parse: vi.fn().mockReturnValue({ toString: () => 'mock://uri' }),
  },
}))

vi.mock('fs', () => ({ existsSync: vi.fn().mockReturnValue(true) }))
vi.mock('fs/promises', () => ({ writeFile: vi.fn() }))

// Import after mocks are registered
import { ClaudeHistoryPanel } from './ClaudeHistoryPanel'
import type { Conversation, ConversationMeta } from '../core/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: '/projects/app/conv1.jsonl',
    filePath: '/projects/app/conv1.jsonl',
    projectPath: '/projects/app',
    projectName: 'app',
    sessionId: 'session-001',
    sessionName: 'Test conversation',
    messages: [
      { type: 'user', content: 'Hello', timestamp: '2026-03-19T10:00:00Z', uuid: 'msg-1' },
      { type: 'assistant', content: 'Hi!', timestamp: '2026-03-19T10:01:00Z', uuid: 'msg-2' },
    ],
    fullText: 'Hello\nHi!',
    timestamp: '2026-03-19T10:00:00Z',
    messageCount: 2,
    account: 'default',
    ...overrides,
  }
}

function makeService(conversations: Conversation[] = []) {
  return {
    getAllMeta: vi.fn().mockResolvedValue(
      conversations.map(c => ({ ...c, preview: '', contentSnippet: '', lastMessageSender: 'user' as const }))
    ),
    getConversation: vi.fn().mockImplementation((id: string) =>
      Promise.resolve(conversations.find(c => c.id === id) ?? null)
    ),
    getFilePaths: vi.fn().mockReturnValue([]),
  }
}

function makeContext() {
  return {
    extensionUri: { fsPath: '/mock/extension' },
    globalState: {
      get: globalStateGetMock,
      update: globalStateUpdateMock,
    },
  } as any
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ClaudeHistoryPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset static state between tests
    ClaudeHistoryPanel.instance = undefined
    ClaudeHistoryPanel.panels.clear()
    // Default: sameTab mode
    configGetMock.mockReturnValue('sameTab')
    globalStateGetMock.mockReturnValue({})
  })

  afterEach(() => {
    ClaudeHistoryPanel.instance = undefined
    ClaudeHistoryPanel.panels.clear()
  })

  // ── Navigation history ───────────────────────────────────────────────────

  describe('navigation history (goBack)', () => {
    it('openSubagent pushes current conversation to conversationNavHistory', async () => {
      const parent = makeConversation({ id: '/app/parent.jsonl', sessionId: 'parent' })
      const child = makeConversation({ id: '/app/subagents/child.jsonl', filePath: '/app/subagents/child.jsonl', sessionId: 'child' })
      const service = makeService([parent, child])
      service.getFilePaths = vi.fn().mockReturnValue([child.filePath])

      await ClaudeHistoryPanel.openConversation(makeContext(), parent, service as any)
      const invoke = (onReceiveMessageMock as any).invoke

      // Open the subagent — pushes parent to conversationNavHistory
      await invoke({ type: 'openSubagent', agentId: 'child' })

      // The posted message should include navigationState canGoBack: true
      const navStateMsg = postMessageSpy.mock.calls.find(
        ([m]) => m.type === 'navigationState' && m.canGoBack === true
      )
      expect(navStateMsg).toBeTruthy()
    })

    it('goBack pops conversationNavHistory and navigates back', async () => {
      const parent = makeConversation({ id: '/app/parent.jsonl', sessionId: 'parent' })
      const child = makeConversation({ id: '/app/subagents/child.jsonl', filePath: '/app/subagents/child.jsonl', sessionId: 'child' })
      const service = makeService([parent, child])
      service.getFilePaths = vi.fn().mockReturnValue([child.filePath])

      await ClaudeHistoryPanel.openConversation(makeContext(), parent, service as any)
      const invoke = (onReceiveMessageMock as any).invoke

      // Push parent to history by opening subagent
      await invoke({ type: 'openSubagent', agentId: 'child' })
      postMessageSpy.mockClear()

      // Now go back — should navigate back to parent
      await invoke({ type: 'goBack' })

      const navMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToConversation')
      expect(navMsg).toBeTruthy()
      expect(navMsg[0].conversation.sessionId).toBe('parent')
    })

    it('canGoBackToList is true when currentFolderPath is set', async () => {
      const conv = makeConversation()
      const service = makeService([conv])
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke
      postMessageSpy.mockClear()

      // Open a conversation from the folder — canGoBackToList should be true
      await invoke({ type: 'openConversation', id: conv.id })

      const navMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToConversation')
      expect(navMsg).toBeTruthy()
      expect(navMsg[0].canGoBackToList).toBe(true)
    })

    it('canGoBackToList is false when conversation opened directly (no folder)', async () => {
      const conv = makeConversation()
      const service = makeService([conv])

      await ClaudeHistoryPanel.openConversation(makeContext(), conv, service as any)

      const navMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToConversation')
      expect(navMsg).toBeTruthy()
      expect(navMsg[0].canGoBackToList).toBe(false)
    })
  })

  // ── Message handling ─────────────────────────────────────────────────────

  describe('handleMessage: goBackToList', () => {
    it('navigates back to folder list', async () => {
      const conv = makeConversation()
      const service = makeService([conv])
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke
      await invoke({ type: 'openConversation', id: conv.id })
      postMessageSpy.mockClear()

      await invoke({ type: 'goBackToList' })

      const listMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToList')
      expect(listMsg).toBeTruthy()
      expect(listMsg[0].folderPath).toBe('/projects/app')
    })
  })

  describe('handleMessage: setPreferences', () => {
    it('persists preferences to globalState', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke

      await invoke({ type: 'setPreferences', sortBy: 'oldest', dateRange: 'week', lockFilters: true })

      expect(globalStateUpdateMock).toHaveBeenCalledWith('listPreferences', {
        sortBy: 'oldest',
        dateRange: 'week',
        lockFilters: true,
      })
    })
  })

  describe('handleMessage: copyMessage', () => {
    it('writes to clipboard', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke

      await invoke({ type: 'copyMessage', content: 'Hello world' })

      expect(clipboardWriteSpy).toHaveBeenCalledWith('Hello world')
    })
  })

  describe('handleMessage: continueChat', () => {
    it('creates a terminal when project path exists', async () => {
      const vscode = await import('vscode')
      const conv = makeConversation({ projectPath: '/projects/app', sessionId: 'session-001' })
      const service = makeService([conv])

      await ClaudeHistoryPanel.openConversation(makeContext(), conv, service as any)
      const invoke = (onReceiveMessageMock as any).invoke

      // currentConversation is set by openConversation, so continueChat can proceed
      await invoke({ type: 'continueChat', projectPath: '/projects/app', sessionId: 'session-001' })

      expect(vscode.window.createTerminal).toHaveBeenCalled()
    })
  })

  // ── Static broadcast helpers ─────────────────────────────────────────────

  describe('getAllInstances (sameTab mode)', () => {
    it('returns the single instance', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())

      const instances = (ClaudeHistoryPanel as any).getAllInstances()
      expect(instances).toHaveLength(1)
      expect(instances[0]).toBe(ClaudeHistoryPanel.instance)
    })
  })

  describe('getAllInstances (newTab mode)', () => {
    it('returns all panels from the Map', async () => {
      configGetMock.mockReturnValue('newTab')
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/other', service as any, vi.fn(), vi.fn())

      const instances = (ClaudeHistoryPanel as any).getAllInstances()
      expect(instances).toHaveLength(2)
    })
  })

  describe('sendHighlightQueryToAll', () => {
    it('broadcasts highlightQuery to all instances', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())

      ClaudeHistoryPanel.sendHighlightQueryToAll('my query')

      const highlightMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'highlightQuery')
      expect(highlightMsg).toBeTruthy()
      expect(highlightMsg[0].query).toBe('my query')
    })
  })

  describe('notifySessionOpened', () => {
    it('posts sessionOpened only to panels matching the folderPath', async () => {
      configGetMock.mockReturnValue('newTab')
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      postMessageSpy.mockClear()

      const session = { terminalId: 42, name: 'Test', folderPath: '/projects/app', startedAt: '' }
      ClaudeHistoryPanel.notifySessionOpened('/projects/app', session)

      const opened = postMessageSpy.mock.calls.find(([m]) => m.type === 'sessionOpened')
      expect(opened).toBeTruthy()
      expect(opened[0].session.terminalId).toBe(42)
    })
  })
})
