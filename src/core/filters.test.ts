import { describe, it, expect } from 'vitest'
import { applyFilters, applySorting } from './filters'
import type { ConversationMeta } from './types'

const makeMeta = (overrides: Partial<ConversationMeta>): ConversationMeta => ({
  id: 'id',
  filePath: '/path.jsonl',
  projectPath: '/home/user/project-a',
  projectName: 'project-a',
  sessionId: 'abc',
  sessionName: 'session',
  timestamp: '2024-01-15T10:00:00Z',
  messageCount: 3,
  preview: 'preview',
  contentSnippet: 'snippet',
  lastMessageSender: 'assistant',
  account: 'default',
  ...overrides,
})

const ITEMS: ConversationMeta[] = [
  makeMeta({ id: 'a', projectPath: '/proj/a', projectName: 'proj/a', timestamp: '2024-01-10T00:00:00Z', messageCount: 5, account: 'default' }),
  makeMeta({ id: 'b', projectPath: '/proj/b', projectName: 'proj/b', timestamp: '2024-01-15T00:00:00Z', messageCount: 2, account: 'work' }),
  makeMeta({ id: 'c', projectPath: '/proj/a', projectName: 'proj/a', timestamp: '2024-01-20T00:00:00Z', messageCount: 8, account: 'default' }),
]

describe('applyFilters', () => {
  it('filters by project path', () => {
    const result = applyFilters(ITEMS, { project: '/proj/a' })
    expect(result.map(r => r.id)).toEqual(expect.arrayContaining(['a', 'c']))
    expect(result.find(r => r.id === 'b')).toBeUndefined()
  })

  it('filters by account', () => {
    const result = applyFilters(ITEMS, { account: 'work' })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('b')
  })
})

describe('applySorting', () => {
  it('sorts by recent (newest first)', () => {
    const result = applySorting(ITEMS, 'recent')
    expect(result[0].id).toBe('c')
    expect(result[2].id).toBe('a')
  })

  it('sorts by oldest (oldest first)', () => {
    const result = applySorting(ITEMS, 'oldest')
    expect(result[0].id).toBe('a')
  })

  it('sorts by most-messages', () => {
    const result = applySorting(ITEMS, 'most-messages')
    expect(result[0].id).toBe('c') // 8 messages
  })
})
