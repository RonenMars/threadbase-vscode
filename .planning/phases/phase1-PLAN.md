# Phase 1 Plan: Sort + Project/Date Filters + Search Highlighting

## Analysis of Existing Code

The codebase already has:
- `SortOption` type in `types.ts`: `'recent' | 'oldest' | 'most-messages' | 'least-messages' | 'alphabetical'`
- `DateRangeOption` type: `'all' | 'today' | 'week' | 'month'`
- Full `applyFilters` + `applySorting` logic in `filters.ts`
- `ConversationTreeProvider.setProjectFilter()` exists
- `highlightQuery` protocol message already defined and handled in webview App.tsx
- `ConversationPanel` already sends `highlightQuery` messages
- Search highlighting already works with `<span class="highlight">` in MessageContent.tsx

## What is MISSING (needs to be built)

### Sort
1. `ConversationTreeProvider` needs a `sortOrder` state and `setSortOrder()` method
2. Sort must be applied to `allMeta` before building the tree
3. `claudeHistory.sortConversations` command registered in extension.ts + package.json
4. Sort toolbar button in package.json `view/title` menus
5. Persist sort to `context.globalState` key `claudeHistory.sortOrder`
6. Restore sort on activate

### Project Filter
1. `claudeHistory.filterByProject` command: QuickPick with unique project names
2. Show active filter as tree title badge (use `treeView.description`)
3. Add `claudeHistory.clearProjectFilter` command + clear button when active
4. Apply filter in `ConversationTreeProvider` (already has `setProjectFilter`)
5. Persist project filter to `context.globalState`

### Date Range Filter
1. `claudeHistory.filterByDate` command: QuickPick with 4 presets
2. `ConversationTreeProvider` needs `dateRange` state + `setDateRange()` method
3. Apply date filter in `getChildren` alongside project filter (AND composition) using `applyFilters`
4. Persist date range to `context.globalState`
5. Show active date in tree description badge

### Search Highlighting
- Already functional: `highlightQuery` message sent from `ConversationPanel` when search is active
- Need to verify: when user searches in tree, the query is passed to open conversation panels
- Add: when a search query is active, pass it to newly opened ConversationPanel

### Result Counter
1. Tree view description shows `"X conversations"` or `"X of Y conversations"`
2. Update on filter/sort/rescan

## Implementation Tasks

### Task 1: Sort State + Apply in TreeProvider
- Add `private sortOrder: SortOption = 'recent'` to `ConversationTreeProvider`
- Add `setSortOrder(order: SortOption): void`
- In `getChildren` root branch: apply `applySorting()` to `allMeta` before building tree
- Also sort within `PathSegmentItem` children

### Task 2: Sort Command + Toolbar Button
- Register `claudeHistory.sortConversations` in extension.ts
- QuickPick with 4 options
- Add to package.json commands + view/title menu
- Persist to globalState
- Restore on activate

### Task 3: Project Filter Command
- Register `claudeHistory.filterByProject` in extension.ts
- QuickPick from `historyService.getProjects()` + "All Projects" option
- Update `treeView.description` with active filter badge
- Add `claudeHistory.clearProjectFilter` command
- Persist/restore from globalState

### Task 4: Date Range Filter Command
- Add `dateRange` state to `ConversationTreeProvider` with `setDateRange()`
- Register `claudeHistory.filterByDate` in extension.ts
- QuickPick: All, Today, Last 7 Days, Last 30 Days
- Apply `applyFilters()` with both project + date in `getChildren`
- Persist/restore from globalState
- Show in treeView.description

### Task 5: Result Counter in Tree Title
- After every `allMeta` fetch, update `treeView.description` with count
- Format: `"X conversations"` or `"X of Y"` when filtered
- Track `totalConversationCount` in provider

### Task 6: Search Highlighting — Wire query to ConversationPanel
- Store active search query in extension.ts (variable)
- When `claudeHistory.openConversation` runs, call `panel.sendHighlightQuery(query)` if query active
- Add `sendHighlightQuery(query)` method to `ConversationPanel`

## File Changes

- `src/core/types.ts` — no changes needed (types already exist)
- `src/core/filters.ts` — no changes needed
- `src/providers/ConversationTreeProvider.ts` — add sort/date state, apply sorting+filtering
- `src/services/HistoryService.ts` — no changes needed
- `src/extension.ts` — add 4 new commands, persist/restore state, update treeView.description
- `package.json` — add commands + menus for sort, filterByProject, filterByDate, clearFilters
- `src/webview/ConversationPanel.ts` — add `sendHighlightQuery()` method
- `src/core/filters.test.ts` — add tests for date filter compositions (new test file ok)

## Success Criteria
- Sort button in toolbar opens QuickPick with 4 options; tree re-renders in chosen order
- filterByProject QuickPick filters correctly
- filterByDate QuickPick filters for Today/7d/30d
- Both filters compose (AND)
- All preferences persist across VS Code reloads
- Search terms highlighted when conversation opened while search active
