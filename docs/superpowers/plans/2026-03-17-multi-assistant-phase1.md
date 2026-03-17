# Multi-Assistant Phase 1 (Codex CLI) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a provider abstraction layer to the VS Code extension so Codex CLI sessions appear in a separate tree section alongside Claude sessions, with auto-detection notification and a resume command.

**Architecture:** A private shared package (`packages/threadbase-core`) defines the `AssistantProvider` interface, `ProviderSession` types, and `ProviderRegistry`. The extension wraps these with `ClaudeProvider` and `CodexProvider`. `HistoryService` gains a registry + two new public methods; `ConversationTreeProvider` gains a separate Codex CLI tree section. All existing APIs are unchanged.

**Tech Stack:** TypeScript, VS Code extension API, Node.js `fs`, Vitest for tests.

**Spec:** `docs/superpowers/specs/2026-03-17-multi-assistant-phase1-design.md`

---

## File Map

**Create (new files):**
- `packages/threadbase-core/package.json` — private npm package descriptor
- `packages/threadbase-core/tsconfig.json` — TypeScript config for the package
- `packages/threadbase-core/src/session.ts` — `ProviderSession`, `ProviderMessage` interfaces
- `packages/threadbase-core/src/provider.ts` — `AssistantProvider` interface
- `packages/threadbase-core/src/registry.ts` — `ProviderRegistry` class + `SessionFilter`
- `packages/threadbase-core/src/index.ts` — re-exports all public symbols
- `packages/threadbase-core/src/registry.test.ts` — ProviderRegistry unit tests
- `src/core/providers/claude.ts` — `ClaudeProvider` wrapping `ConversationScanner`
- `src/core/providers/claude.test.ts` — ClaudeProvider unit tests
- `src/core/providers/codex.ts` — `CodexProvider` parsing Codex CLI JSONL files
- `src/core/providers/codex.test.ts` — CodexProvider unit tests
- `src/services/HistoryService.test.ts` — HistoryService.getProviderSessions test

**Modify (existing files):**
- `package.json` — add `@threadbase/core` dependency, add 2 settings, register 2 new commands
- `tsconfig.json` — add packages path to include + paths alias
- `vitest.config.ts` — add test include patterns + `@threadbase/core` resolve alias
- `src/services/HistoryService.ts` — add registry, `getProviderSessions`, `getResumeCommand`, `onDidChangeProviderSessions`
- `src/providers/ConversationTreeProvider.ts` — add `ProviderGroupItem`, `ProviderSessionItem`, update `TreeNode`, update `getChildren`, add `showCodex`, add `dispose`
- `src/extension.ts` — register `claudeHistory.resumeProviderSession` and `claudeHistory.configureProviders`, add Codex auto-detection

---

## Chunk 1: threadbase-core package scaffold + ProviderRegistry

### Task 1: threadbase-core package infrastructure

**Files:**
- Create: `packages/threadbase-core/package.json`
- Create: `packages/threadbase-core/tsconfig.json`
- Create: `packages/threadbase-core/src/session.ts`
- Create: `packages/threadbase-core/src/provider.ts`
- Create: `packages/threadbase-core/src/index.ts`
- Modify: `tsconfig.json`
- Modify: `vitest.config.ts`
- Modify: `package.json`

- [ ] **Step 1: Create `packages/threadbase-core/package.json`**

```json
{
  "name": "@threadbase/core",
  "version": "0.1.0",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts"
}
```

- [ ] **Step 2: Create `packages/threadbase-core/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "rootDir": "src",
    "outDir": "dist"
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 3: Create `packages/threadbase-core/src/session.ts`**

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

- [ ] **Step 4: Create `packages/threadbase-core/src/provider.ts`**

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

- [ ] **Step 5: Create `packages/threadbase-core/src/index.ts`**

```typescript
export type { ProviderSession, ProviderMessage } from "./session";
export type { AssistantProvider } from "./provider";
export { ProviderRegistry } from "./registry";
export type { SessionFilter } from "./registry";
```

- [ ] **Step 6: Update root `tsconfig.json` — add packages path and alias**

Replace the `include` array and add `paths` in `compilerOptions`:

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "moduleResolution": "node",
    "lib": ["ES2020"],
    "outDir": "out",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "sourceMap": true,
    "declaration": true,
    "paths": {
      "@threadbase/core": ["./packages/threadbase-core/src/index.ts"]
    }
  },
  "include": ["src/**/*", "packages/threadbase-core/src/**/*"],
  "exclude": ["src/webview-ui/**/*", "src/webview-ui-list/**/*", "node_modules", "out"]
}
```

- [ ] **Step 7: Update `vitest.config.ts` — add test patterns and path alias**

```typescript
import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/core/**/*.test.ts',
      'src/services/**/*.test.ts',
      'src/providers/**/*.test.ts',
      'packages/threadbase-core/src/**/*.test.ts',
    ],
    exclude: ['src/webview-ui/**', 'src/webview-ui-list/**'],
  },
  resolve: {
    alias: {
      '@threadbase/core': path.resolve(__dirname, './packages/threadbase-core/src/index.ts'),
    },
  },
})
```

- [ ] **Step 8: Add `@threadbase/core` to root `package.json` dependencies**

In `package.json`, add to `"dependencies"`:
```json
"@threadbase/core": "file:./packages/threadbase-core"
```

- [ ] **Step 9: Run `npm install` to create the symlink**

```bash
npm install
```

Expected: `node_modules/@threadbase/core -> ../../packages/threadbase-core` symlink created. No errors.

- [ ] **Step 10: Verify TypeScript compiles**

```bash
npx tsc --noEmit 2>&1 | head -20
```

Expected: No errors (or only pre-existing errors unrelated to new files).

- [ ] **Step 11: Commit**

```bash
git add packages/ tsconfig.json vitest.config.ts package.json package-lock.json
git commit -m "feat: add threadbase-core package scaffold (types + infra)"
```

---

### Task 2: ProviderRegistry

**Files:**
- Create: `packages/threadbase-core/src/registry.ts`
- Create: `packages/threadbase-core/src/registry.test.ts`

- [ ] **Step 1: Write the failing tests first**

