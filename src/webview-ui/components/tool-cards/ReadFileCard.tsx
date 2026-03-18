import { memo, useState } from 'react'
import type { ReadToolResult } from '../../types'

export default memo(function ReadFileCard({ result }: { result: ReadToolResult }) {
  const [expanded, setExpanded] = useState(false)
  const dirParts = result.filePath.split('/')
  const basename = dirParts.pop() || ''
  const directory = dirParts.join('/') + '/'
  const hasContent = !!result.content

  return (
    <div className="tool-card">
      <button
        onClick={() => setExpanded(!expanded)}
        disabled={!hasContent}
        className={`tool-card-header w-full transition-colors${hasContent ? ' cursor-pointer hover:bg-neutral-800/50' : ''}`}
        style={{ borderRadius: expanded ? '8px 8px 0 0' : '8px' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <svg className="w-3.5 h-3.5 text-emerald-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
          </svg>
          <span className="text-neutral-500 text-xs truncate">{directory}</span>
          <span className="text-neutral-200 text-xs font-semibold">{basename}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-900/40 text-emerald-400 border border-emerald-700/40">
            Read
          </span>
          {hasContent && (
            <span className="text-[10px] text-neutral-500">{expanded ? '▼' : '▶'}</span>
          )}
        </div>
      </button>

      {expanded && result.content && (
        <div className="bg-neutral-950 border border-t-0 border-neutral-800 rounded-b-lg overflow-hidden">
          <pre className="px-3 py-2 font-mono text-xs text-neutral-400 whitespace-pre overflow-x-auto max-h-64 overflow-y-auto leading-5">
            {result.content}
          </pre>
        </div>
      )}
    </div>
  )
})
