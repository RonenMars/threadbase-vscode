import type { ConversationMeta } from '../types'
import { postMessage } from '../vscodeApi'

interface Props { meta: ConversationMeta }

export function ConversationCard({ meta }: Props) {
  const label = meta.preview
    ? meta.preview.replace(/\s+/g, ' ').trim().slice(0, 80)
    : meta.sessionId.slice(0, 8)

  return (
    <div
      onClick={() => postMessage({ type: 'openConversation', id: meta.id })}
      onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--vscode-list-hoverBackground)')}
      onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
      style={{
        padding: '8px 12px',
        cursor: 'pointer',
        borderBottom: '1px solid var(--vscode-widget-border)',
        backgroundColor: 'transparent',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--vscode-foreground)' }}>
          {label}
        </span>
        <span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>
          {formatTimeAgo(meta.timestamp)}
        </span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', marginTop: 2 }}>
        {meta.messageCount} messages
      </div>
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
