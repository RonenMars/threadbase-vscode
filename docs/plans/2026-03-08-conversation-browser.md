# Conversation Browser Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the mixed folder+conversation tree with a three-layer UX: folders-only sidebar tree → conversation list panel (ViewColumn.One) → multi-tab conversation viewer (ViewColumn.Beside), plus live Claude session management via VS Code terminals.

**Architecture:** The sidebar TreeView shows only path segments; folders with direct conversations display an `$(arrow-right)` inline action that opens `ConversationListPanel` in `ViewColumn.One`. Clicking a conversation there opens a per-conversation `WebviewPanel` tab in `ViewColumn.Beside`. Live Claude CLI sessions are VS Code terminals bridged to the list panel via terminal lifecycle events.

**Tech Stack:** TypeScript 5.3, React 18, VS Code API ^1.85.0, esbuild (three bundles), VS Code CSS variables for list UI theming.

**Source project (read-only reference):** `/Users/ronen/Desktop/dev/personal/claude-search`
**Target:** `/Users/ronen/Desktop/dev/personal/vscode-claude-code-manager`

---

## Task 1: Folder tree — remove conversations, set contextValue

**Files:**
- Modify: `src/providers/ConversationTreeProvider.ts`

**What changes:**
1. `PathSegmentItem` sets `contextValue = 'pathSegmentWithConversations'` when `node.conversations.length > 0`, else `'pathSegment'`
2. `getChildren(element instanceof PathSegmentItem)` returns only sub-folder `PathSegmentItem`s — no `ConversationItem`s
3. `getChildren(!element)` search mode: build tree from matching conversations and return `PathSegmentItem`s (no flat `ConversationItem` list)

**Step 1: Apply changes to PathSegmentItem constructor**

```typescript
// In PathSegmentItem constructor, replace:
this.contextValue = 'pathSegment'
// With:
this.contextValue = node.conversations.length > 0 ? 'pathSegmentWithConversations' : 'pathSegment'
```

**Step 2: Update getChildren for PathSegmentItem — remove ConversationItem loop**

```typescript
if (element instanceof PathSegmentItem) {
  const childDepth = element.depth + 1
  const results: TreeNode[] = []
  // Sub-folder children only — no ConversationItem loop
  const sortedFolders = Array.from(element.node.children.values())
    .sort((a, b) => b.totalConversations - a.totalConversations)
  for (const child of sortedFolders) {
    results.push(new PathSegmentItem(child, childDepth))
  }
  return results
}
```

**Step 3: Update search mode to return PathSegmentItems, not ConversationItems**

```typescript
// Root level, search mode
if (this.searchQuery) {
  const results = this.service.search(this.searchQuery, 100, this.projectFilter)
  const allMeta = await this.service.getAllMeta()
  const matchingMeta = results
    .map(r => allMeta.find(m => m.id === r.id))
    .filter((m): m is ConversationMeta => m !== undefined)
  const tree = compactTree(buildFileTree(matchingMeta))
  return Array.from(tree.children.values())
    .sort((a, b) => b.totalConversations - a.totalConversations)
    .map(node => new PathSegmentItem(node, 0))
}
```

**Step 4: Build and verify no TypeScript errors**

```bash
cd /Users/ronen/Desktop/dev/personal/vscode-claude-code-manager
/usr/local/bin/node esbuild.js 2>&1 | tail -5
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit 2>&1
```
Expected: build succeeds, zero TypeScript errors.

**Step 5: Commit**

```bash
git add src/providers/ConversationTreeProvider.ts
git commit -m "feat(tree): folders-only tree, contextValue on nodes with conversations"
```

---

## Task 2: Package.json — openFolder command + inline menu

**Files:**
- Modify: `package.json`

**What changes:**
1. Add `claudeHistory.openFolder` command with `$(arrow-right)` icon
2. Replace the existing `view/item/context` menu entry (currently wired to `conversation` contextValue) with one wired to `pathSegmentWithConversations`
3. Remove the old `claudeHistory.openConversation` menu entry (conversations are no longer in the tree)

**Step 1: Add new command to contributes.commands array**

