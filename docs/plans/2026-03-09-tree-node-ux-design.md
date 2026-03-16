# Tree Node UX Design — Sidebar Conversation History

**Date:** 2026-03-09
**Branch:** feat/streaming-index-resume-chat
**Scope:** `src/providers/ConversationTreeProvider.ts` (one file, PathSegmentItem constructor)

---

## Problem

The sidebar tree has three distinct node types that require different interactions:

1. **Leaf** — has direct conversations, no children → should open history on row click
2. **Non-leaf with direct conversations** — has children AND direct conversations → expand/collapse on row click, open history via hover button
3. **Non-leaf navigation only** — has children but no direct conversations (intermediate path) → expand/collapse only

Currently all three look visually identical (grey `folder` icon). Leaf nodes have no `command` set, so clicking them does nothing — the hover-only inline button is the only action path.

---

## Tree Invariants (important constraints)

- A grey navigation node (`conversations.length === 0`) always has `totalConversations > 0` — the tree never includes branches with zero conversations anywhere under them.
- Single-child empty segments are visually compacted by `compactTree()` (e.g. `/a/b/c` collapses to one item if `b` has no conversations and only one child).

---

## Solution: Approach A — Icon Language + Row Click on Leaves

### Icon Language

| Icon | Color | Meaning | Row click | Hover button |
|------|-------|---------|-----------|--------------|
| `comment-discussion` | `terminal.ansiGreen` | Leaf: direct convos, no children | Opens history | `[▶]` (redundant, kept) |
| `folder-opened` | `terminal.ansiGreen` | Non-leaf with direct convos | Expand/collapse | `[▶]` Opens history |
| `folder` | none (grey) | Navigation-only intermediate | Expand/collapse | — |

**Color rule:** green = "history lives directly here." Grey = "navigate through me."

### Always-Visible Counter

All nodes render `[N]` in the VS Code `description` field (always visible, not hover-dependent):
- Leaf: `[node.conversations.length]` (= `totalConversations` for a leaf)
- Non-leaf with convos: `[node.totalConversations]`
- Navigation-only: `[node.totalConversations]` — communicates "N convos nested under here"

Format change: `String(node.totalConversations)` → `` `[${node.totalConversations}]` ``

### Sidebar Appearance

```
 CLAUDE HISTORY
 ────────────────────────────────────────────────
 ▼ 📂  app                                  [24]   green open-folder: has direct history
   ▼ 📂  src                                [15]   green open-folder: has direct history
        💬  ui                               [8]   green leaf: click row = open history
        💬  lib                              [7]   green leaf: click row = open history
   ▶ 📁  build                              [12]   grey folder: navigation only
        💬  output                          [12]   green leaf
   ▶ 📂  assets                              [9]   green open-folder: has direct history
        💬  icons                            [4]   green leaf
        💬  fonts                            [5]   green leaf
```

---

## Implementation

### File: `src/providers/ConversationTreeProvider.ts`

**Change 1 — description format** (line ~108):
```typescript
// Before
this.description = String(node.totalConversations)

// After
this.description = `[${node.totalConversations}]`
```

**Change 2 — icon + command logic** (lines ~111–118):
```typescript
// Before
if (isLeaf) {
  this.iconPath = new vscode.ThemeIcon('comment-discussion', new vscode.ThemeColor('terminal.ansiGreen'))
  this.contextValue = 'pathSegmentLeaf'
} else {
  this.iconPath = new vscode.ThemeIcon('folder')
  this.contextValue = node.conversations.length > 0 ? 'pathSegmentWithConversations' : 'pathSegment'
}

// After
if (isLeaf) {
  this.iconPath = new vscode.ThemeIcon('comment-discussion', new vscode.ThemeColor('terminal.ansiGreen'))
  this.contextValue = 'pathSegmentLeaf'
  this.command = {
    command: 'claudeHistory.openLeafFolder',
    title: 'Open Folder History',
    arguments: [this],
  }
} else if (node.conversations.length > 0) {
  this.iconPath = new vscode.ThemeIcon('folder-opened', new vscode.ThemeColor('terminal.ansiGreen'))
  this.contextValue = 'pathSegmentWithConversations'
} else {
  this.iconPath = new vscode.ThemeIcon('folder')
  this.contextValue = 'pathSegment'
}
```

### No `package.json` changes needed

Existing `view/item/context` entries already cover the inline hover buttons:
- `pathSegmentLeaf` → `claudeHistory.openLeafFolder` (inline, group)
- `pathSegmentWithConversations` → `claudeHistory.openFolder` (inline, group)
