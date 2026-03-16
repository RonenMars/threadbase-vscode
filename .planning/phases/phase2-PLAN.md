# Phase 2 Plan: Task Tool Cards + Collapsible JSON

## Analysis of Existing Code

### What Already Exists
- `TaskAgentCard`, `TaskCreateCard`, `TaskUpdateCard` in `GenericToolCard.tsx`
- These are dispatched in `ToolResultCard.tsx` by `result.type` ('taskCreate', 'taskUpdate', 'taskAgent')
- `BashTerminalCard.tsx` is a simple card with no JSON detection
- `MessageContent.tsx` has `JSONBlock` with collapse/expand, but it's for standalone message JSON only
- `ToolResult` types: `TaskAgentToolResult`, `TaskCreateToolResult`, `TaskUpdateToolResult`

### What Needs to be Built

1. **TaskToolCard.tsx** — dedicated component in `tool-cards/` that handles all 3 task states
   with richer UI than the current minimal cards:
   - task_create: subject header + "created" badge (already done, improve styling)
   - task_update: show updatedFields list + status change diff + "updated" badge
   - task_complete: not a separate type in our type system — task_update with status→'completed'
     shows checkmark

2. **CollapsibleJson.tsx** — new component:
   - Props: `content: string` (raw text), `label?: string`
   - Detects if content is valid JSON
   - Collapsed state: first line + `{…}` or `[…]` + char count
   - Expanded state: syntax-highlighted pretty-print (use existing `highlightJSON`)
   - Default collapsed if > 20 lines
   - Toggle on click

3. **Apply CollapsibleJson to BashTerminalCard** — wrap stdout/stderr when:
   - Content is valid JSON
   - Content > 5 lines
   - Default: collapsed if > 20 lines, expanded otherwise

## File Changes

- `src/webview-ui/components/tool-cards/TaskToolCard.tsx` — NEW: dedicated task card component
- `src/webview-ui/components/tool-cards/CollapsibleJson.tsx` — NEW: collapsible JSON renderer
- `src/webview-ui/components/tool-cards/BashTerminalCard.tsx` — apply CollapsibleJson to stdout/stderr
- `src/webview-ui/components/ToolResultCard.tsx` — redirect taskCreate/taskUpdate/taskAgent to TaskToolCard

## Implementation Details

### CollapsibleJson
```tsx
function isValidJson(s: string): boolean
function lineCount(s: string): number

export function CollapsibleJson({ content, label }: Props) {
  const [expanded, setExpanded] = useState(lineCount(formatted) <= 20)
  // collapsed: first line + {…} char count
  // expanded: dangerouslySetInnerHTML with highlightJSON output
}
```

### TaskToolCard — handles taskCreate, taskUpdate, taskAgent
The type discriminator is `result.type`. Map:
- 'taskCreate' → green checkbox-icon + task subject + "Created" badge
- 'taskUpdate' → blue edit-icon + task ID + updatedFields + optional status change diff + "Updated" badge
  - If statusChange.to === 'completed': show checkmark + "Completed" badge
- 'taskAgent' → existing TaskAgentCard style (keep or refine)

### BashTerminalCard Update
```tsx
// stdout
{result.stdout && (
  isValidJson(result.stdout) && lineCount(result.stdout) > 5
    ? <CollapsibleJson content={result.stdout} label="stdout" />
    : <pre className="bash-stdout">{result.stdout}</pre>
)}
```

## Success Criteria
- TaskCreateCard shows subject clearly with Created badge
- TaskUpdateCard shows updated fields; if status→completed shows checkmark + Completed badge
- CollapsibleJson: collapsed by default when >20 lines; click expands/collapses
- Bash stdout/stderr with JSON > 5 lines renders via CollapsibleJson
- Scroll position unaffected by expand/collapse
