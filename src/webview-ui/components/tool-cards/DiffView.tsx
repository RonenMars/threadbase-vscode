import { memo, useState } from 'react'

/**
 * Renders raw unified diff text (e.g. `git diff` output) with proper
 * syntax highlighting, line numbers, and file headers.
 */

interface DiffFile {
  filePath: string
  hunks: DiffHunk[]
}

interface DiffHunk {
  header: string  // the full @@ line
  oldStart: number
  newStart: number
  lines: string[] // each line keeps its +/- / space prefix
}

const COLLAPSED_THRESHOLD = 40

export default memo(function DiffView({ diff }: { diff: string }) {
  const files = parseUnifiedDiff(diff)

  if (files.length === 0) return null

  return (
    <div className="space-y-2">
      {files.map((file, fi) => (
        <DiffFileCard key={fi} file={file} />
      ))}
    </div>
  )
})

function DiffFileCard({ file }: { file: DiffFile }) {
  const totalLines = file.hunks.reduce((n, h) => n + h.lines.length, 0)
  const shouldCollapse = totalLines > COLLAPSED_THRESHOLD
  const [expanded, setExpanded] = useState(!shouldCollapse)

  const dirParts = file.filePath.split('/')
  const basename = dirParts.pop() || ''
  const directory = dirParts.length > 0 ? dirParts.join('/') + '/' : ''

  return (
    <div className="tool-card">
      <div className="tool-card-header">
        <div className="flex items-center gap-2 min-w-0">
          <FileIcon />
          {directory && (
            <span className="text-neutral-500 text-xs truncate">{directory}</span>
          )}
          <span className="text-neutral-200 text-xs font-semibold">{basename}</span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-900/40 text-cyan-400 border border-cyan-700/40">
          Diff
        </span>
      </div>

      <div className="bg-neutral-950 border border-neutral-800 rounded-b-lg overflow-x-auto font-mono text-xs leading-5">
        {file.hunks.map((hunk, hi) => {
          let oldLine = hunk.oldStart
          let newLine = hunk.newStart
          const hunkLines = expanded
            ? hunk.lines
            : (hi === 0 ? hunk.lines.slice(0, COLLAPSED_THRESHOLD) : [])

          return (
            <div key={hi}>
              {(hi > 0 || expanded) && (
                <div className="diff-hunk-header text-neutral-500 text-[10px] px-3 py-0.5 bg-neutral-900/50 border-y border-neutral-800/50">
                  {hunk.header}
                </div>
              )}
              {hunkLines.map((line, li) => {
                const prefix = line[0] || ' '
                let lineNum = ''
                let cls = ''

                if (prefix === '-') {
                  lineNum = String(oldLine++)
                  cls = 'diff-removed'
                } else if (prefix === '+') {
                  lineNum = String(newLine++)
                  cls = 'diff-added'
                } else {
                  lineNum = String(oldLine++)
                  newLine++
                  cls = 'diff-context'
                }

                return (
                  <div key={`${hi}-${li}`} className={`flex ${cls}`}>
                    <span className="diff-line-num w-10 shrink-0 text-right pr-2 select-none text-neutral-600">
                      {lineNum}
                    </span>
                    <span className="diff-line-prefix w-4 shrink-0 text-center select-none">
                      {prefix}
                    </span>
                    <span className="diff-line-content pr-3 whitespace-pre">{line.slice(1)}</span>
                  </div>
                )
              })}
            </div>
          )
        })}

        {shouldCollapse && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="w-full px-3 py-1.5 text-[10px] text-neutral-500 hover:text-neutral-300 bg-neutral-900/50 border-t border-neutral-800/50 transition-colors"
          >
            {expanded ? '▲ Collapse' : `▼ Show all ${totalLines} lines`}
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Parser ───────────────────────────────────────────────────────────

function parseUnifiedDiff(text: string): DiffFile[] {
  const files: DiffFile[] = []
  const lines = text.split('\n')
  let i = 0

  while (i < lines.length) {
    // Look for `diff --git a/... b/...`
    if (lines[i].startsWith('diff --git ')) {
      const match = lines[i].match(/^diff --git a\/(.+?) b\/(.+)$/)
      const filePath = match ? match[2] : 'unknown'
      i++

      // Skip index, old mode, new mode, --- , +++ lines
      while (i < lines.length && !lines[i].startsWith('@@') && !lines[i].startsWith('diff --git ')) {
        i++
      }

      const hunks: DiffHunk[] = []
      while (i < lines.length && !lines[i].startsWith('diff --git ')) {
        if (lines[i].startsWith('@@')) {
          const hunkHeader = lines[i]
          const hunkMatch = hunkHeader.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
          const oldStart = hunkMatch ? parseInt(hunkMatch[1], 10) : 1
          const newStart = hunkMatch ? parseInt(hunkMatch[2], 10) : 1
          i++

          const hunkLines: string[] = []
          while (i < lines.length && !lines[i].startsWith('@@') && !lines[i].startsWith('diff --git ')) {
            const line = lines[i]
            // Diff content lines start with +, -, or space
            if (line.startsWith('+') || line.startsWith('-') || line.startsWith(' ') || line === '') {
              hunkLines.push(line || ' ')
            } else {
              // e.g. "\ No newline at end of file"
              break
            }
            i++
          }
          // Skip "\ No newline..." markers
          while (i < lines.length && lines[i].startsWith('\\')) {
            i++
          }

          hunks.push({ header: hunkHeader, oldStart, newStart, lines: hunkLines })
        } else {
          i++
        }
      }

      if (hunks.length > 0) {
        files.push({ filePath, hunks })
      }
    } else {
      i++
    }
  }

  return files
}

// ─── Detect diff content in arbitrary text ────────────────────────────

export interface TextSegment {
  type: 'text' | 'diff'
  content: string
}

/**
 * Split arbitrary text (e.g. bash stdout) into alternating text and diff
 * segments so callers can render diffs with DiffView and the rest as-is.
 */
export function splitDiffSegments(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  const lines = text.split('\n')
  let i = 0
  let textBuf: string[] = []

  const flushText = () => {
    if (textBuf.length > 0) {
      segments.push({ type: 'text', content: textBuf.join('\n') })
      textBuf = []
    }
  }

  while (i < lines.length) {
    if (lines[i].startsWith('diff --git ')) {
      flushText()

      const diffLines: string[] = []
      diffLines.push(lines[i])
      i++

      // Consume until we hit the next non-diff content or EOF
      while (i < lines.length) {
        const line = lines[i]
        if (
          line.startsWith('diff --git ') ||
          line.startsWith('index ') ||
          line.startsWith('--- ') ||
          line.startsWith('+++ ') ||
          line.startsWith('@@') ||
          line.startsWith('+') ||
          line.startsWith('-') ||
          line.startsWith(' ') ||
          line.startsWith('\\') ||
          line.startsWith('old mode') ||
          line.startsWith('new mode') ||
          line.startsWith('new file mode') ||
          line.startsWith('deleted file mode') ||
          line.startsWith('similarity index') ||
          line.startsWith('rename from') ||
          line.startsWith('rename to') ||
          line.startsWith('copy from') ||
          line.startsWith('copy to') ||
          line === ''
        ) {
          diffLines.push(line)
          i++
        } else {
          break
        }
      }

      segments.push({ type: 'diff', content: diffLines.join('\n') })
    } else {
      textBuf.push(lines[i])
      i++
    }
  }

  flushText()
  return segments
}

function FileIcon() {
  return (
    <svg className="w-3.5 h-3.5 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  )
}
