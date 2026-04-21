// playwright/fixtures/mockConversations.ts
import type { ConversationMeta } from '../../src/core/types'

/** Two plain conversations for basic list rendering tests. */
export const mockConversations: ConversationMeta[] = [
  {
    id: '/projects/myapp/.claude/projects/-projects-myapp/conv1.jsonl',
    filePath: '/projects/myapp/.claude/projects/-projects-myapp/conv1.jsonl',
    projectPath: '/projects/myapp',
    projectName: 'myapp',
    sessionId: 'session-aaa111',
    sessionName: 'Fix login redirect bug',
    timestamp: '2026-03-19T10:00:00Z',
    messageCount: 12,
    preview: 'Fix login redirect bug',
    contentSnippet: 'Fix login redirect bug',
    lastMessageSender: 'assistant',
    account: 'default',
  },
  {
    id: '/projects/myapp/.claude/projects/-projects-myapp/conv2.jsonl',
    filePath: '/projects/myapp/.claude/projects/-projects-myapp/conv2.jsonl',
    projectPath: '/projects/myapp',
    projectName: 'myapp',
    sessionId: 'session-bbb222',
    sessionName: 'Add dark mode toggle',
    timestamp: '2026-03-18T14:00:00Z',
    messageCount: 8,
    preview: 'Add dark mode toggle',
    contentSnippet: 'Add dark mode toggle',
    lastMessageSender: 'user',
    account: 'default',
  },
]

/** Parent + child subagent conversation for grouping tests. */
export const mockSubagentConversations: ConversationMeta[] = [
  {
    id: '/projects/myapp/.claude/projects/-projects-myapp/parent.jsonl',
    filePath: '/projects/myapp/.claude/projects/-projects-myapp/parent.jsonl',
    projectPath: '/projects/myapp',
    projectName: 'myapp',
    sessionId: 'parent-001',
    sessionName: 'Build feature X with subagent',
    timestamp: '2026-03-19T09:00:00Z',
    messageCount: 5,
    preview: 'Build feature X with subagent',
    contentSnippet: 'Build feature X with subagent',
    lastMessageSender: 'assistant',
    account: 'default',
  },
  {
    id: '/projects/myapp/.claude/projects/-projects-myapp/subagents/child.jsonl',
    filePath: '/projects/myapp/.claude/projects/-projects-myapp/subagents/child.jsonl',
    projectPath: '/projects/myapp',
    projectName: 'myapp',
    sessionId: 'child-001',
    sessionName: 'Write tests for feature X',
    timestamp: '2026-03-19T09:30:00Z',
    messageCount: 3,
    preview: 'Writing tests for feature X',
    contentSnippet: 'Writing tests for feature X',
    lastMessageSender: 'assistant',
    account: 'default',
    isSubagent: true,
    // parentSessionId is the parent's file path (= parent's id), NOT parent's sessionId
    parentSessionId: '/projects/myapp/.claude/projects/-projects-myapp/parent.jsonl',
  },
]
