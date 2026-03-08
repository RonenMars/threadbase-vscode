import { describe, it, expect } from 'vitest'
import { formatAsMarkdown, formatAsText } from './formatters'
import type { Conversation } from './types'

const MOCK_CONVERSATION: Conversation = {
  id: 'test-id',
  filePath: '/test/path.jsonl',
  projectPath: '/home/user/myapp',
  projectName: 'myapp',
  sessionId: 'abc123',
  sessionName: 'fix-bug',
  messages: [
    { type: 'user', content: 'How do I fix this?', timestamp: '2024-01-15T10:00:00Z' },
    { type: 'assistant', content: 'You can try this approach.', timestamp: '2024-01-15T10:01:00Z' },
  ],
  fullText: 'How do I fix this? You can try this approach.',
  timestamp: '2024-01-15T10:01:00Z',
  messageCount: 2,
  account: 'default',
}

describe('formatAsMarkdown', () => {
  it('includes project name in output', () => {
    const result = formatAsMarkdown(MOCK_CONVERSATION)
    expect(result).toContain('myapp')
  })

  it('includes message content', () => {
    const result = formatAsMarkdown(MOCK_CONVERSATION)
    expect(result).toContain('How do I fix this?')
    expect(result).toContain('You can try this approach.')
  })
})

describe('formatAsText', () => {
  it('includes message content', () => {
    const result = formatAsText(MOCK_CONVERSATION)
    expect(result).toContain('How do I fix this?')
    expect(result).toContain('You can try this approach.')
  })
})
