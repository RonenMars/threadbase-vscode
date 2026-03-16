# Multi-Assistant Support — Phase 1 (Codex CLI) Design Spec
**Date:** 2026-03-17
**Status:** Draft
**Scope:** VS Code extension (`vscode-claude-code-manager`) — pilot implementation

---

## 1. Overview

Add a provider abstraction layer to the VS Code extension so it can display sessions from multiple AI coding assistants alongside Claude Code sessions. Phase 1 introduces:

1. A shared package (`packages/threadbase-core`) defining the `AssistantProvider` interface and unified session types — reusable by the IntelliJ plugin and CLI in future phases.
2. A `ProviderRegistry` that merges sessions from all enabled providers.
3. `ClaudeProvider` — a thin wrapper around the existing `ConversationScanner`, preserving all current behavior.
4. `CodexProvider` — new provider for OpenAI Codex CLI sessions (`~/.codex/sessions/`).
5. UI updates: Codex CLI section in the session tree, provider filter, Codex auto-detection notification.

**Design principle for Phase 1:** All existing `HistoryService` methods, types, and consumers (`ConversationListPanel`, `ConversationPanel`, `applyFilters()`, webview protocol, `getProjects()`, `getFilePaths()`) are **completely unchanged**. Codex sessions are shown in a new separate section in the tree — not mixed with Claude sessions. A single new `HistoryService.getProviderSessions()` method bridges the new registry to the tree.

**Out of scope for Phase 1:** Continue.dev, OpenCode, Amazon Q, Aider, SQLite reading, the IntelliJ plugin, the Go CLI, full-text search for Codex sessions, Codex session detail view (ConversationPanel), ConversationListPanel changes.

---

## 2. Repository Structure

```
vscode-claude-code-manager/
  packages/
    threadbase-core/
      src/
        provider.ts        ← AssistantProvider interface
        session.ts         ← ProviderSession, ProviderMessage unified types
        registry.ts        ← ProviderRegistry class
        index.ts           ← re-exports all public symbols
      package.json         ← name: "@threadbase/core", private: true
      tsconfig.json        ← references root tsconfig
  src/
    core/
      providers/
        claude.ts          ← ClaudeProvider (wraps ConversationScanner)
        codex.ts           ← CodexProvider (new)
    services/
      HistoryService.ts    ← one new method added; all existing methods unchanged
    providers/
      ConversationTreeProvider.ts  ← Codex CLI section added; existing logic unchanged
    ...all other files unchanged...
  package.json             ← adds "@threadbase/core": "file:./packages/threadbase-core"
```

---

## 3. Shared Package: `packages/threadbase-core`

### 3.1 `session.ts` — Unified Session Model

```typescript
export interface ProviderSession {
  id: string;
  provider: string;               // "claude" | "codex" | future IDs
  projectPath: string;
  title: string;                  // first user message, or filename fallback
  messageCount: number;
  lastModified: Date;
  model?: string;
  gitBranch?: string;
  messages?: ProviderMessage[];   // undefined until loadSession() resolves
}

export interface ProviderMessage {
  role: "user" | "assistant";  // "tool" reserved for Phase 2
  content: string;
  toolNames?: string[];
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
}
```

### 3.2 `provider.ts` — AssistantProvider Interface

```typescript
import type { ProviderSession } from "./session";

export interface AssistantProvider {
  readonly id: string;            // stable, lowercase: "claude", "codex"
  readonly displayName: string;   // "Claude Code", "Codex CLI"
  isAvailable(): Promise<boolean>;
  scanSessions(): Promise<ProviderSession[]>;
  loadSession(session: ProviderSession): Promise<ProviderSession>;
  resumeCommand(session: ProviderSession): string | null;
}
```

### 3.3 `registry.ts` — ProviderRegistry

```typescript
import type { AssistantProvider } from "./provider";
import type { ProviderSession } from "./session";

export interface SessionFilter {
  providerIds?: string[];         // undefined = all enabled providers
}

export class ProviderRegistry {
  private providers: AssistantProvider[] = [];

  register(provider: AssistantProvider): void {
    this.providers.push(provider);
  }

  getProviders(): AssistantProvider[] {
    return [...this.providers];
  }

  async getSessions(filter?: SessionFilter): Promise<ProviderSession[]> {
    const active = filter?.providerIds
      ? this.providers.filter((p) => filter.providerIds!.includes(p.id))
      : this.providers;

    const settled = await Promise.allSettled(
      active.map((p) => p.scanSessions()),
    );

    const sessions: ProviderSession[] = [];
    for (const result of settled) {
      if (result.status === "fulfilled") {
        sessions.push(...result.value);
      }
      // rejected providers are silently skipped; callers can inspect via getProviders()
    }

    return sessions.sort(
      (a, b) => b.lastModified.getTime() - a.lastModified.getTime(),
    );
  }

  async loadSession(session: ProviderSession): Promise<ProviderSession> {
    const provider = this.providers.find((p) => p.id === session.provider);
    if (!provider) throw new Error(`No provider registered for "${session.provider}"`);
    return provider.loadSession(session);
  }
}
```

