import { describe, it, expect } from 'vitest'
import { buildExportContent } from './export'
import type { Conversation } from './types'

const MOCK_CONVERSATION: Conversation = {
  id: '/test/path.jsonl',
  sessionId: 'abcdef1234567890',
  sessionName: '',
  filePath: '/test/path.jsonl',
  projectPath: '/home/user/projects/myapp',
  projectName: 'myapp',
  timestamp: '2024-01-15T10:00:00Z',
  messageCount: 2,
  fullText: 'Hello Hi there',
  account: 'default',
  messages: [
    { type: 'user', content: 'Hello', timestamp: '2024-01-15T10:00:00Z' },
    { type: 'assistant', content: 'Hi there', timestamp: '2024-01-15T10:00:01Z' },
  ],
}

describe('buildExportContent', () => {
  it('exports markdown format with correct extension and mime type', () => {
    const result = buildExportContent(MOCK_CONVERSATION, 'markdown')
    expect(result.extension).toBe('md')
    expect(result.mimeType).toBe('text/markdown')
    expect(result.defaultFilename).toMatch(/^conversation-abcdef12\.md$/)
    expect(result.content.length).toBeGreaterThan(0)
  })

  it('exports json format with correct extension and mime type', () => {
    const result = buildExportContent(MOCK_CONVERSATION, 'json')
    expect(result.extension).toBe('json')
    expect(result.mimeType).toBe('application/json')
    expect(result.defaultFilename).toMatch(/^conversation-abcdef12\.json$/)
    // JSON output should be parseable and equal the original
    const parsed = JSON.parse(result.content)
    expect(parsed.sessionId).toBe(MOCK_CONVERSATION.sessionId)
  })

  it('exports text format with correct extension and mime type', () => {
    const result = buildExportContent(MOCK_CONVERSATION, 'text')
    expect(result.extension).toBe('txt')
    expect(result.mimeType).toBe('text/plain')
    expect(result.defaultFilename).toMatch(/^conversation-abcdef12\.txt$/)
    expect(result.content.length).toBeGreaterThan(0)
  })

  it('uses first 8 chars of sessionId in filename', () => {
    const result = buildExportContent(MOCK_CONVERSATION, 'markdown')
    expect(result.defaultFilename).toContain('abcdef12')
  })
})
