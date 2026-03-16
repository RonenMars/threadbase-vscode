import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type { Conversation, ConversationMessage, ExportFormat } from './types'
import type { ExtensionMessage } from '../webview/protocol'
import { postMessage } from './vscodeApi'
import MessageContent from './components/MessageContent'
import ToolResultCard from './components/ToolResultCard'
import ToolInvocationBadge from './components/ToolInvocationBadge'
import MessageNavigation from './components/MessageNavigation'
import ErrorBoundary from './components/ErrorBoundary'

const s = {
  root: {
    display: "flex",
    flexDirection: "column" as const,
    height: "100vh",
    fontFamily: "var(--vscode-font-family)",
    fontSize: "var(--vscode-font-size)",
    color: "var(--vscode-foreground)",
    backgroundColor: "var(--vscode-editor-background)",
    overflow: "hidden",
  },
  header: {
    padding: "10px 16px 8px",
    borderBottom: "1px solid var(--vscode-widget-border)",
    flexShrink: 0,
  },
  headerTop: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    fontWeight: 600,
    fontSize: 14,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
    flex: 1,
  },
  subtitle: {
    fontSize: 11,
    color: "var(--vscode-descriptionForeground)",
    marginTop: 2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  headerMeta: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
    flexWrap: "wrap" as const,
  },
  badge: {
    fontSize: 11,
    color: "var(--vscode-descriptionForeground)",
    backgroundColor: "var(--vscode-badge-background)",
    color2: "var(--vscode-badge-foreground)",
    padding: "1px 6px",
    borderRadius: 10,
  },
  exportBtn: {
    fontSize: 11,
    padding: "2px 8px",
    background: "var(--vscode-button-secondaryBackground)",
    color: "var(--vscode-button-secondaryForeground)",
    border: "1px solid var(--vscode-button-border, transparent)",
    borderRadius: 3,
    cursor: "pointer",
  },
  navBar: {
    flexShrink: 0,
    borderBottom: "1px solid var(--vscode-widget-border)",
  },
  messages: {
    flex: 1,
    overflowY: "auto" as const,
    padding: "8px 0",
  },
  emptyState: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    color: "var(--vscode-descriptionForeground)",
    fontSize: 13,
  },
};