---

## 4. Extension Providers

### 4.1 `src/core/providers/claude.ts` — ClaudeProvider

Thin wrapper around the existing `ConversationScanner`. No changes to scanner internals.

- `id`: `"claude"`
- `displayName`: `"Claude Code"`
- `isAvailable()`: resolves `true` if `~/.claude/` directory exists, `false` otherwise. (Note: the existing codebase supports multiple Claude profiles via configured `configDir` paths; Phase 1 checks only the default `~/.claude/` for availability.)
- `scanSessions()`: calls `scanner.scanAllMeta()`, maps each `ConversationMeta` → `ProviderSession`:
  - `id` ← `meta.id` (the file path — must match the key used by `scanner.getConversation()`)
  - `provider` ← `"claude"`
  - `projectPath` ← `meta.projectPath`
  - `title` ← `meta.preview` (first message excerpt already computed by scanner)
  - `messageCount` ← `meta.messageCount`
  - `lastModified` ← `new Date(meta.timestamp)` (`ConversationMeta.timestamp` is an ISO string)
  - `model` ← `undefined` (not available on `ConversationMeta`; populated in `loadSession()`)
  - `gitBranch` ← `undefined` (not available on `ConversationMeta`; populated in `loadSession()`)
- `loadSession()`: calls `scanner.getConversation(session.id)`, maps result to `ProviderSession` with `messages`, `model`, and `gitBranch` populated
- `resumeCommand()`: returns `"claude --resume " + sessionUUID` where `sessionUUID` is derived as `session.id.split('/').pop()?.replace('.jsonl', '')` (the file basename without extension, which equals the Claude session UUID)

The existing LRU cache and incremental indexer remain entirely within `ConversationScanner`. `ClaudeProvider` does not replicate them.

### 4.2 `src/core/providers/codex.ts` — CodexProvider

**`isAvailable()`**: returns `true` if `~/.codex/sessions/` exists.

**Default scan path**: `~/.codex/sessions/` (recursive `.jsonl` glob). Path configurable via VS Code setting `claudeHistory.codexSessionsPath` (optional override, defaults to `~/.codex/sessions/`).

**JSONL line format** (Codex CLI rollout files):

| `type` field | Action |
|---|---|
| `session_meta` | Extract `id`, `cwd`, `model` for the session header |
| `event_msg` where `event.type === "human"` | User turn — `event.message.content` |
| `response_item` where `item.type === "message"` | Assistant turn — `item.content[].text` |
| `"TokenCount"` (exact string) | Attach `inputTokens`, `outputTokens` to preceding assistant message |
| anything else | Skip |

**Multi-session files**: A single `.jsonl` file may contain multiple `session_meta` lines (one per session). When a second `session_meta` line is encountered, the current session is finalized and a new session accumulator begins. `scanSessions()` may therefore return multiple `ProviderSession` objects from a single file.

**`scanSessions()`**: for each `.jsonl` file, parse lines to extract metadata only (no full message array). `title` = content of first `event_msg` human turn, truncated to 120 chars. `messageCount` = count of human + assistant turns. `lastModified` = file `mtime`. If a file contains multiple `session_meta` blocks, each produces a separate `ProviderSession`.

**Session ID → file path mapping**: Because Codex session IDs come from `session_meta.id` (not the file path), `CodexProvider` must maintain an internal `Map<string, string>` (`sessionId → filePath`) populated during `scanSessions()`. `loadSession()` uses this map to find the correct file. If the map is empty (i.e., `scanSessions()` has not been called), `loadSession()` throws an error. If two different files produce sessions with the same `session_meta.id` (unlikely but possible), the last file processed wins (last-write-wins, acceptable for Phase 1).

**`loadSession()`**: looks up `session.id` in the internal map to get the file path, re-parses that file fully, populates `messages`.

**`resumeCommand()`**: returns `"codex resume " + session.id`.

---

## 5. HistoryService Changes

`HistoryService` gains a `ProviderRegistry` instance constructed in its constructor. Both `ClaudeProvider` and `CodexProvider` are always registered at construction time. The `ProviderRegistry` is constructed **once** and never rebuilt.

**All existing `HistoryService` public methods are completely unchanged** — signatures, return types (`ConversationMeta[]`, `Conversation | null`, etc.), and implementations remain identical. The existing `ConversationScanner`, `SearchIndexer`, `getProjects()`, `getFilePaths()`, and all other functionality continue to work exclusively with Claude sessions.

