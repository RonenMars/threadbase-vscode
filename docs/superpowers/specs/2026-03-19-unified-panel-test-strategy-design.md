# Unified Panel Test Strategy Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add comprehensive test coverage for the unified panel navigation feature — behavioral unit tests, React component tests with visual regression, and full VS Code E2E smoke tests.

**Architecture:** Three-tier test stack: Vitest (node) for extension-host logic, Playwright CT for React component behavior and screenshot-based visual regression, and `@vscode/test-electron` for 4 critical end-to-end smoke tests.

**Tech Stack:** Vitest 4.1.0 (existing), `@playwright/experimental-ct-react`, `@playwright/test`, `@vscode/test-electron`

---

## File Structure

```
src/webview/
  ClaudeHistoryPanel.test.ts       ← NEW: Vitest node unit tests

playwright/
  playwright-ct.config.ts          ← NEW: Playwright CT configuration
  index.tsx                        ← NEW: CT bootstrap — mock acquireVsCodeApi + VS Code CSS vars
  components/
    App.ct.test.tsx                 ← NEW
    ListView.ct.test.tsx            ← NEW
    ConversationView.ct.test.tsx    ← NEW
  fixtures/
    mockConversations.ts            ← NEW: ConversationMeta[] test data
    mockMessages.ts                 ← NEW: Conversation with messages test data
  snapshots/                        ← NEW: Committed baseline PNGs (auto-created on first run)

e2e/
  runTests.ts                       ← NEW: @vscode/test-electron entry point
  extension.test.ts                 ← NEW: 4 smoke tests (Mocha)
  fixtures/                         ← NEW: Sample .jsonl conversation files

vitest.config.ts                    ← MODIFY: add src/webview/**/*.test.ts to include
package.json                        ← MODIFY: add test:webview, test:e2e, test:all scripts
```

---

## Tier 1: Vitest Unit Tests — `ClaudeHistoryPanel.test.ts`

Follows the existing vscode-mock pattern from `ConversationTreeProvider.test.ts`. The `vscode` module is mocked entirely; the webview panel is a spy object.

### Navigation history

- `navigateToConversation()` pushes to `conversationNavHistory`
- `handleMessage({ type: 'goBack' })` pops history and navigates to the previous conversation.
  **Test setup note:** `conversationNavHistory` is populated by the `openSubagent` and `openTeamThread` message handlers, not by `navigateToConversation` directly. The `goBack` test must first send an `openSubagent` or `openTeamThread` message (with `agentId`/`teamName` fields) to push an entry, then send `goBack` to exercise the pop.
- `navigationState` message sent with `canGoBack: true` when history is non-empty
- `canGoBackToList: true` in `navigateToConversation` message when `currentFolderPath` is set
- `canGoBackToList: false` when conversation opened directly (no folder context)

### Message handling

- `goBackToList` → calls `navigateToFolder(currentFolderPath)`
- `setPreferences` → updates the global `listPreferences` object
- `copyMessage` → calls `vscode.env.clipboard.writeText` with message content
- `continueChat` → calls `vscode.window.createTerminal`.
  **Test setup note:** `ClaudeHistoryPanel` guards on `this.currentConversation` before reaching `createTerminal`. The test must set `currentConversation` state first (by calling `navigateToConversation` with a mock `Conversation` that has `projectPath` and `sessionId` fields) before sending the `continueChat` message.
- `openConversation` → loads conversation via `HistoryService` and navigates

### Static broadcast helpers

- `getAllInstances()` returns `[instance]` in sameTab mode, all Map values in newTab mode
- `notifySessionOpened` posts `sessionOpened` to all current instances
- `notifySessionClosed` posts `sessionClosed` to all current instances
- `sendHighlightQueryToAll` posts `highlightQuery` to all instances

**Not tested here:** HTML generation, panel reveal/focus (vscode UI side-effects) — covered by E2E smoke tests.

---

## Tier 2: Playwright CT Component Tests

Each test file mounts the component with mock data, asserts behavior, then takes a screenshot for visual regression.

### `playwright/index.tsx` — CT bootstrap

Runs in the browser before any component mounts. Responsibilities:

