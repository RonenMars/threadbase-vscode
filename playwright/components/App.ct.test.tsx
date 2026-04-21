import { test, expect } from '@playwright/experimental-ct-react'
import { App } from '../../src/webview-ui/App'
import { mockConversations } from '../fixtures/mockConversations'
import { mockConversation } from '../fixtures/mockMessages'

test('shows loading state before any message arrives', async ({ mount, page }) => {
  await mount(<App />)
  await expect(page.getByText('Loading…')).toBeVisible()
  await expect(page).toHaveScreenshot('app-loading.png')
})

test('transitions to ListView after navigateToList message', async ({ mount, page }) => {
  await mount(<App />)
  await page.evaluate((conversations) => {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'navigateToList', folderPath: '/projects/myapp', conversations },
    }))
  }, mockConversations)
  await expect(page.getByText('myapp')).toBeVisible()
  await expect(page.getByText('Fix login redirect bug')).toBeVisible()
  await expect(page).toHaveScreenshot('app-list-view.png')
})

test('transitions to ConversationView after navigateToConversation message', async ({ mount, page }) => {
  await mount(<App />)
  await page.evaluate((conversation) => {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'navigateToConversation', conversation, canGoBackToList: false },
    }))
  }, mockConversation)
  await expect(page.getByText('▶ User')).toBeVisible()
  await expect(page.getByText('◆ Assistant')).toBeVisible()
  await expect(page.getByRole('button', { name: /back to list/i })).not.toBeVisible()
  await expect(page).toHaveScreenshot('app-conversation-view.png')
})

test('lockFilters prevents sort reset on reveal message', async ({ mount, page }) => {
  await mount(<App />)
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'navigateToList', folderPath: '/projects/myapp', conversations: [] },
    }))
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'loadPreferences', sortBy: 'oldest', dateRange: 'week', lockFilters: true },
    }))
  })
  // Wait for loadPreferences to settle before reveal
  await expect(page.locator('select').first()).toHaveValue('oldest')
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'reveal' } }))
  })
  // Assert filter values survived the reveal (not reset to defaults)
  await expect(page.locator('select').first()).toHaveValue('oldest')
  await expect(page.locator('select').nth(1)).toHaveValue('week')
  await expect(page).toHaveScreenshot('app-lock-filters-after-reveal.png')
})
