# Phase 3 Plan: Live Chat Badges + Result Counter + Settings Persistence

## Analysis of Existing Code

### Already Complete from Phase 1
- Result counter: `updateTreeDescription()` + `getConversationCounts()` on TreeProvider
- Settings persistence: globalState for sort, projectFilter, dateRange, searchQuery
- Restore on activate: all 4 preferences restored before first render
- `claudeHistory.clearAllFilters` command registered

### Remaining: Live Chat Badges

The TreeProvider renders `PathSegmentItem` nodes only (no individual `ConversationItem` in tree).
Conversations are stored in `PathSegmentItem.node.conversations`.

Live detection approach:
1. `ConversationScanner.getFilePaths()` returns all indexed JSONL file paths from `metadataCache`
2. `HistoryService.getFilePaths()` proxies this
3. `FileSystemWatcher` on `**/*.jsonl` in extension.ts
4. Debounce: each watcher event starts/resets a 5s timer per file
5. After timer fires: check if file mtime is within last 30s
6. Maintain `liveFilePaths: Set<string>` in extension.ts
7. A cleanup timer every 35s removes stale entries
8. `TreeProvider.setLiveConversations(ids: Set<string>)` stored in provider
9. `PathSegmentItem` constructor accepts `liveCount: number`; if > 0 sets `$(sync~spin)` icon

## File Changes

- `src/core/scanner.ts` — add `getFilePaths(): string[]` method
- `src/services/HistoryService.ts` — add `getFilePaths(): string[]` proxy
- `src/providers/ConversationTreeProvider.ts` — add `setLiveConversations()`, pass to PathSegmentItem
- `src/extension.ts` — add FileSystemWatcher + debounce + live tracking + cleanup timer

## Implementation Details

### Scanner.getFilePaths()
Returns all keys from `metadataCache` (which are file paths since id=filePath).

### TreeProvider changes
```ts
private liveConversationIds = new Set<string>()

setLiveConversations(ids: Set<string>): void {
  this.liveConversationIds = ids
  this._onDidChangeTreeData.fire()
}
```

`PathSegmentItem` needs to know if any of its conversations' ids are in the live set.
Pass `isLive: boolean` to constructor, then set appropriate icon.

### PathSegmentItem with live indicator
When `isLive`, set `iconPath = new vscode.ThemeIcon('sync~spin')` (spinning sync icon).

But PathSegmentItem doesn't have conversations directly passed — only the node.
TreeProvider's `getChildren` constructs `PathSegmentItem` and has access to both the node and `liveConversationIds`.

Solution: Pass `isLive: boolean` as third constructor arg to PathSegmentItem.

### Extension.ts Live Watcher
```ts
const liveFilePaths = new Map<string, number>() // filePath → last-modified timestamp
const pendingDebounce = new Map<string, ReturnType<typeof setTimeout>>()

const watcher = vscode.workspace.createFileSystemWatcher('**/*.jsonl')

function onFileChange(uri: vscode.Uri): void {
  const filePath = uri.fsPath
  // Clear existing debounce
  const existing = pendingDebounce.get(filePath)
  if (existing) clearTimeout(existing)
  // Set new debounce
  const timer = setTimeout(() => {
    pendingDebounce.delete(filePath)
    const now = Date.now()
    liveFilePaths.set(filePath, now)
    updateLiveConversations()
  }, 5000)
  pendingDebounce.set(filePath, timer)
}

watcher.onDidChange(onFileChange)
watcher.onDidCreate(onFileChange)
context.subscriptions.push(watcher)

function updateLiveConversations(): void {
  const now = Date.now()
  const LIVE_WINDOW = 30 * 1000 // 30s
  for (const [path, ts] of liveFilePaths) {
    if (now - ts > LIVE_WINDOW) liveFilePaths.delete(path)
  }
  const liveIds = new Set(liveFilePaths.keys())
  treeProvider.setLiveConversations(liveIds)
}

// Cleanup timer: runs every 35s to evict stale live entries
const cleanupTimer = setInterval(updateLiveConversations, 35000)
context.subscriptions.push({ dispose: () => clearInterval(cleanupTimer) })
```

## Success Criteria
- Live indicator appears within 5s of first write to a JSONL file
- Disappears within 35s of last write (cleanup timer)
- Result counter accurate under all filter states (already done)
- All sort/filter preferences survive reload (already done)
- clearAllFilters works (already done)
