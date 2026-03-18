import { memo, useMemo } from 'react'
import JsonView from '@uiw/react-json-view'
import { vscodeTheme } from '@uiw/react-json-view/vscode'

interface CollapsibleJsonProps {
  content: string
  label?: string
}

export const CollapsibleJson = memo(function CollapsibleJson({ content, label }: CollapsibleJsonProps) {
  const parsed = useMemo(() => {
    try {
      return JSON.parse(content)
    } catch {
      return { error: 'Invalid JSON', raw: content }
    }
  }, [content])

  return (
    <div className="my-1">
      {label && (
        <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--vscode-descriptionForeground)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
          {label}
        </div>
      )}
      <JsonView
        value={parsed}
        style={{ ...vscodeTheme, fontSize: 12, fontFamily: 'var(--vscode-editor-font-family, monospace)', borderRadius: 4, padding: '6px 8px' }}
        collapsed={2}
        displayDataTypes={false}
        enableClipboard={false}
        shortenTextAfterLength={80}
      />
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