**One new method is added:**

```typescript
async getProviderSessions(filter?: SessionFilter): Promise<ProviderSession[]> {
  return this.registry.getSessions(filter);
}
```

**One additional public method is added** (beyond `getProviderSessions`):

```typescript
// For the claudeHistory.resumeProviderSession command handler in extension.ts
getResumeCommand(session: ProviderSession): string | null {
  const provider = this.registry.getProviders().find(p => p.id === session.provider);
  return provider?.resumeCommand(session) ?? null;
}
```

`ConversationTreeProvider` calls `getProviderSessions({ providerIds: ["codex"] })` to populate the Codex CLI section.

**`onDidChangeProviderSessions` event**: `HistoryService` gains a `readonly onDidChangeProviderSessions: vscode.Event<void>` backed by a private `EventEmitter<void>`. It fires at the **end of `rebuild()`** only — not inside `initialize()` (the tree is not yet registered at cold boot). When `claudeHistory.enabledProviders` changes via settings or the configure-providers command, `HistoryService` calls `rebuild()` without an `onPartialReady` callback (the full tree refresh via the event is sufficient).

**Subscription setup**: `ConversationTreeProvider` subscribes to `onDidChangeProviderSessions` in its **constructor**. The returned `Disposable` is stored and disposed in `ConversationTreeProvider.dispose()`. On event, call `this._onDidChangeTreeData.fire(undefined)` to refresh the full tree.

`ClaudeProvider` is always registered regardless of `isAvailable()`. If `~/.claude/` is absent, `scanSessions()` returns an empty array silently.

---

## 6. Settings

### New VS Code settings (contributes to `package.json` `contributes.configuration`):

```jsonc
"claudeHistory.enabledProviders": {
  "type": "array",
  "items": { "type": "string" },
  "default": ["claude"],
  "description": "Active session providers. Available: claude, codex."
},
"claudeHistory.codexSessionsPath": {
  "type": "string",
  "default": "",
  "description": "Override path to Codex CLI sessions directory. Leave empty to use default (~/.codex/sessions/)."
}
```

### New command:

`claudeHistory.configureProviders` — opens a `vscode.window.showQuickPick` multi-select listing all registered providers. Toggling a provider updates `claudeHistory.enabledProviders` and triggers a refresh.

---

## 7. Auto-Detection Notification

On extension activation, after `HistoryService` initializes:

1. Check if `claudeHistory.enabledProviders` already includes `"codex"` → skip.
2. Check `globalState.get("threadbase.codexDetectionShown")` → if `true`, skip (notification shown once only).
3. Call `CodexProvider.isAvailable()`. If `true`:
   - Show info notification: *"Codex CLI sessions detected. Add to Threadbase session browser?"*
   - Buttons: **Enable**, **Not now**
   - On **Enable**: add `"codex"` to `enabledProviders` setting, trigger refresh.
   - Either way (including ESC/dismiss where `showInformationMessage` returns `undefined`): `globalState.update("threadbase.codexDetectionShown", true)`.

---

## 8. UI Changes

### Tree view — Codex CLI section

The existing `ConversationTreeProvider` logic (`buildFileTree`, `PathSegmentItem`, `ConversationItem`, `applyFilters`, `applySorting`, etc.) is **completely unchanged**. Codex sessions are displayed as a separate collapsible group at the bottom of the tree — not mixed with Claude sessions.

**Two new `TreeItem` subclasses** (add to `ConversationTreeProvider.ts`). **Update the `TreeNode` type alias** to include them:

```typescript
// Was: export type TreeNode = ConversationItem | PathSegmentItem | PlaceholderItem
export type TreeNode = ConversationItem | PathSegmentItem | PlaceholderItem | ProviderGroupItem | ProviderSessionItem;
```

1. **`ProviderGroupItem extends vscode.TreeItem`** — collapsible top-level label for a provider group.
   - `label` = provider `displayName` (e.g. `"Codex CLI"`)
   - `collapsibleState` = `vscode.TreeItemCollapsibleState.Expanded` (intentionally expanded by default so Codex sessions are immediately visible when the section first appears; VS Code will remember per-user collapse state on subsequent opens)
   - `iconPath` = `new vscode.ThemeIcon("terminal")` (terminal icon to distinguish from the Claude file-tree)
   - `contextValue` = `"providerGroup"`

2. **`ProviderSessionItem extends vscode.TreeItem`** — leaf item representing one Codex session.
   - `label` = `session.title`
   - `description` = `formatTimeAgo(session.lastModified.toISOString())` + ` [${session.messageCount}]` (uses the existing module-private `formatTimeAgo` function in the same file)
   - `tooltip` = `session.projectPath`
   - `iconPath` = `new vscode.ThemeIcon("comment-discussion")` (conversation icon, consistent with existing session items)
   - `command` = `{ command: "claudeHistory.resumeProviderSession", title: "Resume Session", arguments: [session] }`
   - `contextValue` = `"providerSession"`

