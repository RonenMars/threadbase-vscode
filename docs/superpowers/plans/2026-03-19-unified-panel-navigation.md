# Unified Panel Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the two-panel split-screen model (ConversationListPanel + ConversationPanel opening in separate VS Code tabs) with a single unified panel that navigates internally between a list view and a conversation view.

**Architecture:** A new `ClaudeHistoryPanel` class replaces both `ConversationListPanel` and `ConversationPanel`. It owns a single VS Code webview panel and manages view state internally (`list` vs `conversation`). The two separate React apps (`webview-ui` and `webview-ui-list`) are merged into one entry point with an `App.tsx` router that conditionally renders either `<ListView>` or `<ConversationView>`. A new VS Code setting `claudeHistory.folderNavigation` (`sameTab` | `newTab`) controls whether clicking a new folder reuses the open panel or opens a fresh tab.

**Tech Stack:** TypeScript, VS Code Extension API, React 18, esbuild, Tailwind CSS

---

## File Map

### Files to Create
| File | Purpose |
|------|---------|
| `src/webview/unifiedProtocol.ts` | Merged message types (replaces `protocol.ts` + `listProtocol.ts`) |
| `src/webview/ClaudeHistoryPanel.ts` | Unified panel class (replaces `ConversationListPanel.ts` + `ConversationPanel.ts`) |
| `src/webview-ui/ListView.tsx` | List view React component (extracted from `webview-ui-list/App.tsx`) |
| `src/webview-ui/ConversationView.tsx` | Conversation view React component (extracted from `webview-ui/App.tsx`) |

### Files to Modify
| File | Changes |
|------|---------|
| `src/webview-ui/vscodeApi.ts` | Change import from old `protocol` to `unifiedProtocol` |
| `src/webview-ui-list/vscodeApi.ts` | Replace eager `acquireVsCodeApi()` with lazy re-export to avoid double-call in unified bundle |
| `src/webview-ui/App.tsx` | Becomes the view router (renders ListView or ConversationView) |
| `src/webview-ui/main.tsx` | Remove `React` explicit import (already auto-jsx) — likely no-op |
| `src/extension.ts` | Switch from two panel classes to `ClaudeHistoryPanel`; update terminal session routing |
| `esbuild.js` | Remove `webviewListOptions` build target |
| `package.json` | Add `claudeHistory.folderNavigation` to existing `configuration.properties` section |

