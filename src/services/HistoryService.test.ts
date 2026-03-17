import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock vscode before all imports
vi.mock('vscode', () => ({
  EventEmitter: class {
    private _handler: (() => void) | null = null
    event(handler: () => void) {
      this._handler = handler
      return { dispose: () => {} }
    }
    fire() {
      this._handler?.()
    }
    dispose() {}
  },
  workspace: {
    getConfiguration: vi.fn().mockReturnValue({
      get: vi.fn().mockReturnValue(['claude']),
    }),
  },
  ExtensionContext: class {},
  OutputChannel: class {},
  Uri: { file: (p: string) => ({ fsPath: p }) },
}))

// Mock the providers
vi.mock('../core/providers/claude', () => ({
  ClaudeProvider: vi.fn().mockImplementation(function (this: any) {
    this.id = 'claude'
    this.displayName = 'Claude Code'
    this.scanSessions = vi.fn().mockResolvedValue([])
    this.loadSession = vi.fn()
    this.isAvailable = vi.fn().mockResolvedValue(true)
    this.resumeCommand = vi.fn().mockReturnValue('claude --resume abc')
  }),
}))

vi.mock('../core/providers/codex', () => ({
  CodexProvider: vi.fn().mockImplementation(function (this: any) {
    this.id = 'codex'
    this.displayName = 'Codex CLI'
    this.scanSessions = vi.fn().mockResolvedValue([
      {
        id: 'cx-1',
        provider: 'codex',
        projectPath: '/project',
        title: 'Codex session',
        messageCount: 3,
        lastModified: new Date('2024-01-20'),
      },
    ])
    this.loadSession = vi.fn()
    this.isAvailable = vi.fn().mockResolvedValue(true)
    this.resumeCommand = vi.fn().mockReturnValue('codex resume cx-1')
  }),
}))

vi.mock('../core/profiles', () => ({
  ensureProfilesExist: vi.fn().mockResolvedValue({ profiles: [] }),
  loadProfilesConfig: vi.fn().mockResolvedValue({ profiles: [] }),
}))

vi.mock('../core/scanner', () => ({
  ConversationScanner: vi.fn().mockImplementation(() => ({
    scanAllMeta: vi.fn().mockResolvedValue([]),
    getConversation: vi.fn().mockResolvedValue(null),
  })),
}))

vi.mock('../core/indexer', () => ({
  SearchIndexer: vi.fn().mockImplementation(() => ({
    addDocument: vi.fn(),
    getDocumentCount: vi.fn().mockReturnValue(0),
    search: vi.fn().mockReturnValue([]),
  })),
}))

import { HistoryService } from './HistoryService'

describe('HistoryService', () => {
  let service: HistoryService

  beforeEach(() => {
    const mockContext = {
      globalStorageUri: { fsPath: '/tmp/storage' },
      globalState: {
        get: vi.fn().mockReturnValue(false),
        update: vi.fn(),
      },
    } as any
    const mockOutput = { appendLine: vi.fn() } as any
    service = new HistoryService(mockContext, mockOutput)
  })

  describe('getProviderSessions()', () => {
    it('returns only Codex sessions when filtered by codex providerIds', async () => {
      const sessions = await service.getProviderSessions({ providerIds: ['codex'] })
      expect(sessions).toHaveLength(1)
      expect(sessions[0].provider).toBe('codex')
      expect(sessions[0].id).toBe('cx-1')
    })

    it('returns all provider sessions when called without filter', async () => {
      const sessions = await service.getProviderSessions()
      // Claude returns 0 sessions (mock), Codex returns 1
      expect(sessions).toHaveLength(1)
    })
  })

  describe('getResumeCommand()', () => {
    it('returns the resume command from the matching provider', () => {
      const session = {
        id: 'cx-1',
        provider: 'codex',
        projectPath: '/project',
        title: 'Test',
        messageCount: 1,
        lastModified: new Date(),
      }
      const cmd = service.getResumeCommand(session)
      expect(cmd).toBe('codex resume cx-1')
    })

    it('returns null for unregistered provider', () => {
      const session = {
        id: 'x',
        provider: 'unknown',
        projectPath: '/x',
        title: 'X',
        messageCount: 0,
        lastModified: new Date(),
      }
      expect(service.getResumeCommand(session)).toBeNull()
    })
  })
})
