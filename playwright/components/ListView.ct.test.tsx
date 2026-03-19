// playwright/components/ListView.ct.test.tsx
import { test, expect } from '@playwright/experimental-ct-react'
import type { SessionInfo } from '../../src/webview/unifiedProtocol'
import { mockConversations, mockSubagentConversations } from '../fixtures/mockConversations'
import {
  ListViewEmpty,
  ListViewWithConversations,
  ListViewWithSession,
} from '../fixtures/ListViewStories'

test('renders empty state when no conversations', async ({ mount, page }) => {
  await mount(<ListViewEmpty />)
  await expect(page.getByText('No conversations')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-empty.png')
})

test('renders list of conversations', async ({ mount, page }) => {
  await mount(<ListViewWithConversations conversations={mockConversations} />)
  // ConversationCard shows meta.preview as label (truncated to 80 chars)
  await expect(page.getByText('Fix login redirect bug')).toBeVisible()
  await expect(page.getByText('Add dark mode toggle')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-with-conversations.png')
})

test('renders subagent visually indented under parent', async ({ mount, page }) => {
  await mount(<ListViewWithConversations conversations={mockSubagentConversations} />)
  await expect(page.getByText('Build feature X with subagent')).toBeVisible()
  await expect(page.getByText('Writing tests for feature X')).toBeVisible()
  // Screenshot shows subagent row indented with left border
  await expect(page).toHaveScreenshot('list-view-subagent-grouping.png')
})

test('renders active session badge', async ({ mount, page }) => {
  const session: SessionInfo = {
    terminalId: 1,
    name: 'Claude: Fix login',
    folderPath: '/projects/myapp',
    startedAt: new Date().toISOString(),
  }
  await mount(
    <ListViewWithSession
      conversations={mockConversations}
      sessions={[session]}
      focusedTerminalId={1}
    />
  )
  await expect(page.getByText('Active Sessions')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-active-session.png')
})

test('filter bar is visible', async ({ mount, page }) => {
  await mount(<ListViewWithConversations conversations={mockConversations} />)
  // 'Lock' label is inside FilterBar — only visible if FilterBar is mounted
  await expect(page.getByText('Lock')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-filter-bar.png')
})
