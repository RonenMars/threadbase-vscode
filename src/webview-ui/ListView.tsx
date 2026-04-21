// src/webview-ui/ListView.tsx
import { useMemo, useRef } from 'react'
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
