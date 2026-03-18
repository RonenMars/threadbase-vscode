import { useState, useEffect, useMemo, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { CSSProperties } from 'react'
import type { ConversationMeta, SortOption, DateRangeOption } from './types'
import type { SessionInfo, ListExtensionMessage } from './types'
import { postMessage } from './vscodeApi'
import { applyFilters } from '../core/filters'
import { SessionCard } from './components/SessionCard'
import { ConversationCard } from './components/ConversationCard'
import { FilterBar } from './components/FilterBar'
import ErrorBoundary from './components/ErrorBoundary'

const sectionHeader: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '4px 12px',
  backgroundColor: 'var(--vscode-sideBarSectionHeader-background)',
  flexShrink: 0,
}

const sectionLabel: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--vscode-sideBarSectionHeader-foreground)',
}

const newSessionBtn: CSSProperties = {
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
  const [lockFilters, setLockFilters] = useState(false)
  const lockFiltersRef = useRef(false)
  const [prefsLoaded, setPrefsLoaded] = useState(false)

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const msg = event.data as ListExtensionMessage
      switch (msg.type) {
        case 'loadPreferences':
          setSortBy(msg.sortBy)
          setDateRange(msg.dateRange)
          lockFiltersRef.current = msg.lockFilters
          setLockFilters(msg.lockFilters)
          setPrefsLoaded(true)
          break
        case 'loadFolder':
          setFolderPath(msg.folderPath)
          setConversations(msg.conversations)
          break
        case 'reveal':
          if (!lockFiltersRef.current) {
            setSortBy('recent')
            setDateRange('all')
          }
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

  useEffect(() => {
    if (!prefsLoaded) return
    postMessage({ type: 'setPreferences', sortBy, dateRange, lockFilters })
  }, [sortBy, dateRange, lockFilters, prefsLoaded])

  const filtered = useMemo(
    () => applyFilters(conversations, { sortBy, dateRange }),
    [conversations, sortBy, dateRange],
  )

  // Group subagents under their parent conversation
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
      for (const child of children) {
        result.push(child)
      }
    }
    return result
  }, [filtered])

  const handleLockChange = (v: boolean) => {
    lockFiltersRef.current = v
    setLockFilters(v)
  }

  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: grouped.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 80,
    overscan: 5,
  })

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

      <FilterBar sortBy={sortBy} dateRange={dateRange} onSortChange={setSortBy} onDateRangeChange={setDateRange} lockFilters={lockFilters} onLockChange={handleLockChange} />

      <ErrorBoundary>
        {grouped.length === 0 ? (
          <div style={{ padding: 16, color: 'var(--vscode-descriptionForeground)', fontSize: 13 }}>
            No conversations found
          </div>
        ) : (
          <div ref={scrollContainerRef} style={{ flex: 1, overflowY: 'auto' }}>
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
              {virtualizer.getVirtualItems().map((virtualRow) => (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <ConversationCard meta={grouped[virtualRow.index]} />
                </div>
              ))}
            </div>
          </div>
        )}
      </ErrorBoundary>
    </div>
  )
}
