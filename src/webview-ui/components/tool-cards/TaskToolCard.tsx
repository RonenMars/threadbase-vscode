import { memo } from 'react'
import type { TaskAgentToolResult, TaskCreateToolResult, TaskUpdateToolResult } from '../../types'

// ─── Task Create Card ─────────────────────────────────────────────────

export const TaskCreateCard = memo(function TaskCreateCard({ result }: { result: TaskCreateToolResult }) {
  return (
    <div className="tool-card">
      <div className="tool-card-header rounded-lg">
        <div className="flex items-center gap-2 min-w-0">
          <svg className="w-3.5 h-3.5 text-green-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
          <span className="text-neutral-400 text-[10px] font-mono shrink-0">#{result.taskId}</span>
          <span className="text-neutral-300 text-xs font-medium truncate">{result.subject}</span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-900/40 text-green-400 border border-green-700/40 shrink-0">
          Created
        </span>
      </div>
    </div>
  )
})

// ─── Task Update Card ─────────────────────────────────────────────────

export const TaskUpdateCard = memo(function TaskUpdateCard({ result }: { result: TaskUpdateToolResult }) {
  const isCompleted = result.statusChange?.to === 'completed' || result.statusChange?.to === 'done'

  return (
    <div className="tool-card">
      <div className="tool-card-header" style={{ borderRadius: result.updatedFields.length > 0 ? '8px 8px 0 0' : 8 }}>
        <div className="flex items-center gap-2 min-w-0">
          {isCompleted ? (
            <svg className="w-3.5 h-3.5 text-green-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ) : (
            <svg className="w-3.5 h-3.5 text-blue-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          )}
          <span className="text-neutral-400 text-[10px] font-mono shrink-0">#{result.taskId}</span>
          {result.statusChange && (
            <span className="text-neutral-500 text-xs">
              <span className="text-neutral-400">{result.statusChange.from}</span>
              {' → '}
              <span className={isCompleted ? 'text-green-400' : 'text-blue-400'}>{result.statusChange.to}</span>
            </span>
          )}
        </div>
        <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${
          isCompleted
            ? 'bg-green-900/40 text-green-400 border-green-700/40'
            : 'bg-blue-900/40 text-blue-400 border-blue-700/40'
        }`}>
          {isCompleted ? 'Completed' : 'Updated'}
        </span>
      </div>
      {result.updatedFields.length > 0 && (
        <div style={{
          padding: '6px 10px',
          borderTop: '1px solid var(--vscode-widget-border)',
          fontSize: 11,
          color: 'var(--vscode-descriptionForeground)',
          display: 'flex',
          flexWrap: 'wrap' as const,
          gap: 4,
        }}>
          <span style={{ opacity: 0.6 }}>changed:</span>
          {result.updatedFields.map(f => (
            <span
              key={f}
              style={{
                padding: '0 5px',
                background: 'var(--vscode-badge-background)',
                color: 'var(--vscode-badge-foreground)',
                borderRadius: 3,
                fontFamily: 'var(--vscode-editor-font-family, monospace)',
                fontSize: 10,
              }}
            >
              {f}
            </span>
          ))}
        </div>
      )}
    </div>
  )
})

// ─── Task Agent Card ──────────────────────────────────────────────────

export const TaskAgentCard = memo(function TaskAgentCard({
  result,
  onOpenSubagent,
}: {
  result: TaskAgentToolResult
  onOpenSubagent?: (agentId: string) => void
}) {
  return (
    <div className="tool-card">
      <div className="tool-card-header rounded-lg">
        <div className="flex items-center gap-2 min-w-0">
          <svg className="w-3.5 h-3.5 text-indigo-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          <span className="text-neutral-300 text-xs">Sub-agent</span>
          <span className="text-neutral-500 text-[10px] font-mono truncate">{result.agentId}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-[10px] px-1.5 py-0.5 rounded border ${
            result.status === 'completed'
              ? 'bg-green-900/40 text-green-400 border-green-700/40'
              : 'bg-amber-900/40 text-amber-400 border-amber-700/40'
          }`}>
            {result.status}
          </span>
          {onOpenSubagent && (
            <button
              onClick={() => onOpenSubagent(result.agentId)}
              className="text-[10px] px-1.5 py-0.5 rounded border bg-indigo-900/40 text-indigo-300 border-indigo-700/40 hover:bg-indigo-800/60 transition-colors cursor-pointer"
              title="Open subagent conversation"
            >
              View →
            </button>
          )}
        </div>
      </div>
    </div>
  )
})
