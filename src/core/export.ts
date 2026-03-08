import type { Conversation, ExportFormat } from './types'
import { formatAsMarkdown, formatAsText } from './formatters'

export interface ExportContent {
  content: string
  defaultFilename: string
  extension: string
  mimeType: string
}

export function buildExportContent(conversation: Conversation, format: ExportFormat): ExportContent {
  const extensions: Record<ExportFormat, string> = {
    markdown: 'md',
    json: 'json',
    text: 'txt',
  }
  const mimeTypes: Record<ExportFormat, string> = {
    markdown: 'text/markdown',
    json: 'application/json',
    text: 'text/plain',
  }

  const sessionPrefix = conversation.sessionId?.slice(0, 8) || Date.now().toString()
  const ext = extensions[format]

  let content: string
  if (format === 'json') {
    content = JSON.stringify(conversation, null, 2)
  } else if (format === 'markdown') {
    content = formatAsMarkdown(conversation)
  } else {
    content = formatAsText(conversation)
  }

  return {
    content,
    defaultFilename: `conversation-${sessionPrefix}.${ext}`,
    extension: ext,
    mimeType: mimeTypes[format],
  }
}