```json
{
  "command": "claudeHistory.openFolder",
  "title": "Claude History: Open Folder",
  "icon": "$(arrow-right)"
}
```

**Step 2: Replace view/item/context menu entry**

Remove the existing entry:
```json
{
  "command": "claudeHistory.openConversation",
  "when": "view == claudeHistoryView && viewItem == conversation",
  "group": "inline"
}
```

Add the new entry:
```json
{
  "command": "claudeHistory.openFolder",
  "when": "view == claudeHistoryView && viewItem == pathSegmentWithConversations",
  "group": "inline"
}
```

**Step 3: Verify JSON is valid**

```bash
/usr/local/bin/node -e "require('./package.json'); console.log('valid')"
```
Expected: `valid`

**Step 4: Commit**

```bash
git add package.json
git commit -m "feat(package): openFolder command + inline menu on nodes with conversations"
```

---

## Task 3: List protocol types

**Files:**
- Create: `src/webview/listProtocol.ts`

**Step 1: Create the file**

```typescript
import type { ConversationMeta } from '../core/types'

export interface SessionInfo {
  terminalId: number   // vscode.Terminal.processId — stable per session
  name: string         // display label, e.g. "Claude — my-project"
  folderPath: string   // absolute path, used for panel matching
  startedAt: string    // ISO timestamp
}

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
```

**Step 2: Verify TypeScript**

```bash
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit 2>&1
```
Expected: zero errors.

**Step 3: Commit**

```bash
git add src/webview/listProtocol.ts
git commit -m "feat(protocol): add list panel typed message protocol"
```

---

## Task 4: ConversationPanel — multi-tab (Map-keyed)

**Files:**
- Modify: `src/webview/ConversationPanel.ts`

**What changes:** Replace singleton `currentPanel` with `Map<string, ConversationPanel>` keyed by conversation ID. Rename `createOrShow` → `openConversation`. Each panel opens in `ViewColumn.Beside`. On dispose, remove from map.

**Step 1: Replace singleton field with Map**

```typescript
// Replace:
static currentPanel: ConversationPanel | undefined
// With:
static readonly panels = new Map<string, ConversationPanel>()
```

**Step 2: Add conversationId field to class**

```typescript
private constructor(
  panel: vscode.WebviewPanel,
  private readonly context: vscode.ExtensionContext,
  private readonly conversationId: string,   // ← add this
) {
```

**Step 3: Update dispose() to delete from Map**

```typescript
dispose(): void {
  ConversationPanel.panels.delete(this.conversationId)   // ← was: currentPanel = undefined
  this.panel.dispose()
  const disposables = this.disposables.splice(0)
  for (const d of disposables) d.dispose()
}
```

**Step 4: Replace createOrShow with openConversation**

```typescript
static async openConversation(
  context: vscode.ExtensionContext,
  conversation: Conversation,
): Promise<void> {
  const existing = ConversationPanel.panels.get(conversation.id)
  if (existing) {
    existing.panel.reveal(vscode.ViewColumn.Beside)
    return
  }

  const panel = vscode.window.createWebviewPanel(
    'claudeHistoryConversation',
    'Claude Conversation',
    vscode.ViewColumn.Beside,
    {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(context.extensionUri, 'out', 'webview'),
      ],
      retainContextWhenHidden: true,
    },
  )

  const cp = new ConversationPanel(panel, context, conversation.id)
  ConversationPanel.panels.set(conversation.id, cp)
  panel.webview.html = cp.getHtmlContent(panel.webview)
  await cp.loadConversation(conversation)
}
```

**Step 5: Build and verify**

```bash
/usr/local/bin/node esbuild.js 2>&1 | tail -5
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit 2>&1
```
Expected: build succeeds. You will see a TypeScript error in extension.ts because it still calls `createOrShow` — that's expected and will be fixed in Task 9.

**Step 6: Commit**

```bash
git add src/webview/ConversationPanel.ts
git commit -m "feat(viewer): multi-tab ConversationPanel keyed by conversation ID"
```

---

## Task 5: ConversationListPanel factory

**Files:**
- Create: `src/webview/ConversationListPanel.ts`

**Step 1: Create the file with full implementation**