1. Inject `window.acquireVsCodeApi` as a no-op returning `{ postMessage: () => {}, getState: () => ({}), setState: () => {} }` — use plain arrow functions, **not** `vi.fn()` (Vitest globals are unavailable in the Playwright browser context)
2. Inject VS Code dark theme CSS variables:
   - `--vscode-foreground: #cccccc`
   - `--vscode-editor-background: #1e1e1e`
   - `--vscode-font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
   - `--vscode-font-size: 13px`
   - `--vscode-descriptionForeground: #8a8a8a`
   - `--vscode-focusBorder: #007fd4`
   - `--vscode-button-background: #0e639c`
   - `--vscode-button-foreground: #ffffff`
   - `--vscode-input-background: #3c3c3c`
   - `--vscode-badge-background: #4d4d4d`
   - `--vscode-badge-foreground: #cccccc`
   - `--vscode-list-hoverBackground: #2a2d2e`
   - `--vscode-list-activeSelectionBackground: #094771`
   - `--vscode-panel-border: #333333`

### `App.ct.test.tsx`

- Shows loading spinner before any message arrives → **screenshot**
- Transitions to `<ListView>` on `navigateToList` message → **screenshot**
- Transitions to `<ConversationView>` on `navigateToConversation` message
- `lockFilters: true` prevents sort/dateRange reset when `reveal` message arrives

### `ListView.ct.test.tsx`

- Renders list of conversations (title, timestamp, message count) → **screenshot**
- Empty state (zero conversations) → **screenshot**
- Subagent grouping: child conversations visually nested under parent → **screenshot**
- Active session badge appears on the matching conversation card
- Filter bar rendered with sort + date-range controls visible

**Virtualizer caveat:** `ListView` uses `@tanstack/react-virtual` which only renders rows visible in the scroll container. CT tests must set an explicit `height` on the mount container (e.g. `{ width: 400, height: 700 }`) or override the virtualizer's scroll container height via a `style` prop; otherwise the virtualizer calculates zero visible items and renders nothing. The `playwright-ct.config.ts` should set `viewport: { width: 400, height: 700 }` and each `mount()` call should pass `{ hooksConfig: { viewport: ... } }` or wrap the component in a `<div style={{ height: 700 }}>` container.

### `ConversationView.ct.test.tsx`

- User + assistant messages render with correct role labels → **screenshot**
- `canGoBackToList=true` → "← Back to list" button visible → **screenshot**
- `canGoBackToList=false` → back button absent → **screenshot**
- Thinking blocks collapsed by default; expand on click → **screenshot** each state
- Tool-result messages excluded from navigation counter (e.g. "2 of 5" not "2 of 8")
- Navigation counter increments/decrements with prev/next button clicks

### Visual regression details

- Snapshots stored in `playwright/snapshots/<TestFileName>-snapshots/`
- Committed to git alongside source code
- Regenerate with: `npm run test:webview -- --update-snapshots`
- Screenshot viewport: 400×700px (typical VS Code sidebar panel dimensions)

---

## Tier 3: `@vscode/test-electron` E2E Smoke Tests

Four scenarios covering the critical integration path between extension host and webview.

**Setup:** `e2e/runTests.ts` downloads a pinned VS Code version, opens a test workspace containing `.jsonl` fixture conversations, runs Mocha (built into `@vscode/test-electron`) against `e2e/extension.test.ts`. Per-test timeout: 30 seconds.

### Smoke test 1: Open folder → list appears

Execute `claudeHistory.openWorkspace` command → wait for panel to open → assert webview DOM contains at least one conversation title matching the fixture files.

### Smoke test 2: Click conversation → messages appear

From the open list panel, send `openConversation` message with a fixture conversation ID → assert webview transitions to conversation view and renders the first user message from the fixture.

### Smoke test 3: Back button → returns to list

From conversation view, trigger the back navigation by calling `ClaudeHistoryPanel.instance!.navigateToFolder(folderPath)` directly on the extension host side (the test runs in the extension host process and has access to the module). Do not attempt to drive this from the webview DOM — the VS Code webview `postMessage` bridge is not directly accessible from `@vscode/test-electron` tests without additional scaffolding. Assert webview transitions back to list view (folder path heading visible).

### Smoke test 4: sameTab vs newTab setting

Set `claudeHistory.folderNavigation` to `newTab`, open two different folders → assert two separate panels exist. Set back to `sameTab`, open two folders → assert only one panel instance.

**Intentionally excluded from E2E:** Visual assertions, message content beyond presence checks, export/copy flows — those are covered by faster CT and unit tests.

---

## `package.json` Script Additions

```json
"test:webview": "playwright test -c playwright/playwright-ct.config.ts",
"test:e2e":     "node e2e/runTests.js",
"test:all":     "npm test && npm run test:webview && npm run test:e2e"
```

## `vitest.config.ts` Change

Add `'src/webview/**/*.test.ts'` to the `include` array.

---

## New Dependencies

```json
"devDependencies": {
  "@playwright/experimental-ct-react": "^1.x",
  "@playwright/test": "^1.x",
  "@vscode/test-electron": "^2.x"
}
```
