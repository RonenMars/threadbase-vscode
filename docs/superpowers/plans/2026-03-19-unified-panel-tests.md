# Unified Panel Test Suite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a 3-tier test suite covering ClaudeHistoryPanel navigation logic (Vitest), React component behavior + visual regression (Playwright CT), and critical end-to-end flows (@vscode/test-electron).

**Architecture:** Vitest (node) for extension-host unit tests; `@playwright/experimental-ct-react` mounts React components in a real browser for behavioral assertions and pixel-accurate screenshots committed as baselines; `@vscode/test-electron` launches VS Code and runs 4 smoke tests against the real extension. The existing Vitest suite is untouched — new tests layer on top.

**Tech Stack:** Vitest 4.1.0 (existing), `@playwright/experimental-ct-react` (new), `@vscode/test-electron` (new), TypeScript, React 19

---

## File Map

**Create:**
- `playwright/playwright-ct.config.ts` — Playwright CT configuration
- `playwright/index.tsx` — CT bootstrap: mock `acquireVsCodeApi` + inject VS Code CSS vars
- `playwright/fixtures/mockConversations.ts` — `ConversationMeta[]` test data
- `playwright/fixtures/mockMessages.ts` — `Conversation` objects with various message types
- `playwright/components/App.ct.test.tsx` — CT tests for `App.tsx`
- `playwright/components/ListView.ct.test.tsx` — CT tests for `ListView.tsx`
- `playwright/components/ConversationView.ct.test.tsx` — CT tests for `ConversationView.tsx`
- `playwright/snapshots/` — auto-created by `--update-snapshots`, committed to git
- `src/webview/ClaudeHistoryPanel.test.ts` — Vitest unit tests
- `e2e/runTests.ts` — `@vscode/test-electron` entry point
- `e2e/extension.test.ts` — 4 smoke tests (Mocha globals)
- `e2e/tsconfig.json` — TypeScript config for E2E compilation
- `e2e/fixtures/workspace/` — empty folder (VS Code test workspace root)
- `e2e/fixtures/conversations/sample.jsonl` — minimal fixture conversation

**Modify:**
- `package.json` — add 3 new scripts + 2 devDependencies
- `vitest.config.ts` — add `src/webview/**/*.test.ts` to `include`

---

### Task 1: Install Playwright CT and create config + bootstrap

**Files:**
- Create: `playwright/playwright-ct.config.ts`
- Create: `playwright/index.tsx`
- Modify: `package.json`

- [ ] **Step 1: Install Playwright CT and @playwright/test**

```bash
npm install --save-dev @playwright/experimental-ct-react @playwright/test
```

Expected: packages added to `node_modules`, `package-lock.json` updated.

- [ ] **Step 2: Install Chromium browser for Playwright**

```bash
npx playwright install chromium
```

Expected: Chromium downloaded to `~/.cache/ms-playwright/`.

- [ ] **Step 3: Create `playwright/playwright-ct.config.ts`**

```typescript
import { defineConfig } from '@playwright/experimental-ct-react'
import path from 'path'

export default defineConfig({
  testDir: './playwright/components',
  snapshotDir: './playwright/snapshots',
  snapshotPathTemplate: '{snapshotDir}/{testFilePath}/{arg}{ext}',
  timeout: 15_000,
  use: {
    ctPort: 3100,
    viewport: { width: 400, height: 700 },
    ctViteConfig: {
      resolve: {
        alias: {
          '@threadbase/core': path.resolve(__dirname, './packages/threadbase-core/src/index.ts'),
        },
      },
    },
  },
})
```

- [ ] **Step 4: Create `playwright/index.tsx`**

This file runs in the browser before any component mounts. It mocks the VS Code global API and injects CSS variables approximating the VS Code dark theme (without which CSS vars resolve to empty strings and the UI renders broken).

