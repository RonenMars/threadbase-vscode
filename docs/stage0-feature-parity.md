# Feature Parity Matrix — VS Code Extension Migration

## Scope: Stages 0–5

| Feature | Electron | VS Code | Status | Notes |
|---|---|---|---|---|
| Full-text search (FlexSearch) | ✅ | ✅ | Full parity | Core ported directly |
| Two-tier indexing (meta-first) | ✅ | ✅ | Full parity | HistoryService |
| Batched JSONL scanning | ✅ | ✅ | Full parity | ConversationScanner ported |
| Project filter | ✅ | ✅ | Full parity | QuickPick in search command |
| Date range filter | ✅ | ✅ | Full parity | Applied in HistoryService |
| Sort options | ✅ | ✅ | Full parity | Applied in HistoryService |
| Profile/account filter | ✅ | ✅ | Full parity | TreeView grouped by profile |
| Conversation list sidebar | ResultsList | TreeView | Redesign | VS Code native TreeView |
| Project grouping | ✅ | ✅ | Full parity | TreeView groups |
| Profile badges | ✅ | ✅ | Partial redesign | TreeView item description |
| Git branch badges | ✅ | Deferred | Deferred | Stage 7 |
| Markdown rendering | ✅ | ✅ | Full parity | react-markdown in webview |
| Syntax highlighted code | ✅ | ✅ | Full parity | react-markdown |
| Tool result cards | ✅ | ✅ | Full parity | Ported React components |
| Tool invocation badges | ✅ | ✅ | Full parity | Ported React component |
| Message navigation | ✅ | ✅ | Full parity | Ported React component |
| Token/model metadata | ✅ | ✅ | Full parity | Ported |
| Export conversation | ✅ | ✅ | Full parity | vscode.window.showSaveDialog |
| Copy message | ✅ | ✅ | Full parity | vscode.env.clipboard |
| xterm chat terminal | ✅ | Deferred | Deferred | Stage 8 |
| Multiple chat sessions | ✅ | Deferred | Deferred | Stage 8 |
| Profile CRUD management | ✅ | Deferred | Deferred | Stage 6 |
| Worktree management | ✅ | Deferred | Deferred | Stage 7 |
| Worktree detection | ✅ | Deferred | Deferred | Stage 7 |
| Settings (display mode, etc.) | ✅ | Deferred | Deferred | Stage 9 |
| Scan progress indicator | ✅ | ✅ | Full parity | vscode.window.withProgress |
| Manual refresh | ✅ | ✅ | Full parity | Command palette command |
| Dark theme | ✅ | ✅ | Full parity | VS Code theme variables |
| Virtualized list | ✅ | N/A | Dropped | TreeView handles natively |
| LRU conversation cache | ✅ | ✅ | Full parity | Kept in ConversationScanner |
| Debounced search | ✅ | ✅ | Full parity | In search command |
| SystemStats panel | ✅ | Deferred | Deferred | Status bar items |
| Active chat list | ✅ | Deferred | Deferred | Stage 8 |
