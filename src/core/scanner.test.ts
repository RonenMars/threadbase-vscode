import { describe, it, expect } from 'vitest'
import { ConversationScanner } from './scanner'
import { join } from 'path'

const FIXTURES_DIR = join(__dirname, '../test/fixtures')

describe('ConversationScanner', () => {
  it('returns null for unknown conversation id', async () => {
    const scanner = new ConversationScanner([{
      id: 'test',
      label: 'Test',
      emoji: '🧪',
      configDir: FIXTURES_DIR,
      enabled: true
    }])
    const result = await scanner.getConversation('nonexistent-id')
    expect(result).toBeNull()
  })

  it('getProjects returns array', async () => {
    const scanner = new ConversationScanner([{
      id: 'test',
      label: 'Test',
      emoji: '🧪',
      configDir: FIXTURES_DIR,
      enabled: true
    }])
    const projects = scanner.getProjects()
    expect(Array.isArray(projects)).toBe(true)
  })

  it('scanAllMeta returns array without throwing', async () => {
    const scanner = new ConversationScanner([{
      id: 'test',
      label: 'Test',
      emoji: '🧪',
      configDir: FIXTURES_DIR,
      enabled: true
    }])
    const metas = await scanner.scanAllMeta()
    expect(Array.isArray(metas)).toBe(true)
  })
})