export function App() {
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [highlightQuery, setHighlightQuery] = useState('')
  const [currentIndex, setCurrentIndex] = useState(0)
  const messageRefs = useRef<(HTMLDivElement | null)[]>([])
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    postMessage({ type: "ready" });

    const handler = (event: MessageEvent) => {
      const message = event.data as ExtensionMessage;
      switch (message.type) {
        case "loadConversation":
          setConversation(message.conversation);
          setCurrentIndex(0);
          messageRefs.current = [];
          break;
        case "highlightQuery":
          setHighlightQuery(message.query);
          break;
      }
    };

    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  const nonToolResultMessages = useMemo(
    () => conversation?.messages.filter((m) => !m.isToolResult) ?? [],
    [conversation],
  );

  useEffect(() => {
    if (conversation) {
      bottomRef.current?.scrollIntoView({ behavior: 'instant' })
    }
  }, [conversation])

  const scrollToIndex = useCallback((index: number) => {
    const el = messageRefs.current[index];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const handleNavigate = useCallback(
    (index: number) => {
      setCurrentIndex(index);
      scrollToIndex(index);
    },
    [scrollToIndex],
  );

  const handleCopy = useCallback((content: string) => {
    postMessage({ type: "copyMessage", content });
  }, []);

  const handleExport = useCallback((format: ExportFormat) => {
    postMessage({ type: "exportConversation", format });
  }, []);

  const handleContinueChat = useCallback(() => {
    if (!conversation) return;
    postMessage({
      type: "continueChat",
      projectPath: conversation.projectPath,
      sessionId: conversation.sessionId,
      account: conversation.account,
    });
  }, [conversation]);

  if (!conversation) {
    return (
      <div style={s.root}>
        <div style={s.emptyState}>Select a conversation from the sidebar</div>
      </div>
    );
  }

  const title = conversation.sessionName
    ? conversation.sessionName.replace(/\s+/g, " ").trim().slice(0, 60)
    : conversation.sessionId.slice(0, 8);

  return (
    <div style={s.root}>
      {/* Header */}
      <div style={s.header}>
        <div style={s.headerTop}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={s.title} title={conversation.sessionName}>
              {title}
            </div>
            <div style={s.subtitle}>{conversation.projectName}</div>
          </div>
        </div>
        <div style={s.headerMeta}>
          <span
            style={{
              ...s.badge,
              color: "var(--vscode-badge-foreground)",
              backgroundColor: "var(--vscode-badge-background)",
            }}
          >
            {conversation.messageCount} messages
          </span>
          <button style={s.exportBtn} onClick={() => handleExport("markdown")}>
            MD
          </button>
          <button style={s.exportBtn} onClick={() => handleExport("json")}>
            JSON
          </button>
          <button style={s.exportBtn} onClick={() => handleExport("text")}>
            TXT
          </button>
          <button
            style={{
              ...s.exportBtn,
              background: "var(--vscode-button-background)",
              color: "var(--vscode-button-foreground)",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
            onClick={handleContinueChat}
            title="Continue this conversation in Claude"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="currentColor"
              style={{ flexShrink: 0 }}
            >
              <path d="M14 1H2C1.45 1 1 1.45 1 2v8c0 .55.45 1 1 1h2v3l3-3h7c.55 0 1-.45 1-1V2c0-.55-.45-1-1-1z" />
            </svg>
            Resume chat
          </button>
        </div>
      </div>

      {/* Navigation */}
      {nonToolResultMessages.length > 0 && (
        <div style={s.navBar}>
          <MessageNavigation
            currentIndex={currentIndex}
            totalMessages={nonToolResultMessages.length}
            onNavigate={handleNavigate}
            onJumpToFirst={() => handleNavigate(0)}
            onJumpToLast={() =>
              handleNavigate(nonToolResultMessages.length - 1)
            }
          />
        </div>
      )}

      {/* Messages */}
      <ErrorBoundary>
        <div style={s.messages}>
          {nonToolResultMessages.map((message, index) => (
            <MessageItem
              key={message.uuid ?? `${message.type}-${index}`}
              ref={(el) => { messageRefs.current[index] = el }}
              message={message}
              highlightQuery={highlightQuery}
              onCopy={handleCopy}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      </ErrorBoundary>
    </div>
  );
}

interface MessageItemProps {
  message: ConversationMessage;
  highlightQuery: string;
  onCopy: (content: string) => void;
}

const MessageItem = React.forwardRef<HTMLDivElement, MessageItemProps>(
  function MessageItem({ message, highlightQuery, onCopy }, ref) {
    const [hovered, setHovered] = useState(false);
    const isUser = message.type === "user";

    const containerStyle: React.CSSProperties = {
      padding: "10px 16px",
      borderBottom: "1px solid var(--vscode-widget-border)",
      backgroundColor: isUser
        ? "var(--vscode-list-hoverBackground)"
        : "transparent",
      position: "relative",
    };

    const roleBadgeStyle: React.CSSProperties = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      fontSize: 11,
      fontWeight: 600,
      textTransform: "uppercase" as const,
      letterSpacing: "0.04em",
      color: isUser
        ? "var(--vscode-terminal-ansiBlue)"
        : "var(--vscode-terminal-ansiGreen)",
      marginBottom: 5,
    };

    const metaStyle: React.CSSProperties = {
      display: "flex",
      flexWrap: "wrap" as const,
      gap: 8,
      marginTop: 6,
      fontSize: 10,
      color: "var(--vscode-descriptionForeground)",
      opacity: 0.7,
    };

    const copyBtnStyle: React.CSSProperties = {
      position: "absolute" as const,
      top: 8,
      right: 12,
      fontSize: 11,
      padding: "2px 7px",
      background: "var(--vscode-button-secondaryBackground)",
      color: "var(--vscode-button-secondaryForeground)",
      border: "1px solid var(--vscode-button-border, transparent)",
      borderRadius: 3,
      cursor: "pointer",
      opacity: hovered ? 1 : 0,
      transition: "opacity 0.15s",
    };

    return (
      <div
        ref={ref}
        style={containerStyle}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {/* Role label row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={roleBadgeStyle}>
            <span>{isUser ? "▶ User" : "◆ Assistant"}</span>
            {message.metadata?.toolUseBlocks &&
              message.metadata.toolUseBlocks.length > 0 && (
                <ToolInvocationBadge blocks={message.metadata.toolUseBlocks} />
              )}
          </div>
        </div>

        {/* Copy button */}
        {message.content && (
          <button
            style={copyBtnStyle}
            onClick={() => onCopy(message.content)}
            title="Copy message"
          >
            Copy
          </button>
        )}

        {/* Content */}
        {message.content && !message.isToolResult && (
          <MessageContent content={message.content} query={highlightQuery} />
        )}

        {/* Tool results */}
        {message.metadata?.toolResults &&
          message.metadata.toolResults.length > 0 && (
            <ToolResultCard results={message.metadata.toolResults} />
          )}

        {/* Metadata footer */}
        {message.metadata &&
          (message.metadata.model || message.metadata.inputTokens) && (
            <div style={metaStyle}>
              {message.metadata.model && <span>{message.metadata.model}</span>}
              {message.metadata.inputTokens !== undefined && (
                <span>
                  ↑{message.metadata.inputTokens} ↓
                  {message.metadata.outputTokens ?? 0} tokens
                </span>
              )}
              {message.metadata.gitBranch && (
                <span>⎇ {message.metadata.gitBranch}</span>
              )}
            </div>
          )}
      </div>
    );
  },
);
