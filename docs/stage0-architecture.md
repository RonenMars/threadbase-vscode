# Architecture — VS Code Extension Migration

## Target Directory Structure

```
src/
  core/          ← platform-agnostic domain logic (no VS Code, no Electron imports)
    types.ts     ← shared types (PTY types removed)
    scanner.ts   ← ConversationScanner
    indexer.ts   ← SearchIndexer (FlexSearch)
    formatters.ts
    worktree-parser.ts
    execFileNoThrow.ts
    profiles.ts  ← NEW: profile load/save
    filters.ts   ← NEW: filter/sort logic
    export.ts    ← NEW: export content builder
  services/
    HistoryService.ts  ← orchestrates scanner+indexer for VS Code context
  providers/
    ConversationTreeProvider.ts  ← vscode.TreeDataProvider
  commands/      ← individual command implementations
  webview/
    ConversationPanel.ts  ← vscode.WebviewPanel factory
    protocol.ts           ← typed message contracts
  webview-ui/    ← React app (bundled separately, runs in sandboxed iframe)
    main.tsx
    App.tsx
    types.ts     ← re-export from core/types
    vscodeApi.ts ← acquireVsCodeApi() wrapper
    components/
      MessageContent.tsx
      ToolResultCard.tsx
      ToolInvocationBadge.tsx
      MessageNavigation.tsx
      tool-cards/  ← 7 cards, BashTerminalCard adapted (no xterm)
  extension.ts   ← activate/deactivate entry point
  test/
    fixtures/    ← JSONL test data (copied from source)
docs/
esbuild.js       ← builds extension host + webview bundle
package.json
tsconfig.json         ← extension host (CommonJS, node)
tsconfig.webview.json ← webview bundle (ESM, browser)
vitest.config.ts
```

## Electron → VS Code API Mapping

| Electron | VS Code |
|---|---|
| `ipcMain.handle(channel, fn)` | Method on `HistoryService` |
| `ipcRenderer.invoke(channel)` | `webview.postMessage(msg)` |
| `BrowserWindow` | `vscode.WebviewPanel` |
| `dialog.showSaveDialog` | `vscode.window.showSaveDialog` |
| `app.getPath('userData')` | `context.globalStorageUri.fsPath` |
| `mainWindow.webContents.send(event)` | `panel.webview.postMessage(msg)` |
| scan progress IPC push | `vscode.window.withProgress` |
| `node-pty` | Out of scope (Stage 8) |

## Types Dropped in Migration

- `PtySpawnOptions` — no PTY in stages 0-5
- `PtyStatus` — same
- `ChatInstance` — same
- `ClaudeProfile` type alias — replaced by `Profile.id`

## Webview Component Decisions

| Component | Decision | Reason |
|---|---|---|
| MessageContent | Port | react-markdown works in browser |
| ToolResultCard | Port | Pure React |
| ToolInvocationBadge | Port | Pure React |
| MessageNavigation | Port | Pure React |
| EditDiffCard | Port | Pure React |
| BashTerminalCard | Adapt | Remove xterm.js, use pre |
| GrepResultCard | Port | Pure React |
| GlobResultCard | Port | Pure React |
| ReadFileCard | Port | Pure React |
| WriteFileCard | Port | Pure React |
| GenericToolCard | Port | Pure React |
| ConversationView | Rewrite | Replace IPC with postMessage |
| ChatTerminal | Skip | xterm out of scope |
| ActiveChatList | Skip | Chat out of scope |
| WorktreesPanel | Skip | Out of scope stage 0-5 |
| ResultsList | Not ported | Replaced by TreeView |
| SearchBar | Not ported | Replaced by QuickPick |
| FilterPanel | Not ported | Replaced by QuickPick |
