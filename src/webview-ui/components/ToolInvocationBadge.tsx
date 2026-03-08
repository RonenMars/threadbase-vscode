import { memo } from 'react'
import type { ToolUseBlock } from '../types'

interface ToolInvocationBadgeProps {
  blocks: ToolUseBlock[]
}

export default memo(function ToolInvocationBadge({ blocks }: ToolInvocationBadgeProps) {
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 3 }}>
      {blocks.map((block) => (
        <span
          key={block.id}
          title={JSON.stringify(block.input, null, 2)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '1px 5px',
            borderRadius: 3,
            fontSize: 10,
            fontFamily: 'var(--vscode-editor-font-family)',
            backgroundColor: 'var(--vscode-textBlockQuote-background)',
            color: 'var(--vscode-descriptionForeground)',
            border: '1px solid var(--vscode-widget-border)',
            maxWidth: 220,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap' as const,
          }}
        >
          <span>{getToolIcon(block.name)}</span>
          <span style={{ color: 'var(--vscode-foreground)', fontWeight: 500 }}>{getShortToolName(block.name)}</span>
          {getKeyParam(block) && (
            <span style={{ opacity: 0.6, overflow: 'hidden', textOverflow: 'ellipsis' }}>{getKeyParam(block)}</span>
          )}
        </span>
      ))}
    </span>
  )
})

function getShortToolName(name: string): string {
  if (name.startsWith('mcp__')) {
    const parts = name.split('__')
    return parts[parts.length - 1] || name
  }
  return name
}

function getKeyParam(block: ToolUseBlock): string {
  const input = block.input
  const name = block.name

  if (name === 'Edit' || name === 'Read' || name === 'Write') {
    const fp = input.file_path as string | undefined
    if (fp) return basename(fp)
  }
  if (name === 'Bash') {
    const cmd = input.command as string | undefined
    if (cmd) return cmd.length > 40 ? cmd.slice(0, 40) + '…' : cmd
  }
  if (name === 'Glob') return (input.pattern as string) || ''
  if (name === 'Grep') return (input.pattern as string) || ''
  if (name === 'Task') return (input.description as string) || ''

  if (input.relative_path) return basename(input.relative_path as string)
  if (input.name_path_pattern) return input.name_path_pattern as string
  if (input.file_path) return basename(input.file_path as string)

  return ''
}

function basename(path: string): string {
  return path.split('/').pop() || path
}

function getToolIcon(name: string): string {
  switch (name) {
    case 'Edit': return '✏️'
    case 'Read': return '📖'
    case 'Write': return '📝'
    case 'Bash': return '⚡'
    case 'Glob': return '🔍'
    case 'Grep': return '🔎'
    case 'Task': return '🤖'
    case 'TaskCreate': return '📋'
    case 'TaskUpdate': return '✅'
    case 'EnterPlanMode': return '📐'
    case 'ExitPlanMode': return '🚀'
    default:
      if (name.startsWith('mcp__')) return '🔧'
      return '⚙️'
  }
}
