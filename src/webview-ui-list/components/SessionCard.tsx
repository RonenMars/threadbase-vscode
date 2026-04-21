import type { SessionInfo } from '../../webview/unifiedProtocol'
import { postMessage } from '../../webview-ui/vscodeApi'

interface Props { session: SessionInfo; isFocused: boolean }

export function SessionCard({ session, isFocused }: Props) {
  return (
    <div
      onClick={() => postMessage({ type: 'focusSession', terminalId: session.terminalId })}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        cursor: 'pointer',
        backgroundColor: isFocused
          ? 'var(--vscode-list-activeSelectionBackground)'
          : 'transparent',
        color: isFocused
          ? 'var(--vscode-list-activeSelectionForeground)'
          : 'var(--vscode-foreground)',
      }}
    >
      <span style={{ color: 'var(--vscode-terminal-ansiGreen)', fontSize: 10 }}>●</span>
      <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {session.name}
      </span>
      <span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>
        {formatElapsed(session.startedAt)}
      </span>
    </div>
  )
}

function formatElapsed(iso: string): string {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}
