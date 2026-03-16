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
5. UI updates: provider badge, provider filter, Codex auto-detection notification.

**Out of scope for Phase 1:** Continue.dev, OpenCode, Amazon Q, Aider, SQLite reading, the IntelliJ plugin, the Go CLI.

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
      HistoryService.ts    ← updated to use ProviderRegistry
    ...existing files unchanged...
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
- `resumeCommand()`: returns `"claude --resume " + session.id`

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

**`loadSession()`**: re-parse the file fully (matching by `id` from the `session_meta` block), populating `messages`.

**`resumeCommand()`**: returns `"codex resume " + session.id`.

---

## 5. HistoryService Changes

`HistoryService` gains a `ProviderRegistry` instance constructed in its constructor. `ClaudeProvider` is always registered. `CodexProvider` is registered only when `claudeHistory.enabledProviders` includes `"codex"`.

The public API surface of `HistoryService` changes minimally:
- `getAllMeta()` — return type changes from `Promise<ConversationMeta[]>` to `Promise<ProviderSession[]>`; calls `registry.getSessions()`
- `getConversation(id)` — unchanged signature; calls `registry.loadSession()`; return type changes to `Promise<ProviderSession | null>`
- `search()` — unchanged; operates on the merged session list
- `initialize()` / `rebuild()` — unchanged; re-scan all registered providers

The existing `ConversationScanner` and `SearchIndexer` remain instantiated and used internally by `ClaudeProvider`.

The `ProviderRegistry` is constructed **once** in `HistoryService`'s constructor. Both `ClaudeProvider` and `CodexProvider` are registered at startup (regardless of the `enabledProviders` setting); enablement is controlled at query time by reading `claudeHistory.enabledProviders` and passing it as `SessionFilter.providerIds` to `getSessions()`. The registry is not rebuilt when settings change — only the filter passed to `getSessions()` changes.

When `claudeHistory.enabledProviders` changes (via VS Code settings or the configure-providers command), `HistoryService` calls `rebuild()` with the updated filter, which re-scans providers and refreshes all consumers.

`ClaudeProvider` is always registered in the registry regardless of its `isAvailable()` result. If `~/.claude/` is absent, `scanSessions()` returns an empty array — no sessions, no error. The filter panel shows all registered providers; unchecking Claude hides Claude sessions even if the directory exists.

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
   - Either way: `globalState.update("threadbase.codexDetectionShown", true)`.

---

## 8. UI Changes

### Tree view — provider badge

`ConversationTreeProvider` currently works with `ConversationMeta` objects. As part of this change, it must be migrated to consume `ProviderSession` objects instead — since `HistoryService.getAllMeta()` now returns `ProviderSession[]`.

**Migration scope:**
- `buildFileTree(metas: ConversationMeta[])` → `buildFileTree(sessions: ProviderSession[])`. The `FileTreeNode` type stores `ConversationMeta` references; change these to `ProviderSession`.
- `ConversationItem` stores `public readonly meta: ConversationMeta`; change to `ProviderSession`. Update the constructor to read `session.title` (instead of `meta.preview`), `session.lastModified.toISOString()` (instead of `meta.timestamp`), and `session.id`.
- All call sites that pass `ConversationMeta` fields to tree item constructors must be updated to use the equivalent `ProviderSession` fields.

**Provider badge**: once migrated, `ConversationItem.description` appends ` · [codex]` or ` · [claude]` **only when multiple providers are enabled** (i.e. `enabledProviders.length > 1`). The existing `formatTimeAgo(timestamp)` portion of `description` is retained; the provider suffix is appended after it. When only Claude is enabled (default), the tree is visually unchanged.

### Filter panel — provider section

The existing filter panel gains a **Provider** section with one checkbox per registered provider (label = `provider.displayName`). Checking/unchecking a provider updates a local filter state that is passed as `SessionFilter.providerIds` to `registry.getSessions()`. Default: all enabled providers checked.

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
- New: `getAllMeta()` with Codex provider enabled merges sessions from both providers

---

## 11. Out of Scope

- Continue.dev, OpenCode, Amazon Q, Aider (Phase 2+)
- SQLite reading
- IntelliJ plugin, Go CLI (separate future specs)
- Electron app (`cc-history` — source not available)
- Renaming the extension from "Claude Code Manager"
- Full tool-call card rendering for Codex messages (shown as plain text in Phase 1)
