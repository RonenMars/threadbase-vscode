import React from 'react'
import type { BashToolResult } from '../../types'
import { CollapsibleJson, isValidJson } from './CollapsibleJson'

interface Props {
  result: BashToolResult
}

function lineCount(s: string): number {
  return s.split('\n').length
}

function shouldUseCollapsibleJson(s: string): boolean {
  return isValidJson(s) && lineCount(s) > 5
}

export function BashTerminalCard({ result }: Props) {
  const hasOutput = result.stdout || result.stderr

  return (
    <div className="bash-card">
      {result.interrupted && (
        <div className="bash-interrupted">⚠ Interrupted</div>
      )}
      {result.stdout && (
        shouldUseCollapsibleJson(result.stdout)
          ? <CollapsibleJson content={result.stdout} label="stdout" />
          : <pre className="bash-stdout">{result.stdout}</pre>
      )}
      {result.stderr && (
        shouldUseCollapsibleJson(result.stderr)
          ? <CollapsibleJson content={result.stderr} label="stderr" />
          : <pre className="bash-stderr">{result.stderr}</pre>
      )}
      {!hasOutput && (
        <span className="bash-empty">(no output)</span>
      )}
    </div>
  )
}
