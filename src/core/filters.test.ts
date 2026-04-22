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
  firstMessage: null,
  lastMessage: null,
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

  it('sorts by alphabetical (project name A-Z)', () => {
    const items = [
      makeMeta({ id: 'z', projectName: 'zeta' }),
      makeMeta({ id: 'a', projectName: 'alpha' }),
      makeMeta({ id: 'm', projectName: 'mu' }),
    ]
    const result = applySorting(items, 'alphabetical')
    expect(result.map(r => r.id)).toEqual(['a', 'm', 'z'])
  })

  it('sorts by least-messages', () => {
    const result = applySorting(ITEMS, 'least-messages')
    expect(result[0].id).toBe('b') // 2 messages
    expect(result[2].id).toBe('c') // 8 messages
  })
})

describe('applyFilters — date range', () => {
  it('returns all items when dateRange is "all"', () => {
    const result = applyFilters(ITEMS, { dateRange: 'all' })
    expect(result).toHaveLength(3)
  })

  it('filters by today — returns nothing for old fixtures', () => {
    // ITEMS all have timestamps in Jan 2024; today is 2026+
    const result = applyFilters(ITEMS, { dateRange: 'today' })
    expect(result).toHaveLength(0)
  })

  it('filters by week — returns items from last 7 days', () => {
    const recent = makeMeta({ id: 'recent', timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString() })
    const old = makeMeta({ id: 'old', timestamp: '2024-01-01T00:00:00Z' })
    const result = applyFilters([recent, old], { dateRange: 'week' })
    expect(result.map(r => r.id)).toContain('recent')
    expect(result.map(r => r.id)).not.toContain('old')
  })

  it('filters by month — returns items from last 30 days', () => {
    const recent = makeMeta({ id: 'recent', timestamp: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString() })
    const old = makeMeta({ id: 'old', timestamp: '2024-01-01T00:00:00Z' })
    const result = applyFilters([recent, old], { dateRange: 'month' })
    expect(result.map(r => r.id)).toContain('recent')
    expect(result.map(r => r.id)).not.toContain('old')
  })
})

describe('applyFilters — AND composition', () => {
  it('composes project filter AND date range (both applied)', () => {
    const recentA = makeMeta({
      id: 'recentA',
      projectPath: '/proj/a',
      projectName: 'proj/a',
      timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    })
    const oldA = makeMeta({
      id: 'oldA',
      projectPath: '/proj/a',
      projectName: 'proj/a',
      timestamp: '2024-01-01T00:00:00Z',
    })
    const recentB = makeMeta({
      id: 'recentB',
      projectPath: '/proj/b',
      projectName: 'proj/b',
      timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    })
    const result = applyFilters([recentA, oldA, recentB], { project: '/proj/a', dateRange: 'week' })
    expect(result.map(r => r.id)).toEqual(['recentA'])
  })
})
