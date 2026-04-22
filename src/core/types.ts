import type { ToolUseBlock, ToolResult } from "@threadbase/core"

// ─── Shared Domain Types ────────────────────────────────────────────

export interface ConversationMessage {
  type: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  uuid?: string
  metadata?: MessageMetadata
  lineNumber?: number
  isToolResult?: boolean
  isThinking?: boolean
}

export type Account = string  // profile id, e.g. "default", "work", custom uuid

export interface MessageSnapshot {
  text: string;
  timestamp: string;
}

export interface ConversationMeta {
  id: string
  filePath: string
  projectPath: string
  projectName: string
  sessionId: string
  sessionName: string
  timestamp: string
  messageCount: number
  preview: string
  contentSnippet: string
  lastMessageSender: 'user' | 'assistant'
  firstMessage: MessageSnapshot | null;
  lastMessage: MessageSnapshot | null;
  account: Account
  isSubagent?: boolean
  isTeammate?: boolean
  teamName?: string           // the team this session belongs to (from entry.teamName)
  parentSessionId?: string   // file path of the parent .jsonl (= parent's id)
}

export interface Conversation {
  id: string
  filePath: string
  projectPath: string
  projectName: string
  sessionId: string
  sessionName: string
  messages: ConversationMessage[]
  fullText: string
  timestamp: string
  messageCount: number
  account: Account
}

export interface SearchResult {
  id: string
  projectName: string
  projectPath: string
  sessionId: string
  sessionName: string
  preview: string
  timestamp: string
  messageCount: number
  score: number
  lastMessageSender: 'user' | 'assistant'
  account: Account
}

export type ExportFormat = 'markdown' | 'json' | 'text'

export interface ExportResult {
  success: boolean
  filePath?: string
  canceled?: boolean
  error?: string
}

export type SortOption = 'recent' | 'oldest' | 'most-messages' | 'least-messages' | 'alphabetical'
export type DateRangeOption = 'all' | 'today' | 'week' | 'month'

export interface UserPreferences {
  sortBy: SortOption
  dateRange: DateRangeOption
  selectedProject: string
  defaultProfileId?: string
  sidebarWidth?: number
}

// ─── Tool Result Types ──────────────────────────────────────────────
// Canonical definitions live in @threadbase/core; re-exported here for
// internal consumers (scanner, webview types, etc.) without import changes.

export type {
  StructuredPatchHunk,
  EditToolResult,
  BashToolResult,
  ReadToolResult,
  WriteToolResult,
  GlobToolResult,
  GrepToolResult,
  TaskAgentToolResult,
  TaskCreateToolResult,
  TaskUpdateToolResult,
  GenericToolResult,
  ToolResult,
  ToolUseBlock,
} from "@threadbase/core"

// ─── Message Metadata ───────────────────────────────────────────────
// Placed after ToolUseBlock and ToolResult since it references them

export interface TeamInfo {
  teammateId: string
  summary?: string
  color?: string
}

export interface MessageMetadata {
  model?: string
  stopReason?: string | null
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheCreationTokens?: number
  gitBranch?: string
  version?: string
  toolUses?: string[]
  toolUseBlocks?: ToolUseBlock[]
  toolResults?: ToolResult[]
  teamName?: string
  teamInfo?: TeamInfo
}

// ─── Profile Types ───────────────────────────────────────────────────

export interface Profile {
  id: string        // stable slug or uuid, used as Account value
  label: string     // display name, e.g. "Default", "Work"
  emoji: string     // single emoji character
  configDir: string // absolute or ~-prefixed path to CLAUDE_CONFIG_DIR
  enabled: boolean  // soft-disable without deleting
}

export interface ProfilesConfig {
  profiles: Profile[]
}

export interface ProfileUsage {
  conversations: number
  lastUsed: string | null  // ISO timestamp, or null if no conversations
  tokensThisMonth: number
  messages: number
  projects: number
}

export interface ProfilesUsage {
  work: ProfileUsage
  personal: ProfileUsage
}

// ─── Stats Types ─────────────────────────────────────────────────────

export type StatsGranularity = 'day' | 'week' | 'month'

export interface PeriodStat {
  date: string          // YYYY-MM-DD for day/week, YYYY-MM for month
  conversations: number
  messages: number
}

export type DisplayMode = 'list' | 'grouped' | 'tree'

export interface AppSettings {
  displayMode: DisplayMode
}

// ─── Git Worktree Types ──────────────────────────────────────────────

export interface Worktree {
  path: string        // absolute path to the worktree directory
  head: string        // short SHA (first 7 characters of HEAD commit)
  branch: string      // display name: "feature-foo", "main", or "(detached)"
  isMain: boolean     // true = main worktree (first in git output), false = linked
  projectPath: string // absolute path of the main worktree (root project)
  projectName: string // basename(projectPath) — used for display grouping
}

// ─── Git Info Types (for conversation list badges) ──────────────────

export interface GitInfo {
  type: 'none' | 'git' | 'worktree'
  branch?: string           // current branch name
  rootProjectPath?: string  // for worktrees: absolute path to main worktree
  rootProjectName?: string  // basename(rootProjectPath)
}

export interface CreateWorktreeOptions {
  rootPath: string       // cwd for git command (main worktree path)
  worktreePath: string   // absolute path for the new worktree
  branch: string         // new branch name
}

export interface CreateWorktreeResult {
  success: boolean
  error?: string
}