```typescript
import * as vscode from 'vscode'
import { basename } from 'path'
import type { HistoryService } from '../services/HistoryService'
import { ConversationPanel } from './ConversationPanel'
import type { ListExtensionMessage, ListWebviewMessage } from './listProtocol'

export class ConversationListPanel {
  static readonly panels = new Map<string, ConversationListPanel>()

  private readonly panel: vscode.WebviewPanel
  private disposables: vscode.Disposable[] = []

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    public readonly folderPath: string,
    private readonly service: HistoryService,
    private readonly onStartSession: (folderPath: string) => void,
    private readonly onFocusSession: (terminalId: number) => void,
  ) {
    this.panel = panel
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables)

    this.panel.webview.onDidReceiveMessage(
      async (message: ListWebviewMessage) => {
        switch (message.type) {
          case 'ready': {
            const all = await this.service.getAllMeta()
            const conversations = all.filter(m => m.projectPath === this.folderPath)
            const msg: ListExtensionMessage = {
              type: 'loadFolder',
              folderPath: this.folderPath,
              conversations,
            }
            this.panel.webview.postMessage(msg)
            break
          }
          case 'openConversation': {
            const conversation = await this.service.getConversation(message.id)
            if (conversation) {
              await ConversationPanel.openConversation(this.context, conversation)
            }
            break
          }
          case 'focusSession':
            this.onFocusSession(message.terminalId)
            break
          case 'startSession':
            this.onStartSession(message.folderPath)
            break
        }
      },
      null,
      this.disposables,
    )
  }

  static async openFolder(
    context: vscode.ExtensionContext,
    folderPath: string,
    service: HistoryService,
    onStartSession: (folderPath: string) => void,
    onFocusSession: (terminalId: number) => void,
  ): Promise<ConversationListPanel> {
    const existing = ConversationListPanel.panels.get(folderPath)
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.One)
      return existing
    }

    const panel = vscode.window.createWebviewPanel(
      'claudeHistoryList',
      `📁 ${basename(folderPath)}`,
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, 'out', 'webview-list'),
        ],
        retainContextWhenHidden: true,
      },
    )

    const listPanel = new ConversationListPanel(
      panel, context, folderPath, service, onStartSession, onFocusSession,
    )
    ConversationListPanel.panels.set(folderPath, listPanel)
    panel.webview.html = listPanel.getHtmlContent(panel.webview)
    return listPanel
  }

  /** Called by extension.ts terminal lifecycle listeners */
  sendMessage(message: ListExtensionMessage): void {
    this.panel.webview.postMessage(message)
  }

  private getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview-list', 'main.js'),
    )
    const nonce = generateNonce()
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none';
             script-src 'nonce-${nonce}';
             style-src ${webview.cspSource} 'unsafe-inline';
             img-src ${webview.cspSource} https: data:;
             font-src ${webview.cspSource};" />
  <title>Claude History</title>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  dispose(): void {
    ConversationListPanel.panels.delete(this.folderPath)
    this.panel.dispose()
    const disposables = this.disposables.splice(0)
    for (const d of disposables) d.dispose()
  }
}

function generateNonce(): string {
  let text = ''
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  for (let i = 0; i < 32; i++) text += possible.charAt(Math.floor(Math.random() * possible.length))
  return text
}
```

**Step 2: Build to verify no extension-host TypeScript errors**

```bash
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit 2>&1
```
Expected: errors only in extension.ts (missing imports/calls), none in ConversationListPanel.ts itself.

**Step 3: Commit**

```bash
git add src/webview/ConversationListPanel.ts
git commit -m "feat(list-panel): add ConversationListPanel factory with typed message handling"
```

---

## Task 6: Build config — third bundle + updated tsconfig

**Files:**
- Modify: `esbuild.js`
- Modify: `tsconfig.webview.json`

**Step 1: Add webview-list bundle to esbuild.js**

Add after `const webviewOptions = { ... }`:

```javascript
const webviewListOptions = {
  entryPoints: ['src/webview-ui-list/main.tsx'],
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  outfile: 'out/webview-list/main.js',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
}
```

