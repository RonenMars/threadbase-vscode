# Proposal: Shared UI Package — `@claude-history/ui`

**Status:** Proposed — implement after IntelliJ plugin Phase 5 (JCEF WebView) is stable
**Date:** 2026-03-14
**Scope:** Extract shared React UI layer into a monorepo package consumed by all host platforms

---

## Problem

The Claude History UI (conversation viewer, tool result cards, folder list, search) is currently
owned by the VSCode extension's `webview-ui/` directory. The IntelliJ plugin copies it with a
thin bridge adapter. A future Electron app would copy it again.

This creates **three diverging codebases** for the same UI, with no enforcement of consistency.
Bug fixes, new message types, and design changes must be applied to each separately.

---

## Proposed Solution

Extract the shared React components and bridge protocol into a **pnpm monorepo** with a single
`@claude-history/ui` package. Each host platform (VSCode, IntelliJ, Electron) implements only a
thin platform-specific bridge adapter. All UI logic lives in one place.

---

## Repository Structure

```
claude-history/                         ← monorepo root (new or renamed repo)
  packages/
    ui/                                 ← @claude-history/ui (the shared package)
      src/
        components/
          ConversationViewer.tsx        ← Full conversation renderer
          MessageList.tsx               ← Virtualized message list
          ToolResultCard.tsx            ← Tool use/result cards (Edit, Bash, Read, etc.)
          FolderList.tsx                ← Grouped conversations by project
          SearchBar.tsx                 ← Search input + filter controls
        bridge/
          types.ts                      ← BridgeAPI interface + all message types
          mock.ts                       ← MockBridge for Storybook / testing
        index.ts                        ← Public API
      stories/                          ← Storybook stories for all components
      package.json
      tsconfig.json
      vite.config.ts

    types/                              ← @claude-history/types (shared TypeScript types)
      src/
        conversation.ts                 ← ConversationMeta, Conversation, Message, etc.
        content-blocks.ts               ← ContentBlock sealed types
        export.ts                       ← ExportFormat, ExportContent
        index.ts
      package.json

  apps/
    vscode/                             ← Current VSCode extension (moved here)
      src/                              ← Kotlin-free, existing TS source
      webview/
        bridge/
          vscode-bridge.ts              ← BridgeAPI impl via acquireVsCodeApi()
      package.json

    intellij/                           ← IntelliJ plugin (moved here or submodule)
      src/main/kotlin/…                 ← Kotlin source
      webview/
        bridge/
          intellij-bridge.ts            ← BridgeAPI impl via window.pluginBridge
      package.json

    electron/                           ← Future standalone app
      src/
        renderer/
          bridge/
            electron-bridge.ts          ← BridgeAPI impl via ipcRenderer
      package.json

  pnpm-workspace.yaml
  package.json
```

---

## The Bridge Contract

The bridge interface is the critical shared contract. All message types are defined once and
consumed by every platform.

```typescript
// packages/ui/src/bridge/types.ts

export interface BridgeAPI {
  /** Register a handler for messages arriving from the host */
  onMessage(handler: (msg: HostMessage) => void): void
  /** Send a message to the host */
  send(msg: ClientMessage): void
}

// Messages flowing Host → React
export type HostMessage =
  | { type: 'loadConversation'; data: Conversation }
  | { type: 'updateSearchResults'; results: ConversationMeta[] }
  | { type: 'setTheme'; theme: 'dark' | 'light' }
  | { type: 'updateFolderList'; folders: FolderGroup[] }
  | { type: 'exportComplete'; filename: string }
  | { type: 'error'; message: string }

// Messages flowing React → Host
export type ClientMessage =
  | { type: 'ready' }
  | { type: 'openConversation'; id: string }
  | { type: 'exportConversation'; id: string; format: 'md' | 'json' | 'txt' }
  | { type: 'resumeInTerminal'; sessionId: string }
  | { type: 'search'; query: string }
  | { type: 'openFolder'; path: string }
```

### Per-Platform Bridge Implementations

```typescript
// apps/vscode/webview/bridge/vscode-bridge.ts
export class VSCodeBridge implements BridgeAPI {
  private vscode = acquireVsCodeApi()
  onMessage(h: (m: HostMessage) => void) {
    window.addEventListener('message', e => h(e.data as HostMessage))
  }
  send(msg: ClientMessage) { this.vscode.postMessage(msg) }
}

// apps/intellij/webview/bridge/intellij-bridge.ts
export class IntellijBridge implements BridgeAPI {
  onMessage(h: (m: HostMessage) => void) {
    window.pluginBridge.onMessage = (json: string) => h(JSON.parse(json))
  }
  send(msg: ClientMessage) {
    window.pluginBridge.send(JSON.stringify(msg))
  }
}

// apps/electron/src/renderer/bridge/electron-bridge.ts
export class ElectronBridge implements BridgeAPI {
  onMessage(h: (m: HostMessage) => void) {
    ipcRenderer.on('host-message', (_event, msg: HostMessage) => h(msg))
  }
  send(msg: ClientMessage) { ipcRenderer.send('client-message', msg) }
}
```

