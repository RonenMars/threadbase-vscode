# Claude Code — Installed Plugins & MCP Servers

> Scanned: 2026-03-12
> Sources: `~/.claude/plugins/installed_plugins.json`, `~/.claude/settings.json`, `~/Library/Application Support/Claude/claude_desktop_config.json`, `~/.cursor/mcp.json`, `~/.claude/commands/`

---

## MCP Servers

### Registered in Claude Code — User Scope (`~/.claude-personal/.claude.json`)

| Server | Command | Purpose |
|--------|---------|---------|
| **jetbrains** | `/opt/homebrew/bin/npx -y @jetbrains/mcp-proxy` | Proxy to running JetBrains IDE (WebStorm/IDEA) — inspect project, run tasks, verify plugin state. **Requires "MCP Server" plugin installed in the IDE**: https://plugins.jetbrains.com/plugin/26071-mcp-server |

### Registered in Claude Desktop (`~/Library/Application Support/Claude/claude_desktop_config.json`)

| Server | Command | Purpose |
|--------|---------|---------|
| **flyctl** | `/opt/homebrew/bin/fly mcp server` | Fly.io deployment management — create/manage apps, deployments, secrets |

### Registered in Cursor (`~/.cursor/mcp.json`)

| Server | URL | Purpose |
|--------|-----|---------|
| **Figma Desktop** | `http://127.0.0.1:3845/mcp` | Figma design tool integration — read designs, export assets, inspect components |

### Available via Claude.ai Session (Cloud-hosted)

These MCP servers are available when running Claude Code connected to a claude.ai session:

| Server | Tools Prefix | Purpose |
|--------|-------------|---------|
| **Figma** | `mcp__claude_ai_Figma__*` | Read/write Figma designs, generate diagrams, Code Connect |
| **Gmail** | `mcp__claude_ai_Gmail__*` | Read/search Gmail messages and threads |
| **Google Calendar** | `mcp__claude_ai_Google_Calendar__*` | List, create, update calendar events |
| **Vercel** | `mcp__claude_ai_Vercel__*` | Deploy, manage projects, view logs |
| **context7** | `mcp__plugin_context7_context7__*` | Up-to-date library documentation lookup |
| **serena** | `mcp__plugin_serena_serena__*` | Semantic codebase analysis and editing |

---

## Claude Code Plugins

### Enabled Plugins (Active in Current Setup)

| Plugin | Marketplace | Version | Purpose |
|--------|------------|---------|---------|
| **superpowers** | claude-plugins-official | 5.0.0 | Skill framework: brainstorming, planning, parallel agents, TDD, debugging, git workflows |
| **context7** | claude-plugins-official | 99e11d9 | Real-time library documentation lookup |
| **serena** | claude-plugins-official | 99e11d9 | Semantic codebase analysis: find/read/edit symbols, navigate architecture |
| **commit-commands** | claude-plugins-official | 99e11d9 | Git commit, push, PR creation commands |
| **pr-review-toolkit** | claude-plugins-official | 99e11d9 | Multi-agent PR review: code quality, silent failures, type design, test coverage |
| **feature-dev** | claude-plugins-official | 99e11d9 | Guided feature development with codebase understanding |
| **hookify** | claude-plugins-official | 99e11d9 | Create Claude Code hooks to prevent unwanted behaviors |
| **code-review** | claude-plugins-official | 99e11d9 | Code review against project guidelines |
| **security-guidance** | claude-plugins-official | 99e11d9 | Security review for vulnerabilities and best practices |
| **explanatory-output-style** | claude-plugins-official | 99e11d9 | Educational explanations alongside code changes |
| **fullstack-dev-skills** | fullstack-dev-skills | 0.4.9 | 80+ specialist skills: Kotlin, React, TypeScript, Go, Python, DevOps, etc. |
| **swift-lsp** | claude-plugins-official | 1.0.0 | Swift/Xcode language server (LSP) |
| **pyright-lsp** | claude-plugins-official | 1.0.0 | Python type checking (LSP) |

### Installed but Disabled

| Plugin | Marketplace | Version | Purpose |
|--------|------------|---------|---------|
| **linear** | claude-plugins-official | 99e11d9 | Linear issue tracking integration |
| **gopls-lsp** | claude-plugins-official | 99e11d9 | Go language server (LSP) |
| **agent-sdk-dev** | claude-plugins-official | 99e11d9 | Anthropic Agent SDK development |

### Installed (User-scope, from other marketplaces)

