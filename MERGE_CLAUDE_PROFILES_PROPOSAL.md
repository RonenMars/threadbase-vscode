# Proposal: Merge Claude Code Profiles

## Goal

Unify `~/.claude-personal` and `~/.claude-work` into a single shared configuration,
keeping **only authentication/subscription** separate per profile.

## Current State

Both profiles already share most config via symlinks to `~/.claude/`:

| Resource | Shared? |
|---|---|
| `settings.json` (model, hooks, enabled plugins) | Shared (symlink) |
| `commands/`, `hooks/`, `skills/`, `scripts/` | Shared (symlink) |
| `CLAUDE.md` | Shared (symlink) |
| `statusline-command.sh` | Shared (symlink) |
| `.claude.json` (auth + UI state + MCP servers) | **Separate** |
| `plugins/` (downloaded plugin cache) | **Separate** |
| `projects/` (per-project memory) | **Separate** |
| `history.jsonl` | **Separate** |

## What Must Stay Separate

Only the identity/auth fields inside `.claude.json`:

| Field | Personal | Work |
|---|---|---|
| `oauthAccount` | ronenmars@gmail.com / "Ronen Mars" | ronen.mars@briya.com / "Briya" |
| `userID` | `6aaceefe635b...` | `3d6a6a65e65a...` |
| `claudeCodeFirstTokenDate` | 2025-07-01 | 2026-01-18 |

## What Can Be Merged

Everything else in `.claude.json` is either:
- **UI state/counters** (`numStartups`, `promptQueueUseCount`, `feedbackSurveyState`) — safe to unify
- **Feature flags** (`penguinModeOrgEnabled`, `cachedGrowthBookFeatures`) — auto-refreshed per session
- **MCP servers** — personal has `jetbrains`; work has none — merge into one set
- **Preferences** (`theme`, `copyFullResponse`) — should be the same anyway

The `plugins/` cache can be shared since both profiles enable the same plugins in the
shared `settings.json`.

## Proposed Architecture

```
~/.claude/                          # Single source of truth (in dotfiles)
  settings.json                     # Model, hooks, enabled plugins, effort level
  settings.local.json               # Local overrides
  CLAUDE.md                         # Global instructions
  commands/                         # Slash commands
  hooks/                            # Hook scripts
  skills/                           # Skill definitions
  scripts/                          # Utility scripts
  plugins/                          # Shared plugin cache
  projects/                         # Per-project state (shared across profiles)
  statusline-command.sh

~/.claude/auth/                     # NEW: auth-only split
  personal.json                     # { oauthAccount, userID, claudeCodeFirstTokenDate }
  work.json                         # { oauthAccount, userID, claudeCodeFirstTokenDate }

~/.claude/.claude.json              # Merged: all non-auth fields unified
```

### Profile launch scripts

```bash
# claude-personal (alias or wrapper)
claude-personal() {
  export CLAUDE_AUTH_PROFILE="personal"   # if supported natively, or:
  # Swap auth fields into .claude.json before launch
  _claude_set_auth "$HOME/.claude/auth/personal.json"
  claude "$@"
}

# claude-work
claude-work() {
  export CLAUDE_AUTH_PROFILE="work"
  _claude_set_auth "$HOME/.claude/auth/work.json"
  claude "$@"
}

# Helper: merge auth fields into .claude.json
_claude_set_auth() {
  local auth_file="$1"
  local main="$HOME/.claude/.claude.json"
  python3 -c "
import json, sys
with open('$main') as f: main = json.load(f)
with open('$auth_file') as f: auth = json.load(f)
main.update(auth)
with open('$main', 'w') as f: json.dump(main, f, indent=2)
"
}
```

### What gets deleted

- `~/.claude-personal` — remove symlink, directory in dotfiles
- `~/.claude-work` — remove symlink, directory in dotfiles
- Duplicate `plugins/cache/` entries (reclaimed disk)
- Duplicate `history.jsonl`, `projects/`, `session-env/`, `backups/` — merge or pick one

## Migration Steps

1. **Extract auth** from each `.claude.json` into `~/.claude/auth/{personal,work}.json`
2. **Merge `.claude.json`** — take personal as base, add any work-only fields (`metricsStatusCache`)
3. **Merge `plugins/`** — union of both caches into `~/.claude/plugins/`
4. **Merge `projects/`** — combine per-project state (no overlap expected since they're used on different repos)
5. **Update launch wrappers** — `claude-personal` / `claude-work` swap auth before launch
6. **Remove old profile dirs** — delete `dotfiles/claude-personal` and `dotfiles/claude-work`
7. **Test** — verify each profile launches with correct account identity

## Risks

| Risk | Mitigation |
|---|---|
| Race condition if both profiles run simultaneously | Auth swap is pre-launch; concurrent use would conflict. Add a lock file or use separate `.claude.json` copies per session |
| Claude Code updates reset `.claude.json` fields | Auth fields are re-injected on every launch |
| `projects/` key collisions | Unlikely — personal and work repos are different paths |
| History merge loses ordering | Keep separate `history-personal.jsonl` / `history-work.jsonl` if desired |

## Alternative: Environment-Based Auth (Cleaner)

If Claude Code supports `ANTHROPIC_API_KEY` or similar env-based auth override, the
entire auth swap can be reduced to:

```bash
claude-personal() {
  CLAUDE_OAUTH_TOKEN="$(cat ~/.claude/auth/personal.token)" claude "$@"
}
```

This would eliminate the `.claude.json` mutation entirely. Worth investigating whether
Claude Code reads auth from environment variables.