**Changes to `getChildren()`:**

- When `element` is `undefined` (root): **after** building the existing Claude tree nodes, append a `ProviderGroupItem("Codex CLI")` **only if** `claudeHistory.enabledProviders` includes `"codex"`. If the user has toggled off the Codex section in the filter panel (see §8 filter panel below), skip the append.
- When `element` is a `ProviderGroupItem`: call `historyService.getProviderSessions({ providerIds: ["codex"] })` and return a `ProviderSessionItem` for each result.
- All other `getChildren()` branches are unchanged.
- The existing `_onDidChangeTreeData` emitter is already typed as `vscode.EventEmitter<TreeNode | undefined | void>` and uses the `TreeNode` alias — no emitter type change is needed. The emitter will automatically accept the new union members once `TreeNode` is widened.

**Refresh trigger:** In `ConversationTreeProvider`'s constructor, subscribe to `historyService.onDidChangeProviderSessions` and store the returned `Disposable`. On event, call `this._onDidChangeTreeData.fire(undefined)`. Dispose in `ConversationTreeProvider.dispose()`.

### New command: `claudeHistory.resumeProviderSession`

Registered in `extension.ts`. Takes a `ProviderSession` as its argument (passed from `ProviderSessionItem.command.arguments[0]`). Calls `historyService.getResumeCommand(session)` to get the terminal command string. If non-null, creates a new `vscode.window.createTerminal("Session Resume")` terminal, shows it, and sends the command string with `terminal.sendText(cmd)`.

### Filter panel — provider section

The existing filter panel gains a **Provider** section with a single checkbox: **Show Codex CLI sessions** (checked by default when `claudeHistory.enabledProviders` includes `"codex"`).

- Unchecking the Codex checkbox: `ConversationTreeProvider` stores a boolean `showCodex` flag (default: derived from `enabledProviders`). When false, `getChildren(undefined)` skips the `ProviderGroupItem` append. Claude sessions are always shown.
- Toggling the checkbox does NOT update the persistent `enabledProviders` setting — it is a per-session view filter only. The Claude section has no filter checkbox in Phase 1.

---

## 9. Error Handling

- If `CodexProvider.scanSessions()` throws (malformed file, permissions error), `ProviderRegistry` catches via `Promise.allSettled` and skips that provider's sessions. Claude sessions still load normally.
- If a Codex JSONL line is malformed (not valid JSON), skip that line and continue parsing the file.
- If `~/.codex/sessions/` doesn't exist at scan time (despite `isAvailable()` having returned `true`), return an empty session array without throwing.

---

## 10. Testing

### `packages/threadbase-core`
- `ProviderRegistry`: merge ordering (most recent first), provider filter, `Promise.allSettled` — one provider throwing doesn't abort others
- `ProviderRegistry.loadSession()`: routes to correct provider by `session.provider`; throws when provider is not registered

### `src/core/providers/claude.ts`
- `ConversationMeta` → `ProviderSession` field mapping (unit test with fixture meta objects)
- `isAvailable()` with and without `~/.claude/`

### `src/core/providers/codex.ts`
- Parse fixture `.jsonl`: `session_meta`, human turn, assistant turn, `TokenCount`
- Multi-session file (multiple `session_meta` blocks → separate sessions)
- Malformed line skipped, rest of file parsed
- `isAvailable()` false when `~/.codex/sessions/` absent
- `resumeCommand()` format

### `HistoryService`
- Existing tests pass unchanged (public API contract preserved)
- New: `getProviderSessions({ providerIds: ["codex"] })` returns only Codex sessions

### `ConversationTreeProvider`
- `getChildren(undefined)` includes `ProviderGroupItem` when Codex is in `enabledProviders`
- `getChildren(ProviderGroupItem)` returns `ProviderSessionItem[]`
- `getChildren(undefined)` excludes `ProviderGroupItem` when Codex is not enabled

---

## 11. Out of Scope

- Continue.dev, OpenCode, Amazon Q, Aider (Phase 2+)
- SQLite reading
- IntelliJ plugin, Go CLI (separate future specs)
- Electron app (`cc-history` — source not available)
- Renaming the extension from "Claude Code Manager"
- Full tool-call card rendering for Codex messages (shown as plain text in Phase 1)
- Codex session detail view in `ConversationPanel` (Phase 2 — requires `ProviderMessage[]` → `ConversationMessage[]` conversion)
- Full-text search for Codex sessions (Phase 2 — requires `SearchIndexer` extension)
- `ConversationListPanel`, `applyFilters()`, `getProjects()`, `getFilePaths()` changes (Phase 2)