Update the watch block:
```javascript
const [extCtx, webCtx, webListCtx] = await Promise.all([
  esbuild.context(extensionOptions),
  esbuild.context(webviewOptions),
  esbuild.context(webviewListOptions),
])
await Promise.all([extCtx.watch(), webCtx.watch(), webListCtx.watch()])
```

Update the build block:
```javascript
await Promise.all([
  esbuild.build(extensionOptions),
  esbuild.build(webviewOptions),
  esbuild.build(webviewListOptions),
])
```

**Step 2: Update tsconfig.webview.json — add list UI and needed core files**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2020", "DOM"],
    "jsx": "react-jsx",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": [
    "src/webview-ui/**/*",
    "src/webview-ui-list/**/*",
    "src/core/types.ts",
    "src/core/filters.ts",
    "src/webview/listProtocol.ts"
  ]
}
```

**Step 3: Create placeholder entry point so build doesn't fail (real file created in Task 8)**

```bash
mkdir -p /Users/ronen/Desktop/dev/personal/vscode-claude-code-manager/src/webview-ui-list/components
echo "// placeholder" > /Users/ronen/Desktop/dev/personal/vscode-claude-code-manager/src/webview-ui-list/main.tsx
```

**Step 4: Verify build still works**

```bash
/usr/local/bin/node esbuild.js 2>&1 | tail -8
```
Expected: all three bundles listed, no errors.

**Step 5: Commit**

```bash
git add esbuild.js tsconfig.webview.json src/webview-ui-list/main.tsx
git commit -m "chore(build): add webview-list bundle, expand webview tsconfig"
```

---

## Task 7: List React UI — foundation (vscodeApi, types, components)

**Files:**
- Create: `src/webview-ui-list/vscodeApi.ts`
- Create: `src/webview-ui-list/types.ts`
- Create: `src/webview-ui-list/components/ConversationCard.tsx`
- Create: `src/webview-ui-list/components/SessionCard.tsx`
- Create: `src/webview-ui-list/components/FilterBar.tsx`

**Step 1: Create vscodeApi.ts**

```typescript
import type { ListWebviewMessage } from '../webview/listProtocol'

declare function acquireVsCodeApi(): {
  postMessage(message: ListWebviewMessage): void
  getState(): unknown
  setState(state: unknown): void
}

const api = acquireVsCodeApi()
export const postMessage = (message: ListWebviewMessage): void => api.postMessage(message)
```

**Step 2: Create types.ts**

```typescript
export type * from '../core/types'
export type { SessionInfo, ListExtensionMessage, ListWebviewMessage } from '../webview/listProtocol'
```

**Step 3: Create components/ConversationCard.tsx**

```tsx
import type { ConversationMeta } from '../types'
import { postMessage } from '../vscodeApi'

interface Props { meta: ConversationMeta }

export function ConversationCard({ meta }: Props) {
  const label = meta.preview
    ? meta.preview.replace(/\s+/g, ' ').trim().slice(0, 80)
    : meta.sessionId.slice(0, 8)

  return (
    <div
      onClick={() => postMessage({ type: 'openConversation', id: meta.id })}
      onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--vscode-list-hoverBackground)')}
      onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
      style={{
        padding: '8px 12px',
        cursor: 'pointer',
        borderBottom: '1px solid var(--vscode-widget-border)',
        backgroundColor: 'transparent',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--vscode-foreground)' }}>
          {label}
        </span>
        <span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>
          {formatTimeAgo(meta.timestamp)}
        </span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', marginTop: 2 }}>
        {meta.messageCount} messages
      </div>
    </div>
  )
}

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const s = Math.floor(diffMs / 1000)
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (s < 60) return `${s}s ago`
  if (m < 60) return `${m}m ago`
  if (h < 24) { const r = m % 60; return r > 0 ? `${h}h ${r}m ago` : `${h}h ago` }
  if (d === 1) return 'yesterday'
  if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString()
}
```

**Step 4: Create components/SessionCard.tsx**

```tsx
import type { SessionInfo } from '../types'
import { postMessage } from '../vscodeApi'

interface Props { session: SessionInfo; isFocused: boolean }