Create `packages/threadbase-core/src/registry.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest'
import { ProviderRegistry } from './registry'
import type { AssistantProvider } from './provider'
import type { ProviderSession } from './session'

function makeSession(overrides: Partial<ProviderSession> = {}): ProviderSession {
  return {
    id: 'session-1',
    provider: 'test',
    projectPath: '/project',
    title: 'Test session',
    messageCount: 5,
    lastModified: new Date('2024-01-15T10:00:00Z'),
    ...overrides,
  }
}

function makeProvider(id: string, sessions: ProviderSession[]): AssistantProvider {
  return {
    id,
    displayName: id,
    isAvailable: async () => true,
    scanSessions: async () => sessions,
    loadSession: async (s) => s,
    resumeCommand: (s) => `${id} resume ${s.id}`,
  }
}

describe('ProviderRegistry', () => {
  describe('getSessions', () => {
    it('returns sessions from all registered providers sorted by lastModified desc', async () => {
      const registry = new ProviderRegistry()
      const older = makeSession({ id: 'old', provider: 'a', lastModified: new Date('2024-01-10') })
      const newer = makeSession({ id: 'new', provider: 'b', lastModified: new Date('2024-01-20') })
      registry.register(makeProvider('a', [older]))
      registry.register(makeProvider('b', [newer]))

      const result = await registry.getSessions()
      expect(result[0].id).toBe('new')
      expect(result[1].id).toBe('old')
    })

    it('filters to specified providerIds when filter provided', async () => {
      const registry = new ProviderRegistry()
      registry.register(makeProvider('claude', [makeSession({ id: 'c1', provider: 'claude' })]))
      registry.register(makeProvider('codex', [makeSession({ id: 'cx1', provider: 'codex' })]))

      const result = await registry.getSessions({ providerIds: ['codex'] })
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe('cx1')
    })

    it('continues with remaining providers when one throws', async () => {
      const registry = new ProviderRegistry()
      const broken: AssistantProvider = {
        id: 'broken',
        displayName: 'Broken',
        isAvailable: async () => true,
        scanSessions: async () => { throw new Error('disk error') },
        loadSession: async (s) => s,
        resumeCommand: () => null,
      }
      const good = makeProvider('good', [makeSession({ id: 'g1', provider: 'good' })])
      registry.register(broken)
      registry.register(good)

      const result = await registry.getSessions()
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe('g1')
    })
  })

  describe('loadSession', () => {
    it('routes to the correct provider by session.provider', async () => {
      const registry = new ProviderRegistry()
      const loaded = makeSession({ id: 'loaded', provider: 'codex', messages: [] })
      const provider = { ...makeProvider('codex', []), loadSession: async () => loaded }
      registry.register(provider)

      const session = makeSession({ id: 'loaded', provider: 'codex' })
      const result = await registry.loadSession(session)
      expect(result).toBe(loaded)
    })

    it('throws when no provider is registered for session.provider', async () => {
      const registry = new ProviderRegistry()
      const session = makeSession({ provider: 'unknown' })
      await expect(registry.loadSession(session)).rejects.toThrow('No provider registered for "unknown"')
    })
  })

  describe('getProviders', () => {
    it('returns a copy of registered providers', () => {
      const registry = new ProviderRegistry()
      registry.register(makeProvider('a', []))
      registry.register(makeProvider('b', []))
      const providers = registry.getProviders()
      expect(providers).toHaveLength(2)
      expect(providers.map(p => p.id)).toEqual(['a', 'b'])
    })
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run packages/threadbase-core/src/registry.test.ts
```

Expected: FAIL — `registry.ts` doesn't exist yet.

- [ ] **Step 3: Create `packages/threadbase-core/src/registry.ts`**

```typescript
import type { AssistantProvider } from "./provider";
import type { ProviderSession } from "./session";

export interface SessionFilter {
  providerIds?: string[];         // undefined = all registered providers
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
      // rejected providers are silently skipped
    }

    return sessions.sort(
      (a, b) => b.lastModified.getTime() - a.lastModified.getTime(),
    );
  }

  async loadSession(session: ProviderSession): Promise<ProviderSession> {
    const provider = this.providers.find((p) => p.id === session.provider);
    if (!provider) {
      throw new Error(`No provider registered for "${session.provider}"`);
    }
    return provider.loadSession(session);
  }
}
```

- [ ] **Step 4: Run tests — expect all to pass**

```bash
npx vitest run packages/threadbase-core/src/registry.test.ts
```

Expected: PASS — 6 tests pass.

- [ ] **Step 5: Run full test suite to confirm no regressions**

```bash
npm test
```

Expected: All existing tests still pass plus 6 new ProviderRegistry tests.

- [ ] **Step 6: Commit**

```bash
git add packages/threadbase-core/src/registry.ts packages/threadbase-core/src/registry.test.ts packages/threadbase-core/src/index.ts
git commit -m "feat: add ProviderRegistry with Promise.allSettled resilience"
```

---

## Chunk 2: Extension providers (ClaudeProvider + CodexProvider)

### Task 3: ClaudeProvider

