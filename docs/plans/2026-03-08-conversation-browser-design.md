# Conversation Browser — Design Document

**Date:** 2026-03-08
**Scope:** Folder tree · Conversation list panel · Multi-tab viewer · Live session management

---

## 1. Overview

Replace the current flat/grouped tree (which mixes folders and conversation items) with a three-layer UX:

| Layer | Location | Content |
|---|---|---|
| Folder tree | Activity bar sidebar | Path segments only — no conversation items |
| Conversation list panel | `ViewColumn.One` | Active Claude sessions + browsable history with filters |
| Conversation viewer | `ViewColumn.Beside` | Full conversation; one tab per conversation |

---

## 2. Architecture

```
VS Code Extension Host
├── src/core/
│   └── (unchanged — platform-agnostic)
├── src/services/
│   └── HistoryService.ts         (unchanged)
├── src/providers/
│   └── ConversationTreeProvider.ts   (modified — folders only, arrow on leaf folders)
├── src/webview/
│   ├── protocol.ts               (unchanged — conversation viewer messages)
│   ├── listProtocol.ts           (NEW — conversation list panel messages)
│   ├── ConversationPanel.ts      (modified — multi-tab, Map<id, panel>)
│   └── ConversationListPanel.ts  (NEW — list panel factory, Map<folderPath, panel>)
├── src/webview-ui/               (unchanged — conversation viewer React app)
├── src/webview-ui-list/          (NEW — conversation list React app)
│   ├── main.tsx
│   ├── App.tsx
│   └── components/
│       ├── SessionCard.tsx
│       ├── ConversationCard.tsx
│       └── FilterBar.tsx
└── extension.ts                  (modified — wire openFolder, terminal lifecycle)

Build output
├── out/extension.js
├── out/webview/main.js           (conversation viewer bundle — unchanged)
└── out/webview-list/main.js      (NEW — conversation list bundle)
```

---

## 3. Folder Tree (modified)

**`ConversationTreeProvider`** becomes folders-only:

- `PathSegmentItem` nodes are unchanged (file-path tree with compaction)
- **`ConversationItem` is removed entirely from the tree**
- Leaf folders (nodes with `conversations.length > 0` AND no sub-folder children with conversations) show an inline `$(arrow-right)` action button
- Non-leaf folders with conversations also get the arrow (any folder that directly owns conversations)

```
▼ dev
  ▼ personal
    ▶ claude-search        → (3)
    ▶ vscode-extension     → (1)
  ▶ work
    ▶ api-service          → (7)
```

The arrow `→` is the `claudeHistory.openFolder` inline action, shown when `viewItem == pathSegmentWithConversations`.

---

## 4. Conversation List Panel

### 4.1 Panel lifecycle

`ConversationListPanel` manages a `Map<string, vscode.WebviewPanel>` keyed by `folderPath`.

- `openFolder(folderPath)` — if panel exists for path: `panel.reveal(ViewColumn.One)`; else create new
- One panel per folder; clicking a second folder's arrow replaces the content if the same panel is reused, or opens a second tab if a different folder
- `retainContextWhenHidden: true` so filter state survives tab switches

### 4.2 Layout (React)

```
┌────────────────────────────────────────┐
│  📁 ~/dev/personal/claude-search  (3) │  ← folder header
├────────────────────────────────────────┤
│  ● ACTIVE SESSIONS                     │  ← collapsible section
│  ┌──────────────────────────────────┐  │
│  │  🟢 Claude — claude-search  [↗] │  │  ← SessionCard
│  │  🟢 Claude — claude-search  [↗] │  │
│  └──────────────────────────────────┘  │
├────────────────────────────────────────┤
│  HISTORY  Sort: Recent ▾  Range: All ▾ │  ← FilterBar
│  ┌──────────────────────────────────┐  │
│  │  Can you help me debug…  5m ago  │  │  ← ConversationCard
│  │  Refactor the scanner…  2h ago   │  │
│  │  Add export feature…  yesterday  │  │
│  └──────────────────────────────────┘  │
└────────────────────────────────────────┘
```

### 4.3 Interactions

| Action | Result |
|---|---|
| Click `SessionCard` `↗` | `terminal.show()` — VS Code focuses that terminal |
| Click `ConversationCard` | `ConversationPanel.openConversation(id)` in `ViewColumn.Beside` |
| Change sort/filter | Filter applied client-side (all conversations already loaded) |
| Conversation panel closes | No effect on list panel |
| Terminal closes | `sessionClosed` message → `SessionCard` removed from list |

