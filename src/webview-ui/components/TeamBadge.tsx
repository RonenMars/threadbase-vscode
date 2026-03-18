import { memo, useState, useRef, useEffect } from 'react'
import type { TeamInfo } from '../types'

/**
 * Deterministic color from a team name string.
 * Produces a hue from 0-360 so each team gets a visually distinct color.
 */
function teamColor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  const hue = ((hash % 360) + 360) % 360
  return `hsl(${hue}, 70%, 65%)`
}

interface TeamBadgeProps {
  teamName: string
  teamInfo?: TeamInfo
  onOpenThread?: (teamName: string) => void
}

export default memo(function TeamBadge({ teamName, teamInfo, onOpenThread }: TeamBadgeProps) {
  const color = teamColor(teamName)
  const [showPopover, setShowPopover] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const containerRef = useRef<HTMLSpanElement>(null)

  const handleMouseEnter = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setShowPopover(true)
  }

  const handleMouseLeave = () => {
    timeoutRef.current = setTimeout(() => setShowPopover(false), 200)
  }

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  return (
    <span
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{ display: 'inline-flex', alignItems: 'center', position: 'relative', cursor: 'default' }}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>

      {showPopover && (
        <div
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: 6,
            zIndex: 100,
            minWidth: 220,
            maxWidth: 360,
            background: 'var(--vscode-editorHoverWidget-background, #1e1e1e)',
            border: '1px solid var(--vscode-editorHoverWidget-border, #454545)',
            borderRadius: 6,
            padding: '10px 12px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Row label="Team" value={teamName} color={color} />
            {teamInfo?.teammateId && (
              <Row label="Role" value={teamInfo.teammateId} />
            )}
            {teamInfo?.summary && (
              <Row label="Summary" value={teamInfo.summary} />
            )}
            {onOpenThread && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setShowPopover(false)
                  onOpenThread(teamName)
                }}
                style={{
                  marginTop: 4,
                  padding: '4px 10px',
                  fontSize: 11,
                  background: 'var(--vscode-button-secondaryBackground)',
                  color: 'var(--vscode-button-secondaryForeground)',
                  border: '1px solid var(--vscode-button-border, transparent)',
                  borderRadius: 3,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                Open thread
              </button>
            )}
          </div>
        </div>
      )}
    </span>
  )
})

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ display: 'flex', gap: 6, lineHeight: '18px' }}>
      <span style={{ color: 'var(--vscode-descriptionForeground)', flexShrink: 0 }}>{label}:</span>
      <span style={{ color: color || 'var(--vscode-foreground)', wordBreak: 'break-word' }}>{value}</span>
    </div>
  )
}