**Files:**
- Create: `src/core/providers/claude.ts`
- Create: `src/core/providers/claude.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/core/providers/claude.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { homedir } from 'os'
import { join } from 'path'

// Mock fs/promises for isAvailable()
vi.mock('fs/promises', () => ({
  access: vi.fn(),
  stat: vi.fn(),
  readdir: vi.fn(),
}))

// Mock ConversationScanner — we only care about the interface, not internals
vi.mock('../scanner', () => ({
  ConversationScanner: vi.fn().mockImplementation(() => ({
    scanAllMeta: vi.fn().mockResolvedValue([]),
    getConversation: vi.fn().mockResolvedValue(null),
  })),
}))

import { access } from 'fs/promises'
import { ClaudeProvider } from './claude'
import type { ConversationMeta } from '../types'

const MOCK_META: ConversationMeta = {
  id: '/home/user/.claude/projects/-home-user-myapp/abc123.jsonl',
  filePath: '/home/user/.claude/projects/-home-user-myapp/abc123.jsonl',
  projectPath: '/home/user/myapp',
  projectName: 'myapp',
  sessionId: 'abc123',
  sessionName: 'fix-auth',
  timestamp: '2024-01-15T10:00:00Z',
  messageCount: 7,
  preview: 'How do I fix the auth flow?',
  contentSnippet: 'How do I fix the auth flow? Use JWT...',
  lastMessageSender: 'assistant',
  account: 'default',
}

describe('ClaudeProvider', () => {
  describe('identity', () => {
    it('has id "claude" and displayName "Claude Code"', () => {
      const provider = new ClaudeProvider([])
      expect(provider.id).toBe('claude')
      expect(provider.displayName).toBe('Claude Code')
    })
  })

  describe('isAvailable()', () => {
    it('returns true when ~/.claude/ exists', async () => {
      vi.mocked(access).mockResolvedValueOnce(undefined)
      const provider = new ClaudeProvider([])
      expect(await provider.isAvailable()).toBe(true)
    })

    it('returns false when ~/.claude/ does not exist', async () => {
      vi.mocked(access).mockRejectedValueOnce(new Error('ENOENT'))
      const provider = new ClaudeProvider([])
      expect(await provider.isAvailable()).toBe(false)
    })
  })

  describe('scanSessions()', () => {
    it('maps ConversationMeta fields to ProviderSession correctly', async () => {
      const { ConversationScanner } = await import('../scanner')
      vi.mocked(ConversationScanner).mockImplementationOnce(() => ({
        scanAllMeta: vi.fn().mockResolvedValue([MOCK_META]),
        getConversation: vi.fn(),
      } as any))

      const provider = new ClaudeProvider([])
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(1)
      const s = sessions[0]
      expect(s.id).toBe(MOCK_META.id)
      expect(s.provider).toBe('claude')
      expect(s.projectPath).toBe(MOCK_META.projectPath)
      expect(s.title).toBe(MOCK_META.preview)
      expect(s.messageCount).toBe(MOCK_META.messageCount)
      expect(s.lastModified).toEqual(new Date(MOCK_META.timestamp))
      expect(s.model).toBeUndefined()
      expect(s.gitBranch).toBeUndefined()
    })
  })

  describe('resumeCommand()', () => {
    it('extracts session UUID from file path basename', () => {
      const provider = new ClaudeProvider([])
      const session = {
        id: '/home/user/.claude/projects/foo/abc123.jsonl',
        provider: 'claude',
        projectPath: '/home/user/foo',
        title: 'Test',
        messageCount: 1,
        lastModified: new Date(),
      }
      expect(provider.resumeCommand(session)).toBe('claude --resume abc123')
    })
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/core/providers/claude.test.ts
```

Expected: FAIL — `claude.ts` doesn't exist yet.

- [ ] **Step 3: Create `src/core/providers/claude.ts`**

```typescript
import { access } from "fs/promises";
import { join } from "path";
import { homedir } from "os";
import type { AssistantProvider } from "@threadbase/core";
import type { ProviderSession, ProviderMessage } from "@threadbase/core";
import { ConversationScanner } from "../scanner";
import type { Profile, Conversation, ConversationMessage } from "../types";

export class ClaudeProvider implements AssistantProvider {
  readonly id = "claude";
  readonly displayName = "Claude Code";

  private scanner: ConversationScanner;

  constructor(profiles: Profile[]) {
    this.scanner = new ConversationScanner(profiles);
  }

  async isAvailable(): Promise<boolean> {
    try {
      await access(join(homedir(), ".claude"));
      return true;
    } catch {
      return false;
    }
  }

  async scanSessions(): Promise<ProviderSession[]> {
    const metas = await this.scanner.scanAllMeta();
    return metas.map((meta) => ({
      id: meta.id,
      provider: "claude",
      projectPath: meta.projectPath,
      title: meta.preview || meta.sessionId.slice(0, 8),
      messageCount: meta.messageCount,
      lastModified: new Date(meta.timestamp),
      model: undefined,
      gitBranch: undefined,
    }));
  }

  async loadSession(session: ProviderSession): Promise<ProviderSession> {
    const conversation = await this.scanner.getConversation(session.id);
    if (!conversation) return session;

    const messages: ProviderMessage[] = conversation.messages
      .filter((m) => m.type === "user" || m.type === "assistant")
      .map((m) => ({
        role: m.type as "user" | "assistant",
        content: m.content,
        toolNames: m.metadata?.toolUses,
        inputTokens: m.metadata?.inputTokens,
        outputTokens: m.metadata?.outputTokens,
        model: m.metadata?.model,
      }));

    return {
      ...session,
      messages,
      model: conversation.messages
        .map((m) => m.metadata?.model)
        .find(Boolean),
      gitBranch: conversation.messages
        .map((m) => m.metadata?.gitBranch)
        .find(Boolean),
    };
  }

  resumeCommand(session: ProviderSession): string | null {
    const uuid = session.id.split("/").pop()?.replace(".jsonl", "");
    if (!uuid) return null;
    return `claude --resume ${uuid}`;
  }
}
```

- [ ] **Step 4: Run tests — expect all to pass**

```bash
npx vitest run src/core/providers/claude.test.ts
```

Expected: PASS — all tests pass.

- [ ] **Step 5: Run full test suite**

```bash
npm test
```

Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/core/providers/claude.ts src/core/providers/claude.test.ts
git commit -m "feat: add ClaudeProvider wrapping ConversationScanner"
```

---

### Task 4: CodexProvider

**Files:**
- Create: `src/core/providers/codex.ts`
- Create: `src/core/providers/codex.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/core/providers/codex.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { join } from 'path'
import { tmpdir } from 'os'
import { writeFile, mkdir, rm } from 'fs/promises'
import { CodexProvider } from './codex'

// We use real temp files for these tests (no mocking needed for fs)

const FIXTURE_SINGLE_SESSION = [
  JSON.stringify({ type: 'session_meta', id: 'sess-001', cwd: '/home/user/myapp', model: 'gpt-4o' }),
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'How do I fix the auth flow?' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'You can use JWT tokens.' }] } }),
  JSON.stringify({ type: 'TokenCount', inputTokens: 150, outputTokens: 42 }),
].join('\n')

const FIXTURE_MULTI_SESSION = [
  JSON.stringify({ type: 'session_meta', id: 'sess-A', cwd: '/project/alpha', model: 'gpt-4o' }),
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'First question' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'First answer' }] } }),
  JSON.stringify({ type: 'session_meta', id: 'sess-B', cwd: '/project/beta', model: 'gpt-4o' }),
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'Second question' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'Second answer' }] } }),
].join('\n')

const FIXTURE_MALFORMED = [
  JSON.stringify({ type: 'session_meta', id: 'sess-ok', cwd: '/project', model: 'gpt-4o' }),
  'THIS IS NOT JSON {{{',
  JSON.stringify({ type: 'event_msg', event: { type: 'human', message: { content: 'Survived the malformed line' } } }),
  JSON.stringify({ type: 'response_item', item: { type: 'message', content: [{ text: 'Yes' }] } }),
].join('\n')

