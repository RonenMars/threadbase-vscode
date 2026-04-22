import { describe, it, expect, beforeEach } from 'vitest'
import { SearchIndexer } from './indexer'
import type { ConversationMeta } from './types'

const MOCK_META: ConversationMeta = {
  id: 'test-id',
  filePath: '/test/path.jsonl',
  projectPath: '/home/user/projects/myapp',
  projectName: 'projects/myapp',
  sessionId: 'abc123',
  sessionName: 'fix-auth-bug',
  timestamp: '2024-01-15T10:00:00Z',
  messageCount: 5,
  preview: 'How do I fix the authentication?',
  contentSnippet: 'How do I fix the authentication? You can use JWT tokens...',
  lastMessageSender: 'assistant',
  firstMessage: null,
  lastMessage: null,
  account: 'default',
}

describe('SearchIndexer', () => {
  let indexer: SearchIndexer

  beforeEach(async () => {
    indexer = new SearchIndexer()
    await indexer.buildIndex([MOCK_META])
  })

  it('returns all documents for empty query', () => {
    const results = indexer.search('', 100)
    expect(results).toHaveLength(1)
    expect(results[0].id).toBe('test-id')
  })

  it('finds document by content keyword', () => {
    const results = indexer.search('authentication', 100)
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].id).toBe('test-id')
  })

  it('finds document by session name', () => {
    const results = indexer.search('fix-auth', 100)
    expect(results.length).toBeGreaterThan(0)
  })

  it('returns empty for unknown query', () => {
    const results = indexer.search('zzznomatch999', 100)
    expect(results).toHaveLength(0)
  })

  it('applies project filter', () => {
    const results = indexer.search('', 100, '/home/user/projects/myapp')
    expect(results).toHaveLength(1)

    const noMatch = indexer.search('', 100, '/other/project')
    expect(noMatch).toHaveLength(0)
  })

  it('getDocumentCount returns correct count', () => {
    expect(indexer.getDocumentCount()).toBe(1)
  })
})