export function SessionCard({ session, isFocused }: Props) {
  return (
    <div
      onClick={() => postMessage({ type: 'focusSession', terminalId: session.terminalId })}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        cursor: 'pointer',
        backgroundColor: isFocused
          ? 'var(--vscode-list-activeSelectionBackground)'
          : 'transparent',
        color: isFocused
          ? 'var(--vscode-list-activeSelectionForeground)'
          : 'var(--vscode-foreground)',
      }}
    >
      <span style={{ color: 'var(--vscode-terminal-ansiGreen)', fontSize: 10 }}>●</span>
      <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {session.name}
      </span>
      <span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>
        {formatElapsed(session.startedAt)}
      </span>
    </div>
  )
}

function formatElapsed(iso: string): string {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}
```

**Step 5: Create components/FilterBar.tsx**

```tsx
import type { SortOption, DateRangeOption } from '../types'

interface Props {
  sortBy: SortOption
  dateRange: DateRangeOption
  onSortChange: (v: SortOption) => void
  onDateRangeChange: (v: DateRangeOption) => void
}

const sel: React.CSSProperties = {
  backgroundColor: 'var(--vscode-dropdown-background)',
  color: 'var(--vscode-dropdown-foreground)',
  border: '1px solid var(--vscode-dropdown-border)',
  borderRadius: 2,
  padding: '2px 6px',
  fontSize: 12,
  cursor: 'pointer',
}

export function FilterBar({ sortBy, dateRange, onSortChange, onDateRangeChange }: Props) {
  return (
    <div style={{ display: 'flex', gap: 8, padding: '5px 12px', borderBottom: '1px solid var(--vscode-widget-border)', flexWrap: 'wrap', flexShrink: 0 }}>
      <select style={sel} value={sortBy} onChange={e => onSortChange(e.target.value as SortOption)}>
        <option value="recent">Recent</option>
        <option value="oldest">Oldest</option>
        <option value="most-messages">Most messages</option>
        <option value="least-messages">Fewest messages</option>
        <option value="alphabetical">Alphabetical</option>
      </select>
      <select style={sel} value={dateRange} onChange={e => onDateRangeChange(e.target.value as DateRangeOption)}>
        <option value="all">All time</option>
        <option value="today">Today</option>
        <option value="week">This week</option>
        <option value="month">This month</option>
      </select>
    </div>
  )
}
```

**Step 6: Build to verify component TypeScript**

```bash
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit --project tsconfig.webview.json 2>&1
```
Expected: zero errors (main.tsx is a placeholder, components are not yet assembled).

**Step 7: Commit**

```bash
git add src/webview-ui-list/
git commit -m "feat(list-ui): add vscodeApi, types, and React components for list panel"
```

---

## Task 8: List React app — App.tsx + main.tsx

**Files:**
- Create: `src/webview-ui-list/App.tsx`
- Modify: `src/webview-ui-list/main.tsx` (replace placeholder)

**Step 1: Create App.tsx**

```tsx
import { useState, useEffect, useMemo } from 'react'
import type { ConversationMeta, SortOption, DateRangeOption } from './types'
import type { SessionInfo, ListExtensionMessage } from './types'
import { postMessage } from './vscodeApi'
import { applyFilters } from '../core/filters'
import { SessionCard } from './components/SessionCard'
import { ConversationCard } from './components/ConversationCard'
import { FilterBar } from './components/FilterBar'

const sectionHeader: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '4px 12px',
  backgroundColor: 'var(--vscode-sideBarSectionHeader-background)',
  flexShrink: 0,
}

const sectionLabel: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--vscode-sideBarSectionHeader-foreground)',
}

const newSessionBtn: React.CSSProperties = {
  fontSize: 18,
  lineHeight: 1,
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  color: 'var(--vscode-foreground)',
  padding: '0 2px',
}

