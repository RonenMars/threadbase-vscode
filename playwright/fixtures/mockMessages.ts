// playwright/fixtures/mockMessages.ts
import type { Conversation } from '../../src/core/types'

/** Two messages: one user, one assistant. */
export const mockConversation: Conversation = {
  id: '/projects/myapp/.claude/projects/-projects-myapp/conv1.jsonl',
  filePath: '/projects/myapp/.claude/projects/-projects-myapp/conv1.jsonl',
  projectPath: '/projects/myapp',
  projectName: 'myapp',
  sessionId: 'session-aaa111',
  sessionName: 'Fix login redirect bug',
  timestamp: '2026-03-19T10:00:00Z',
  messageCount: 2,
  fullText: 'How do I fix the login bug?\n\nUpdate the redirect URL in auth.ts.',
  account: 'default',
  messages: [
    {
      type: 'user',
      content: 'How do I fix the login redirect bug?',
      timestamp: '2026-03-19T10:00:00Z',
      uuid: 'msg-001',
    },
    {
      type: 'assistant',
      content: 'Update the redirect URL in `auth.ts` line 42.',
      timestamp: '2026-03-19T10:01:00Z',
      uuid: 'msg-002',
      metadata: { model: 'claude-sonnet-4-6', inputTokens: 500, outputTokens: 120 },
    },
  ],
}

/**
 * Conversation with a thinking block (isThinking: true).
 * Used to test ThinkingBlock collapse/expand.
 */
export const mockConversationWithThinking: Conversation = {
  ...mockConversation,
  id: '/projects/myapp/.claude/projects/-projects-myapp/thinking.jsonl',
  sessionName: 'Hard reasoning task',
  messageCount: 3,
  messages: [
    {
      type: 'user',
      content: 'What is the best sorting algorithm?',
      timestamp: '2026-03-19T10:00:00Z',
      uuid: 'think-001',
    },
    {
      type: 'assistant',
      content: 'Thinking through the tradeoffs...',
      timestamp: '2026-03-19T10:00:01Z',
      uuid: 'think-002',
      isThinking: true,
    },
    {
      type: 'assistant',
      content: 'It depends on your data: for small arrays use insertion sort, for large use merge sort.',
      timestamp: '2026-03-19T10:01:00Z',
      uuid: 'think-003',
    },
  ],
}

/**
 * Conversation with 3 regular messages + 2 tool-result messages.
 * Used to assert navigation counter shows "N of 3", not "N of 5".
 */
export const mockConversationWithToolResults: Conversation = {
  ...mockConversation,
  id: '/projects/myapp/.claude/projects/-projects-myapp/tools.jsonl',
  sessionName: 'Using tools',
  messageCount: 5,
  messages: [
    { type: 'user', content: 'Run the tests', timestamp: '2026-03-19T10:00:00Z', uuid: 'tool-001' },
    { type: 'assistant', content: 'Running tests now...', timestamp: '2026-03-19T10:00:01Z', uuid: 'tool-002' },
    { type: 'assistant', content: '', timestamp: '2026-03-19T10:00:02Z', uuid: 'tool-003', isToolResult: true, metadata: { toolResults: [] } },
    { type: 'assistant', content: '', timestamp: '2026-03-19T10:00:03Z', uuid: 'tool-004', isToolResult: true, metadata: { toolResults: [] } },
    { type: 'assistant', content: 'All tests pass!', timestamp: '2026-03-19T10:01:00Z', uuid: 'tool-005' },
  ],
}