describe('CodexProvider', () => {
  let testDir: string

  beforeEach(async () => {
    testDir = join(tmpdir(), `codex-test-${Date.now()}`)
    await mkdir(testDir, { recursive: true })
  })

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  describe('isAvailable()', () => {
    it('returns true when sessions dir exists', async () => {
      const provider = new CodexProvider(testDir)
      expect(await provider.isAvailable()).toBe(true)
    })

    it('returns false when sessions dir does not exist', async () => {
      const provider = new CodexProvider(join(testDir, 'nonexistent'))
      expect(await provider.isAvailable()).toBe(false)
    })
  })

  describe('scanSessions()', () => {
    it('parses a single-session file into one ProviderSession', async () => {
      await writeFile(join(testDir, 'session1.jsonl'), FIXTURE_SINGLE_SESSION)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(1)
      const s = sessions[0]
      expect(s.id).toBe('sess-001')
      expect(s.provider).toBe('codex')
      expect(s.projectPath).toBe('/home/user/myapp')
      expect(s.title).toBe('How do I fix the auth flow?')
      expect(s.messageCount).toBe(2)   // 1 human + 1 assistant
    })

    it('parses a multi-session file into multiple ProviderSessions', async () => {
      await writeFile(join(testDir, 'multi.jsonl'), FIXTURE_MULTI_SESSION)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(2)
      expect(sessions.map(s => s.id)).toContain('sess-A')
      expect(sessions.map(s => s.id)).toContain('sess-B')
    })

    it('skips malformed lines and continues parsing', async () => {
      await writeFile(join(testDir, 'malformed.jsonl'), FIXTURE_MALFORMED)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()

      expect(sessions).toHaveLength(1)
      expect(sessions[0].id).toBe('sess-ok')
      expect(sessions[0].title).toBe('Survived the malformed line')
    })
  })

  describe('loadSession()', () => {
    it('populates messages from the JSONL file', async () => {
      await writeFile(join(testDir, 'session1.jsonl'), FIXTURE_SINGLE_SESSION)
      const provider = new CodexProvider(testDir)
      const sessions = await provider.scanSessions()
      const loaded = await provider.loadSession(sessions[0])

      expect(loaded.messages).toHaveLength(2)
      expect(loaded.messages![0].role).toBe('user')
      expect(loaded.messages![0].content).toBe('How do I fix the auth flow?')
      expect(loaded.messages![1].role).toBe('assistant')
      expect(loaded.messages![1].content).toBe('You can use JWT tokens.')
      expect(loaded.messages![1].inputTokens).toBe(150)
      expect(loaded.messages![1].outputTokens).toBe(42)
    })

    it('throws when scanSessions() has not been called', async () => {
      const provider = new CodexProvider(testDir)
      const session = {
        id: 'unknown-id',
        provider: 'codex',
        projectPath: '/x',
        title: 'Test',
        messageCount: 0,
        lastModified: new Date(),
      }
      await expect(provider.loadSession(session)).rejects.toThrow()
    })
  })

  describe('resumeCommand()', () => {
    it('returns "codex resume <id>"', () => {
      const provider = new CodexProvider(testDir)
      const session = {
        id: 'sess-001',
        provider: 'codex',
        projectPath: '/x',
        title: 'Test',
        messageCount: 1,
        lastModified: new Date(),
      }
      expect(provider.resumeCommand(session)).toBe('codex resume sess-001')
    })
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/core/providers/codex.test.ts
```

Expected: FAIL — `codex.ts` doesn't exist yet.

- [ ] **Step 3: Create `src/core/providers/codex.ts`**

```typescript
import { access, stat, readdir, readFile } from "fs/promises";
import { join } from "path";
import { createReadStream } from "fs";
import { createInterface } from "readline";
import type { AssistantProvider } from "@threadbase/core";
import type { ProviderSession, ProviderMessage } from "@threadbase/core";

const TITLE_MAX = 120;

export class CodexProvider implements AssistantProvider {
  readonly id = "codex";
  readonly displayName = "Codex CLI";

  // sessionId → filePath, populated by scanSessions()
  private sessionFileMap = new Map<string, string>();

  constructor(private readonly sessionsDir: string) {}

  async isAvailable(): Promise<boolean> {
    try {
      await access(this.sessionsDir);
      return true;
    } catch {
      return false;
    }
  }

  async scanSessions(): Promise<ProviderSession[]> {
    this.sessionFileMap.clear();
    const jsonlFiles = await this.findJsonlFiles(this.sessionsDir);
    const allSessions: ProviderSession[] = [];

    for (const filePath of jsonlFiles) {
      try {
        const fileStat = await stat(filePath);
        const sessions = await this.parseFile(filePath, fileStat.mtime, false);
        for (const s of sessions) {
          this.sessionFileMap.set(s.id, filePath);
          allSessions.push(s);
        }
      } catch {
        // Skip files that can't be read
      }
    }

    return allSessions;
  }

  async loadSession(session: ProviderSession): Promise<ProviderSession> {
    const filePath = this.sessionFileMap.get(session.id);
    if (!filePath) {
      throw new Error(
        `CodexProvider: no file mapping for session "${session.id}". Call scanSessions() first.`
      );
    }
    const fileStat = await stat(filePath);
    const sessions = await this.parseFile(filePath, fileStat.mtime, true);
    const full = sessions.find((s) => s.id === session.id);
    return full ?? session;
  }

  resumeCommand(session: ProviderSession): string | null {
    return `codex resume ${session.id}`;
  }

  private async findJsonlFiles(dir: string): Promise<string[]> {
    const results: string[] = [];
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...(await this.findJsonlFiles(fullPath)));
        } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
          results.push(fullPath);
        }
      }
    } catch {
      // dir doesn't exist or can't be read
    }
    return results;
  }

  private async parseFile(
    filePath: string,
    mtime: Date,
    includeMessages: boolean
  ): Promise<ProviderSession[]> {
    // Each session_meta line starts a new session accumulator
    interface Accumulator {
      id: string;
      cwd: string;
      model?: string;
      title?: string;
      messageCount: number;
      messages: ProviderMessage[];
      lastAssistantIdx: number;  // index into messages of last assistant msg
    }

    const sessions: Accumulator[] = [];
    let current: Accumulator | null = null;

    const rl = createInterface({
      input: createReadStream(filePath),
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      if (!line.trim()) continue;
      let parsed: any;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue; // skip malformed lines
      }

      if (parsed.type === "session_meta") {
        if (current) sessions.push(current);
        current = {
          id: parsed.id ?? "",
          cwd: parsed.cwd ?? "",
          model: parsed.model,
          messageCount: 0,
          messages: [],
          lastAssistantIdx: -1,
        };
        continue;
      }

      if (!current) continue;

      if (
        parsed.type === "event_msg" &&
        parsed.event?.type === "human" &&
        parsed.event?.message?.content
      ) {
        const content: string = parsed.event.message.content;
        if (!current.title) {
          current.title = content.slice(0, TITLE_MAX);
        }
        current.messageCount++;
        if (includeMessages) {
          current.messages.push({ role: "user", content });
          current.lastAssistantIdx = -1;
        }
        continue;
      }

      if (
        parsed.type === "response_item" &&
        parsed.item?.type === "message" &&
        Array.isArray(parsed.item?.content)
      ) {
        const texts: string[] = parsed.item.content
          .filter((c: any) => c.text)
          .map((c: any) => c.text as string);
        const content = texts.join("");
        current.messageCount++;
        if (includeMessages) {
          const msg: ProviderMessage = { role: "assistant", content };
          current.messages.push(msg);
          current.lastAssistantIdx = current.messages.length - 1;
        }
        continue;
      }

      if (parsed.type === "TokenCount" && current.lastAssistantIdx >= 0 && includeMessages) {
        const msg = current.messages[current.lastAssistantIdx];
        msg.inputTokens = parsed.inputTokens;
        msg.outputTokens = parsed.outputTokens;
        continue;
      }
    }

    if (current) sessions.push(current);

    return sessions.map((acc) => ({
      id: acc.id,
      provider: "codex",
      projectPath: acc.cwd,
      title: acc.title ?? acc.id,
      messageCount: acc.messageCount,
      lastModified: mtime,
      model: acc.model,
      messages: includeMessages ? acc.messages : undefined,
    }));
  }
}
```

- [ ] **Step 4: Run tests — expect all to pass**

```bash
npx vitest run src/core/providers/codex.test.ts
```

Expected: PASS — all tests pass.

- [ ] **Step 5: Run full test suite**

```bash
npm test
```

Expected: All tests pass including the 6 new Codex tests.

- [ ] **Step 6: Commit**

```bash
git add src/core/providers/codex.ts src/core/providers/codex.test.ts
git commit -m "feat: add CodexProvider parsing Codex CLI JSONL session files"
```

---

## Chunk 3: HistoryService + ConversationTreeProvider changes

### Task 5: HistoryService — add registry + new methods

**Files:**
- Modify: `src/services/HistoryService.ts`
- Create: `src/services/HistoryService.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/services/HistoryService.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock vscode before all imports
vi.mock('vscode', () => ({
  EventEmitter: class {
    private _handler: (() => void) | null = null
    event = (handler: () => void) => {
      this._handler = handler
      return { dispose: () => {} }
    }
    fire = () => this._handler?.()
    dispose = () => {}
  },
  workspace: {
    getConfiguration: vi.fn().mockReturnValue({
      get: vi.fn().mockReturnValue(['claude']),
    }),
  },
  ExtensionContext: class {},
  OutputChannel: class {},
  Uri: { file: (p: string) => ({ fsPath: p }) },
}))

