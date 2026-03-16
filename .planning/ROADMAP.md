# Roadmap — vscode-claude-code-manager (VS Code Extension)

## Milestone 1: Search, Filtering & Viewer Parity

**Goal:** Bring the VS Code extension to feature parity with the Electron app on the three axes that matter most for an IDE user: finding conversations quickly (search/filter/sort), reading them richly (tool cards, JSON), and staying aware of active Claude sessions (live badges, counters) — without adding anything that duplicates VS Code's built-in capabilities.

---

### Phase 1: Sort Options + Project & Date Filters + Search Highlighting

**Goal:** Users can narrow the conversation tree by project and date, sort it in multiple ways, and see their search terms highlighted — making it practical to find a specific conversation in a large history.

**Tasks:**

**Sort:**
- Add `SortOrder` enum to `src/core/` domain types (`RECENT`, `OLDEST`, `MOST_MESSAGES`, `ALPHA`)
- Persist active sort to `ExtensionContext.globalState`
- Apply sort in `ConversationTreeProvider` before building tree nodes
- Add "Sort Conversations" toolbar button to the tree view; show `QuickPick` with the four options
- Show active sort as a description badge on the tree view title

**Project filter:**
- Add `activeProjectFilter: string | undefined` state to `HistoryService`
- Register `claudeHistory.filterByProject` command: show `QuickPick` with all unique project names derived from scanned conversations
- Show active filter as a tree view title badge; add a clear-filter button that appears when a filter is active
- Apply filter in `ConversationTreeProvider` before rendering nodes

**Date range filter:**
- Add `DateRange` type (`ALL | TODAY | LAST_7 | LAST_30`) to domain types
- Register `claudeHistory.filterByDate` command: show `QuickPick` with the four presets
- Apply filter in `ConversationTreeProvider` alongside project filter (both compose as AND)
- Persist active date range to `globalState`

**Search highlighting:**
- Pass the active search query string from the extension host to the webview on each search
- In the webview React layer, wrap text content in `<mark>` elements where the query matches (case-insensitive substring, same logic as the indexer)
- Style `<mark>` with the VS Code highlight token color (`var(--vscode-editor-findMatchHighlightBackground)`)

**Success Criteria:**
- Sort toolbar button cycles through 4 options; tree re-renders in the chosen order
- "Filter by Project" QuickPick lists all scanned projects; selecting one hides other projects' conversations
- "Filter by Date" QuickPick filters correctly for Today / 7d / 30d; "All Time" clears
- Both filters compose: project + date both active narrows to the intersection
- Active filters and sort persist across VS Code window reloads
- Search terms are highlighted in message content in the webview

---

### Phase 2: Task Tool Cards + Collapsible JSON

**Goal:** Conversations that use Claude's Task and TodoWrite tools render meaningfully instead of falling through to the generic card, and long JSON outputs are collapsible rather than flooding the viewer.

**Tasks:**

**Task tool cards:**
- Add `TaskToolCard` React component to `src/webview-ui/components/` covering three states: `task_create` (shows task title + initial body), `task_update` (shows status change + diff), `task_complete` (shows completion marker)
- Wire `TaskToolCard` into the tool card dispatcher (`src/webview-ui/components/ToolCard.tsx` or equivalent) by matching `tool_use.name` values: `Task`, `TodoWrite`, `TodoRead`
- Style consistently with existing Edit/Bash tool cards

**Collapsible JSON:**
- Add `CollapsibleJson` React component: collapsed state shows the first line + `{…}` / `[…]` indicator with a character count; clicking expands to a syntax-highlighted pretty-print
- Apply `CollapsibleJson` to Bash tool card `stdout`/`stderr` when the content is valid JSON and exceeds 5 lines
- Apply `CollapsibleJson` to any tool result content with `type: "text"` that is valid JSON and exceeds 5 lines
- Default state: collapsed if content is >20 lines, expanded otherwise

**Success Criteria:**
- Conversations with Task/TodoWrite tool calls show the new card instead of the generic fallback
- Task card correctly differentiates create, update, and complete states
- JSON output in Bash cards is collapsed by default when >20 lines; click expands/collapses inline
- Collapsing/expanding does not affect scroll position

---

### Phase 3: Live Chat Badges + Result Counter + Settings Persistence

**Goal:** The extension surfaces real-time awareness of active Claude sessions and persists all user preferences so nothing resets between reloads.

**Tasks:**

**Live chat badges:**
- Add a file watcher (`vscode.workspace.createFileSystemWatcher`) on all scanned JSONL files
- When a JSONL file was modified within the last 30 s, mark the corresponding conversation node as "live"
- Show a live indicator (e.g. pulsing dot decoration or `$(sync~spin)` codicon) on the tree item
- Debounce watcher events at 5 s to avoid excessive re-renders
- Stop watcher on extension deactivate

**Result counter:**
- Show `"X conversations"` or `"X of Y conversations"` (when a filter is active) in the tree view title description
- Update counter reactively whenever filters, sort, or a rescan changes the result set

**Settings persistence:**
- Persist to `ExtensionContext.globalState`: active sort order, active project filter, active date range filter, last search query
- Restore all persisted values on extension activate before the first tree render
- Add `claudeHistory.clearAllFilters` command that resets all persisted filter state and refreshes the tree

**Success Criteria:**
- A conversation being actively written to by Claude shows a live indicator within 5 s of the first write
- Live indicator disappears within 35 s of the last write to the file
- Result counter in tree title reflects filter state accurately
- All sort/filter preferences survive VS Code reload and window close/reopen
- "Clear All Filters" command resets to default state (Most Recent, no project filter, All Time)