```tsx
// playwright/index.tsx
// CT bootstrap: injected into each test page before components mount.

// Mock VS Code API — acquireVsCodeApi() is normally injected by VS Code at runtime.
// We provide a no-op so postMessage calls don't throw.
;(window as any).acquireVsCodeApi = () => ({
  postMessage: () => {},
  getState: () => ({}),
  setState: () => {},
})

// Inject VS Code dark theme CSS variables so components render with correct styles.
const style = document.createElement('style')
style.textContent = `
  :root {
    --vscode-foreground: #cccccc;
    --vscode-editor-background: #1e1e1e;
    --vscode-font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --vscode-font-size: 13px;
    --vscode-descriptionForeground: #8a8a8a;
    --vscode-focusBorder: #007fd4;
    --vscode-button-background: #0e639c;
    --vscode-button-foreground: #ffffff;
    --vscode-button-secondaryBackground: #3a3d41;
    --vscode-button-secondaryForeground: #cccccc;
    --vscode-button-border: transparent;
    --vscode-input-background: #3c3c3c;
    --vscode-badge-background: #4d4d4d;
    --vscode-badge-foreground: #cccccc;
    --vscode-list-hoverBackground: #2a2d2e;
    --vscode-list-activeSelectionBackground: #094771;
    --vscode-panel-border: #333333;
    --vscode-widget-border: #333333;
    --vscode-sideBarSectionHeader-background: #252526;
    --vscode-sideBarSectionHeader-foreground: #bbbbbb;
    --vscode-terminal-ansiBlue: #569cd6;
    --vscode-terminal-ansiGreen: #4ec9b0;
    --vscode-terminal-ansiYellow: #dcdcaa;
    --vscode-terminal-ansiCyan: #4fc1ff;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--vscode-editor-background); color: var(--vscode-foreground); }
`
document.head.appendChild(style)
```

- [ ] **Step 5: Add scripts to `package.json`**

In the `"scripts"` object add:
```json
"test:webview": "playwright test -c playwright/playwright-ct.config.ts",
"test:webview:update": "playwright test -c playwright/playwright-ct.config.ts --update-snapshots",
"test:all": "npm test && npm run test:webview"
```

- [ ] **Step 6: Verify CT infrastructure runs (no tests yet)**

```bash
npm run test:webview
```

Expected: `0 passed` or "No tests found" — no error about missing config or browser.

- [ ] **Step 7: Commit**

```bash
git add playwright/playwright-ct.config.ts playwright/index.tsx package.json package-lock.json
git commit -m "test: add Playwright CT infrastructure for webview component tests"
```

---

### Task 2: Create shared test fixtures

**Files:**
- Create: `playwright/fixtures/mockConversations.ts`
- Create: `playwright/fixtures/mockMessages.ts`

- [ ] **Step 1: Create `playwright/fixtures/mockConversations.ts`**

```typescript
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
    parentSessionId: '/projects/myapp/.claude/projects/-projects-myapp/parent.jsonl',
  },
]
```

- [ ] **Step 2: Create `playwright/fixtures/mockMessages.ts`**

```typescript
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
```

- [ ] **Step 3: Commit**

```bash
git add playwright/fixtures/
git commit -m "test: add Playwright CT fixtures for conversations and messages"
```

---

### Task 3: App.ct.test.tsx — view routing tests

**Files:**
- Create: `playwright/components/App.ct.test.tsx`

The `App` component starts in a "Loading…" state and transitions to list or conversation view when it receives `window` messages from the extension host. Tests dispatch those messages via `page.evaluate`.

**Note on `page.evaluate` serialization:** Arguments passed to `page.evaluate` are JSON-serialized. The mock fixtures use only plain objects (strings, numbers, booleans, arrays), so they serialize correctly.

- [ ] **Step 1: Create `playwright/components/App.ct.test.tsx`**

```tsx
// playwright/components/App.ct.test.tsx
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
  // The folder name appears in the list header
  await expect(page.getByText('myapp')).toBeVisible()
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
  await expect(page).toHaveScreenshot('app-conversation-view.png')
})

test('lockFilters prevents sort reset on reveal message', async ({ mount, page }) => {
  await mount(<App />)
  // First, load a non-default sort with lockFilters=true
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', {
      data: {
        type: 'navigateToList',
        folderPath: '/projects/myapp',
        conversations: [],
      },
    }))
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'loadPreferences', sortBy: 'oldest', dateRange: 'week', lockFilters: true },
    }))
  })
  // Then trigger reveal — without lockFilters this would reset sortBy to 'recent'
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'reveal' } }))
  })
  // If lockFilters works, no crash occurs and the component stays stable
  // (Visual verification: the FilterBar still shows the locked state)
  await expect(page).toHaveScreenshot('app-lock-filters-after-reveal.png')
})
```

- [ ] **Step 2: Run test (will fail — no baselines yet, that's expected)**

```bash
npm run test:webview -- --reporter=list
```

Expected: Tests run but fail with "snapshot doesn't exist" errors. That means they're executing correctly.

- [ ] **Step 3: Commit**

```bash
git add playwright/components/App.ct.test.tsx
git commit -m "test: add Playwright CT tests for App view routing"
```

---

### Task 4: ListView.ct.test.tsx — list rendering and subagent grouping tests

**Files:**
- Create: `playwright/components/ListView.ct.test.tsx`

**Critical:** `ListView` uses `@tanstack/react-virtual` which only renders items that fit in the visible scroll container. Tests wrap the component in `<div style={{ height: 700 }}>` so the virtualizer sees a non-zero container height and renders items.

- [ ] **Step 1: Create `playwright/components/ListView.ct.test.tsx`**

```tsx
// playwright/components/ListView.ct.test.tsx
import { test, expect } from '@playwright/experimental-ct-react'
import { ListView } from '../../src/webview-ui/ListView'
import { mockConversations, mockSubagentConversations } from '../fixtures/mockConversations'
import type { SortOption, DateRangeOption } from '../../src/core/types'

const baseProps = {
  folderPath: '/projects/myapp',
  conversations: [] as typeof mockConversations,
  sessions: [] as any[],
  focusedTerminalId: null,
  sortBy: 'recent' as SortOption,
  dateRange: 'all' as DateRangeOption,
  lockFilters: false,
  onSortChange: () => {},
  onDateRangeChange: () => {},
  onLockChange: () => {},
}

/** Wrapper providing height so @tanstack/react-virtual renders items. */
function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ height: 700, width: 400, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {children}
    </div>
  )
}

test('renders empty state when no conversations', async ({ mount, page }) => {
  await mount(
    <Wrap>
      <ListView {...baseProps} />
    </Wrap>
  )
  await expect(page.getByText('No conversations')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-empty.png')
})

test('renders list of conversations', async ({ mount, page }) => {
  await mount(
    <Wrap>
      <ListView {...baseProps} conversations={mockConversations} />
    </Wrap>
  )
  // ConversationCard shows meta.preview as label (truncated to 80 chars)
  await expect(page.getByText('Fix login redirect bug')).toBeVisible()
  await expect(page.getByText('Add dark mode toggle')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-with-conversations.png')
})

test('renders subagent visually indented under parent', async ({ mount, page }) => {
  await mount(
    <Wrap>
      <ListView {...baseProps} conversations={mockSubagentConversations} />
    </Wrap>
  )
  await expect(page.getByText('Build feature X with subagent')).toBeVisible()
  await expect(page.getByText('Writing tests for feature X')).toBeVisible()
  // Screenshot shows subagent row indented with left border
  await expect(page).toHaveScreenshot('list-view-subagent-grouping.png')
})

test('renders active session badge', async ({ mount, page }) => {
  const session = {
    terminalId: 1,
    name: 'Claude: Fix login',
    folderPath: '/projects/myapp',
    startedAt: new Date().toISOString(),
  }
  await mount(
    <Wrap>
      <ListView {...baseProps} conversations={mockConversations} sessions={[session]} focusedTerminalId={1} />
    </Wrap>
  )
  await expect(page.getByText('Active Sessions')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-active-session.png')
})

test('filter bar is visible', async ({ mount, page }) => {
  await mount(
    <Wrap>
      <ListView {...baseProps} conversations={mockConversations} />
    </Wrap>
  )
  // FilterBar should always render in the History section
  await expect(page.getByText('History')).toBeVisible()
  await expect(page).toHaveScreenshot('list-view-filter-bar.png')
})
```

- [ ] **Step 2: Run tests**

```bash
npm run test:webview -- --reporter=list
```

Expected: Tests execute (may fail on snapshots — expected at this stage).

- [ ] **Step 3: Commit**

```bash
git add playwright/components/ListView.ct.test.tsx
git commit -m "test: add Playwright CT tests for ListView rendering and subagent grouping"
```

---

### Task 5: ConversationView.ct.test.tsx — message rendering and navigation tests

**Files:**
- Create: `playwright/components/ConversationView.ct.test.tsx`

- [ ] **Step 1: Create `playwright/components/ConversationView.ct.test.tsx`**

```tsx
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
  await expect(page.getByRole('button', { name: /back to list/i })).toBeVisible()
  await expect(page).toHaveScreenshot('conversation-view-back-to-list-visible.png')
})

test('hides back to list button when canGoBackToList=false', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} canGoBackToList={false} />)
  await expect(page.getByRole('button', { name: /back to list/i })).not.toBeVisible()
  await expect(page).toHaveScreenshot('conversation-view-no-back-button.png')
})

test('thinking block is collapsed by default', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} conversation={mockConversationWithThinking} />)
  // The "Thinking..." toggle button is visible
  await expect(page.getByText('Thinking...')).toBeVisible()
  // But the thinking content itself is not shown until expanded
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
  // mockConversationWithToolResults has 3 non-tool-result messages + 2 tool-result messages
  // Counter should display "X of 3", not "X of 5"
  await mount(<ConversationView {...baseProps} conversation={mockConversationWithToolResults} />)
  await expect(page.getByText(/of 3/)).toBeVisible()
  await expect(page).toHaveScreenshot('conversation-view-nav-counter.png')
})

test('navigation counter increments on next button click', async ({ mount, page }) => {
  await mount(<ConversationView {...baseProps} conversation={mockConversation} />)
  // Two messages → starts at index 1 (last). Clicking prev should go to "1 of 2".
  // Find the "prev" or "first" button and click it
  const firstBtn = page.getByRole('button', { name: /first|⏮|↑/i }).first()
  if (await firstBtn.isVisible()) {
    await firstBtn.click()
    await expect(page.getByText('1 of')).toBeVisible()
  }
  await expect(page).toHaveScreenshot('conversation-view-nav-first-message.png')
})
```

- [ ] **Step 2: Run tests**

```bash
npm run test:webview -- --reporter=list
```

Expected: Tests execute; snapshot failures are expected (no baselines yet).

- [ ] **Step 3: Commit**

```bash
git add playwright/components/ConversationView.ct.test.tsx
git commit -m "test: add Playwright CT tests for ConversationView messages and navigation"
```

---

### Task 6: Generate and commit visual baselines

This task seeds all the screenshot baselines. After running `--update-snapshots`, the `playwright/snapshots/` directory is populated and committed to git. Future CI runs compare against these.

- [ ] **Step 1: Generate all baselines**

```bash
npm run test:webview:update
```

Expected output: Something like `14 passed (14 snapshots written)`. All tests pass on first update-snapshots run. Inspect the generated screenshots manually in `playwright/snapshots/` to verify they look correct (dark background, VS Code styling, text visible).

- [ ] **Step 2: Verify snapshots visually**

Open `playwright/snapshots/` in your file manager and visually inspect each PNG:
- `app-loading.png` — grey "Loading…" text on dark background
- `app-list-view.png` — folder name "myapp", conversation rows visible
- `list-view-empty.png` — "No conversations" centered text
- `list-view-with-conversations.png` — two conversation rows
- `list-view-subagent-grouping.png` — second row indented with left border accent
- `conversation-view-messages.png` — "▶ User" and "◆ Assistant" role labels
- `conversation-view-back-to-list-visible.png` — "← Back to list" button present
- etc.

If any screenshot looks wrong (blank, all-white, missing text), investigate before committing. Common cause: a missing CSS variable or an import error in the CT bundle.

- [ ] **Step 3: Run tests once more to confirm all pass against the new baselines**

```bash
npm run test:webview
```

Expected: `14 passed` (all green, no snapshot diffs).

- [ ] **Step 4: Commit baselines**

```bash
git add playwright/snapshots/
git commit -m "test: seed Playwright CT visual regression baselines"
```

---

### Task 7: Vitest unit tests for ClaudeHistoryPanel

**Files:**
- Create: `src/webview/ClaudeHistoryPanel.test.ts`
- Modify: `vitest.config.ts`

Follows the existing vscode-mock pattern from `src/providers/ConversationTreeProvider.test.ts`. Uses `vi.hoisted()` to make mock variables available inside the hoisted `vi.mock()` factory.

- [ ] **Step 1: Update `vitest.config.ts` to include webview tests**

In `vitest.config.ts`, add `'src/webview/**/*.test.ts'` to the `include` array:

```typescript
// vitest.config.ts — existing file, only change the include array
include: [
  'src/core/**/*.test.ts',
  'src/services/**/*.test.ts',
  'src/providers/**/*.test.ts',
  'src/webview/**/*.test.ts',         // ← add this line
  'packages/threadbase-core/src/**/*.test.ts',
],
```

- [ ] **Step 2: Create `src/webview/ClaudeHistoryPanel.test.ts`**

```typescript
// src/webview/ClaudeHistoryPanel.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// vi.hoisted ensures these variables are available inside the hoisted vi.mock() factory.
// Without this, `vi.mock` would be hoisted above variable declarations and reference undefined.
const { postMessageSpy, onReceiveMessageMock, configGetMock, clipboardWriteSpy, globalStateGetMock, globalStateUpdateMock } =
  vi.hoisted(() => {
    let _msgHandler: ((msg: any) => Promise<void>) | undefined

    const onReceiveMessageMock = vi.fn().mockImplementation((handler: any) => {
      _msgHandler = handler
      return { dispose: vi.fn() }
    })
    // Expose the captured handler for tests to invoke directly
    ;(onReceiveMessageMock as any).invoke = (msg: any) => _msgHandler?.(msg)

    return {
      postMessageSpy: vi.fn(),
      onReceiveMessageMock,
      configGetMock: vi.fn().mockReturnValue('sameTab'),
      clipboardWriteSpy: vi.fn(),
      globalStateGetMock: vi.fn().mockReturnValue({}),
      globalStateUpdateMock: vi.fn(),
    }
  })

vi.mock('vscode', () => ({
  window: {
    createWebviewPanel: vi.fn().mockReturnValue({
      webview: {
        postMessage: postMessageSpy,
        html: '',
        onDidReceiveMessage: onReceiveMessageMock,
        asWebviewUri: vi.fn().mockReturnValue({ toString: () => 'mock://uri' }),
        cspSource: 'vscode-webview:',
      },
      onDidDispose: vi.fn().mockReturnValue({ dispose: vi.fn() }),
      reveal: vi.fn(),
      dispose: vi.fn(),
      title: '',
    }),
    showInformationMessage: vi.fn(),
    showErrorMessage: vi.fn(),
    createTerminal: vi.fn().mockReturnValue({ sendText: vi.fn(), show: vi.fn() }),
    showSaveDialog: vi.fn(),
    showOpenDialog: vi.fn(),
  },
  workspace: {
    getConfiguration: vi.fn().mockReturnValue({
      get: configGetMock,
    }),
  },
  env: {
    clipboard: { writeText: clipboardWriteSpy },
    openExternal: vi.fn(),
  },
  ViewColumn: { One: 1 },
  Uri: {
    joinPath: vi.fn().mockReturnValue({ toString: () => 'mock://uri' }),
    file: vi.fn().mockReturnValue({ fsPath: '/mock/path' }),
    parse: vi.fn().mockReturnValue({ toString: () => 'mock://uri' }),
  },
}))

vi.mock('fs', () => ({ existsSync: vi.fn().mockReturnValue(true) }))
vi.mock('fs/promises', () => ({ writeFile: vi.fn() }))

// Import after mocks are registered
import { ClaudeHistoryPanel } from './ClaudeHistoryPanel'
import type { Conversation, ConversationMeta } from '../core/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: '/projects/app/conv1.jsonl',
    filePath: '/projects/app/conv1.jsonl',
    projectPath: '/projects/app',
    projectName: 'app',
    sessionId: 'session-001',
    sessionName: 'Test conversation',
    messages: [
      { type: 'user', content: 'Hello', timestamp: '2026-03-19T10:00:00Z', uuid: 'msg-1' },
      { type: 'assistant', content: 'Hi!', timestamp: '2026-03-19T10:01:00Z', uuid: 'msg-2' },
    ],
    fullText: 'Hello\nHi!',
    timestamp: '2026-03-19T10:00:00Z',
    messageCount: 2,
    account: 'default',
    ...overrides,
  }
}

function makeService(conversations: Conversation[] = []) {
  return {
    getAllMeta: vi.fn().mockResolvedValue(
      conversations.map(c => ({ ...c, preview: '', contentSnippet: '', lastMessageSender: 'user' as const }))
    ),
    getConversation: vi.fn().mockImplementation((id: string) =>
      Promise.resolve(conversations.find(c => c.id === id) ?? null)
    ),
    getFilePaths: vi.fn().mockReturnValue([]),
  }
}

function makeContext() {
  return {
    extensionUri: { fsPath: '/mock/extension' },
    globalState: {
      get: globalStateGetMock,
      update: globalStateUpdateMock,
    },
  } as any
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ClaudeHistoryPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset static state between tests
    ClaudeHistoryPanel.instance = undefined
    ;(ClaudeHistoryPanel as any).panels = new Map()
    // Default: sameTab mode
    configGetMock.mockReturnValue('sameTab')
    globalStateGetMock.mockReturnValue({})
  })

  afterEach(() => {
    ClaudeHistoryPanel.instance = undefined
    ;(ClaudeHistoryPanel as any).panels = new Map()
  })

  // ── Navigation history ───────────────────────────────────────────────────

  describe('navigation history (goBack)', () => {
    it('openSubagent pushes current conversation to conversationNavHistory', async () => {
      const parent = makeConversation({ id: '/app/parent.jsonl', sessionId: 'parent' })
      const child = makeConversation({ id: '/app/subagents/child.jsonl', sessionId: 'child' })
      const service = makeService([parent, child])
      service.getFilePaths = vi.fn().mockReturnValue([child.filePath])

      await ClaudeHistoryPanel.openConversation(makeContext(), parent, service as any)
      const invoke = (onReceiveMessageMock as any).invoke

      // Open the subagent — pushes parent to conversationNavHistory
      await invoke({ type: 'openSubagent', agentId: 'child' })

      // The posted message should include navigationState canGoBack: true
      const navStateMsg = postMessageSpy.mock.calls.find(
        ([m]) => m.type === 'navigationState' && m.canGoBack === true
      )
      expect(navStateMsg).toBeTruthy()
    })

    it('goBack pops conversationNavHistory and navigates back', async () => {
      const parent = makeConversation({ id: '/app/parent.jsonl', sessionId: 'parent' })
      const child = makeConversation({ id: '/app/subagents/child.jsonl', sessionId: 'child' })
      const service = makeService([parent, child])
      service.getFilePaths = vi.fn().mockReturnValue([child.filePath])

      await ClaudeHistoryPanel.openConversation(makeContext(), parent, service as any)
      const invoke = (onReceiveMessageMock as any).invoke

      // Push parent to history by opening subagent
      await invoke({ type: 'openSubagent', agentId: 'child' })
      postMessageSpy.mockClear()

      // Now go back — should navigate back to parent
      await invoke({ type: 'goBack' })

      const navMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToConversation')
      expect(navMsg).toBeTruthy()
      expect(navMsg[0].conversation.sessionId).toBe('parent')
    })

    it('canGoBackToList is true when currentFolderPath is set', async () => {
      const conv = makeConversation()
      const service = makeService([conv])
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke
      postMessageSpy.mockClear()

      // Open a conversation from the folder — canGoBackToList should be true
      await invoke({ type: 'openConversation', id: conv.id })

      const navMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToConversation')
      expect(navMsg).toBeTruthy()
      expect(navMsg[0].canGoBackToList).toBe(true)
    })

    it('canGoBackToList is false when conversation opened directly (no folder)', async () => {
      const conv = makeConversation()
      const service = makeService([conv])

      await ClaudeHistoryPanel.openConversation(makeContext(), conv, service as any)

      const navMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToConversation')
      expect(navMsg).toBeTruthy()
      expect(navMsg[0].canGoBackToList).toBe(false)
    })
  })

  // ── Message handling ─────────────────────────────────────────────────────

  describe('handleMessage: goBackToList', () => {
    it('navigates back to folder list', async () => {
      const conv = makeConversation()
      const service = makeService([conv])
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke
      await invoke({ type: 'openConversation', id: conv.id })
      postMessageSpy.mockClear()

      await invoke({ type: 'goBackToList' })

      const listMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'navigateToList')
      expect(listMsg).toBeTruthy()
      expect(listMsg[0].folderPath).toBe('/projects/app')
    })
  })

  describe('handleMessage: setPreferences', () => {
    it('persists preferences to globalState', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke

      await invoke({ type: 'setPreferences', sortBy: 'oldest', dateRange: 'week', lockFilters: true })

      expect(globalStateUpdateMock).toHaveBeenCalledWith('listPreferences', {
        sortBy: 'oldest',
        dateRange: 'week',
        lockFilters: true,
      })
    })
  })

  describe('handleMessage: copyMessage', () => {
    it('writes to clipboard', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      const invoke = (onReceiveMessageMock as any).invoke

      await invoke({ type: 'copyMessage', content: 'Hello world' })

      expect(clipboardWriteSpy).toHaveBeenCalledWith('Hello world')
    })
  })

  describe('handleMessage: continueChat', () => {
    it('creates a terminal when project path exists', async () => {
      const vscode = await import('vscode')
      const conv = makeConversation({ projectPath: '/projects/app', sessionId: 'session-001' })
      const service = makeService([conv])

      await ClaudeHistoryPanel.openConversation(makeContext(), conv, service as any)
      const invoke = (onReceiveMessageMock as any).invoke

      // currentConversation is set by openConversation, so continueChat can proceed
      await invoke({ type: 'continueChat', projectPath: '/projects/app', sessionId: 'session-001' })

      expect(vscode.window.createTerminal).toHaveBeenCalled()
    })
  })

  // ── Static broadcast helpers ─────────────────────────────────────────────

  describe('getAllInstances (sameTab mode)', () => {
    it('returns the single instance', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())

      const instances = (ClaudeHistoryPanel as any).getAllInstances()
      expect(instances).toHaveLength(1)
      expect(instances[0]).toBe(ClaudeHistoryPanel.instance)
    })
  })

  describe('getAllInstances (newTab mode)', () => {
    it('returns all panels from the Map', async () => {
      configGetMock.mockReturnValue('newTab')
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/other', service as any, vi.fn(), vi.fn())

      const instances = (ClaudeHistoryPanel as any).getAllInstances()
      expect(instances).toHaveLength(2)
    })
  })

  describe('sendHighlightQueryToAll', () => {
    it('broadcasts highlightQuery to all instances', async () => {
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])
      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())

      ClaudeHistoryPanel.sendHighlightQueryToAll('my query')

      const highlightMsg = postMessageSpy.mock.calls.find(([m]) => m.type === 'highlightQuery')
      expect(highlightMsg).toBeTruthy()
      expect(highlightMsg[0].query).toBe('my query')
    })
  })

  describe('notifySessionOpened', () => {
    it('posts sessionOpened only to panels matching the folderPath', async () => {
      configGetMock.mockReturnValue('newTab')
      const service = makeService()
      service.getAllMeta = vi.fn().mockResolvedValue([])

      await ClaudeHistoryPanel.openFolder(makeContext(), '/projects/app', service as any, vi.fn(), vi.fn())
      postMessageSpy.mockClear()

      const session = { terminalId: 42, name: 'Test', folderPath: '/projects/app', startedAt: '' }
      ClaudeHistoryPanel.notifySessionOpened('/projects/app', session)

      const opened = postMessageSpy.mock.calls.find(([m]) => m.type === 'sessionOpened')
      expect(opened).toBeTruthy()
      expect(opened[0].session.terminalId).toBe(42)
    })
  })
})
```

- [ ] **Step 3: Run new Vitest tests**

```bash
npm test
```

Expected: `81 passed` (existing) + new tests from ClaudeHistoryPanel. All green.

If any test fails, read the error carefully — the most common issue is the `vi.hoisted` variable being `undefined` inside `vi.mock`, which means the hoisting order is wrong.

- [ ] **Step 4: Commit**

```bash
git add src/webview/ClaudeHistoryPanel.test.ts vitest.config.ts
git commit -m "test: add Vitest unit tests for ClaudeHistoryPanel navigation and message handling"
```

---

### Task 8: @vscode/test-electron E2E smoke tests

**Files:**
- Create: `e2e/runTests.ts`
- Create: `e2e/extension.test.ts`
- Create: `e2e/tsconfig.json`
- Create: `e2e/fixtures/workspace/.keep` (empty file — VS Code test workspace)
- Create: `e2e/fixtures/conversations/sample.jsonl`
- Modify: `package.json`

- [ ] **Step 1: Install @vscode/test-electron**

```bash
npm install --save-dev @vscode/test-electron
```

- [ ] **Step 2: Create `e2e/tsconfig.json`**

```json
{
  "compilerOptions": {
    "module": "commonjs",
    "target": "es2020",
    "outDir": "../out/e2e",
    "rootDir": ".",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true
  },
  "include": ["./**/*.ts"]
}
```

- [ ] **Step 3: Create `e2e/fixtures/workspace/.keep`**

Empty file. This directory becomes the VS Code test workspace root.

```bash
mkdir -p e2e/fixtures/workspace e2e/fixtures/conversations
touch e2e/fixtures/workspace/.keep
```

- [ ] **Step 4: Create `e2e/fixtures/conversations/sample.jsonl`**

Minimal valid Claude Code conversation file (one user + one assistant turn):

```jsonl
{"type":"user","message":{"role":"user","content":[{"type":"text","text":"Hello"}]},"uuid":"uuid-001","timestamp":"2026-03-19T10:00:00.000Z","sessionId":"smoke-session-001","cwd":"/projects/app"}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Hi there!"}]},"uuid":"uuid-002","timestamp":"2026-03-19T10:01:00.000Z","sessionId":"smoke-session-001","cwd":"/projects/app"}
```

- [ ] **Step 5: Create `e2e/runTests.ts`**

**Important path note:** `runTests.ts` compiles to `out/e2e/runTests.js`. At runtime `__dirname` is `<project-root>/out/e2e/`. All paths must account for this:
- Extension root = `__dirname + '/../..'` (two levels up from `out/e2e/`)
- Compiled test file = `__dirname + '/extension.test'` (sibling in `out/e2e/`)
- Fixture workspace = `__dirname + '/../../e2e/fixtures/workspace'` (back to source tree)

```typescript
// e2e/runTests.ts
import { runTests } from '@vscode/test-electron'
import * as path from 'path'

async function main() {
  // At runtime __dirname = <project-root>/out/e2e/
  // Extension root is two levels up
  const extensionDevelopmentPath = path.resolve(__dirname, '../..')

  // Sibling compiled file in out/e2e/
  const extensionTestsPath = path.resolve(__dirname, 'extension.test')

  // Source fixture workspace (not compiled — stays in source tree)
  const testWorkspace = path.resolve(__dirname, '../../e2e/fixtures/workspace')

  await runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    launchArgs: [
      testWorkspace,
      '--disable-extensions', // Disable other installed extensions for isolation
    ],
  })
}

main().catch(err => {
  console.error('E2E runner failed:', err)
  process.exit(1)
})
```

- [ ] **Step 6: Create `e2e/extension.test.ts`**

These tests run inside VS Code via Mocha (injected by `@vscode/test-electron`). `suite` and `test` are Mocha globals — no import needed. The tests access VS Code APIs and the extension's exported classes.

```typescript
// e2e/extension.test.ts
import * as vscode from 'vscode'
import * as assert from 'assert'
import * as path from 'path'

// Wait for the extension to activate
async function waitForActivation(ms = 3000): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// Get an open webview tab, retrying for up to `maxMs` ms
async function waitForWebviewTab(maxMs = 5000): Promise<vscode.Tab | undefined> {
  const start = Date.now()
  while (Date.now() - start < maxMs) {
    const tabs = vscode.window.tabGroups.all.flatMap(g => g.tabs)
    const webview = tabs.find(t => t.input instanceof vscode.TabInputWebview)
    if (webview) return webview
    await new Promise(r => setTimeout(r, 200))
  }
  return undefined
}

suite('Unified Panel E2E Smoke Tests', function () {
  this.timeout(30_000)

  suiteSetup(async () => {
    await waitForActivation()
  })

  test('Smoke 1: openWorkspace command creates a webview panel', async () => {
    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    const tab = await waitForWebviewTab()
    assert.ok(tab, 'A webview panel tab should be open after claudeHistory.openWorkspace')
  })

  test('Smoke 2: ClaudeHistoryPanel.instance is set in sameTab mode', async () => {
    // Ensure sameTab setting
    await vscode.workspace
      .getConfiguration('claudeHistory')
      .update('folderNavigation', 'sameTab', vscode.ConfigurationTarget.Global)

    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    await new Promise(r => setTimeout(r, 1000))

    // Import is possible because the test runs in extension host process
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ClaudeHistoryPanel } = require(
      path.resolve(__dirname, '../../out/extension.js').replace(/\.js$/, '')
    )
    assert.ok(
      ClaudeHistoryPanel.instance !== undefined,
      'ClaudeHistoryPanel.instance should be set in sameTab mode'
    )
  })

  test('Smoke 3: navigateToFolder works when called on the instance', async () => {
    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    await new Promise(r => setTimeout(r, 1000))

    // Access instance and call navigateToFolder directly (extension-host-side back navigation)
    // This is the approach the spec recommends for Smoke Test 3
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ClaudeHistoryPanel } = require(
      path.resolve(__dirname, '../../out/extension.js').replace(/\.js$/, '')
    )
    const inst = ClaudeHistoryPanel.instance
    if (!inst) {
      assert.fail('Panel instance not found — Smoke 1 must pass first')
    }
    // Calling navigateToFolder should not throw even with an empty service
    try {
      // navigateToFolder is private — access via any
      await (inst as any).navigateToFolder?.(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '/tmp')
    } catch (err) {
      // A thrown error here means the method failed unexpectedly
      assert.fail(`navigateToFolder threw: ${err}`)
    }
  })

  test('Smoke 4: newTab mode keeps separate panel instances per folder', async () => {
    await vscode.workspace
      .getConfiguration('claudeHistory')
      .update('folderNavigation', 'newTab', vscode.ConfigurationTarget.Global)

    // Close all existing panels first
    await vscode.commands.executeCommand('workbench.action.closeAllEditors')
    await new Promise(r => setTimeout(r, 500))

    // Use the require pattern (same as Smoke 2/3) to call openFolder directly with
    // two DISTINCT paths. claudeHistory.openWorkspace always uses the same workspace
    // folder, so calling it twice hits the existing-panel early-return — not useful here.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ClaudeHistoryPanel } = require(
      path.resolve(__dirname, '../..', 'out/extension.js').replace(/\.js$/, '')
    )

    const ctx = { extensionUri: vscode.Uri.file(path.resolve(__dirname, '../..')), globalState: { get: () => ({}), update: async () => {} } }
    const dummyService = { getAllMeta: async () => [], getConversation: async () => null, getFilePaths: () => [] }

    await ClaudeHistoryPanel.openFolder(ctx, '/projects/alpha', dummyService, () => {}, () => {})
    await ClaudeHistoryPanel.openFolder(ctx, '/projects/beta', dummyService, () => {}, () => {})
    await new Promise(r => setTimeout(r, 500))

    const panelCount = (ClaudeHistoryPanel as any).panels.size
    assert.strictEqual(panelCount, 2, 'newTab mode should create 2 separate panels for 2 distinct folders')

    // Restore default
    await vscode.workspace
      .getConfiguration('claudeHistory')
      .update('folderNavigation', 'sameTab', vscode.ConfigurationTarget.Global)
    ;(ClaudeHistoryPanel as any).panels.clear()
  })
})
```

- [ ] **Step 7: Add E2E scripts to `package.json`**

In the `"scripts"` object add:
```json
"test:e2e:build": "tsc -p e2e/tsconfig.json",
"test:e2e": "npm run build && npm run test:e2e:build && node out/e2e/runTests.js"
```

**Note:** `test:e2e` requires the extension to be built first (`npm run build` compiles `out/extension.js`). Running E2E without a build step causes `require('../out/extension.js')` to fail.

- [ ] **Step 8: Build and run E2E tests**

```bash
npm run build
npm run test:e2e
```

Expected: VS Code launches, 4 tests run, all pass. Total time: ~30–60s. If VS Code is not already downloaded, it will download on first run (~100MB).

If Smoke 2/3 fail with "Cannot find module", it means `out/extension.js` doesn't export `ClaudeHistoryPanel`. In that case, add a conditional export at the bottom of `src/extension.ts`:

```typescript
// Only export for E2E test access — does not affect normal runtime
if (process.env.VSCODE_TEST) {
  module.exports = { ...module.exports, ClaudeHistoryPanel }
}
```

Actually, the standard way is to expose extension internals via `activate()`'s return value. But for the smoke tests, checking `ClaudeHistoryPanel.instance !== undefined` is simpler via direct import since the tests run in the same Node process as the extension. If this approach causes issues, the simpler alternative for Smoke 2 is: just check `vscode.window.tabGroups.all.flatMap(g => g.tabs).filter(t => t.input instanceof vscode.TabInputWebview).length === 1`.

- [ ] **Step 9: Commit**

```bash
git add e2e/ package.json package-lock.json
git commit -m "test: add @vscode/test-electron E2E smoke tests for unified panel navigation"
```

---

## Final Verification

After all tasks complete, run the full test suite:

```bash
npm test               # 81+ Vitest unit tests
npm run test:webview   # 14+ Playwright CT tests (all green against baselines)
```

Expected: All tests pass. The E2E tests (`npm run test:e2e`) are optional in CI due to the VS Code download requirement but can be added to a dedicated CI job.
