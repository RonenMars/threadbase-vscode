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
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoBackToList, setCanGoBackToList] = useState(false)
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
          setCanGoBackToList(false)
          break

        case 'navigateToConversation':
          setView({ type: 'conversation', conversation: msg.conversation })
          setCanGoBackToList(msg.canGoBackToList)
          setCanGoBack(false)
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
    display: 'flex',
    flexDirection: 'column' as const,
    height: '100vh',
    fontFamily: 'var(--vscode-font-family)',
    fontSize: 'var(--vscode-font-size)',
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