### React Integration (same for all platforms)

```typescript
// packages/ui/src/components/ConversationViewer.tsx
interface Props {
  bridge: BridgeAPI   ← injected at app root, platform-specific
}

export function ConversationViewer({ bridge }: Props) {
  const [conversation, setConversation] = useState<Conversation | null>(null)

  useEffect(() => {
    bridge.onMessage(msg => {
      if (msg.type === 'loadConversation') setConversation(msg.data)
    })
    bridge.send({ type: 'ready' })
  }, [bridge])

  // ... render
}
```

---

## Storybook — UI Development Without a Host IDE

With `MockBridge`, all components can be developed and demoed in isolation:

```typescript
// packages/ui/src/bridge/mock.ts
export class MockBridge implements BridgeAPI {
  private handler?: (msg: HostMessage) => void

  onMessage(h: (msg: HostMessage) => void) { this.handler = h }
  send(msg: ClientMessage) { console.log('[MockBridge] send:', msg) }

  // Test helper: simulate a host message
  emit(msg: HostMessage) { this.handler?.(msg) }
}

// packages/ui/stories/ConversationViewer.stories.tsx
const mock = new MockBridge()

export const WithConversation: Story = {
  play: async () => {
    mock.emit({ type: 'loadConversation', data: sampleConversation })
  },
  render: () => <ConversationViewer bridge={mock} />
}
```

No VSCode, no IntelliJ, no Electron needed to iterate on UI.

---

## Migration Plan

### Prerequisites
- IntelliJ Phase 5 (JCEF WebView) complete and stable
- Bridge adapter working in IntelliJ (validates the abstraction)

### Step 1 — Extract `@claude-history/types`
Move shared TypeScript types (`ConversationMeta`, `Conversation`, `Message`, `ContentBlock`, etc.)
from `webview-ui/src/types.ts` into `packages/types/`. Both VSCode and IntelliJ webview consume
this package. Zero runtime change.

### Step 2 — Extract `@claude-history/ui`
Move React components from `webview-ui/src/` into `packages/ui/src/`. Parameterize components
on `BridgeAPI` instead of calling `acquireVsCodeApi()` directly. VSCode bridge is first
implementation.

### Step 3 — Wire IntelliJ
Replace the IntelliJ `webview/` copy of the React source with a dependency on `@claude-history/ui`.
Implement `IntellijBridge`. The JCEF panel loads the same built assets.

### Step 4 — Add Storybook
Set up Storybook in `packages/ui/`. Add stories for every component using `MockBridge`.
This becomes the primary UI development environment going forward.

### Step 5 — Electron (future)
When the Electron app is started, it consumes `@claude-history/ui` and implements `ElectronBridge`.
Zero changes needed to the shared components.

---

## Workspace Config

```yaml
# pnpm-workspace.yaml
packages:
  - 'packages/*'
  - 'apps/*'
```

```json
// packages/ui/package.json
{
  "name": "@claude-history/ui",
  "version": "1.0.0",
  "peerDependencies": {
    "react": "^18.0.0",
    "react-dom": "^18.0.0"
  },
  "dependencies": {
    "@claude-history/types": "workspace:*"
  }
}
```

---

## Risks

| Risk | Mitigation |
|---|---|
| Bridge protocol diverges across platforms | `types.ts` is the single source — TypeScript enforces it at compile time |
| Monorepo setup overhead | pnpm workspaces is minimal config; no Turborepo/Nx needed at this scale |
| IntelliJ Gradle build needs to consume npm package | `./gradlew buildWebview` step already runs `npm run build` — just points to the new location |
| Storybook adds maintenance burden | Optional — add it only when actively iterating on UI |

---

## What This Unlocks

- **Single source of truth** for all UI — fix a bug in `ToolResultCard.tsx` once, all platforms benefit
- **Storybook** for rapid UI iteration without booting any IDE
- **Type-safe message protocol** across all platforms — impossible to send a message type one platform doesn't understand
- **Electron app** becomes trivially easy to start — UI is already built, just implement the bridge
- **Contribution surface** — if open-sourced, contributors can improve the UI without knowing Kotlin or VSCode extension APIs
