import type { ConversationMeta, SortOption, DateRangeOption } from '../core/types'

export interface SessionInfo {
  terminalId: number   // vscode.Terminal.processId — stable per session
  name: string         // display label, e.g. "Claude — my-project"
  folderPath: string   // absolute path, used for panel matching
  startedAt: string    // ISO timestamp
}

// Extension Host → List Webview
export type ListExtensionMessage =
  | { type: 'loadFolder'; folderPath: string; conversations: ConversationMeta[] }
  | { type: 'loadPreferences'; sortBy: SortOption; dateRange: DateRangeOption; lockFilters: boolean }
  | { type: 'reveal' }
  | { type: 'sessionOpened'; session: SessionInfo }
  | { type: 'sessionClosed'; terminalId: number }
  | { type: 'sessionFocused'; terminalId: number }

// List Webview → Extension Host
export type ListWebviewMessage =
  | { type: 'ready' }
  | { type: 'openConversation'; id: string }
  | { type: 'focusSession'; terminalId: number }
  | { type: 'startSession'; folderPath: string }
  | { type: 'setPreferences'; sortBy: SortOption; dateRange: DateRangeOption; lockFilters: boolean }