### Files to Delete (after extension.ts is updated)
- `src/webview/ConversationListPanel.ts`
- `src/webview/ConversationPanel.ts`
- `src/webview/protocol.ts`
- `src/webview/listProtocol.ts`
- `src/webview-ui-list/App.tsx`
- `src/webview-ui-list/main.tsx`
- `src/webview-ui-list/types.ts`
- `src/webview-ui-list/vscodeApi.ts` *(only after updating list components' import path in cleanup)*
- `src/webview-ui-list/components/SessionCard.tsx`
- `src/webview-ui-list/components/FilterBar.tsx`
- `src/webview-ui-list/components/ConversationCard.tsx`
- `src/webview-ui-list/components/ErrorBoundary.tsx`

> **Note:** Components from `webview-ui-list/components/` are imported by the new `ListView.tsx` via cross-directory relative imports. esbuild resolves these correctly in a single bundle. Deletion happens in the final cleanup task only after the build passes.
>
> **Critical:** `webview-ui-list/vscodeApi.ts` calls `acquireVsCodeApi()` eagerly at module init (`const api = acquireVsCodeApi()`). When both `webview-ui/vscodeApi.ts` and `webview-ui-list/vscodeApi.ts` are bundled together, VS Code throws because `acquireVsCodeApi()` may only be called once. This must be fixed in Task 1 before any bundling.

---

## Task 1: Create Unified Protocol

**Files:**
- Create: `src/webview/unifiedProtocol.ts`

This file merges `protocol.ts` and `listProtocol.ts` into a single type set used by both `ClaudeHistoryPanel` (extension side) and the new React app (renderer side).

- [ ] **Step 1: Create the unified protocol file**

```typescript
// src/webview/unifiedProtocol.ts
import type { Conversation, ConversationMeta, SortOption, DateRangeOption, ExportFormat } from '../core/types'

export interface SessionInfo {
  terminalId: number
  name: string
  folderPath: string
  startedAt: string
}

// ── Extension Host → Webview ──────────────────────────────────────────────────

export type ExtensionMessage =
  // Navigation commands
  | { type: 'navigateToList'; folderPath: string; conversations: ConversationMeta[] }
  | { type: 'navigateToConversation'; conversation: Conversation; canGoBackToList: boolean }
  // List-view updates (may arrive while panel shows either view)
  | { type: 'loadPreferences'; sortBy: SortOption; dateRange: DateRangeOption; lockFilters: boolean }
  | { type: 'reveal' }
  | { type: 'sessionOpened'; session: SessionInfo }
  | { type: 'sessionClosed'; terminalId: number }
  | { type: 'sessionFocused'; terminalId: number }
  // Conversation-view updates
  | { type: 'highlightQuery'; query: string }
  | { type: 'navigationState'; canGoBack: boolean }

// ── Webview → Extension Host ──────────────────────────────────────────────────

export type WebviewMessage =
  | { type: 'ready' }
  // List view actions
  | { type: 'openConversation'; id: string }
  | { type: 'focusSession'; terminalId: number }
  | { type: 'startSession'; folderPath: string }
  | { type: 'setPreferences'; sortBy: SortOption; dateRange: DateRangeOption; lockFilters: boolean }
  // Conversation view actions
  | { type: 'goBackToList' }
  | { type: 'goBack' }
  | { type: 'copyMessage'; content: string }
  | { type: 'exportConversation'; format: ExportFormat }
  | { type: 'openExternal'; url: string }
  | { type: 'continueChat'; projectPath: string; sessionId: string; account?: string }
  | { type: 'openSubagent'; agentId: string }
  | { type: 'openTeamThread'; teamName: string }
```

- [ ] **Step 2: Update `src/webview-ui/vscodeApi.ts` to use unified protocol**

Change the import so the type accepts all messages from the unified protocol:

```typescript
// src/webview-ui/vscodeApi.ts
import type { WebviewMessage } from '../webview/unifiedProtocol'

interface VsCodeApi {
  postMessage(message: WebviewMessage): void
  getState(): unknown
  setState(state: unknown): void
}

declare function acquireVsCodeApi(): VsCodeApi

let _api: VsCodeApi | undefined

function getVsCodeApi(): VsCodeApi {
  if (!_api) {
    _api = acquireVsCodeApi()
  }
  return _api
}

export function postMessage(message: WebviewMessage): void {
  getVsCodeApi().postMessage(message)
}
```

- [ ] **Step 3: Update `src/webview-ui-list/vscodeApi.ts` to re-export from the unified one**

The original file calls `acquireVsCodeApi()` eagerly at module load (`const api = acquireVsCodeApi()`). When both vscodeApi modules are bundled into the same JS file, this causes a double-call which VS Code rejects at runtime.

Fix by replacing the file's content so it simply re-exports from the singleton in `webview-ui/vscodeApi.ts`:

```typescript
// src/webview-ui-list/vscodeApi.ts
export { postMessage } from '../webview-ui/vscodeApi'
```

This makes all existing `import { postMessage } from '../vscodeApi'` statements in `webview-ui-list/components/*.tsx` resolve to the same singleton — eliminating the double `acquireVsCodeApi()` call.

- [ ] **Step 4: Verify TypeScript compiles (types only — no runtime code yet)**

```bash
cd /Users/ronen/Desktop/dev/personal/threadbase/vscode-claude-code-manager
npx tsc --noEmit 2>&1 | head -20
```

Expected: errors only from _existing_ code that still imports the old protocols (those get fixed in later tasks). Zero errors in the new files.

- [ ] **Step 5: Commit**

```bash
git add src/webview/unifiedProtocol.ts src/webview-ui/vscodeApi.ts src/webview-ui-list/vscodeApi.ts
git commit -m "feat: add unified protocol and fix acquireVsCodeApi double-call in merged bundle"
```

---

## Task 2: Create ClaudeHistoryPanel

**Files:**
- Create: `src/webview/ClaudeHistoryPanel.ts`

This class replaces both `ConversationListPanel` and `ConversationPanel`. It owns a single VS Code `WebviewPanel` and handles all messages from the unified protocol. Static methods manage instances: one global instance in `sameTab` mode, a per-folder map in `newTab` mode.

- [ ] **Step 1: Create the panel class**

```typescript
// src/webview/ClaudeHistoryPanel.ts
import * as vscode from 'vscode'
import { basename } from 'path'
import { existsSync } from 'fs'
import { writeFile } from 'fs/promises'
import type { HistoryService } from '../services/HistoryService'
import type { Conversation, SortOption, DateRangeOption } from '../core/types'
import { buildExportContent } from '../core/export'
import type { ExtensionMessage, WebviewMessage, SessionInfo } from './unifiedProtocol'
import { generateNonce } from './utils'

export class ClaudeHistoryPanel {
  // sameTab mode: one shared instance
  static instance: ClaudeHistoryPanel | undefined
  // newTab mode: one per folder
  static readonly panels = new Map<string, ClaudeHistoryPanel>()

  private readonly panel: vscode.WebviewPanel
  private disposables: vscode.Disposable[] = []

  // Navigation state
  private currentFolderPath: string | undefined
  private currentConversation: Conversation | undefined
  private conversationNavHistory: Conversation[] = [] // subagent/team-thread nav stack
  private mapKey: string | undefined // key used in panels Map — may be folderPath or conversationId

  // Deps
  private service: HistoryService | undefined
  private onStartSession: ((folderPath: string) => void) | undefined
  private onFocusSession: ((terminalId: number) => void) | undefined

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
  ) {
    this.panel = panel
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables)
    this.panel.webview.onDidReceiveMessage(
      (msg: WebviewMessage) => this.handleMessage(msg),
      null,
      this.disposables,
    )
  }

  // ── Static factory ────────────────────────────────────────────────────────

  private static getNavSetting(): 'sameTab' | 'newTab' {
    return vscode.workspace
      .getConfiguration('claudeHistory')
      .get<'sameTab' | 'newTab'>('folderNavigation', 'sameTab')
  }

  private static createPanel(context: vscode.ExtensionContext, title: string): ClaudeHistoryPanel {
    const webviewPanel = vscode.window.createWebviewPanel(
      'claudeHistory',
      title,
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'out', 'webview')],
        retainContextWhenHidden: true,
      },
    )
    const instance = new ClaudeHistoryPanel(webviewPanel, context)
    webviewPanel.webview.html = instance.getHtmlContent(webviewPanel.webview)
    return instance
  }

  /** Open or navigate to a folder's conversation list. */
  static async openFolder(
    context: vscode.ExtensionContext,
    folderPath: string,
    service: HistoryService,
    onStartSession: (folderPath: string) => void,
    onFocusSession: (terminalId: number) => void,
  ): Promise<void> {
    const setting = ClaudeHistoryPanel.getNavSetting()

    let p: ClaudeHistoryPanel

    if (setting === 'newTab') {
      const existing = ClaudeHistoryPanel.panels.get(folderPath)
      if (existing) {
        existing.panel.reveal(vscode.ViewColumn.One)
        existing.panel.webview.postMessage({ type: 'reveal' } satisfies ExtensionMessage)
        return
      }
      p = ClaudeHistoryPanel.createPanel(context, `📁 ${basename(folderPath)}`)
      p.mapKey = folderPath
      ClaudeHistoryPanel.panels.set(folderPath, p)
    } else {
      // sameTab: reuse or create the one global instance
      if (!ClaudeHistoryPanel.instance) {
        ClaudeHistoryPanel.instance = ClaudeHistoryPanel.createPanel(context, `📁 ${basename(folderPath)}`)
      } else {
        ClaudeHistoryPanel.instance.panel.reveal(vscode.ViewColumn.One)
      }
      p = ClaudeHistoryPanel.instance
    }

    p.service = service
    p.onStartSession = onStartSession
    p.onFocusSession = onFocusSession
    await p.navigateToFolder(folderPath)
  }

  /** Open a conversation directly (e.g. clicked from tree, not via list). */
  static async openConversation(
    context: vscode.ExtensionContext,
    conversation: Conversation,
    service: HistoryService,
    fromFolderPath?: string,
  ): Promise<void> {
    const setting = ClaudeHistoryPanel.getNavSetting()
    let p: ClaudeHistoryPanel

    if (setting === 'newTab') {
      // For direct conversation open in newTab mode, key by conversation id
      const existing = ClaudeHistoryPanel.panels.get(conversation.id)
      if (existing) {
        existing.panel.reveal(vscode.ViewColumn.One)
        return
      }
      const preview = conversation.messages.find(m => m.type === 'user')?.content.slice(0, 14) ?? '…'
      p = ClaudeHistoryPanel.createPanel(context, `🤖 ${preview}`)
      p.mapKey = conversation.id
      ClaudeHistoryPanel.panels.set(conversation.id, p)
    } else {
      if (!ClaudeHistoryPanel.instance) {
        const preview = conversation.messages.find(m => m.type === 'user')?.content.slice(0, 14) ?? '…'
        ClaudeHistoryPanel.instance = ClaudeHistoryPanel.createPanel(context, `🤖 ${preview}`)
      } else {
        ClaudeHistoryPanel.instance.panel.reveal(vscode.ViewColumn.One)
      }
      p = ClaudeHistoryPanel.instance
    }

    p.service = service
    if (fromFolderPath) p.currentFolderPath = fromFolderPath
    await p.navigateToConversation(conversation)
  }

  // ── Navigation ────────────────────────────────────────────────────────────

  private async navigateToFolder(folderPath: string): Promise<void> {
    this.currentFolderPath = folderPath
    this.currentConversation = undefined
    this.conversationNavHistory = []
    this.panel.title = `📁 ${basename(folderPath)}`

    const prefs = this.context.globalState.get<{ sortBy?: SortOption; dateRange?: DateRangeOption; lockFilters?: boolean }>('listPreferences', {})
    this.panel.webview.postMessage({
      type: 'loadPreferences',
      sortBy: prefs.sortBy ?? 'recent',
      dateRange: prefs.dateRange ?? 'all',
      lockFilters: prefs.lockFilters ?? false,
    } satisfies ExtensionMessage)

    const all = await this.service!.getAllMeta()
    const conversations = all.filter(m => m.projectPath.replace(/\/$/, '') === folderPath.replace(/\/$/, ''))
    this.panel.webview.postMessage({
      type: 'navigateToList',
      folderPath,
      conversations,
    } satisfies ExtensionMessage)
  }

  private async navigateToConversation(conversation: Conversation): Promise<void> {
    this.currentConversation = conversation
    const preview = conversation.messages.find(m => m.type === 'user')?.content.replace(/\s+/g, ' ').trim().slice(0, 14) ?? '…'
    this.panel.title = `🤖 ${preview}`
    this.panel.webview.postMessage({
      type: 'navigateToConversation',
      conversation,
      canGoBackToList: this.currentFolderPath !== undefined,
    } satisfies ExtensionMessage)
  }

  // ── Message handling ──────────────────────────────────────────────────────

  private async handleMessage(msg: WebviewMessage): Promise<void> {
    switch (msg.type) {
      case 'ready': {
        // If we already have state (e.g. panel restored after being hidden), resend
        if (this.currentConversation) {
          // navigateToConversation already embeds canGoBackToList in the message
          await this.navigateToConversation(this.currentConversation)
          this.panel.webview.postMessage({
            type: 'navigationState',
            canGoBack: this.conversationNavHistory.length > 0,
          } satisfies ExtensionMessage)
        } else if (this.currentFolderPath) {
          await this.navigateToFolder(this.currentFolderPath)
        }
        break
      }

      case 'openConversation': {
        if (!this.service) break
        const conversation = await this.service.getConversation(msg.id)
        if (!conversation) break
        this.conversationNavHistory = []
        await this.navigateToConversation(conversation)
        this.panel.webview.postMessage({ type: 'navigationState', canGoBack: false } satisfies ExtensionMessage)
        break
      }

      case 'goBackToList': {
        if (this.currentFolderPath) {
          this.conversationNavHistory = []
          this.currentConversation = undefined
          await this.navigateToFolder(this.currentFolderPath)
        }
        break
      }

      case 'goBack': {
        const prev = this.conversationNavHistory.pop()
        if (!prev) break
        await this.navigateToConversation(prev)
        this.panel.webview.postMessage({
          type: 'navigationState',
          canGoBack: this.conversationNavHistory.length > 0,
        } satisfies ExtensionMessage)
        break
      }

      case 'openSubagent': {
        if (!this.service || !this.currentConversation) break
        const subagentPath = this.service.getFilePaths()
          .find(p => p.includes('/subagents/') && p.includes(msg.agentId))
        if (!subagentPath) break
        const subagent = await this.service.getConversation(subagentPath)
        if (!subagent) break
        this.conversationNavHistory.push(this.currentConversation)
        await this.navigateToConversation(subagent)
        this.panel.webview.postMessage({ type: 'navigationState', canGoBack: true } satisfies ExtensionMessage)
        break
      }

      case 'openTeamThread': {
        if (!this.service || !this.currentConversation) break
        const allMetas = await this.service.getAllMeta()
        const teamMeta = allMetas.find(m => m.teamName === msg.teamName && m.id !== this.currentConversation!.id)
        if (!teamMeta) {
          vscode.window.showInformationMessage(`No separate thread found for team "${msg.teamName}"`)
          break
        }
        const teamConv = await this.service.getConversation(teamMeta.id)
        if (!teamConv) break
        this.conversationNavHistory.push(this.currentConversation)
        await this.navigateToConversation(teamConv)
        this.panel.webview.postMessage({ type: 'navigationState', canGoBack: true } satisfies ExtensionMessage)
        break
      }

      case 'copyMessage':
        await vscode.env.clipboard.writeText(msg.content)
        vscode.window.showInformationMessage('Copied to clipboard')
        break

      case 'exportConversation': {
        if (!this.currentConversation) break
        const exported = buildExportContent(this.currentConversation, msg.format)
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(exported.defaultFilename),
          filters: { [msg.format]: [exported.extension] },
        })
        if (!uri) break
        try {
          await writeFile(uri.fsPath, exported.content, 'utf-8')
          vscode.window.showInformationMessage(`Exported to ${uri.fsPath}`)
        } catch (err) {
          vscode.window.showErrorMessage(`Export failed: ${String(err)}`)
        }
        break
      }

      case 'openExternal':
        vscode.env.openExternal(vscode.Uri.parse(msg.url))
        break

      case 'continueChat': {
        if (!this.currentConversation) break
        const terminalName = this.currentConversation.sessionName || msg.sessionId.slice(0, 8)
        let cwd = msg.projectPath
        if (!existsSync(cwd)) {
          const picked = await vscode.window.showOpenDialog({
            canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
            title: `Project folder not found: ${cwd}`,
            openLabel: 'Resume here',
          })
          if (!picked || picked.length === 0) break
          cwd = picked[0].fsPath
        }
        const terminal = vscode.window.createTerminal({ name: `Claude: ${terminalName}`, cwd })
        terminal.sendText(`claude --dangerously-skip-permissions --resume ${msg.sessionId}`)
        terminal.show()
        break
      }

      case 'focusSession':
        this.onFocusSession?.(msg.terminalId)
        break

      case 'startSession':
        this.onStartSession?.(msg.folderPath)
        break

      case 'setPreferences':
        await this.context.globalState.update('listPreferences', {
          sortBy: msg.sortBy,
          dateRange: msg.dateRange,
          lockFilters: msg.lockFilters,
        })
        break
    }
  }

  // ── Static broadcast helpers (used by extension.ts terminal lifecycle) ────

  private static getAllInstances(): ClaudeHistoryPanel[] {
    const out: ClaudeHistoryPanel[] = []
    if (ClaudeHistoryPanel.instance) out.push(ClaudeHistoryPanel.instance)
    for (const p of ClaudeHistoryPanel.panels.values()) out.push(p)
    return out
  }

  static notifySessionOpened(folderPath: string, session: SessionInfo): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      if (p.currentFolderPath === folderPath) {
        p.sendMessage({ type: 'sessionOpened', session })
      }
    }
  }

  static notifySessionClosed(folderPath: string, terminalId: number): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      if (p.currentFolderPath === folderPath) {
        p.sendMessage({ type: 'sessionClosed', terminalId })
      }
    }
  }

  static notifySessionFocused(folderPath: string, terminalId: number): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      if (p.currentFolderPath === folderPath) {
        p.sendMessage({ type: 'sessionFocused', terminalId })
      }
    }
  }

  static sendHighlightQueryToAll(query: string): void {
    for (const p of ClaudeHistoryPanel.getAllInstances()) {
      p.sendMessage({ type: 'highlightQuery', query })
    }
  }

  sendMessage(message: ExtensionMessage): void {
    this.panel.webview.postMessage(message)
  }

  // ── HTML ──────────────────────────────────────────────────────────────────

  private getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'main.js'),
    )
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'styles.css'),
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
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`
  }

  dispose(): void {
    if (ClaudeHistoryPanel.instance === this) {
      ClaudeHistoryPanel.instance = undefined
    }
    if (this.mapKey) ClaudeHistoryPanel.panels.delete(this.mapKey)
    this.panel.dispose()
    const disposables = this.disposables.splice(0)
    for (const d of disposables) d.dispose()
  }
}
```

- [ ] **Step 2: Verify compilation**

```bash
cd /Users/ronen/Desktop/dev/personal/threadbase/vscode-claude-code-manager
npx tsc --noEmit 2>&1 | grep "ClaudeHistoryPanel"
```

Expected: no errors referencing `ClaudeHistoryPanel.ts`. Other files may still have errors because they import the old panel classes — those get fixed in Task 5.

- [ ] **Step 3: Commit**

```bash
git add src/webview/ClaudeHistoryPanel.ts src/webview/unifiedProtocol.ts
git commit -m "feat: add ClaudeHistoryPanel — unified webview panel replacing two-tab model"
```

---

## Task 3: Create ListView React Component

**Files:**
- Create: `src/webview-ui/ListView.tsx`

This component is the list view extracted from `src/webview-ui-list/App.tsx`. It receives its data as props (conversations, sessions, preferences) from the parent App router — no direct message listening. It uses components from `webview-ui-list/components/` via relative imports (they stay in place for now).

- [ ] **Step 1: Create the component**

```tsx
// src/webview-ui/ListView.tsx
import { useState, useMemo, useRef, useEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { CSSProperties } from 'react'
import type { ConversationMeta, SortOption, DateRangeOption } from '../core/types'
import type { SessionInfo } from '../webview/unifiedProtocol'
import { postMessage } from './vscodeApi'
import { applyFilters } from '../core/filters'
import { SessionCard } from '../webview-ui-list/components/SessionCard'
import { ConversationCard } from '../webview-ui-list/components/ConversationCard'
import { FilterBar } from '../webview-ui-list/components/FilterBar'
import ErrorBoundary from '../webview-ui-list/components/ErrorBoundary'

const sectionHeader: CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  padding: '4px 12px',
  backgroundColor: 'var(--vscode-sideBarSectionHeader-background)',
  flexShrink: 0,
}
const sectionLabel: CSSProperties = {
  fontSize: 11, fontWeight: 600, textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--vscode-sideBarSectionHeader-foreground)',
}
const newSessionBtn: CSSProperties = {
  fontSize: 18, lineHeight: 1, background: 'none', border: 'none',
  cursor: 'pointer', color: 'var(--vscode-foreground)', padding: '0 2px',
}

