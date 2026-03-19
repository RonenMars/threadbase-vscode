// playwright/components/ConversationView.ct.test.tsx
import { test, expect } from '@playwright/experimental-ct-react'
import { ConversationView } from '../../src/webview-ui/ConversationView'
import {
  mockConversation,
  mockConversationWithThinking,
  mockConversationWithToolResults,
} from '../fixtures/mockMessages'

const baseProps = {
  conversation: mockConversation,
  highlightQuery: '',
  canGoBack: false,
  canGoBackToList: false,
  onGoBack: () => {},
}

test('renders user and assistant messages with role labels', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} />)
  await expect(page.getByText('▶ User')).toBeVisible()
  await expect(page.getByText('◆ Assistant')).toBeVisible()
  await expect(page.getByText('How do I fix the login redirect bug?')).toBeVisible()
  await expect(page).toHaveScreenshot('conversation-view-messages.png')
})

test('shows back to list button when canGoBackToList=true', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} canGoBackToList={true} />)
  await expect(page.getByText('← Back to list')).toBeVisible()
  await expect(page).toHaveScreenshot('conversation-view-back-to-list-visible.png')
})

test('hides back to list button when canGoBackToList=false', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} canGoBackToList={false} />)
  const count = await page.getByText('← Back to list').count()
  expect(count).toBe(0)
  await expect(page).toHaveScreenshot('conversation-view-no-back-button.png')
})

test('thinking block is collapsed by default', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} conversation={mockConversationWithThinking} />)
  await expect(page.getByText('Thinking...')).toBeVisible()
  await expect(page.getByText('Thinking through the tradeoffs...')).not.toBeVisible()
  await expect(page).toHaveScreenshot('conversation-thinking-collapsed.png')
})

test('thinking block expands on click', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} conversation={mockConversationWithThinking} />)
  await page.getByText('Thinking...').click()
  await expect(page.getByText('Thinking through the tradeoffs...')).toBeVisible()
  await expect(page).toHaveScreenshot('conversation-thinking-expanded.png')
})

test('navigation counter excludes tool-result messages', async ({ mount, page }) => {
  // 5 messages total, 2 are isToolResult — counter shows total of 3
  await mount(<ConversationView {...baseProps} conversation={mockConversationWithToolResults} />)
  // Nav counter: <span>position</span> <span>/</span> <span>total</span>
  // Target totalMessages via the span immediately after the "/" separator
  const totalSpan = page.locator('span').filter({ hasText: /^\/$/ }).locator('+ span')
  await expect(totalSpan).toHaveText('3')
  await expect(page).toHaveScreenshot('conversation-view-nav-counter.png')
})

test('navigation counter increments on prev button click', async ({ mount, page }) => {
  // mockConversation has 2 messages → ConversationView initializes to last index (index 1)
  // "First message" button is enabled when not at index 0
  await mount(<ConversationView {...baseProps} />)
  // Start at last message (index 1). Click "First message" to navigate to index 0.
  const firstBtn = page.getByTitle('First message')
  // After mount, useEffect sets currentIndex to last message (index 1), so button is enabled
  await expect(firstBtn).toBeEnabled()
  await firstBtn.click()
  // Now at index 0 → counter shows "1 / 2"
  const totalSpan = page.locator('span').filter({ hasText: /^\/$/ }).locator('+ span')
  await expect(totalSpan).toHaveText('2')
  await expect(page).toHaveScreenshot('conversation-view-nav-first-message.png')
})
