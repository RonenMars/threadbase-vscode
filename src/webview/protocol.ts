import type { Conversation, ExportFormat } from '../core/types'

// Messages sent from extension host → webview
export type ExtensionMessage =
  | { type: 'loadConversation'; conversation: Conversation }
  | { type: 'highlightQuery'; query: string }
  | { type: 'navigationState'; canGoBack: boolean }

// Messages sent from webview → extension host
export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'copyMessage'; content: string }
  | { type: 'exportConversation'; format: ExportFormat }
  | { type: 'openExternal'; url: string }
  | { type: 'continueChat'; projectPath: string; sessionId: string; account?: string }
  | { type: 'openSubagent'; agentId: string }
  | { type: 'openTeamThread'; teamName: string }
  | { type: 'goBack' }