| Plugin | Marketplace | Version | Purpose |
|--------|------------|---------|---------|
| **playwright** | claude-plugins-official | 99e11d9 | Playwright E2E test authoring |
| **typescript-lsp** | claude-plugins-official | 1.0.0 | TypeScript language server (LSP) |
| **ralph-loop** | claude-plugins-official | 99e11d9 | Run prompts/commands on recurring intervals |
| **claude-code-setup** | claude-plugins-official | 1.0.0 | Claude Code initial setup helper |
| **agents-development-architecture** | buildwithclaude | 1.0.0 | Agent architecture patterns and best practices |
| **agent-teams** | claude-code-workflows | 1.0.2 | Agent team coordination workflows |
| **code-review-ai** | claude-code-workflows | 1.2.0 | AI-powered code review workflows |
| **observational-memory** | observational-memory | 0.1.0 | Persistent memory across sessions |
| **elements-of-style** | superpowers-marketplace | 1.0.0 | Writing clearly and concisely skill |
| **agents** | netresearch | 2.12.2 | Agent management utilities |
| **hookify** | claude-code-plugins | 0.1.0 | Hook creation (older version) |
| **plugin-dev** | claude-code-plugins | 0.1.0 | Plugin development tools |
| **security-guidance** | claude-code-plugins | 1.0.0 | Security guidance (older version) |
| **vtsls** | claude-code-lsps | 1.0.0 | Volar TypeScript language server |
| **pyright** | claude-code-lsps | 1.0.0 | Pyright Python type checker |
| **gopls** | claude-code-lsps | 1.0.0 | Go language server |
| **claude-opus-4-5-migration** | claude-code-plugins | 1.0.0 | Claude Opus 4.5 migration guidance |
| **agent-sdk-dev** | claude-code-plugins | 1.0.0 | Agent SDK development (older version) |

---

## GSD (Get Shit Done)

Installed separately at `~/.claude/get-shit-done/` (not via plugin registry).

| Command | Purpose |
|---------|---------|
| `/gsd:new-project` | Initialize new project with deep context gathering |
| `/gsd:plan-phase` | Create detailed PLAN.md for a phase |
| `/gsd:execute-phase` | Execute phase with wave-based parallel agents |
| `/gsd:resume-work` | Resume work from previous session with full context |
| `/gsd:progress` | Check project progress and route to next action |
| `/gsd:verify-work` | Validate built features through conversational UAT |
| `/gsd:research-phase` | Research phase implementation before planning |
| `/gsd:discuss-phase` | Gather phase context through adaptive questioning |
| `/gsd:set-profile` | Switch model profile: quality (Opus) / balance (Sonnet) / speed (Haiku) |
| `/gsd:add-phase` | Add a new phase to the end of the current milestone |
| `/gsd:insert-phase` | Insert urgent work as a decimal phase (e.g. 2.1) between existing phases |
| `/gsd:remove-phase` | Remove a future phase from the roadmap |
| `/gsd:add-todo` | Capture an idea or task as a todo from the current conversation |
| `/gsd:check-todos` | List pending todos and select one to work on |
| `/gsd:pause-work` | Create a context handoff when pausing mid-phase |
| `/gsd:map-codebase` | Analyze codebase with parallel mapper agents to produce architecture map |
| `/gsd:add-tests` | Generate tests for a completed phase based on UAT criteria |
| `/gsd:audit-milestone` | Audit milestone completion against original intent |
| `/gsd:complete-milestone` | Archive completed milestone and prepare for next version |
| `/gsd:new-milestone` | Start a new milestone cycle — update PROJECT.md and roadmap |
| `/gsd:health` | Diagnose planning directory health and optionally repair |
| `/gsd:cleanup` | Archive accumulated phase directories from completed phases |
| `/gsd:quick` | Execute a quick task with GSD guarantees (atomic commit) |
| `/gsd:update` | Update GSD to latest version with changelog display |
| `/gsd:validate-phase` | Retroactively audit and fill Nyquist validation gaps |
| `/gsd:list-phase-assumptions` | Surface Claude's assumptions about a phase approach |
| `/gsd:debug` | Systematic debugging with persistent state across context resets |
| `/gsd:help` | Show available GSD commands and usage guide |
| `/gsd:join-discord` | Join the GSD Discord community |
| `/gsd:plan-milestone-gaps` | Create phases to close gaps identified by milestone audit |
| `/gsd:reapply-patches` | Reapply local modifications after a GSD update |
| `/gsd:settings` | Configure GSD workflow toggles and model profile |

