import React, { useState } from 'react'
import type { BashToolResult } from '../../types'
import { CollapsibleJson, isValidJson } from './CollapsibleJson'
import DiffView, { splitDiffSegments } from './DiffView'

interface Props {
  result: BashToolResult
}

function lineCount(s: string): number {
  return s.split('\n').length
}

function shouldUseCollapsibleJson(s: string): boolean {
  return isValidJson(s) && lineCount(s) > 5
}

function containsDiff(s: string): boolean {
  return s.includes('diff --git ')
}

function StdoutContent({ text }: { text: string }) {
  if (shouldUseCollapsibleJson(text)) {
    return <CollapsibleJson content={text} label="stdout" />
  }

  if (containsDiff(text)) {
    const segments = splitDiffSegments(text)
    return (
      <>
        {segments.map((seg, i) =>
          seg.type === 'diff'
            ? <DiffView key={i} diff={seg.content} />
            : seg.content.trim()
              ? <pre key={i} className="bash-stdout">{seg.content}</pre>
              : null
        )}
      </>
    )
  }

  return <pre className="bash-stdout">{text}</pre>
}

export function BashTerminalCard({ result }: Props) {
  const label = result.description || 'Bash'
  const [expanded, setExpanded] = useState(false)
  const hasOutput = result.stdout || result.stderr

  return (
    <div className="tool-card">
      <button
        onClick={() => setExpanded(!expanded)}
        className="tool-card-header w-full rounded-t-lg cursor-pointer hover:bg-neutral-800/50 transition-colors"
        style={{ borderRadius: expanded ? undefined : '8px' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <TerminalIcon />
          <span className="text-neutral-300 text-xs truncate">{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {result.interrupted && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/40 text-amber-400 border border-amber-700/40">
              interrupted
            </span>
          )}
          <span className="text-[10px] text-neutral-500">
            {expanded ? '▼' : '▶'}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="bg-neutral-950 border border-t-0 border-neutral-800 rounded-b-lg overflow-hidden">
          {result.command && (
            <div className="px-3 pt-2 bg-neutral-900/50 border-b border-neutral-800/50">
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--vscode-descriptionForeground)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
                Command
              </div>
              <pre className="text-[11px] text-neutral-500 overflow-x-auto whitespace-pre-wrap break-all pb-2">{result.command}</pre>
            </div>
          )}
          <div className="bash-card">
            {hasOutput && (
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--vscode-descriptionForeground)', textTransform: 'uppercase', letterSpacing: '0.05em', padding: '8px 12px 4px' }}>
                Output
              </div>
            )}
            {result.stdout && <StdoutContent text={result.stdout} />}
            {result.stderr && (
              shouldUseCollapsibleJson(result.stderr)
                ? <CollapsibleJson content={result.stderr} label="stderr" />
                : <pre className="bash-stderr">{result.stderr}</pre>
            )}
            {!hasOutput && (
              <span className="bash-empty">(no output)</span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function TerminalIcon() {
  return (
    <svg className="w-3.5 h-3.5 text-green-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  )
}
