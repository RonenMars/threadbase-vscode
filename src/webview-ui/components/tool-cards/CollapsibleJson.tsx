import { memo, useState, useMemo } from 'react'

interface CollapsibleJsonProps {
  content: string
  label?: string
}

export const CollapsibleJson = memo(function CollapsibleJson({ content, label }: CollapsibleJsonProps) {
  const formatted = useMemo(() => {
    try {
      const parsed = JSON.parse(content)
      return JSON.stringify(parsed, null, 2)
    } catch {
      return content
    }
  }, [content])

  const lineCount = useMemo(() => formatted.split('\n').length, [formatted])
  const [expanded, setExpanded] = useState(() => lineCount <= 20)

  const highlighted = useMemo(() => highlightJSON(formatted), [formatted])

  const collapsedPreview = useMemo(() => {
    const firstLine = formatted.split('\n')[0] ?? ''
    const closer = formatted.trimEnd().endsWith('}') ? '{…}' : '[…]'
    return `${firstLine} ${closer} (${content.length} chars)`
  }, [formatted, content])

  return (
    <div className="collapsible-json-wrapper my-1">
      <div
        className="collapsible-json-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '3px 8px',
          background: 'var(--vscode-editorWidget-background, #1e1e2e)',
          borderRadius: expanded ? '4px 4px 0 0' : 4,
          border: '1px solid var(--vscode-widget-border, #3e3e5e)',
          borderBottom: expanded ? 'none' : undefined,
          cursor: 'pointer',
          userSelect: 'none',
        }}
        onClick={() => setExpanded(e => !e)}
      >
        <span style={{ fontSize: 10, color: 'var(--vscode-descriptionForeground)' }}>
          {expanded ? '▼' : '▶'}
        </span>
        {label && (
          <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--vscode-descriptionForeground)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {label}
          </span>
        )}
        <span style={{ fontSize: 10, fontFamily: 'var(--vscode-editor-font-family, monospace)', color: 'var(--vscode-terminal-ansiBlue)' }}>
          JSON
        </span>
        {!expanded && (
          <span style={{ fontSize: 10, fontFamily: 'var(--vscode-editor-font-family, monospace)', color: 'var(--vscode-foreground)', opacity: 0.6 }}>
            {collapsedPreview}
          </span>
        )}
        {expanded && (
          <span style={{ fontSize: 10, color: 'var(--vscode-descriptionForeground)', marginLeft: 'auto' }}>
            {lineCount} lines
          </span>
        )}
      </div>
      {expanded && (
        <pre
          style={{
            margin: 0,
            padding: '8px',
            background: 'var(--vscode-editor-background, #000)',
            border: '1px solid var(--vscode-widget-border, #3e3e5e)',
            borderRadius: '0 0 4px 4px',
            overflowX: 'auto',
            maxHeight: 400,
            overflowY: 'auto',
            fontSize: 12,
            fontFamily: 'var(--vscode-editor-font-family, monospace)',
          }}
        >
          <code dangerouslySetInnerHTML={{ __html: highlighted }} />
        </pre>
      )}
    </div>
  )
})

export function isValidJson(s: string): boolean {
  const trimmed = s.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false
  try {
    JSON.parse(trimmed)
    return true
  } catch {
    return false
  }
}

// ─── JSON Syntax Highlighter ────────────────────────────────────────

function highlightJSON(json: string): string {
  return json
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"([^"]+)":/g, '<span style="color:var(--vscode-terminal-ansiYellow)">"$1"</span>:')
    .replace(/:\s*"([^"]*)"/g, ': <span style="color:var(--vscode-terminal-ansiGreen)">"$1"</span>')
    .replace(/:\s*(true|false)/g, ': <span style="color:var(--vscode-terminal-ansiBlue)">$1</span>')
    .replace(/:\s*(null)/g, ': <span style="color:var(--vscode-terminal-ansiRed)">$1</span>')
    .replace(/:\s*(-?\d+\.?\d*)/g, ': <span style="color:var(--vscode-terminal-ansiCyan)">$1</span>')
}