// Mock the providers
vi.mock('../core/providers/claude', () => ({
  ClaudeProvider: vi.fn().mockImplementation(() => ({
    id: 'claude',
    displayName: 'Claude Code',
    scanSessions: vi.fn().mockResolvedValue([]),
    loadSession: vi.fn(),
    isAvailable: vi.fn().mockResolvedValue(true),
    resumeCommand: vi.fn().mockReturnValue('claude --resume abc'),
  })),
}))

vi.mock('../core/providers/codex', () => ({
  CodexProvider: vi.fn().mockImplementation(() => ({
    id: 'codex',
    displayName: 'Codex CLI',
    scanSessions: vi.fn().mockResolvedValue([
      {
        id: 'cx-1',
        provider: 'codex',
        projectPath: '/project',
        title: 'Codex session',
        messageCount: 3,
        lastModified: new Date('2024-01-20'),
      },
    ]),
    loadSession: vi.fn(),
    isAvailable: vi.fn().mockResolvedValue(true),
    resumeCommand: vi.fn().mockReturnValue('codex resume cx-1'),
  })),
}))

vi.mock('../core/profiles', () => ({
  ensureProfilesExist: vi.fn().mockResolvedValue({ profiles: [] }),
  loadProfilesConfig: vi.fn().mockResolvedValue({ profiles: [] }),
}))

vi.mock('../core/scanner', () => ({
  ConversationScanner: vi.fn().mockImplementation(() => ({
    scanAllMeta: vi.fn().mockResolvedValue([]),
    getConversation: vi.fn().mockResolvedValue(null),
  })),
}))

vi.mock('../core/indexer', () => ({
  SearchIndexer: vi.fn().mockImplementation(() => ({
    addDocument: vi.fn(),
    getDocumentCount: vi.fn().mockReturnValue(0),
    search: vi.fn().mockReturnValue([]),
  })),
}))

import { HistoryService } from './HistoryService'

