We are building an IntelliJ Platform plugin called **Claude History** — a port of an
existing VSCode extension that browses, searches, and manages Claude Code conversation
history stored as JSONL files.

## Source Material

The full implementation playbook lives here (read it now):
/Users/ronen/Desktop/dev/personal/vscode-claude-code-manager/INTELLIJ_PLUGIN_PLAYBOOK.md

The VSCode extension source (for reference during porting) lives here:
/Users/ronen/Desktop/dev/personal/vscode-claude-code-manager/src/

First, copy the playbook into this repo:
cp /Users/ronen/Desktop/dev/personal/vscode-claude-code-manager/INTELLIJ_PLUGIN_PLAYBOOK.md ./PLAYBOOK.md

## Decisions Already Made — Do Not Re-Deliberate

- Language: Kotlin (pure rewrite of core, not TypeScript subprocess)
- Search: Apache Lucene 9.x replacing FlexSearch
- Conversation viewer: JCEF + existing React webview-ui with a thin bridge adapter
- Sidebar tree: Swing SimpleNode + AsyncTreeModel (not JCEF)
- Target IDEs: WebStorm 2025.3+ with IntelliJ IDEA compatibility
- Build: Gradle 8.13+ with IntelliJ Platform Gradle Plugin 2.12+
- Terminal: TerminalToolWindowManager API (TerminalWidget interface only)
- State: PersistentStateComponent with SimplePersistentStateComponent + BaseState

## Phases (10 total — map directly to GSD phases)

0. Project Scaffolding & Infrastructure
1. Core Module Port (Scanner, Types, Profiles, Export, Filters)
2. Search Engine (FlexSearch → Lucene)
3. Service Layer & Persistent State
4. Tree UI — Sidebar Conversation Browser
5. JCEF WebView — Conversation Viewer
6. JCEF WebView — Folder List Panel
7. Terminal Integration
8. Commands, Menus & Keybindings
9. Testing Strategy
10. Build, Signing & Marketplace Release

## Initialize GSD

After reading the playbook and copying it to ./PLAYBOOK.md, invoke /gsd:new-project.

When GSD asks context-gathering questions, answer from PLAYBOOK.md — it is the
authoritative source for tech stack, architecture decisions, quality gates, risk
mitigations, API mappings, and phase scope. Do not deviate from its decisions
without flagging the reason explicitly.

After new-project completes, show me the generated roadmap and wait for my confirmation.
Then for each phase: run /gsd:plan-phase first, show me the plan, wait for confirmation, then /gsd:execute-phase.

## Agent Teams & Tools

Create a relevant agent team with a relevant number of agents, and use the following MCP servers and plugins for the task:

- **Agent team management**: Use `superpowers:dispatching-parallel-agents` and `superpowers:subagent-driven-development` to coordinate parallel and sequential agent work across phases. Spin up dedicated agents per phase or per major subsystem (e.g., one agent for Lucene indexing, one for JCEF bridge, one for Swing tree) where tasks are independent.

- **Brainstorming** (use `superpowers:brainstorming`): Before starting any phase, think and drill down to find the best implementation methodology and best practices. Especially important for Phase 4 (Tree UI) and Phase 5 (JCEF WebView) where IntelliJ Platform has many subtle gotchas.

- **Processing and planning** (use `superpowers:writing-plans`): After brainstorming a phase, produce a structured PLAN.md before writing any code. This integrates naturally with GSD's plan-phase step.

- **Research** (use MCP server `context7`): Look up current IntelliJ Platform SDK docs, Kotlin coroutines API, Apache Lucene 9.x API, and Gradle IntelliJ Platform Plugin 2.x docs. Always fetch live docs rather than relying on training-data knowledge for versioned APIs.

- **Gradle build system** (use skill `gradle-intellij-specialist`): Use this skill for all `build.gradle.kts` work — the `intellijPlatform { }` DSL, `bundledPlugin()`, `testFramework(TestFrameworkType.Platform)`, `signPlugin`, `publishPlugin`, `verifyPlugin`. This is a custom locally-installed skill that covers the IntelliJ Platform Gradle Plugin 2.x specifically.

- **JetBrains IDE integration** (use MCP server `jetbrains`): Connects to the running WebStorm/IDEA instance via the [MCP Server plugin](https://plugins.jetbrains.com/plugin/26071-mcp-server). Use to inspect the open project structure, run build tasks, check the IDE's plugin state, or verify how the plugin looks/behaves in real-time. **Prerequisite**: install the "MCP Server" plugin in WebStorm before starting development.

- **Analyze existing codebase** (use MCP server `serena`): Use serena's semantic tools (`find_symbol`, `get_symbols_overview`, `find_referencing_symbols`) to navigate the VSCode extension source in `/Users/ronen/Desktop/dev/personal/vscode-claude-code-manager/src/` and understand the exact structure of Scanner, Profiles, Export, Filters, and webview-ui before porting each module.
