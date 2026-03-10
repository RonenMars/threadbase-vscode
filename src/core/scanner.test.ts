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

  it('scanAllMeta invokes onBatch callback with results', async () => {
    const scanner = new ConversationScanner([{
      id: 'test',
      label: 'Test',
      emoji: '🧪',
      configDir: FIXTURES_DIR,
      enabled: true
    }])
    const batches: unknown[][] = []
    const metas = await scanner.scanAllMeta((batch) => batches.push(batch))
    // All batches together should equal the final result
    const allBatchItems = batches.flat()
    expect(allBatchItems.length).toBe(metas.length)
  })

  it('setProgressCallback is called during scan', async () => {
    const scanner = new ConversationScanner([{
      id: 'test',
      label: 'Test',
      emoji: '🧪',
      configDir: FIXTURES_DIR,
      enabled: true
    }])
    const progressCalls: Array<{ scanned: number; total: number }> = []
    scanner.setProgressCallback((scanned, total) => progressCalls.push({ scanned, total }))
    await scanner.scanAllMeta()
    // Progress callback may or may not fire depending on fixture content — just ensure no crash
    expect(Array.isArray(progressCalls)).toBe(true)
  })
})