interface Props {
  folderPath: string
  conversations: ConversationMeta[]
  sessions: SessionInfo[]
  focusedTerminalId: number | null
  sortBy: SortOption
  dateRange: DateRangeOption
  lockFilters: boolean
  onSortChange: (v: SortOption) => void
  onDateRangeChange: (v: DateRangeOption) => void
  onLockChange: (v: boolean) => void
}

export function ListView({
  folderPath, conversations, sessions, focusedTerminalId,
  sortBy, dateRange, lockFilters, onSortChange, onDateRangeChange, onLockChange,
}: Props) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(
    () => applyFilters(conversations, { sortBy, dateRange }),
    [conversations, sortBy, dateRange],
  )

  const grouped = useMemo(() => {
    const subagentsByParent = new Map<string, ConversationMeta[]>()
    const parents: ConversationMeta[] = []
    for (const meta of filtered) {
      if (meta.isSubagent && meta.parentSessionId) {
        const bucket = subagentsByParent.get(meta.parentSessionId) ?? []
        bucket.push(meta)
        subagentsByParent.set(meta.parentSessionId, bucket)
      } else {
        parents.push(meta)
      }
    }
    const result: ConversationMeta[] = []
    for (const parent of parents) {
      result.push(parent)
      const children = subagentsByParent.get(parent.id) ?? []
      children.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      for (const child of children) result.push(child)
    }
    return result
  }, [filtered])

  const virtualizer = useVirtualizer({
    count: grouped.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 80,
    overscan: 5,
  })

  const folderName = folderPath.split('/').filter(Boolean).pop() ?? folderPath

  return (
    <>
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

      <FilterBar sortBy={sortBy} dateRange={dateRange} onSortChange={onSortChange} onDateRangeChange={onDateRangeChange} lockFilters={lockFilters} onLockChange={onLockChange} />

      <ErrorBoundary>
        {grouped.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: 'var(--vscode-descriptionForeground)', fontSize: 13 }}>
            No conversations
          </div>
        ) : (
          <div ref={scrollContainerRef} style={{ flex: 1, overflowY: 'auto' }}>
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
              {virtualizer.getVirtualItems().map(item => (
                <div
                  key={item.key}
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start}px)` }}
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                >
                  <ConversationCard meta={grouped[item.index]} />
                </div>
              ))}
            </div>
          </div>
        )}
      </ErrorBoundary>
    </>
  )
}
```

- [ ] **Step 2: Verify esbuild can resolve the cross-directory imports**

```bash
cd /Users/ronen/Desktop/dev/personal/threadbase/vscode-claude-code-manager
node esbuild.js 2>&1 | tail -5
```

Expected: build succeeds (or only shows errors from React app imports that depend on the old protocol types — those get fixed in Task 4).

- [ ] **Step 3: Commit**

```bash
git add src/webview-ui/ListView.tsx
git commit -m "feat: add ListView component extracted from webview-ui-list for unified panel"
```

---

## Task 4: Create ConversationView React Component

**Files:**
- Create: `src/webview-ui/ConversationView.tsx`

This extracts the conversation rendering logic from `src/webview-ui/App.tsx` into a focused component. The current `App.tsx` content becomes this component; `App.tsx` becomes the router in Task 5.

- [ ] **Step 1: Read the full existing App.tsx to understand all state and JSX**

Read `src/webview-ui/App.tsx` completely to capture all state variables, callbacks, and JSX before extracting.

- [ ] **Step 2: Create the ConversationView component**

Create `src/webview-ui/ConversationView.tsx` with the conversation rendering extracted as a component that receives `conversation`, `highlightQuery`, `canGoBack`, and an `onGoBack` callback:

```tsx
// src/webview-ui/ConversationView.tsx
import React, { useState, useCallback, useRef, useMemo } from 'react'
import type { Conversation, ConversationMessage } from './types'
import { postMessage } from './vscodeApi'
import MessageContent from './components/MessageContent'
import ToolResultCard from './components/ToolResultCard'
import ToolInvocationBadge from './components/ToolInvocationBadge'
import MessageNavigation from './components/MessageNavigation'
import ErrorBoundary from './components/ErrorBoundary'
import TeamBadge from './components/TeamBadge'

// Copy ALL style objects from the current App.tsx (s.root, s.header, s.messages, etc.)
// [Keep them as-is from the original]

interface Props {
  conversation: Conversation
  highlightQuery: string
  canGoBack: boolean          // true when subagent/team-thread nav stack is non-empty
  canGoBackToList: boolean    // true when a folder list was the previous view
  onGoBack: () => void
}

export function ConversationView({ conversation, highlightQuery, canGoBack, canGoBackToList, onGoBack }: Props) {
  const [currentIndex, setCurrentIndex] = useState(
    Math.max(0, conversation.messages.filter(m => !m.isToolResult).length - 1)
  )
  const messageRefs = useRef<(HTMLDivElement | null)[]>([])
  const bottomRef = useRef<HTMLDivElement | null>(null)

  // Reset index when conversation changes
  React.useEffect(() => {
    setCurrentIndex(Math.max(0, conversation.messages.filter(m => !m.isToolResult).length - 1))
    messageRefs.current = []
    bottomRef.current?.scrollIntoView({ behavior: 'instant' })
  }, [conversation])

  const scrollToIndex = useCallback((index: number) => {
    const el = messageRefs.current[index]
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  // [Copy all remaining render logic from App.tsx — header, messages loop, navigation bar]
  // Replace the goBack button's onClick with the onGoBack prop
  // Replace any `postMessage({ type: 'goBack' })` inline → `onGoBack()`
  // The "Back" button in the header should call onGoBack() — see note below

  return (
    <div style={s.root}>
      {/* Header with optional Back button */}
      <div style={s.header}>
        <div style={s.headerTop}>
          {canGoBack && (
            <button onClick={onGoBack} style={{ /* back button style */ }}>
              ← Back
            </button>
          )}
          {/* rest of header content from App.tsx */}
        </div>
      </div>
      {/* Messages, navigation bar — copy from App.tsx */}
    </div>
  )
}
```

> **Implementation note:** Read the full `App.tsx` before writing this file. Copy all existing style objects and JSX verbatim — only change: (a) component signature to accept props, (b) remove the message listener `useEffect` (message handling moves to `App.tsx`), (c) `onGoBack` prop replaces `postMessage({ type: 'goBack' })` for the back-to-list action.
>
> The existing `goBack` (subagent/team nav) still calls `postMessage({ type: 'goBack' })` — that's for within-conversation navigation and is correct.
>
> The new "back to list" button calls `onGoBack()` which triggers `postMessage({ type: 'goBackToList' })` from the parent router.

- [ ] **Step 3: Verify it compiles**

```bash
npx tsc --noEmit 2>&1 | grep "ConversationView"
```

Expected: no errors from `ConversationView.tsx`.

- [ ] **Step 4: Commit**

```bash
git add src/webview-ui/ConversationView.tsx
git commit -m "feat: add ConversationView component extracted from App.tsx for unified panel"
```

---

## Task 5: Rewrite App.tsx as View Router

**Files:**
- Modify: `src/webview-ui/App.tsx`

This is the central task. `App.tsx` becomes the single message listener and view router, holding all shared state (sessions, preferences) and rendering either `<ListView>` or `<ConversationView>` based on the current view.

- [ ] **Step 1: Rewrite App.tsx**

```tsx
// src/webview-ui/App.tsx
import { useState, useEffect, useRef } from 'react'
import type { Conversation, ConversationMeta, SortOption, DateRangeOption } from './types'
import type { ExtensionMessage, SessionInfo } from '../webview/unifiedProtocol'
import { postMessage } from './vscodeApi'
import { ListView } from './ListView'
import { ConversationView } from './ConversationView'

type View =
  | { type: 'list'; folderPath: string; conversations: ConversationMeta[] }
  | { type: 'conversation'; conversation: Conversation }

export function App() {
  const [view, setView] = useState<View | null>(null)
  const [highlightQuery, setHighlightQuery] = useState('')
  const [canGoBack, setCanGoBack] = useState(false)          // subagent/team nav within conversation
  const [canGoBackToList, setCanGoBackToList] = useState(false) // back to folder list
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [focusedTerminalId, setFocusedTerminalId] = useState<number | null>(null)
  const [sortBy, setSortBy] = useState<SortOption>('recent')
  const [dateRange, setDateRange] = useState<DateRangeOption>('all')
  const [lockFilters, setLockFilters] = useState(false)
  const lockFiltersRef = useRef(false)
  const [prefsLoaded, setPrefsLoaded] = useState(false)

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const msg = event.data as ExtensionMessage
      switch (msg.type) {
        case 'navigateToList':
          setView({ type: 'list', folderPath: msg.folderPath, conversations: msg.conversations })
          setSessions([])
          setFocusedTerminalId(null)
          setCanGoBack(false)
          break

        case 'navigateToConversation':
          setView({ type: 'conversation', conversation: msg.conversation })
          setCanGoBackToList(msg.canGoBackToList)
          setCanGoBack(false) // reset subagent nav on new conversation load
          break

        case 'loadPreferences':
          setSortBy(msg.sortBy)
          setDateRange(msg.dateRange)
          lockFiltersRef.current = msg.lockFilters
          setLockFilters(msg.lockFilters)
          setPrefsLoaded(true)
          break

        case 'reveal':
          if (!lockFiltersRef.current) {
            setSortBy('recent')
            setDateRange('all')
          }
          break

        case 'sessionOpened':
          setSessions(prev => [...prev.filter(s => s.terminalId !== msg.session.terminalId), msg.session])
          break

        case 'sessionClosed':
          setSessions(prev => prev.filter(s => s.terminalId !== msg.terminalId))
          break

        case 'sessionFocused':
          setFocusedTerminalId(msg.terminalId)
          break

        case 'highlightQuery':
          setHighlightQuery(msg.query)
          break

        case 'navigationState':
          setCanGoBack(msg.canGoBack)
          break
      }
    }

    window.addEventListener('message', handler)
    postMessage({ type: 'ready' })
    return () => window.removeEventListener('message', handler)
  }, [])

  useEffect(() => {
    if (!prefsLoaded) return
    postMessage({ type: 'setPreferences', sortBy, dateRange, lockFilters })
  }, [sortBy, dateRange, lockFilters, prefsLoaded])

  if (!view) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--vscode-descriptionForeground)' }}>
        Loading…
      </div>
    )
  }

  const containerStyle = {
    display: 'flex', flexDirection: 'column' as const, height: '100vh',
    fontFamily: 'var(--vscode-font-family)', fontSize: 'var(--vscode-font-size)',
    color: 'var(--vscode-foreground)',
    backgroundColor: 'var(--vscode-editor-background)',
    overflow: 'hidden',
  }

  if (view.type === 'list') {
    return (
      <div style={containerStyle}>
        <ListView
          folderPath={view.folderPath}
          conversations={view.conversations}
          sessions={sessions}
          focusedTerminalId={focusedTerminalId}
          sortBy={sortBy}
          dateRange={dateRange}
          lockFilters={lockFilters}
          onSortChange={setSortBy}
          onDateRangeChange={setDateRange}
          onLockChange={(v) => { lockFiltersRef.current = v; setLockFilters(v) }}
        />
      </div>
    )
  }

  return (
    <div style={containerStyle}>
      <ConversationView
        conversation={view.conversation}
        highlightQuery={highlightQuery}
        canGoBack={canGoBack}
        canGoBackToList={canGoBackToList}
        onGoBack={() => postMessage({ type: 'goBackToList' })}
      />
    </div>
  )
}
```

- [ ] **Step 2: Build and verify**

```bash
node esbuild.js 2>&1
```

Expected: build succeeds with no errors. The unified `out/webview/main.js` now contains both list and conversation rendering.

- [ ] **Step 3: Smoke test in Extension Development Host**

Press `F5` in VS Code to launch the Extension Development Host. Click a folder in the sidebar tree. Verify:
- Conversations list renders in a single tab
- Clicking a conversation navigates within the same tab to the conversation view
- "Back" button returns to the list

- [ ] **Step 4: Commit**

```bash
git add src/webview-ui/App.tsx
git commit -m "feat: rewrite webview App.tsx as unified view router for list+conversation navigation"
```

---

## Task 6: Update extension.ts to Use ClaudeHistoryPanel

**Files:**
- Modify: `src/extension.ts`

Replace all references to `ConversationListPanel` and `ConversationPanel` with `ClaudeHistoryPanel`. Update the three places that route terminal session events.

- [ ] **Step 1: Update imports at top of extension.ts**

Replace:
```typescript
import { ConversationPanel } from './webview/ConversationPanel'
import { ConversationListPanel } from './webview/ConversationListPanel'
import type { SessionInfo } from './webview/listProtocol'
```

With:
```typescript
import { ClaudeHistoryPanel } from './webview/ClaudeHistoryPanel'
import type { SessionInfo } from './webview/unifiedProtocol'
```

- [ ] **Step 2: Update `startSession` function (lines ~120-130)**

Replace the `for...of ConversationListPanel.panels.values()` loop:
```typescript
// OLD
for (const panel of ConversationListPanel.panels.values()) {
  if (panel.folderPath === folderPath) {
    panel.sendMessage({ type: 'sessionOpened', session })
  }
}

// NEW
ClaudeHistoryPanel.notifySessionOpened(folderPath, session)
```

- [ ] **Step 3: Update `openConversation` command (lines ~299-313)**

Replace:
```typescript
await ConversationPanel.openConversation(context, conversation, historyService ?? undefined)
if (activeSearchQuery) {
  const panel = ConversationPanel.panels.get(conversation.id)
  panel?.sendHighlightQuery(activeSearchQuery)
}
```

With:
```typescript
await ClaudeHistoryPanel.openConversation(context, conversation, historyService)
if (activeSearchQuery) {
  ClaudeHistoryPanel.sendHighlightQueryToAll(activeSearchQuery)
}
```

- [ ] **Step 4: Update `openFolder` / `openLeafFolder` / `openFolderChildrenOnly` commands**

In each handler that calls `ConversationListPanel.openFolder(...)`, replace with:
```typescript
await ClaudeHistoryPanel.openFolder(context, folderPath, historyService, startSession, focusSession)
```

- [ ] **Step 5: Update `search` and `clearSearch` commands**

Replace any `for (const panel of ConversationPanel.panels.values())` loops with:
```typescript
ClaudeHistoryPanel.sendHighlightQueryToAll(query)
```

- [ ] **Step 6: Update terminal lifecycle listeners**

The two listeners (`onDidCloseTerminal`, `onDidChangeActiveTerminal`) currently iterate `ConversationListPanel.panels`. Replace with the static broadcast helpers:

```typescript
// onDidCloseTerminal
vscode.window.onDidCloseTerminal(terminal => {
  const session = sessions.get(terminal)
  if (!session) return
  sessions.delete(terminal)
  ClaudeHistoryPanel.notifySessionClosed(session.folderPath, session.terminalId)
})

// onDidChangeActiveTerminal
vscode.window.onDidChangeActiveTerminal(terminal => {
  if (!terminal) return
  const session = sessions.get(terminal)
  if (!session) return
  ClaudeHistoryPanel.notifySessionFocused(session.folderPath, session.terminalId)
})
```

- [ ] **Step 7: Verify full TypeScript compilation**

```bash
npx tsc --noEmit 2>&1
```

Expected: zero errors.

- [ ] **Step 8: Build**

```bash
node esbuild.js 2>&1
```

Expected: clean build.

- [ ] **Step 9: Commit**

```bash
git add src/extension.ts
git commit -m "feat: switch extension.ts to ClaudeHistoryPanel — removes two-tab model"
```

---

## Task 7: Add VS Code Setting to package.json

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Add the new property to the existing configuration**

`package.json` already has a `"configuration"` key under `"contributes"` with a `"properties"` object (line 114). Add the new property inside the existing `"properties"` object — **do not** add a second `"configuration"` key:

```json
"claudeHistory.folderNavigation": {
  "type": "string",
  "enum": ["sameTab", "newTab"],
  "enumDescriptions": [
    "Open all folder conversations in the same panel, replacing the current view",
    "Open each folder in a new editor tab"
  ],
  "default": "sameTab",
  "description": "Controls how folder clicks in the sidebar open conversation panels."
}
```

Add this as a sibling to the other existing properties inside `"contributes" > "configuration" > "properties"`.

- [ ] **Step 2: Verify package.json is valid JSON**

```bash
node -e "require('./package.json')" && echo "valid"
```

Expected: `valid`

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "feat: add claudeHistory.folderNavigation setting (sameTab/newTab)"
```

---

## Task 8: Update esbuild.js — Remove List Bundle Target

**Files:**
- Modify: `esbuild.js`

The `webview-ui-list` entry point is no longer needed. The unified app builds from `webview-ui/main.tsx` → `out/webview/main.js`.

- [ ] **Step 1: Remove webviewListOptions from esbuild.js**

Delete the `webviewListOptions` const and all references to it in the `build()` function:

```javascript
// DELETE this block:
const webviewListOptions = {
  entryPoints: ['src/webview-ui-list/main.tsx'],
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  jsx: 'automatic',
  outfile: 'out/webview-list/main.js',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
}

// In build(), change:
// watch mode: remove webListCtx
const [extCtx, webCtx] = await Promise.all([
  esbuild.context(extensionOptions),
  esbuild.context(webviewOptions),
])
await Promise.all([extCtx.watch(), webCtx.watch()])

// non-watch mode: remove webviewListOptions
await Promise.all([
  esbuild.build(extensionOptions),
  esbuild.build(webviewOptions),
])
```

- [ ] **Step 2: Full build to verify**

```bash
node esbuild.js 2>&1
```

Expected: clean build producing `out/extension.js`, `out/webview/main.js`, `out/webview/styles.css`. No `out/webview-list/` directory created.

- [ ] **Step 3: Smoke test in Extension Development Host**

Press `F5`. Test the full flow:
1. Click a folder → see conversation list in one panel
2. Click a conversation → view navigates to conversation in the same panel (no new tab)
3. Click "Back" (or "← Back to [folder]") → returns to list
4. Click a different folder from the sidebar → list updates in the same panel (sameTab default)
5. Change setting to `newTab` in VS Code settings and verify a new tab opens for each folder

- [ ] **Step 4: Commit**

```bash
git add esbuild.js
git commit -m "build: remove webview-list esbuild target — unified bundle replaces it"
```

---

## Task 9: Delete Obsolete Files

**Files to delete:**
- `src/webview/ConversationListPanel.ts`
- `src/webview/ConversationPanel.ts`
- `src/webview/protocol.ts`
- `src/webview/listProtocol.ts`
- `src/webview-ui-list/App.tsx`
- `src/webview-ui-list/main.tsx`
- `src/webview-ui-list/types.ts`
- `src/webview-ui-list/vscodeApi.ts`
- `src/webview-ui-list/components/SessionCard.tsx` (now imported from this path by ListView.tsx — **only delete after confirming imports have been updated**)
- `src/webview-ui-list/components/FilterBar.tsx`
- `src/webview-ui-list/components/ConversationCard.tsx`
- `src/webview-ui-list/components/ErrorBoundary.tsx`

> **Wait:** Before deleting `webview-ui-list/components/`, either (a) move them to `webview-ui/components/list/` and update the import paths in `ListView.tsx`, or (b) leave them in place since esbuild resolves cross-directory imports correctly and they're effectively part of the unified bundle. Option (b) is simpler and leaves less churn. Choose based on preference for final codebase tidiness.

**If choosing option (b) — keep components in place, delete only the app-level files:**

- [ ] **Step 1: Delete old app-level files**

```bash
rm src/webview/ConversationListPanel.ts
rm src/webview/ConversationPanel.ts
rm src/webview/protocol.ts
rm src/webview/listProtocol.ts
rm src/webview-ui-list/App.tsx
rm src/webview-ui-list/main.tsx
rm src/webview-ui-list/types.ts
rm src/webview-ui-list/vscodeApi.ts
```

- [ ] **Step 2: Verify build still passes**

```bash
npx tsc --noEmit 2>&1
node esbuild.js 2>&1
```

Expected: zero errors.

- [ ] **Step 3: Final smoke test**

Full end-to-end walkthrough: sidebar click → list → conversation → back → different folder → setting switch.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: remove obsolete ConversationListPanel, ConversationPanel, and webview-ui-list app files"
```

---

## Testing Checklist

Since webview panel code is tightly coupled to the VS Code API (and the project has no existing webview tests), verification is done manually in the Extension Development Host:

- [ ] Clicking a folder in the tree → shows conversation list in single panel (no split)
- [ ] Filter, sort, date range controls work in list view
- [ ] Clicking a conversation in the list → same panel navigates to conversation view
- [ ] "← Back" button in conversation view → returns to list for the same folder
- [ ] Sessions (active Claude terminals) show up in the list header
- [ ] "Continue Chat" in conversation view → opens a VS Code terminal
- [ ] Subagent navigation (clicking agent links within a conversation) works
- [ ] Team thread navigation works
- [ ] Export conversation (Markdown/JSON/text) works
- [ ] `Cmd+F` search highlights still work in conversation view
- [ ] `claudeHistory.folderNavigation = newTab` → each folder click opens new tab
- [ ] `claudeHistory.folderNavigation = sameTab` → reuses existing tab
- [ ] Clicking a conversation directly from the sidebar tree (not via list) works

---

## Notes & Edge Cases

**sameTab `dispose()` cleanup:** When the single global instance panel is closed by the user, `ClaudeHistoryPanel.instance` is set to `undefined`. The next folder click creates a fresh panel. This is correct.

**newTab dispose cleanup:** The `dispose()` method deletes from `panels` by `currentFolderPath`. If the user navigated from list to conversation, `currentFolderPath` is still set correctly. However, panels keyed by `conversation.id` (when opened directly from tree in newTab mode) use a different key — the `dispose()` handles both via the two `panels.delete()` calls.

**`ready` message race:** When VS Code restores a hidden panel (due to `retainContextWhenHidden: true`), the webview may fire `ready` again. The `handleMessage('ready')` handler resends the current state, preventing a blank panel on restore.

**openFolderChildrenOnly:** If this command also exists in `extension.ts` (it does, at line ~390), apply the same `ClaudeHistoryPanel.openFolder(...)` replacement as the other folder commands.