export default function App() {
  const [folderPath, setFolderPath] = useState('')
  const [conversations, setConversations] = useState<ConversationMeta[]>([])
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [focusedTerminalId, setFocusedTerminalId] = useState<number | null>(null)
  const [sortBy, setSortBy] = useState<SortOption>('recent')
  const [dateRange, setDateRange] = useState<DateRangeOption>('all')

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const msg = event.data as ListExtensionMessage
      switch (msg.type) {
        case 'loadFolder':
          setFolderPath(msg.folderPath)
          setConversations(msg.conversations)
          break
        case 'sessionOpened':
          setSessions(prev => [
            ...prev.filter(s => s.terminalId !== msg.session.terminalId),
            msg.session,
          ])
          break
        case 'sessionClosed':
          setSessions(prev => prev.filter(s => s.terminalId !== msg.terminalId))
          break
        case 'sessionFocused':
          setFocusedTerminalId(msg.terminalId)
          break
      }
    }
    window.addEventListener('message', handler)
    postMessage({ type: 'ready' })
    return () => window.removeEventListener('message', handler)
  }, [])

  const filtered = useMemo(
    () => applyFilters(conversations, { sortBy, dateRange }),
    [conversations, sortBy, dateRange],
  )

  const folderName = folderPath.split('/').filter(Boolean).pop() ?? folderPath

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'var(--vscode-font-family)', fontSize: 'var(--vscode-font-size)', color: 'var(--vscode-foreground)', backgroundColor: 'var(--vscode-editor-background)', overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--vscode-widget-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {folderName}
        </span>
        <span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>
          {conversations.length}
        </span>
      </div>

      {/* Active Sessions */}
      {sessions.length > 0 && (
        <>
          <div style={sectionHeader}>
            <span style={sectionLabel}>Active Sessions</span>
            <button style={newSessionBtn} title="New Claude session" onClick={() => postMessage({ type: 'startSession', folderPath })}>+</button>
          </div>
          {sessions.map(s => (
            <SessionCard key={s.terminalId} session={s} isFocused={s.terminalId === focusedTerminalId} />
          ))}
        </>
      )}

      {/* History */}
      <div style={sectionHeader}>
        <span style={sectionLabel}>History</span>
        {sessions.length === 0 && (
          <button style={newSessionBtn} title="New Claude session" onClick={() => postMessage({ type: 'startSession', folderPath })}>+</button>
        )}
      </div>

      <FilterBar sortBy={sortBy} dateRange={dateRange} onSortChange={setSortBy} onDateRangeChange={setDateRange} />

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 16, color: 'var(--vscode-descriptionForeground)', fontSize: 13 }}>
            No conversations found
          </div>
        ) : (
          filtered.map(m => <ConversationCard key={m.id} meta={m} />)
        )}
      </div>
    </div>
  )
}
```

**Step 2: Replace placeholder main.tsx**

```tsx
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
```

**Step 3: Build both bundles**

```bash
/usr/local/bin/node esbuild.js 2>&1 | tail -8
```
Expected: `out/extension.js`, `out/webview/main.js`, `out/webview-list/main.js` — all three listed.

**Step 4: TypeScript check for webview**

```bash
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit --project tsconfig.webview.json 2>&1
```
Expected: zero errors.

**Step 5: Commit**

```bash
git add src/webview-ui-list/App.tsx src/webview-ui-list/main.tsx
git commit -m "feat(list-ui): add App.tsx conversation list with sessions, history, and filters"
```

---

## Task 9: Session management in extension.ts

**Files:**
- Modify: `src/extension.ts`

**What changes:** Add `SessionInfo` tracking map, register terminal lifecycle listeners that bridge events to all matching `ConversationListPanel` instances, and add `startSession` + `focusSession` helper functions.

**Step 1: Add imports**

```typescript
import { basename } from 'path'
import { ConversationListPanel } from './webview/ConversationListPanel'
import { PathSegmentItem } from './providers/ConversationTreeProvider'
import type { SessionInfo } from './webview/listProtocol'
```

**Step 2: Add session state and helpers inside activate(), before command registration**

```typescript
const sessions = new Map<vscode.Terminal, SessionInfo>()

