import type { ConversationMeta } from '../../core/types'
import { postMessage } from '../../webview-ui/vscodeApi'

interface Props { meta: ConversationMeta }

// Robot icon for subagents
function RobotIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0 }}>
      <path d="M6 2a1 1 0 0 1 1-1h2a1 1 0 0 1 0 2H8.5v1H10a4 4 0 0 1 4 4v1a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-1a2 2 0 0 1 2-2V8a4 4 0 0 1 4-4h1.5V3H7a1 1 0 0 1-1-1zm1.5 4.5A2.5 2.5 0 0 0 5 9v1h6V9a2.5 2.5 0 0 0-2.5-2.5h-1zM6 10.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1zm4 0a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1z"/>
    </svg>
  )
}

// Organization/team icon for teammate sessions
function TeamIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0 }}>
      <path d="M7 14s-1 0-1-1 1-4 5-4 5 3 5 4-1 1-1 1H7zm4-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-5.784 6A2.238 2.238 0 0 1 5 13c0-1.355.68-2.75 1.936-3.72A6.325 6.325 0 0 0 5 9c-4 0-5 3-5 4s1 1 1 1h4.216zM4.5 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/>
    </svg>
  )
}

export function ConversationCard({ meta }: Props) {
  const isSubagent = !!meta.isSubagent
  const isTeammate = !!meta.isTeammate

  const label = meta.preview
    ? meta.preview.replace(/\s+/g, ' ').trim().slice(0, 80)
    : meta.sessionId.slice(0, 8)

  const accentColor = isTeammate
    ? 'var(--vscode-terminal-ansiCyan)'
    : 'var(--vscode-terminal-ansiYellow)'

  return (
    <div
      onClick={() => postMessage({ type: 'openConversation', id: meta.id })}
      onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--vscode-list-hoverBackground)')}
      onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
      style={{
        padding: '8px 12px',
        paddingLeft: isSubagent ? 24 : 12,
        cursor: 'pointer',
        borderBottom: '1px solid var(--vscode-widget-border)',
        backgroundColor: 'transparent',
        borderLeft: isSubagent ? `2px solid ${accentColor}` : undefined,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 }}>
          {isSubagent && (
            <span style={{ color: accentColor, flexShrink: 0, display: 'flex', alignItems: 'center' }}>
              {isTeammate ? <TeamIcon /> : <RobotIcon />}
            </span>
          )}
          <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--vscode-foreground)' }}>
            {label}
          </span>
        </div>
        <span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>
          {formatTimeAgo(meta.timestamp)}
        </span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', marginTop: 2, paddingLeft: isSubagent ? 17 : 0 }}>
        {isTeammate && (
          <span style={{ color: accentColor, marginRight: 6 }}>Team</span>
        )}
        {meta.messageCount} messages
      </div>
      {meta.firstMessage && (
        <div style={{ fontSize: 10, color: 'var(--vscode-descriptionForeground)', marginTop: 2, paddingLeft: isSubagent ? 17 : 0 }}>
          Started: {formatCompactDate(meta.firstMessage.timestamp)}
        </div>
      )}
    </div>
  )
}

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const s = Math.floor(diffMs / 1000)
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (s < 60) return `${s}s ago`
  if (m < 60) return `${m}m ago`
  if (h < 24) { const r = m % 60; return r > 0 ? `${h}h ${r}m ago` : `${h}h ago` }
  if (d === 1) return 'yesterday'
  if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString()
}

function formatCompactDate(iso: string): string {
  const d = new Date(iso)
  const month = d.toLocaleString('en-US', { month: 'short' })
  const day = d.getDate()
  const hours = d.getHours().toString().padStart(2, '0')
  const mins = d.getMinutes().toString().padStart(2, '0')
  return `${month} ${day}, ${hours}:${mins}`
}
