import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type { Conversation, ConversationMessage, ExportFormat } from './types'
import type { ExtensionMessage } from '../webview/protocol'
import { postMessage } from './vscodeApi'
import MessageContent from './components/MessageContent'
import ToolResultCard from './components/ToolResultCard'
import ToolInvocationBadge from './components/ToolInvocationBadge'
import MessageNavigation from './components/MessageNavigation'

export function App() {
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [highlightQuery, setHighlightQuery] = useState('')
  const [currentIndex, setCurrentIndex] = useState(0)
  const messageRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    // Tell extension host we're ready to receive data
    postMessage({ type: 'ready' })

    const handler = (event: MessageEvent) => {
      const message = event.data as ExtensionMessage
      switch (message.type) {
        case 'loadConversation':
          setConversation(message.conversation)
          setCurrentIndex(0)
          messageRefs.current = []
          break
        case 'highlightQuery':
          setHighlightQuery(message.query)
          break
      }
    }

    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  const nonToolResultMessages = useMemo(
    () => conversation?.messages.filter(m => !m.isToolResult) ?? [],
    [conversation]
  )

  const scrollToIndex = useCallback((index: number) => {
    const el = messageRefs.current[index]
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  const handleNavigate = useCallback((index: number) => {
    setCurrentIndex(index)
    scrollToIndex(index)
  }, [scrollToIndex])

  const handleJumpToFirst = useCallback(() => {
    handleNavigate(0)
  }, [handleNavigate])

  const handleJumpToLast = useCallback(() => {
    handleNavigate(nonToolResultMessages.length - 1)
  }, [handleNavigate, nonToolResultMessages.length])

  const handleCopy = useCallback((content: string) => {
    postMessage({ type: 'copyMessage', content })
  }, [])

  const handleExport = useCallback((format: ExportFormat) => {
    postMessage({ type: 'exportConversation', format })
  }, [])

  if (!conversation) {
    return (
      <div className="empty-state">
        <p>Select a conversation from the sidebar</p>
      </div>
    )
  }

  return (
    <div className="conversation-view">
      <div className="conversation-header">
        <div className="conversation-title">
          <h2>{conversation.sessionName || conversation.sessionId.slice(0, 8)}</h2>
          <span className="conversation-subtitle">{conversation.projectName}</span>
        </div>
        <div className="conversation-actions">
          <span className="message-count">{conversation.messageCount} messages</span>
          <div className="export-buttons">
            <button onClick={() => handleExport('markdown')}>Export MD</button>
            <button onClick={() => handleExport('json')}>Export JSON</button>
            <button onClick={() => handleExport('text')}>Export TXT</button>
          </div>
        </div>
      </div>

      {nonToolResultMessages.length > 0 && (
        <MessageNavigation
          currentIndex={currentIndex}
          totalMessages={nonToolResultMessages.length}
          onNavigate={handleNavigate}
          onJumpToFirst={handleJumpToFirst}
          onJumpToLast={handleJumpToLast}
        />
      )}

      <div className="messages-container">
        {nonToolResultMessages.map((message, index) => (
          <MessageItem
            key={message.uuid ?? `${message.type}-${index}`}
            ref={(el) => { messageRefs.current[index] = el }}
            message={message}
            highlightQuery={highlightQuery}
            onCopy={handleCopy}
          />
        ))}
      </div>
    </div>
  )
}

interface MessageItemProps {
  message: ConversationMessage
  highlightQuery: string
  onCopy: (content: string) => void
}

const MessageItem = React.forwardRef<HTMLDivElement, MessageItemProps>(
  function MessageItem({ message, highlightQuery, onCopy }, ref) {
    return (
      <div
        ref={ref}
        className={`message message-${message.type}${message.isToolResult ? ' tool-result' : ''}`}
      >
        <div className="message-header">
          <span className="message-role">{message.type}</span>
          {message.metadata?.toolUseBlocks && message.metadata.toolUseBlocks.length > 0 && (
            <div className="tool-badges">
              <ToolInvocationBadge blocks={message.metadata.toolUseBlocks} />
            </div>
          )}
          {message.content && (
            <button
              className="copy-btn"
              onClick={() => onCopy(message.content)}
              title="Copy message"
            >
              Copy
            </button>
          )}
        </div>

        {message.content && !message.isToolResult && (
          <MessageContent
            content={message.content}
            query={highlightQuery}
          />
        )}

        {message.metadata?.toolResults && message.metadata.toolResults.length > 0 && (
          <ToolResultCard results={message.metadata.toolResults} />
        )}

        {message.metadata && (message.metadata.model || message.metadata.inputTokens) && (
          <div className="message-metadata">
            {message.metadata.model && (
              <span className="meta-model">{message.metadata.model}</span>
            )}
            {message.metadata.inputTokens !== undefined && (
              <span className="meta-tokens">
                ↑{message.metadata.inputTokens} ↓{message.metadata.outputTokens ?? 0}
              </span>
            )}
            {message.metadata.gitBranch && (
              <span className="meta-branch">⎇ {message.metadata.gitBranch}</span>
            )}
          </div>
        )}
      </div>
    )
  }
)
