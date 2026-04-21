// src/webview/unifiedProtocol.ts
import type { Conversation, ConversationMeta, SortOption, DateRangeOption, ExportFormat } from '../core/types'

export interface SessionInfo {
  terminalId: number
  name: string
  folderPath: string
  startedAt: string
}

// ── Extension Host → Webview ──────────────────────────────────────────────────

export type ExtensionMessage =
  // Navigation commands
  | { type: 'navigateToList'; folderPath: string; conversations: ConversationMeta[] }
  | { type: 'navigateToConversation'; conversation: Conversation; canGoBackToList: boolean }
  // List-view updates (may arrive while panel shows either view)
  | { type: 'loadPreferences'; sortBy: SortOption; dateRange: DateRangeOption; lockFilters: boolean }
  | { type: 'reveal' }
  | { type: 'sessionOpened'; session: SessionInfo }
  | { type: 'sessionClosed'; terminalId: number }
  | { type: 'sessionFocused'; terminalId: number }
  // Conversation-view updates
  | { type: 'highlightQuery'; query: string }
  | { type: 'navigationState'; canGoBack: boolean }

// ── Webview → Extension Host ──────────────────────────────────────────────────

export type WebviewMessage =
  | { type: 'ready' }
  // List view actions
  | { type: 'openConversation'; id: string }
  | { type: 'focusSession'; terminalId: number }
  | { type: 'startSession'; folderPath: string }
  | { type: 'setPreferences'; sortBy: SortOption; dateRange: DateRangeOption; lockFilters: boolean }
  // Conversation view actions
  | { type: 'goBackToList' }
  | { type: 'goBack' }
  | { type: 'copyMessage'; content: string }
  | { type: 'exportConversation'; format: ExportFormat }
  | { type: 'openExternal'; url: string }
  | { type: 'continueChat'; projectPath: string; sessionId: string; account?: string }
  | { type: 'openSubagent'; agentId: string }
  | { type: 'openTeamThread'; teamName: string }