describe('HistoryService', () => {
  let service: HistoryService

  beforeEach(() => {
    const mockContext = {
      globalStorageUri: { fsPath: '/tmp/storage' },
      globalState: {
        get: vi.fn().mockReturnValue(false),
        update: vi.fn(),
      },
    } as any
    const mockOutput = { appendLine: vi.fn() } as any
    service = new HistoryService(mockContext, mockOutput)
  })

  describe('getProviderSessions()', () => {
    it('returns only Codex sessions when filtered by codex providerIds', async () => {
      const sessions = await service.getProviderSessions({ providerIds: ['codex'] })
      expect(sessions).toHaveLength(1)
      expect(sessions[0].provider).toBe('codex')
      expect(sessions[0].id).toBe('cx-1')
    })

    it('returns all provider sessions when called without filter', async () => {
      const sessions = await service.getProviderSessions()
      // Claude returns 0 sessions (mock), Codex returns 1
      expect(sessions).toHaveLength(1)
    })
  })

  describe('getResumeCommand()', () => {
    it('returns the resume command from the matching provider', () => {
      const session = {
        id: 'cx-1',
        provider: 'codex',
        projectPath: '/project',
        title: 'Test',
        messageCount: 1,
        lastModified: new Date(),
      }
      const cmd = service.getResumeCommand(session)
      expect(cmd).toBe('codex resume cx-1')
    })

    it('returns null for unregistered provider', () => {
      const session = {
        id: 'x',
        provider: 'unknown',
        projectPath: '/x',
        title: 'X',
        messageCount: 0,
        lastModified: new Date(),
      }
      expect(service.getResumeCommand(session)).toBeNull()
    })
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/services/HistoryService.test.ts
```

Expected: FAIL — `getProviderSessions` and `getResumeCommand` don't exist yet.

- [ ] **Step 3: Modify `src/services/HistoryService.ts`**

Add these imports at the top (after existing imports):

```typescript
import * as vscode from "vscode";
import { ProviderRegistry } from "@threadbase/core";
import type { SessionFilter, ProviderSession } from "@threadbase/core";
import { ClaudeProvider } from "../core/providers/claude";
import { CodexProvider } from "../core/providers/codex";
```

Add a `private registry: ProviderRegistry` field to the class and initialize it in the constructor:

```typescript
private registry: ProviderRegistry;
private readonly _onDidChangeProviderSessionsEmitter = new vscode.EventEmitter<void>();
readonly onDidChangeProviderSessions = this._onDidChangeProviderSessionsEmitter.event;
```

In the constructor body, after `this.storageDir = ...`:

```typescript
// Set up provider registry — constructed once, never rebuilt
const claudeProvider = new ClaudeProvider([]); // profiles injected on first rebuild
const codexProvider = new CodexProvider(this.getCodexSessionsPath());
this.registry = new ProviderRegistry();
this.registry.register(claudeProvider);
this.registry.register(codexProvider);
```

Add a private helper for the Codex path:

```typescript
private getCodexSessionsPath(): string {
  const override = vscode.workspace
    .getConfiguration("claudeHistory")
    .get<string>("codexSessionsPath", "");
  if (override) return override;
  const { join } = require("path");
  const { homedir } = require("os");
  return join(homedir(), ".codex", "sessions");
}
```

Add at the **end of `rebuild()`** (after `await this.buildIndex(...)`):

```typescript
this._onDidChangeProviderSessionsEmitter.fire();
```

Add two new public methods after `isInitialized()`:

```typescript
async getProviderSessions(filter?: SessionFilter): Promise<ProviderSession[]> {
  return this.registry.getSessions(filter);
}

getResumeCommand(session: ProviderSession): string | null {
  const provider = this.registry.getProviders().find((p) => p.id === session.provider);
  return provider?.resumeCommand(session) ?? null;
}
```

- [ ] **Step 4: Run tests — expect all to pass**

```bash
npx vitest run src/services/HistoryService.test.ts
```

Expected: PASS.

- [ ] **Step 5: Run full test suite**

```bash
npm test
```

Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/services/HistoryService.ts src/services/HistoryService.test.ts
git commit -m "feat: add ProviderRegistry + getProviderSessions/getResumeCommand to HistoryService"
```

---

### Task 6: ConversationTreeProvider — Codex section

**Files:**
- Modify: `src/providers/ConversationTreeProvider.ts`
- Create: `src/providers/ConversationTreeProvider.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/providers/ConversationTreeProvider.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('vscode', () => ({
  TreeItem: class {
    label: string
    collapsibleState: number
    description?: string
    tooltip?: string
    iconPath?: any
    command?: any
    contextValue?: string
    constructor(label: string, state: number) {
      this.label = label
      this.collapsibleState = state
    }
  },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  ThemeIcon: class { constructor(public id: string, public color?: any) {} },
  ThemeColor: class { constructor(public id: string) {} },
  EventEmitter: class {
    event = vi.fn().mockReturnValue({ dispose: vi.fn() })
    fire = vi.fn()
    dispose = vi.fn()
  },
  workspace: {
    getConfiguration: vi.fn().mockReturnValue({
      get: vi.fn().mockImplementation((key: string, def: any) => {
        if (key === 'enabledProviders') return ['claude', 'codex']
        return def
      }),
    }),
  },
}))

import {
  ConversationTreeProvider,
  ProviderGroupItem,
  ProviderSessionItem,
  PathSegmentItem,
} from './ConversationTreeProvider'
import type { ProviderSession } from '@threadbase/core'

function makeCodexSession(id: string): ProviderSession {
  return {
    id,
    provider: 'codex',
    projectPath: '/project',
    title: `Session ${id}`,
    messageCount: 3,
    lastModified: new Date('2024-01-20'),
  }
}

function makeService(sessions: ProviderSession[]) {
  return {
    isInitialized: vi.fn().mockReturnValue(true),
    getAllMeta: vi.fn().mockResolvedValue([]),
    search: vi.fn().mockReturnValue([]),
    getProviderSessions: vi.fn().mockResolvedValue(sessions),
    onDidChangeProviderSessions: vi.fn().mockReturnValue({ dispose: vi.fn() }),
  }
}

describe('ConversationTreeProvider', () => {
  describe('getChildren(undefined) — root', () => {
    it('includes ProviderGroupItem when codex is in enabledProviders', async () => {
      const service = makeService([makeCodexSession('cx-1')])
      const provider = new ConversationTreeProvider(service as any)
      const children = await provider.getChildren(undefined)

      const groupItems = children.filter(c => c instanceof ProviderGroupItem)
      expect(groupItems).toHaveLength(1)
      expect((groupItems[0] as ProviderGroupItem).label).toBe('Codex CLI')
    })

    it('excludes ProviderGroupItem when codex is not in enabledProviders', async () => {
      // Override the workspace config mock for this test
      const vscode = await import('vscode')
      vi.mocked(vscode.workspace.getConfiguration).mockReturnValueOnce({
        get: vi.fn().mockImplementation((key: string, def: any) => {
          if (key === 'enabledProviders') return ['claude']
          return def
        }),
      } as any)

      const service = makeService([])
      const provider = new ConversationTreeProvider(service as any)
      const children = await provider.getChildren(undefined)

      const groupItems = children.filter(c => c instanceof ProviderGroupItem)
      expect(groupItems).toHaveLength(0)
    })
  })

  describe('getChildren(ProviderGroupItem)', () => {
    it('returns ProviderSessionItem array from getProviderSessions', async () => {
      const sessions = [makeCodexSession('cx-1'), makeCodexSession('cx-2')]
      const service = makeService(sessions)
      const provider = new ConversationTreeProvider(service as any)
      const group = new ProviderGroupItem('codex', 'Codex CLI')

      const children = await provider.getChildren(group)
      expect(children).toHaveLength(2)
      expect(children[0]).toBeInstanceOf(ProviderSessionItem)
      expect((children[0] as ProviderSessionItem).label).toBe('Session cx-1')
    })
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run src/providers/ConversationTreeProvider.test.ts
```

Expected: FAIL — `ProviderGroupItem`, `ProviderSessionItem` don't exist yet.

- [ ] **Step 3: Modify `src/providers/ConversationTreeProvider.ts`**

Add this import at the top:

```typescript
import type { ProviderSession } from '@threadbase/core'
import type { SessionFilter } from '@threadbase/core'
```

Add the two new TreeItem classes before the `export type TreeNode` line:

```typescript
export class ProviderGroupItem extends vscode.TreeItem {
  constructor(
    public readonly providerId: string,
    displayName: string,
  ) {
    super(displayName, vscode.TreeItemCollapsibleState.Expanded)
    this.iconPath = new vscode.ThemeIcon('terminal')
    this.contextValue = 'providerGroup'
  }
}

export class ProviderSessionItem extends vscode.TreeItem {
  constructor(public readonly session: ProviderSession) {
    super(session.title || session.id, vscode.TreeItemCollapsibleState.None)
    this.description = formatTimeAgo(session.lastModified.toISOString()) + ` [${session.messageCount}]`
    this.tooltip = session.projectPath
    this.iconPath = new vscode.ThemeIcon('comment-discussion')
    this.contextValue = 'providerSession'
    this.command = {
      command: 'claudeHistory.resumeProviderSession',
      title: 'Resume Session',
      arguments: [session],
    }
  }
}
```

Update the `TreeNode` type alias:

```typescript
// Was:
// export type TreeNode = ConversationItem | PathSegmentItem | PlaceholderItem
export type TreeNode = ConversationItem | PathSegmentItem | PlaceholderItem | ProviderGroupItem | ProviderSessionItem
```

Add a `showCodex` field and a `dispose` method to the `ConversationTreeProvider` class:

```typescript
private showCodex: boolean = false
private _providerSessionsDisposable: { dispose(): void } | undefined
```

Update the constructor to subscribe to `onDidChangeProviderSessions`:

```typescript
constructor(private readonly service: HistoryService) {
  this._providerSessionsDisposable = service.onDidChangeProviderSessions(() => {
    this._onDidChangeTreeData.fire()
  })
}

dispose(): void {
  this._providerSessionsDisposable?.dispose()
  this._onDidChangeTreeData.dispose()
}
```

In `getChildren()`, after building the existing Claude tree nodes (at the end of the root `!element` block, just before the final `return` of the Claude nodes), insert a helper to add the Codex group. Replace the final `return` in the `!element` block with:

```typescript
// (at the end of the !element block, after building claudeNodes)
const enabledProviders: string[] = vscode.workspace
  .getConfiguration('claudeHistory')
  .get<string[]>('enabledProviders', ['claude'])
const showCodex = this.showCodex && enabledProviders.includes('codex')

const nodes: TreeNode[] = [...claudeNodes]  // claudeNodes = the array being returned
if (showCodex) {
  nodes.push(new ProviderGroupItem('codex', 'Codex CLI'))
}
return nodes
```

Wait — the existing `getChildren` root block returns inline. I need to capture the Claude nodes first. Here's the exact diff approach:

In the `!element` root block, the current last lines are:
```typescript
      return Array.from(tree.children.values())
        .sort((a, b) => b.totalConversations - a.totalConversations)
        .map(node => {
          const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
          return new PathSegmentItem(node, 0, live)
        })
```

Replace these (and the corresponding search-mode return) so both paths collect into `const claudeNodes: TreeNode[]` and then append the Codex group at the end.

The complete updated `!element` root block (replace the entire `if (!element) { ... }` block):

```typescript
    // Root level
    if (!element) {
      let claudeNodes: TreeNode[]

      if (this.searchQuery) {
        const results = this.service.search(this.searchQuery, 100, this.projectFilter)
        const allMeta = await this.service.getAllMeta()
        const matchingMeta = results
          .map(r => allMeta.find(m => m.id === r.id))
          .filter((m): m is ConversationMeta => m !== undefined)
        if (matchingMeta.length === 0) {
          return [new PlaceholderItem(`No results for "${this.searchQuery}"`, 'search')]
        }
        const tree = compactTree(buildFileTree(matchingMeta))
        claudeNodes = Array.from(tree.children.values())
          .sort((a, b) => b.totalConversations - a.totalConversations)
          .map(node => {
            const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
            return new PathSegmentItem(node, 0, live)
          })
      } else {
        const rawMeta = await this.service.getAllMeta(this.projectFilter)
        this._totalCount = rawMeta.length
        const allMeta = applyFilters(rawMeta, {
          dateRange: this.dateRange,
          sortBy: this.sortOrder,
        })
        this._filteredCount = allMeta.length
        if (allMeta.length === 0 && !this.shouldShowCodex()) {
          return [new PlaceholderItem('No conversations found', 'info')]
        }
        const tree = compactTree(buildFileTree(allMeta))
        claudeNodes = Array.from(tree.children.values())
          .sort((a, b) => b.totalConversations - a.totalConversations)
          .map(node => {
            const live = this._liveConversationIds.size > 0 && nodeHasLive(node, this._liveConversationIds)
            return new PathSegmentItem(node, 0, live)
          })
      }

      if (this.shouldShowCodex()) {
        claudeNodes.push(new ProviderGroupItem('codex', 'Codex CLI'))
      }
      return claudeNodes
    }
```

Add the helper and ProviderGroupItem branch to `getChildren`:

```typescript
    // Codex CLI group children
    if (element instanceof ProviderGroupItem) {
      const sessions = await this.service.getProviderSessions({ providerIds: [element.providerId] })
      return sessions.map(s => new ProviderSessionItem(s))
    }

    return []
```

Add private helper method to the class:

```typescript
  private shouldShowCodex(): boolean {
    if (!this.showCodex) return false
    const enabled = vscode.workspace
      .getConfiguration('claudeHistory')
      .get<string[]>('enabledProviders', ['claude'])
    return enabled.includes('codex')
  }

  setShowCodex(show: boolean): void {
    this.showCodex = show
    this._onDidChangeTreeData.fire()
  }
```

Initialize `showCodex` from settings in constructor:

```typescript
constructor(private readonly service: HistoryService) {
  const enabled = vscode.workspace
    .getConfiguration('claudeHistory')
    .get<string[]>('enabledProviders', ['claude'])
  this.showCodex = enabled.includes('codex')
  this._providerSessionsDisposable = service.onDidChangeProviderSessions(() => {
    // Re-read setting on refresh
    const e = vscode.workspace
      .getConfiguration('claudeHistory')
      .get<string[]>('enabledProviders', ['claude'])
    this.showCodex = e.includes('codex')
    this._onDidChangeTreeData.fire()
  })
}
```

- [ ] **Step 4: Run tests — expect all to pass**

```bash
npx vitest run src/providers/ConversationTreeProvider.test.ts
```

Expected: PASS — all 3 tests pass.

- [ ] **Step 5: Run full test suite**

```bash
npm test
```

Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/providers/ConversationTreeProvider.ts src/providers/ConversationTreeProvider.test.ts
git commit -m "feat: add Codex CLI section to ConversationTreeProvider"
```

---

## Chunk 4: Settings + Extension commands + Auto-detection

### Task 7: VS Code settings in package.json

**Files:**
- Modify: `package.json`

No test for this task (VS Code settings are declarative config, not testable with Vitest).

- [ ] **Step 1: Add settings to `package.json`**

In `package.json`, within `contributes.configuration.properties`, add after `claudeHistory.defaultProfileId`:

```json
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

- [ ] **Step 2: Register two new commands in `package.json`**

In `contributes.commands` array, add:

```json
{
  "command": "claudeHistory.resumeProviderSession",
  "title": "Claude History: Resume Provider Session"
},
{
  "command": "claudeHistory.configureProviders",
  "title": "Claude History: Configure Providers"
}
```

- [ ] **Step 3: Verify TypeScript still compiles**

```bash
npx tsc --noEmit 2>&1 | head -10
```

Expected: No new errors.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "feat: add enabledProviders/codexSessionsPath settings and provider commands to package.json"
```

---

### Task 8: Extension commands + Codex auto-detection notification

**Files:**
- Modify: `src/extension.ts`

- [ ] **Step 1: Add `claudeHistory.resumeProviderSession` command**

In `src/extension.ts`, find the block where commands are registered. Add after the last existing `registerCommand`:

```typescript
context.subscriptions.push(
  vscode.commands.registerCommand(
    'claudeHistory.resumeProviderSession',
    (session: import('@threadbase/core').ProviderSession) => {
      const cmd = historyService!.getResumeCommand(session)
      if (!cmd) return
      const terminal = vscode.window.createTerminal('Session Resume')
      terminal.show()
      terminal.sendText(cmd)
    }
  )
)
```

- [ ] **Step 2: Add `claudeHistory.configureProviders` command**

```typescript
context.subscriptions.push(
  vscode.commands.registerCommand('claudeHistory.configureProviders', async () => {
    const providers = historyService!.getProviderSessions  // use registry
    const allProviders = [
      { id: 'claude', label: 'Claude Code' },
      { id: 'codex', label: 'Codex CLI' },
    ]
    const config = vscode.workspace.getConfiguration('claudeHistory')
    const current = config.get<string[]>('enabledProviders', ['claude'])

    const picks = await vscode.window.showQuickPick(
      allProviders.map(p => ({
        label: p.label,
        picked: current.includes(p.id),
        id: p.id,
      })),
      { canPickMany: true, placeHolder: 'Select active session providers' }
    )
    if (!picks) return

    const newEnabled = picks.map((p: any) => p.id)
    await config.update('enabledProviders', newEnabled, vscode.ConfigurationTarget.Global)
    await historyService!.rebuild()
    treeProvider.refresh()
  })
)
```

- [ ] **Step 3: Add Codex auto-detection notification**

After `historyService!.initialize(...)` completes (after the `withProgress` block), add:

```typescript
// Codex auto-detection notification (shown at most once)
;(async () => {
  const config = vscode.workspace.getConfiguration('claudeHistory')
  const enabled = config.get<string[]>('enabledProviders', ['claude'])
  if (enabled.includes('codex')) return

  const shown = context.globalState.get<boolean>('threadbase.codexDetectionShown', false)
  if (shown) return

  const { join } = require('path')
  const { homedir } = require('os')
  const { access } = require('fs/promises')
  const codexPath = join(homedir(), '.codex', 'sessions')
  try {
    await access(codexPath)
  } catch {
    return // ~/.codex/sessions doesn't exist
  }

  const choice = await vscode.window.showInformationMessage(
    'Codex CLI sessions detected. Add to Threadbase session browser?',
    'Enable',
    'Not now'
  )
  // Update globalState regardless of choice (including ESC/undefined)
  await context.globalState.update('threadbase.codexDetectionShown', true)
  if (choice === 'Enable') {
    const newEnabled = [...enabled, 'codex']
    await config.update('enabledProviders', newEnabled, vscode.ConfigurationTarget.Global)
    await historyService!.rebuild()
    treeProvider.refresh()
  }
})()
```

- [ ] **Step 4: Add `@threadbase/core` import to extension.ts**

At the top of `src/extension.ts`, add:

```typescript
import type { ProviderSession } from '@threadbase/core'
```

- [ ] **Step 5: Verify TypeScript compiles cleanly**

```bash
npx tsc --noEmit 2>&1 | head -20
```

Expected: No new errors.

- [ ] **Step 6: Run full test suite**

```bash
npm test
```

Expected: All tests pass.

- [ ] **Step 7: Build the extension**

```bash
npm run build 2>&1 | tail -10
```

Expected: Extension bundles without errors. `out/extension.js` updated.

- [ ] **Step 8: Commit**

```bash
git add src/extension.ts
git commit -m "feat: register resumeProviderSession and configureProviders commands, add Codex auto-detection notification"
```

---

## Final verification

- [ ] **Run complete test suite one more time**

```bash
npm test
```

Expected: All tests pass (existing + new: ProviderRegistry × 6, ClaudeProvider × 4, CodexProvider × 6, HistoryService × 3, ConversationTreeProvider × 3 = 22 new tests).

- [ ] **Run TypeScript check**

```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Run build**

```bash
npm run build
```

Expected: Clean build.