---

## Key Superpowers Skills (via superpowers plugin)

| Skill | Trigger | Purpose |
|-------|---------|---------|
| `superpowers:brainstorming` | Before any creative work | Collaborative design through dialogue |
| `superpowers:writing-plans` | Before implementing multi-step tasks | Create detailed implementation plans |
| `superpowers:executing-plans` | When you have a written plan | Execute plans with parallel agents |
| `superpowers:dispatching-parallel-agents` | 2+ independent tasks | Run multiple agents simultaneously |
| `superpowers:subagent-driven-development` | Complex implementation tasks | Coordinate subagent-driven development |
| `superpowers:systematic-debugging` | Any bug or test failure | Hypothesis-driven debugging |
| `superpowers:test-driven-development` | Before implementing any feature | TDD workflow enforcement |
| `superpowers:requesting-code-review` | After completing implementation | Request structured code review |
| `superpowers:receiving-code-review` | When code review feedback arrives | Structured response to review feedback |
| `superpowers:using-git-worktrees` | Feature work needing isolation | Git worktree-based isolation |
| `superpowers:finishing-a-development-branch` | Implementation complete | Branch finalization workflow |
| `superpowers:verification-before-completion` | Before claiming work is done | Verify all requirements met |
| `superpowers:writing-skills` | Creating or editing skills | Skill authoring with best practices |

---

## feature-dev Plugin Skills

Agents for guided feature development:

| Agent / Skill | Trigger | Purpose |
|--------------|---------|---------|
| `feature-dev:feature-dev` | `/feature-dev` command | Guided feature development with codebase understanding |
| `feature-dev:code-explorer` | Dispatched by feature-dev | Deeply analyzes existing codebase features, traces execution paths |
| `feature-dev:code-architect` | Dispatched by feature-dev | Designs feature architecture aligned to existing patterns |
| `feature-dev:code-reviewer` | Dispatched by feature-dev | Reviews code for bugs, logic errors, security, quality |

---

## pr-review-toolkit Plugin

Multi-agent PR review — agents dispatched automatically via `/pr-review-toolkit:review-pr`:

| Agent | Purpose |
|-------|---------|
| `pr-review-toolkit:code-reviewer` | Style, guidelines, best practices compliance |
| `pr-review-toolkit:silent-failure-hunter` | Finds silent failures, swallowed errors, bad fallbacks |
| `pr-review-toolkit:code-simplifier` | Simplifies complexity, removes duplication |
| `pr-review-toolkit:comment-analyzer` | Checks accuracy and staleness of code comments |
| `pr-review-toolkit:pr-test-analyzer` | Reviews test coverage completeness for PR |
| `pr-review-toolkit:type-design-analyzer` | Rates type design: encapsulation, invariants, enforcement |

---

## commit-commands Plugin

| Command | Purpose |
|---------|---------|
| `commit-commands:commit` | `/commit` — create a git commit |
| `commit-commands:commit-push-pr` | `/commit-push-pr` — commit, push, and open a PR |
| `commit-commands:clean_gone` | `/clean_gone` — delete all local branches marked [gone] |

---

## code-review Plugin

| Command | Purpose |
|---------|---------|
| `code-review:code-review` | `/code-review` — review a PR against project guidelines |

---

## Notable fullstack-dev-skills Skills

Relevant to IntelliJ plugin development:

| Skill | Purpose |
|-------|---------|
| `fullstack-dev-skills:kotlin-specialist` | Kotlin coroutines, JVM, IntelliJ Platform patterns |
| `fullstack-dev-skills:java-architect` | Enterprise Java patterns (IntelliJ SDK is Java-first) |
| `fullstack-dev-skills:react-expert` | React 18+ for JCEF webview components |
| `fullstack-dev-skills:typescript-pro` | TypeScript for React webview bridge |
| `fullstack-dev-skills:test-master` | Testing strategy and test writing |
| `fullstack-dev-skills:devops-engineer` | CI/CD pipeline setup (GitHub Actions) |
| `gradle-intellij-specialist` (custom, local-skills) | **Dedicated** Gradle + IntelliJ Platform Gradle Plugin 2.x skill — `intellijPlatform { }` DSL, bundledPlugin, testFramework, signPlugin, publishPlugin. Installed locally. |
| `fullstack-dev-skills:java-architect` | Enterprise Java patterns, JVM, Gradle general — fallback if gradle-intellij-specialist doesn't cover a scenario |
| `fullstack-dev-skills:debugging-wizard` | Debugging errors and stack traces |
| `fullstack-dev-skills:architecture-designer` | System architecture design |

