import React from 'react'
import type { BashToolResult } from '../../types'

interface Props {
  result: BashToolResult
}

export function BashTerminalCard({ result }: Props) {
  const hasOutput = result.stdout || result.stderr

  return (
    <div className="bash-card">
      {result.interrupted && (
        <div className="bash-interrupted">⚠ Interrupted</div>
      )}
      {result.stdout && (
        <pre className="bash-stdout">{result.stdout}</pre>
      )}
      {result.stderr && (
        <pre className="bash-stderr">{result.stderr}</pre>
      )}
      {!hasOutput && (
        <span className="bash-empty">(no output)</span>
      )}
    </div>
  )
}
