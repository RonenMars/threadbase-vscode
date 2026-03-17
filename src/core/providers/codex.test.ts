import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { join } from 'path'
import { tmpdir } from 'os'
import { writeFile, mkdir, rm } from 'fs/promises'
import { CodexProvider } from './codex'

// We use real temp files for these tests (no mocking needed for fs)

const FIXTURE_SINGLE_SESSION = [
  JSON.stringify({ type: 'session_meta', id: 'sess-001', cwd: '/home/user/myapp', model: 'gpt-4o' }),
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'How do I fix the auth flow?' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'You can use JWT tokens.' }] } }),
  JSON.stringify({ type: 'TokenCount', inputTokens: 150, outputTokens: 42 }),
].join('\n')

const FIXTURE_MULTI_SESSION = [
  JSON.stringify({ type: 'session_meta', id: 'sess-A', cwd: '/project/alpha', model: 'gpt-4o' }),
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'First question' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'First answer' }] } }),
  JSON.stringify({ type: 'session_meta', id: 'sess-B', cwd: '/project/beta', model: 'gpt-4o' }),
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'Second question' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'Second answer' }] } }),
].join('\n')

const FIXTURE_MALFORMED = [
  JSON.stringify({ type: 'session_meta', id: 'sess-ok', cwd: '/project', model: 'gpt-4o' }),
  'THIS IS NOT JSON {{{',
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'Survived the malformed line' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'Yes' }] } }),
].join('\n')

describe('CodexProvider', () => {
  let testDir: string

  beforeEach(async () => {
    testDir = join(tmpdir(), `codex-test-${Date.now()}`)
    await mkdir(testDir, { recursive: true })
  })

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  describe('isAvailable()', () => {
    it('returns true when sessions dir exists', async () => {
      const provider = new CodexProvider(testDir)
      expect(await provider.isAvailable()).toBe(true)
    })

    it('returns false when sessions dir does not exist', async () => {
      const provider = new CodexProvider(join(testDir, 'nonexistent'))
      expect(await provider.isAvailable()).toBe(false)
    })
  })

  describe('scanSessions()', () => {
    it('parses a single-session file into one ProviderSession', async () => {
      await writeFile(join(testDir, 'session1.jsonl'), FIXTURE_SINGLE_SESSION)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(1)
      const s = sessions[0]
      expect(s.id).toBe('sess-001')
      expect(s.provider).toBe('codex')
      expect(s.projectPath).toBe('/home/user/myapp')
      expect(s.title).toBe('How do I fix the auth flow?')
      expect(s.messageCount).toBe(2)   // 1 human + 1 assistant
    })

    it('parses a multi-session file into multiple ProviderSessions', async () => {
      await writeFile(join(testDir, 'multi.jsonl'), FIXTURE_MULTI_SESSION)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(2)
      expect(sessions.map(s => s.id)).toContain('sess-A')
      expect(sessions.map(s => s.id)).toContain('sess-B')
    })

    it('skips malformed lines and continues parsing', async () => {
      await writeFile(join(testDir, 'malformed.jsonl'), FIXTURE_MALFORMED)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(1)
      expect(sessions[0].id).toBe('sess-ok')
      expect(sessions[0].title).toBe('Survived the malformed line')
    })
  })

  describe('loadSession()', () => {
    it('populates messages from the JSONL file', async () => {
      await writeFile(join(testDir, 'session1.jsonl'), FIXTURE_SINGLE_SESSION)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()
      const loaded = await provider.loadSession(sessions[0])

      expect(loaded.messages).toHaveLength(2)
      expect(loaded.messages![0].role).toBe('user')
      expect(loaded.messages![0].content).toBe('How do I fix the auth flow?')
      expect(loaded.messages![1].role).toBe('assistant')
      expect(loaded.messages![1].content).toBe('You can use JWT tokens.')
      expect(loaded.messages![1].inputTokens).toBe(150)
      expect(loaded.messages![1].outputTokens).toBe(42)
    })

    it('throws when scanSessions() has not been called', async () => {
      const provider = new CodexProvider(testDir)
      const session = {
        id: 'unknown-id',
        provider: 'codex',
        projectPath: '/x',
        title: 'Test',
        messageCount: 0,
        lastModified: new Date(),
      }
      await expect(provider.loadSession(session)).rejects.toThrow()
    })
  })

  describe('resumeCommand()', () => {
    it('returns "codex resume <id>"', () => {
      const provider = new CodexProvider(testDir)
      const session = {
        id: 'sess-001',
        provider: 'codex',
        projectPath: '/x',
        title: 'Test',
        messageCount: 1,
        lastModified: new Date(),
      }
      expect(provider.resumeCommand(session)).toBe('codex resume sess-001')
    })
  })
})
