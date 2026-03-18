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
  ThemeIcon: class { constructor(public id: string, public color?: any) { } },
  ThemeColor: class { constructor(public id: string) { } },
  EventEmitter: class {
    event = vi.fn()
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
  ProviderPathSegmentItem,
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
    it('returns ProviderPathSegmentItem tree from getProviderSessions', async () => {
      const sessions = [makeCodexSession('cx-1'), makeCodexSession('cx-2')]
      const service = makeService(sessions)
      const provider = new ConversationTreeProvider(service as any)
      const group = new ProviderGroupItem('codex', 'Codex CLI')

      // Both sessions share /project → one folder node at root
      const children = await provider.getChildren(group)
      expect(children).toHaveLength(1)
      expect(children[0]).toBeInstanceOf(ProviderPathSegmentItem)

      // Expanding the folder reveals both sessions
      const folderChildren = await provider.getChildren(children[0] as ProviderPathSegmentItem)
      expect(folderChildren).toHaveLength(2)
      expect(folderChildren[0]).toBeInstanceOf(ProviderSessionItem)
    })
  })
})