---

## 5. Message Protocol — List Panel

**`src/webview/listProtocol.ts`**

```typescript
// Extension Host → List Webview
export type ListExtensionMessage =
  | { type: 'loadFolder'; folderPath: string; conversations: ConversationMeta[] }
  | { type: 'sessionOpened'; session: SessionInfo }
  | { type: 'sessionClosed'; terminalId: number }
  | { type: 'sessionFocused'; terminalId: number }

// List Webview → Extension Host
export type ListWebviewMessage =
  | { type: 'ready' }
  | { type: 'openConversation'; id: string }
  | { type: 'focusSession'; terminalId: number }
  | { type: 'startSession'; folderPath: string }

export interface SessionInfo {
  terminalId: number      // vscode.Terminal.processId (stable per session)
  name: string            // display name
  folderPath: string
  startedAt: string       // ISO timestamp
}
```

---

## 6. Live Session Management

### 6.1 Starting a session

The list panel has a `＋ New Claude session` button. Clicking it sends `{ type: 'startSession', folderPath }`. Extension host:

```typescript
const terminal = vscode.window.createTerminal({ name: `Claude — ${basename}`, cwd: folderPath })
terminal.sendText('claude')
terminal.show()
// register in Map<Terminal, SessionInfo>
```

### 6.2 Terminal lifecycle bridge

Extension host registers once in `activate()`:

```typescript
vscode.window.onDidOpenTerminal(t => { /* check if Claude session, notify list panel */ })
vscode.window.onDidCloseTerminal(t => { /* look up session, send sessionClosed */ })
vscode.window.onDidChangeActiveTerminal(t => { /* send sessionFocused */ })
```

All active `ConversationListPanel` instances receive relevant events (only panels whose `folderPath` matches the session's `folderPath`).

### 6.3 Session tracking

```typescript
// Extension host
const sessions = new Map<vscode.Terminal, SessionInfo>()
```

`vscode.Terminal` has a `.processId: Thenable<number>` — resolved once on creation and stored as `terminalId` in `SessionInfo`. Used as the stable key in all messages.

---

## 7. Multi-tab Conversation Viewer (modified)

`ConversationPanel` changes from singleton (`currentPanel: ConversationPanel | undefined`) to a `Map<string, ConversationPanel>` keyed by conversation ID:

- `openConversation(context, id)` — if panel exists for `id`: `panel.reveal(ViewColumn.Beside)`; else create new in `ViewColumn.Beside`
- Each panel retains its own conversation state
- Panel title = truncated preview (first 30 chars)
- Tabs accumulate normally; VS Code tab management handles closing/splitting

---

## 8. Build Changes

`esbuild.js` adds a third bundle:

```javascript
// Conversation list webview
await esbuild.build({
  entryPoints: ['src/webview-ui-list/main.tsx'],
  bundle: true,
  platform: 'browser',
  outfile: 'out/webview-list/main.js',
  // ... same options as existing webview bundle
})
```

`tsconfig.webview.json` updated to include both webview entry trees.

---

## 9. Package.json Changes

```jsonc
// New command
{ "command": "claudeHistory.openFolder", "title": "Claude History: Open Folder", "icon": "$(arrow-right)" }

// New menu entry — inline on pathSegmentWithConversations
{
  "command": "claudeHistory.openFolder",
  "when": "view == claudeHistoryView && viewItem == pathSegmentWithConversations",
  "group": "inline"
}
```

`PathSegmentItem.contextValue` set to `"pathSegmentWithConversations"` only when `node.conversations.length > 0`.

---

## 10. Stage Plan

| Stage | What changes | New files |
|---|---|---|
| A | Folder tree: remove ConversationItem, set contextValue on leaf nodes | — |
| B | `listProtocol.ts` + `ConversationListPanel.ts` (skeleton, no React yet) | 2 |
| C | `webview-ui-list` React app (sessions + conversations + filters) | ~5 |
| D | Multi-tab `ConversationPanel` (Map-keyed) | — |
| E | Live session management (terminal lifecycle bridge) | — |
| F | Wire everything in `extension.ts`, build verification | — |

---

## 11. What Is NOT Changing

- `src/core/**` — zero changes
- `src/services/HistoryService.ts` — zero changes
- `src/webview/ConversationPanel.ts` internals (HTML template, message handling) — modified only for multi-tab keying
- `src/webview-ui/**` — zero changes (conversation viewer React app is unchanged)
- All 20 existing Vitest tests — continue passing
