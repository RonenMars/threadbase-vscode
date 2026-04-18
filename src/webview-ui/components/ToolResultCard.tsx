import { memo } from 'react'
import type { ToolResult } from '../types'
import { WriteFileCard, GlobResultCard, GrepResultCard } from '@threadbase/ui'
import EditDiffCard from './tool-cards/EditDiffCard'
import { BashTerminalCard } from './tool-cards/BashTerminalCard'
import ReadFileCard from './tool-cards/ReadFileCard'
import { GenericToolCard } from './tool-cards/GenericToolCard'
import { TaskAgentCard, TaskCreateCard, TaskUpdateCard } from './tool-cards/TaskToolCard'

interface ToolResultCardProps {
  results: ToolResult[]
  onOpenSubagent?: (agentId: string) => void
}

export default memo(function ToolResultCard({ results, onOpenSubagent }: ToolResultCardProps) {
  return (
    <div className="space-y-2">
      {results.map((result, i) => (
        <ToolResultDispatch key={i} result={result} onOpenSubagent={onOpenSubagent} />
      ))}
    </div>
  )
})

function ToolResultDispatch({ result, onOpenSubagent }: { result: ToolResult; onOpenSubagent?: (agentId: string) => void }) {
  switch (result.type) {
    case 'edit':
      return <EditDiffCard result={result} />
    case 'bash':
      return <BashTerminalCard result={result} />
    case 'read':
      return <ReadFileCard result={result} />
    case 'write':
      return <WriteFileCard result={result} />
    case 'glob':
      return <GlobResultCard result={result} />
    case 'grep':
      return <GrepResultCard result={result} />
    case 'taskAgent':
      return <TaskAgentCard result={result} onOpenSubagent={onOpenSubagent} />
    case 'taskCreate':
      return <TaskCreateCard result={result} />
    case 'taskUpdate':
      return <TaskUpdateCard result={result} />
    case 'generic':
      return <GenericToolCard result={result} />
    default:
      return null
  }
}