async function startSession(folderPath: string): Promise<void> {
  const name = `Claude — ${basename(folderPath)}`
  const terminal = vscode.window.createTerminal({ name, cwd: folderPath })
  terminal.sendText('claude')
  terminal.show()
  const terminalId = (await terminal.processId) ?? Date.now()
  const session: SessionInfo = { terminalId, name, folderPath, startedAt: new Date().toISOString() }
  sessions.set(terminal, session)
  for (const panel of ConversationListPanel.panels.values()) {
    if (panel.folderPath === folderPath) {
      panel.sendMessage({ type: 'sessionOpened', session })
    }
  }
}

function focusSession(terminalId: number): void {
  for (const [terminal, session] of sessions) {
    if (session.terminalId === terminalId) {
      terminal.show()
      break
    }
  }
}
```

**Step 3: Register terminal lifecycle listeners**

```typescript
context.subscriptions.push(
  vscode.window.onDidCloseTerminal(terminal => {
    const session = sessions.get(terminal)
    if (!session) return
    sessions.delete(terminal)
    for (const panel of ConversationListPanel.panels.values()) {
      if (panel.folderPath === session.folderPath) {
        panel.sendMessage({ type: 'sessionClosed', terminalId: session.terminalId })
      }
    }
  }),
  vscode.window.onDidChangeActiveTerminal(terminal => {
    if (!terminal) return
    const session = sessions.get(terminal)
    if (!session) return
    for (const panel of ConversationListPanel.panels.values()) {
      if (panel.folderPath === session.folderPath) {
        panel.sendMessage({ type: 'sessionFocused', terminalId: session.terminalId })
      }
    }
  }),
)
```

**Step 4: Wire openFolder command**

```typescript
context.subscriptions.push(
  vscode.commands.registerCommand(
    'claudeHistory.openFolder',
    async (item: PathSegmentItem | string) => {
      if (!historyService) return
      const folderPath = item instanceof PathSegmentItem ? item.node.fullPath : item
      await ConversationListPanel.openFolder(
        context,
        folderPath,
        historyService,
        startSession,
        focusSession,
      )
    },
  ),
)
```

**Step 5: Update the existing claudeHistory.openConversation command to use openConversation (not createOrShow)**

```typescript
// Replace createOrShow with openConversation:
vscode.commands.registerCommand('claudeHistory.openConversation', async (arg: ConversationItem | string) => {
  if (!historyService) return
  const id = arg instanceof ConversationItem ? arg.meta.id : arg
  const conversation = await historyService.getConversation(id)
  if (!conversation) {
    vscode.window.showErrorMessage('Conversation not found')
    return
  }
  ConversationPanel.openConversation(context, conversation)  // ← was createOrShow
})
```

**Step 6: Full build and TypeScript check**

```bash
/usr/local/bin/node esbuild.js 2>&1 | tail -8
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit 2>&1
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit --project tsconfig.webview.json 2>&1
```
Expected: all three pass with zero errors.

**Step 7: Run tests**

```bash
/usr/local/bin/node ./node_modules/.bin/vitest run 2>&1 | tail -10
```
Expected: 20 tests pass.

**Step 8: Commit**

```bash
git add src/extension.ts
git commit -m "feat(sessions): wire openFolder command, terminal lifecycle bridge, startSession/focusSession"
```

---

## Task 10: Final build verification + push

**Files:** none new

**Step 1: Full clean build**

```bash
cd /Users/ronen/Desktop/dev/personal/vscode-claude-code-manager
/usr/local/bin/node esbuild.js 2>&1
```
Expected output:
```
  out/extension.js       ~72kb
  out/webview/main.js    ~1.5mb
  out/webview-list/main.js  ~1.5mb
⚡ Done in <N>ms
```

**Step 2: TypeScript — extension host**

```bash
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit 2>&1
```
Expected: no output (zero errors).

**Step 3: TypeScript — both webview bundles**

```bash
/usr/local/bin/node ./node_modules/.bin/tsc --noEmit --project tsconfig.webview.json 2>&1
```
Expected: no output (zero errors).

**Step 4: All unit tests**

```bash
/usr/local/bin/node ./node_modules/.bin/vitest run 2>&1 | tail -5
```
Expected: `20 passed`.

**Step 5: Commit + push**

```bash
git add -A
git commit -m "chore: final build verification — conversation browser complete"
git push
```
