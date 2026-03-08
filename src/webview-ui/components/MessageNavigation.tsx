import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'

interface MessageNavigationProps {
  currentIndex: number
  totalMessages: number
  onNavigate: (index: number) => void
  onJumpToFirst: () => void
  onJumpToLast: () => void
}

const navBtn = (disabled: boolean): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 26,
  height: 26,
  padding: 0,
  background: 'none',
  border: 'none',
  borderRadius: 3,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.3 : 1,
  color: 'var(--vscode-foreground)',
})

const counterInput: CSSProperties = {
  width: 32,
  textAlign: 'center',
  fontSize: 12,
  background: 'var(--vscode-input-background)',
  color: 'var(--vscode-input-foreground)',
  border: '1px solid var(--vscode-input-border)',
  borderRadius: 3,
  padding: '1px 4px',
}

export default function MessageNavigation({
  currentIndex,
  totalMessages,
  onNavigate,
  onJumpToFirst,
  onJumpToLast,
}: MessageNavigationProps): JSX.Element {
  const hasPrevious = currentIndex > 0
  const hasNext = currentIndex < totalMessages - 1
  const [isEditing, setIsEditing] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const handlePrevious = (): void => { if (hasPrevious) onNavigate(currentIndex - 1) }
  const handleNext = (): void => { if (hasNext) onNavigate(currentIndex + 1) }

  const handleCounterClick = (): void => {
    setInputValue(String(currentIndex + 1))
    setIsEditing(true)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  const commitEdit = (): void => {
    const parsed = parseInt(inputValue, 10)
    if (!Number.isNaN(parsed)) {
      onNavigate(Math.max(1, Math.min(parsed, totalMessages)) - 1)
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') commitEdit()
    else if (e.key === 'Escape') setIsEditing(false)
  }

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      padding: '4px 12px',
    }}>
      <button style={navBtn(!hasPrevious)} onClick={onJumpToFirst} disabled={!hasPrevious} title="First message">
        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
        </svg>
      </button>
      <button style={navBtn(!hasPrevious)} onClick={handlePrevious} disabled={!hasPrevious} title="Previous">
        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      <span style={{ fontSize: 12, color: 'var(--vscode-descriptionForeground)', padding: '0 6px', userSelect: 'none' as const }}>
        {isEditing ? (
          <input
            ref={inputRef}
            type="number"
            min={1}
            max={totalMessages}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={commitEdit}
            style={counterInput}
          />
        ) : (
          <span
            style={{ cursor: 'pointer', color: 'var(--vscode-foreground)', fontWeight: 500 }}
            onClick={handleCounterClick}
            title="Click to jump"
          >
            {currentIndex + 1}
          </span>
        )}
        <span style={{ margin: '0 4px' }}>/</span>
        <span style={{ fontWeight: 500, color: 'var(--vscode-foreground)' }}>{totalMessages}</span>
      </span>

      <button style={navBtn(!hasNext)} onClick={handleNext} disabled={!hasNext} title="Next">
        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>
      <button style={navBtn(!hasNext)} onClick={onJumpToLast} disabled={!hasNext} title="Last message">
        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  )
}
