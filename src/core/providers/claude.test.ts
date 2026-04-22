import { describe, it, expect, vi, beforeEach } from 'vitest'
import { homedir } from 'os'
import { join } from 'path'

// Mock fs/promises for isAvailable()
vi.mock('fs/promises', () => ({
  access: vi.fn(),
  stat: vi.fn(),
  readdir: vi.fn(),
}))

// Mock ConversationScanner — we only care about the interface, not internals
vi.mock('../scanner', () => ({
  ConversationScanner: vi.fn(function () {
    return {
      scanAllMeta: vi.fn().mockResolvedValue([]),
      getConversation: vi.fn().mockResolvedValue(null),
    }
  }),
}))

import { access } from 'fs/promises'
import { ClaudeProvider } from './claude'
import type { ConversationMeta } from '../types'

const MOCK_META: ConversationMeta = {
  id: '/home/user/.claude/projects/-home-user-myapp/abc123.jsonl',
  filePath: '/home/user/.claude/projects/-home-user-myapp/abc123.jsonl',
  projectPath: '/home/user/myapp',
  projectName: 'myapp',
  sessionId: 'abc123',
  sessionName: 'fix-auth',
  timestamp: '2024-01-15T10:00:00Z',
  messageCount: 7,
  preview: 'How do I fix the auth flow?',
  contentSnippet: 'How do I fix the auth flow? Use JWT...',
  lastMessageSender: 'assistant',
  firstMessage: null,
  lastMessage: null,
  account: 'default',
}

describe('ClaudeProvider', () => {
  describe('identity', () => {
    it('has id "claude" and displayName "Claude Code"', () => {
      const provider = new ClaudeProvider([])
      expect(provider.id).toBe('claude')
      expect(provider.displayName).toBe('Claude Code')
    })
  })

  describe('isAvailable()', () => {
    it('returns true when ~/.claude/ exists', async () => {
      vi.mocked(access).mockResolvedValueOnce(undefined)
      const provider = new ClaudeProvider([])
      expect(await provider.isAvailable()).toBe(true)
    })

    it('returns false when ~/.claude/ does not exist', async () => {
      vi.mocked(access).mockRejectedValueOnce(new Error('ENOENT'))
      const provider = new ClaudeProvider([])
      expect(await provider.isAvailable()).toBe(false)
    })
  })

  describe('scanSessions()', () => {
    it('maps ConversationMeta fields to ProviderSession correctly', async () => {
      const { ConversationScanner } = await import('../scanner')
      vi.mocked(ConversationScanner).mockImplementationOnce(function () {
        return {
          scanAllMeta: vi.fn().mockResolvedValue([MOCK_META]),
          getConversation: vi.fn(),
        } as any
      })

      const provider = new ClaudeProvider([])
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(1)
      const s = sessions[0]
      expect(s.id).toBe(MOCK_META.id)
      expect(s.provider).toBe('claude')
      expect(s.projectPath).toBe(MOCK_META.projectPath)
      expect(s.title).toBe(MOCK_META.preview)
      expect(s.messageCount).toBe(MOCK_META.messageCount)
      expect(s.lastModified).toEqual(new Date(MOCK_META.timestamp))
      expect(s.model).toBeUndefined()
      expect(s.gitBranch).toBeUndefined()
    })
  })

  describe('resumeCommand()', () => {
    it('extracts session UUID from file path basename', () => {
      const provider = new ClaudeProvider([])
      const session = {
        id: '/home/user/.claude/projects/foo/abc123.jsonl',
        provider: 'claude',
        projectPath: '/home/user/foo',
        title: 'Test',
        messageCount: 1,
        lastModified: new Date(),
      }
      expect(provider.resumeCommand(session)).toBe('claude --resume abc123')
    })
  })
})
