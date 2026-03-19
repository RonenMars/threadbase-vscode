// playwright/fixtures/ListViewStories.tsx
// Story wrappers for ListView Playwright CT tests.
// These are exported as real module components so Playwright CT can mount them.
import { ListView } from '../../src/webview-ui/ListView'
import type { ConversationMeta, SortOption, DateRangeOption } from '../../src/core/types'
import type { SessionInfo } from '../../src/webview/unifiedProtocol'

/** Provides a fixed height container so @tanstack/react-virtual renders items. */
function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ height: 700, width: 400, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {children}
    </div>
  )
}

const defaultProps = {
  folderPath: '/projects/myapp',
  conversations: [] as ConversationMeta[],
  sessions: [] as SessionInfo[],
  focusedTerminalId: null as number | null,
  sortBy: 'recent' as SortOption,
  dateRange: 'all' as DateRangeOption,
  lockFilters: false,
  onSortChange: (_v: SortOption) => {},
  onDateRangeChange: (_v: DateRangeOption) => {},
  onLockChange: (_v: boolean) => {},
}

export function ListViewEmpty() {
  return (
    <Wrap>
      <ListView {...defaultProps} />
    </Wrap>
  )
}

export function ListViewWithConversations({ conversations }: { conversations: ConversationMeta[] }) {
  return (
    <Wrap>
      <ListView {...defaultProps} conversations={conversations} />
    </Wrap>
  )
}

export function ListViewWithSession({ conversations, sessions, focusedTerminalId }: {
  conversations: ConversationMeta[]
  sessions: SessionInfo[]
  focusedTerminalId: number | null
}) {
  return (
    <Wrap>
      <ListView
        {...defaultProps}
        conversations={conversations}
        sessions={sessions}
        focusedTerminalId={focusedTerminalId}
      />
    </Wrap>
  )
}