---

## Custom / Locally-Created

| Name | Type | Location | Purpose |
|------|------|----------|---------|
| **gradle-intellij-specialist** | Plugin skill | `~/.claude-personal/plugins/local/` (marketplace: `local-skills`) | Gradle 8.x + IntelliJ Platform Gradle Plugin 2.x DSL specialist — `intellijPlatform { }`, bundledPlugin, testFramework, signPlugin, publishPlugin, verifyPlugin, common errors |
| **jetbrains** | MCP Server | `~/.claude-personal/.claude.json` (user scope) | Proxy to running JetBrains IDE via `@jetbrains/mcp-proxy`. **Requires "MCP Server" plugin in WebStorm**: https://plugins.jetbrains.com/plugin/26071-mcp-server |

---

## Global Settings Summary (`~/.claude/settings.json`)

| Setting | Value |
|---------|-------|
| Default model | `opus` (claude-opus-4-6) |
| Effort level | `high` |
| Default permission mode | `acceptEdits` |
| Dangerous mode skip prompt | `true` |
| Agent teams | Enabled (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`) |
| Status line | GSD status line (`gsd-statusline.js`) |

---

## Hooks Configured

| Event | Hook | Purpose |
|-------|------|---------|
| `SessionStart` | `claude-remote-session-start.sh` | Remote notification on session start |
| `SessionStart` | `gsd-check-update.js` | Auto-check for GSD updates |
| `Stop` | `claude-remote-stop.sh` | Remote notification on session stop |
| `PostToolUse` | `gsd-context-monitor.js` | Monitor context window usage |
| `Notification` | `claude-remote-notification.sh` | Push notifications to remote device |

---

## Slash Commands (`~/.claude/commands/`)

Custom slash commands registered as `.md` files in `~/.claude/commands/`. Invoked via `/command-name` in Claude Code. GSD commands (`gsd/` subdirectory) are listed in the GSD section above.

### Review & Quality Commands

| Command | Model | Purpose |
|---------|-------|---------|
| `/security-review` | — | Complete a security review of pending changes on the current branch |
| `/design-review` | — | Complete a design review of pending changes on the current branch (uses Playwright) |
| `/design-review-agent` | sonnet | Comprehensive design review agent for front-end PRs — visual consistency, accessibility, responsive design (uses Playwright) |
| `/review` | — | Comprehensive code review based on the Pragmatic Quality framework |
| `/pragmatic-code-review` | opus | Thorough code review balancing engineering excellence with development velocity (uses Playwright) |
| `/web-interface-guidelines` | — | Review UI code for Vercel Web Interface Guidelines compliance |

### Spec Kitty Commands

Spec-driven feature development workflow — spec → plan → tasks → implement → review → accept → merge.

| Command | Purpose |
|---------|---------|
| `/spec-kitty.constitution` | Create or update the project constitution through interactive phase-based discovery |
| `/spec-kitty.research` | Run Phase 0 research workflow to scaffold research artifacts before task planning |
| `/spec-kitty.specify` | Create or update a feature specification from a natural language description |
| `/spec-kitty.clarify` | Identify underspecified areas with up to 5 targeted clarification questions |
| `/spec-kitty.plan` | Execute implementation planning workflow using the plan template |
| `/spec-kitty.tasks` | Generate grouped work packages with actionable subtasks and prompt files |
| `/spec-kitty.checklist` | Generate a custom checklist for the current feature based on user requirements |
| `/spec-kitty.analyze` | Non-destructive cross-artifact consistency and quality analysis (spec, plan, tasks) |
| `/spec-kitty.implement` | Create an isolated workspace (worktree) for implementing a specific work package |
| `/spec-kitty.review` | Perform structured code review and kanban transitions for completed task prompts |
| `/spec-kitty.accept` | Validate feature readiness and guide final acceptance steps |
| `/spec-kitty.merge` | Merge a completed feature into the main branch and clean up worktree |
| `/spec-kitty.status` | Display kanban board status — work packages across planned/doing/for_review/done lanes |
| `/spec-kitty.dashboard` | Open the Spec Kitty dashboard in your browser |

### Utility Commands

| Command | Purpose |
|---------|---------|
| `/sessions` | Browse and navigate Claude Code session history (`~/.claude/session-history.jsonl`) |
| `/optimize-claude-startup` | Implement the Claude Code startup optimization plan — prune plugins, fix MCP auto-connect, create per-project settings |
