# IntelliJ Platform Plugin Playbook

## Porting "Claude History" from VSCode Extension to JetBrains Plugin

**Version:** 1.0
**Date:** 2026-03-11
**Target IDEs:** WebStorm 2025.3+, IntelliJ IDEA 2025.3+
**Language:** Kotlin 1.9+ / TypeScript (shared core)
**Build System:** Gradle 8.13+ with IntelliJ Platform Gradle Plugin 2.12+

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Architecture Decision Records](#2-architecture-decision-records)
3. [Phase 0 — Project Scaffolding & Infrastructure](#3-phase-0--project-scaffolding--infrastructure)
4. [Phase 1 — Core Module Port (Scanner, Types, Profiles)](#4-phase-1--core-module-port)
5. [Phase 2 — Search Engine (FlexSearch → Lucene)](#5-phase-2--search-engine)
6. [Phase 3 — Service Layer & Persistent State](#6-phase-3--service-layer--persistent-state)
7. [Phase 4 — Tree UI (Sidebar Conversation Browser)](#7-phase-4--tree-ui)
8. [Phase 5 — JCEF WebView (Conversation Viewer)](#8-phase-5--jcef-webview)
9. [Phase 6 — JCEF WebView (Folder List Panel)](#9-phase-6--jcef-webview-folder-list)
10. [Phase 7 — Terminal Integration](#10-phase-7--terminal-integration)
11. [Phase 8 — Commands, Menus & Keybindings](#11-phase-8--commands-menus--keybindings)
12. [Phase 9 — Testing Strategy](#12-phase-9--testing-strategy)
13. [Phase 10 — Build, Signing & Marketplace Release](#13-phase-10--build-signing--marketplace)
14. [API Mapping Reference](#14-api-mapping-reference)
15. [Risk Register](#15-risk-register)
16. [Glossary](#16-glossary)

---

## 1. Executive Summary

### What We're Porting

"Claude History" is a VSCode extension (~4,800 LOC across 48 files) that indexes, searches, and browses Claude Code conversation history stored as JSONL files on disk. It features:

- A **sidebar TreeView** grouping conversations by project directory
- **Full-text search** powered by FlexSearch
- **Rich WebView panels** (React 18) rendering conversations with tool result cards
- **Terminal integration** for resuming Claude Code sessions
- **Multi-profile support** and **export** (Markdown/JSON/text)

### Why This Port Is Feasible

The codebase has an unusually clean architecture:

| Layer | LOC | Editor Dependencies | Portability |
|-------|-----|---------------------|-------------|
| `src/core/` (8 modules) | ~2,000 | **ZERO** | Direct reuse or 1:1 Kotlin translation |
| `src/webview-ui/` (React) | ~800 | Near-zero (only `acquireVsCodeApi`) | Reuse with thin bridge adapter |
| `src/services/` + `src/providers/` + `src/webview/` | ~1,500 | Heavy VSCode dependency | Full rewrite in Kotlin |
| Tests | ~400 | Vitest/jsdom | Rewrite with JUnit/BasePlatformTestCase |

**Estimated effort:** 8–12 weeks for a production-quality plugin, prioritizing robustness.

### Strategic Architecture Decision

We adopt a **hybrid architecture** inspired by Continue.dev:

```
┌─────────────────────────────────────────────────────┐
│                  IntelliJ Plugin (Kotlin)            │
│                                                     │
│  ┌──────────┐  ┌──────────┐  ┌───────────────────┐  │
│  │ Tree UI  │  │ Actions  │  │  Tool Windows     │  │
│  │(Swing)   │  │          │  │  (JCEF + React)   │  │
│  └────┬─────┘  └────┬─────┘  └────────┬──────────┘  │
│       │              │                 │             │
│       └──────────────┼─────────────────┘             │
│                      │                               │
│              ┌───────▼────────┐                      │
│              │ HistoryService │ (Project-level)      │
│              │   (Kotlin)     │                      │
│              └───────┬────────┘                      │
│                      │                               │
│       ┌──────────────┼──────────────┐                │
│       │              │              │                │
│  ┌────▼─────┐  ┌─────▼────┐  ┌─────▼──────┐        │
│  │ Scanner  │  │ Indexer  │  │ Profiles   │        │
│  │(Kotlin)  │  │(Lucene)  │  │ (Kotlin)   │        │
│  └──────────┘  └──────────┘  └────────────┘        │
│                                                     │
│              Core Layer (Pure Kotlin, no IDE deps)   │
└─────────────────────────────────────────────────────┘
         │                              │
    ┌────▼──────────┐          ┌────────▼─────────┐
    │ ~/.claude/    │          │ Terminal         │
    │ projects/    │          │ (Claude CLI)     │
    │ (JSONL)      │          │                  │
    └───────────────┘          └──────────────────┘
```

**Key decisions:**
1. **Kotlin rewrite of core** (not TypeScript subprocess) — the core is only ~2,000 LOC, pure data transformation, and a direct Kotlin port avoids subprocess complexity
2. **Apache Lucene 9.x** replaces FlexSearch — native JVM, in-memory capable, IntelliJ already bundles Lucene
3. **JCEF + React** for conversation viewer — reuses the existing React webview-ui with a thin bridge adapter
4. **Swing Tree** for sidebar — native IntelliJ feel, better performance than JCEF for tree navigation

---

## 2. Architecture Decision Records

### ADR-001: Pure Kotlin Core vs. TypeScript Subprocess

**Decision:** Pure Kotlin rewrite of core modules.

**Context:** The core layer (scanner, indexer, profiles, export, formatters, filters) totals ~2,000 LOC with zero editor dependencies. Two options: (A) rewrite in Kotlin, or (B) bundle the TypeScript core as a Node.js subprocess (Continue.dev pattern).

**Rationale:**
- Core is small enough (~2,000 LOC) that 1:1 translation is low-risk
- Eliminates Node.js runtime dependency (~50-100MB bundled binary)
- Eliminates IPC latency, process lifecycle management, and dual-runtime debugging
- Direct JVM integration enables native Lucene, coroutines, and IntelliJ VFS
- The Continue.dev subprocess pattern is justified for their ~50k+ LOC core — overkill here

**Tradeoff:** Feature drift risk between VSCode and IntelliJ implementations. Mitigate by extracting shared type definitions and keeping core logic functionally identical.

---

### ADR-002: FlexSearch → Apache Lucene 9.x

**Decision:** Replace FlexSearch with Apache Lucene 9.x using `ByteBuffersDirectory`.

**Context:** FlexSearch is JavaScript-only. We need a JVM full-text search engine that supports: Document-style multi-field indexing, field-level search with boosting, fuzzy/prefix queries, in-memory operation.

**Rationale:**
- Feature parity: Lucene `Document` + `Field` maps directly to FlexSearch's Document index
- `ByteBuffersDirectory` provides zero-config in-memory operation (like FlexSearch)
- Lucene 9.x is ~6MB, zero external dependencies
- IntelliJ Platform itself uses Lucene internally — compatible and proven
- Sub-millisecond search for hundreds-to-thousands of documents

**Why not Lucene 10.x:** Uses Java Panama FFI incubator features that conflict with IntelliJ platform restrictions. Lucene 9.x is stable and fully supported.

**Rejected alternatives:** CQEngine (no tokenization/stemming), Tantivy JNI (native lib distribution), kotlin-search (small community), Lucilla (prototype stage).

---

### ADR-003: JCEF + React for Conversation Viewer

**Decision:** Use JCEF with the existing React webview-ui, adapted with a thin bridge.

**Context:** The conversation viewer renders rich tool result cards (edit diffs, bash output, file operations) using React 18 with react-markdown. Three options: (A) Pure Swing rewrite, (B) JCEF + existing React, (C) JCEF wrapper around external web UI.

**Rationale:**
- Reuses ~800 LOC of React components with minimal changes
- Only bridge adaptation needed: replace `acquireVsCodeApi()` with `window.pluginBridge`
- Rich markdown rendering, syntax highlighting, and virtual scrolling already implemented
- JCEF is the only supported webview technology (JavaFX WebView removed in 2025.1+)
- Proven by Continue.dev, Refact.ai, and Sourcegraph Cody

**Tradeoffs:**
- JCEF has higher memory footprint than pure Swing (~50-80MB per browser instance)
- Must handle JCEF unavailability (Android Studio, remote dev) with Swing fallback
- JCEF out-of-process mode (2025.1+) has known issues — may need `-Dide.browser.jcef.out-of-process.enabled=false`

**Mitigations:**
- Lazy-create JCEF browsers (only when user opens a conversation)
- Dispose browsers when panels close
- Provide graceful degradation message if JCEF unavailable

---

### ADR-004: Swing Tree for Sidebar (Not JCEF)

**Decision:** Use native Swing `SimpleTreeStructure` + `SimpleNode` + `AsyncTreeModel` for the sidebar conversation tree.

**Context:** The sidebar tree displays a file-path hierarchy of conversations grouped by project. Options: (A) Swing tree, (B) JCEF tree.

**Rationale:**
- Native IntelliJ look and feel — matches Project View, Structure View, etc.
- Lower memory footprint than JCEF
- Built-in speed search, keyboard navigation, accessibility
- Context menus via `PopupHandler` + `ActionGroup` — standard IntelliJ pattern
- JetBrains recommendation: "Use Swing by default; JCEF only when HTML rendering needed"

---

### ADR-005: Target WebStorm with Cross-IDE Compatibility

**Decision:** Target WebStorm as primary IDE, with IntelliJ IDEA compatibility.

**Context:** Claude Code is primarily used by web developers (WebStorm's audience), but many also use IntelliJ IDEA Ultimate.

**Implementation:**
- Declare `<depends>com.intellij.modules.platform</depends>` (required for all non-legacy plugins)
- Do NOT declare `<depends>JavaScript</depends>` — our plugin doesn't need JS PSI
- Use `webstorm("2025.3")` in Gradle for development, but the platform dependency ensures IDEA compatibility
- Test in both WebStorm and IntelliJ IDEA via `runIde` task configuration

---

## 3. Phase 0 — Project Scaffolding & Infrastructure

**Goal:** Establish a rock-solid project foundation that enforces quality from day one.

**Duration:** 3–5 days

### 3.1 Initialize from JetBrains Template

```bash
# Clone the official plugin template
gh repo create claude-history-intellij --template JetBrains/intellij-platform-plugin-template --private
cd claude-history-intellij
```

### 3.2 Configure build.gradle.kts

```kotlin
plugins {
    id("org.jetbrains.kotlin.jvm") version "1.9.25"
    id("org.jetbrains.intellij.platform") version "2.12.0"
    id("org.jetbrains.kotlin.plugin.serialization") version "1.9.25"
}

group = "com.claudehistory"
version = "1.0.0"

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

dependencies {
    intellijPlatform {
        webstorm("2025.3")
        bundledPlugin("org.jetbrains.plugins.terminal")
        // JCEF resource serving support
        bundledPlugin("com.intellij.platform.images")

        instrumentationTools()
        testFramework(TestFrameworkType.Platform)
    }

    // Lucene for full-text search
    implementation("org.apache.lucene:lucene-core:9.12.1")
    implementation("org.apache.lucene:lucene-queryparser:9.12.1")
    implementation("org.apache.lucene:lucene-analysis-common:9.12.1")

    // Kotlin serialization for JSON
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")

    // Kotlin coroutines
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")

    // Testing
    testImplementation("org.junit.jupiter:junit-jupiter:5.11.4")
    testImplementation("io.mockk:mockk:1.13.14")
}

kotlin {
    jvmToolchain(21)
}

tasks {
    // Build React webview before packaging
    val buildWebview by registering(Exec::class) {
        workingDir = file("webview")
        commandLine("npm", "run", "build")
    }

    processResources {
        dependsOn(buildWebview)
    }

    test {
        useJUnitPlatform()
    }

    patchPluginXml {
        sinceBuild.set("253")    // 2025.3
        untilBuild.set("263.*")  // through 2026.3
    }

    signPlugin {
        certificateChain.set(providers.environmentVariable("CERTIFICATE_CHAIN"))
        privateKey.set(providers.environmentVariable("PRIVATE_KEY"))
        password.set(providers.environmentVariable("PRIVATE_KEY_PASSWORD"))
    }

    publishPlugin {
        token.set(providers.environmentVariable("PUBLISH_TOKEN"))
    }
}
```

### 3.3 Directory Structure

```
claude-history-intellij/
├── .github/
│   └── workflows/
│       ├── build.yml              # CI: build + test on push/PR
│       ├── release.yml            # CD: sign + publish on release
│       └── ui-tests.yml           # Manual: cross-platform UI tests
├── .run/
│   ├── Run Plugin.run.xml         # runIde configuration
│   └── Run Tests.run.xml          # test configuration
├── gradle/
│   └── libs.versions.toml         # Version catalog
├── src/
│   ├── main/
│   │   ├── kotlin/
│   │   │   └── com/claudehistory/
│   │   │       ├── core/          # Phase 1: Pure Kotlin domain logic
│   │   │       │   ├── model/     # Data types (Conversation, Meta, etc.)
│   │   │       │   ├── scanner/   # JSONL file scanner
│   │   │       │   ├── indexer/   # Lucene search indexer
│   │   │       │   ├── profiles/  # Multi-profile config
│   │   │       │   ├── export/    # Export formatters
│   │   │       │   └── filters/   # Sort & filter logic
│   │   │       ├── services/      # Phase 3: IntelliJ service layer
│   │   │       │   └── HistoryService.kt
│   │   │       ├── ui/            # Phase 4: UI components
│   │   │       │   ├── tree/      # Swing tree (sidebar)
│   │   │       │   ├── webview/   # JCEF panel managers
│   │   │       │   └── dialogs/   # Custom dialogs
│   │   │       ├── actions/       # Phase 8: AnAction implementations
│   │   │       └── terminal/      # Phase 7: Terminal integration
│   │   └── resources/
│   │       ├── META-INF/
│   │       │   └── plugin.xml
│   │       ├── icons/             # 13x13 SVG icons
│   │       └── webview/           # Built React assets (from webview/)
│   └── test/
│       ├── kotlin/
│       │   └── com/claudehistory/
│       │       ├── core/          # Unit tests (no IDE dependency)
│       │       └── integration/   # Platform tests (BasePlatformTestCase)
│       └── testData/              # Test fixture files (sample JSONL)
├── webview/                       # React source (from VSCode extension)
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       ├── bridge.ts              # New: IntelliJ bridge adapter
│       └── components/            # Existing React components
├── build.gradle.kts
├── gradle.properties
└── settings.gradle.kts
```

### 3.4 plugin.xml (Initial Skeleton)

```xml
<idea-plugin>
    <id>com.claudehistory.plugin</id>
    <name>Claude History</name>
    <vendor email="you@example.com">Claude History</vendor>
    <description><![CDATA[
        Browse, search, and manage your Claude Code conversation history.
    ]]></description>

    <depends>com.intellij.modules.platform</depends>
    <depends>org.jetbrains.plugins.terminal</depends>
    <depends>com.intellij.platform.images</depends>

    <extensions defaultExtensionNs="com.intellij">
        <!-- Tool Window: Sidebar conversation tree -->
        <toolWindow id="Claude History"
                    factoryClass="com.claudehistory.ui.tree.ClaudeHistoryToolWindowFactory"
                    anchor="right"
                    icon="/icons/claude-history.svg"
                    secondary="false"/>

        <!-- Project Service: Core orchestrator -->
        <projectService
            serviceInterface="com.claudehistory.services.HistoryService"
            serviceImplementation="com.claudehistory.services.HistoryServiceImpl"/>

        <!-- Application Service: Profile manager -->
        <applicationService
            serviceInterface="com.claudehistory.core.profiles.ProfileManager"
            serviceImplementation="com.claudehistory.core.profiles.ProfileManagerImpl"/>

        <!-- Persistent State: User preferences -->
        <projectService
            serviceInterface="com.claudehistory.services.HistorySettings"
            serviceImplementation="com.claudehistory.services.HistorySettings"/>

        <!-- Startup: Initialize indexing -->
        <postStartupActivity
            implementation="com.claudehistory.services.HistoryStartupActivity"/>

        <!-- Notifications -->
        <notificationGroup id="Claude History"
                           displayType="BALLOON"/>
    </extensions>

    <actions>
        <group id="ClaudeHistory.ActionGroup"
               text="Claude History"
               popup="true">
            <add-to-group group-id="ToolsMenu" anchor="last"/>
        </group>
    </actions>
</idea-plugin>
```

### 3.5 Quality Gates — Phase 0

| Gate | Criteria | Tool |
|------|----------|------|
| Project builds | `./gradlew build` succeeds with zero warnings | Gradle |
| Plugin loads | `./gradlew runIde` launches WebStorm with plugin visible | Manual |
| CI green | GitHub Actions build workflow passes | GitHub Actions |
| Code quality | Qodana scan passes with zero critical issues | Qodana |
| Test framework | At least 1 dummy test runs via `./gradlew test` | JUnit 5 |

---

## 4. Phase 1 — Core Module Port

**Goal:** Translate the 8 pure-TypeScript core modules to pure Kotlin, maintaining functional equivalence and zero IDE dependencies.

**Duration:** 5–7 days

### 4.1 Module-by-Module Translation Plan

#### 4.1.1 model/ (from types.ts)

The TypeScript types.ts exports ~25 types. Translate to Kotlin data classes with `kotlinx.serialization`:

```kotlin
// Key types to port:
@Serializable
data class ConversationMeta(
    val id: String,
    val projectPath: String,
    val firstHumanMessage: String?,
    val lastModified: Long,        // epoch ms
    val messageCount: Int,
    val model: String?,
    val sessionId: String,
    val account: String?
)

@Serializable
data class Conversation(
    val meta: ConversationMeta,
    val messages: List<Message>
)

@Serializable
data class Message(
    val role: MessageRole,
    val content: List<ContentBlock>,
    val timestamp: Long?
)

@Serializable
enum class MessageRole { human, assistant }

@Serializable
sealed class ContentBlock {
    @Serializable @SerialName("text")
    data class Text(val text: String) : ContentBlock()

    @Serializable @SerialName("tool_use")
    data class ToolUse(
        val id: String,
        val name: String,
        val input: JsonObject
    ) : ContentBlock()

    @Serializable @SerialName("tool_result")
    data class ToolResult(
        val toolUseId: String,
        val content: String?,
        val isError: Boolean = false
    ) : ContentBlock()
}
```

**Translation rules:**
- TypeScript `interface` → Kotlin `data class`
- TypeScript `type` unions → Kotlin `sealed class`
- TypeScript `enum` → Kotlin `enum class`
- All types get `@Serializable` annotation
- Optional fields (`?:`) → Kotlin nullable (`?`) with default `null`

#### 4.1.2 scanner/ (from scanner.ts)

The scanner reads JSONL files from `~/.claude/projects/` directories. Port the streaming JSONL parser and LRU cache:

```kotlin
class ConversationScanner {
    private val metaCache = LruCache<String, ConversationMeta>(capacity = 100)
    private val conversationCache = LruCache<String, Conversation>(capacity = 5)

    suspend fun scanAllMeta(
        configDirs: List<Path>,
        onProgress: (scanned: Int, total: Int) -> Unit = { _, _ -> }
    ): List<ConversationMeta> {
        return withContext(Dispatchers.IO) {
            configDirs.flatMap { dir ->
                scanDirectory(dir, onProgress)
            }
        }
    }

    suspend fun getConversation(id: String, configDirs: List<Path>): Conversation? {
        conversationCache[id]?.let { return it }
        return withContext(Dispatchers.IO) {
            findAndParseConversation(id, configDirs)?.also {
                conversationCache[id] = it
            }
        }
    }

    private fun parseConversationMeta(file: Path): ConversationMeta? {
        // Read JSONL file, parse first/last lines for metadata
        // Port the exact logic from scanner.ts
    }
}
```

**Key porting considerations:**
- `fs/promises.readdir` → `java.nio.file.Files.list()` or `Path.listDirectoryEntries()`
- `fs/promises.stat` → `Files.getLastModifiedTime()`
- JSONL streaming: `BufferedReader.lineSequence()` replaces Node.js readline
- LRU cache: Use `LinkedHashMap(capacity, 0.75f, true)` with size-limited override

#### 4.1.3 indexer/ (from indexer.ts — see Phase 2)

Deferred to Phase 2 (Lucene replacement).

#### 4.1.4 profiles/ (from profiles.ts)

```kotlin
class ProfileManager {
    private var profiles: List<Profile> = emptyList()

    fun loadProfiles(storagePath: Path): List<Profile> {
        val configFile = storagePath.resolve("profiles.json")
        if (!configFile.exists()) {
            val defaults = createDefaultProfiles()
            saveProfiles(configFile, defaults)
            return defaults
        }
        return Json.decodeFromString(configFile.readText())
    }

    fun getConfigDirs(): List<Path> {
        return profiles.map { Path.of(it.configDir) }
    }
}

@Serializable
data class Profile(
    val id: String,
    val label: String,
    val configDir: String
)
```

#### 4.1.5 export/ (from export.ts) & formatters/ (from formatters.ts)

Direct translation — these are pure string transformation functions:

```kotlin
object ExportFormatter {
    fun buildExportContent(conversation: Conversation, format: ExportFormat): ExportContent {
        return when (format) {
            ExportFormat.MARKDOWN -> formatAsMarkdown(conversation)
            ExportFormat.TEXT -> formatAsText(conversation)
            ExportFormat.JSON -> formatAsJson(conversation)
        }
    }
}

enum class ExportFormat { MARKDOWN, TEXT, JSON }

data class ExportContent(
    val content: String,
    val suggestedFilename: String,
    val mimeType: String
)
```

#### 4.1.6 filters/ (from filters.ts)

```kotlin
object ConversationFilters {
    fun applyFilters(
        conversations: List<ConversationMeta>,
        projectPath: String? = null,
        dateRange: DateRange? = null
    ): List<ConversationMeta> {
        // Port filter logic directly
    }

    fun applySorting(
        conversations: List<ConversationMeta>,
        sortBy: SortField,
        ascending: Boolean = false
    ): List<ConversationMeta> {
        // Port sorting logic directly
    }
}
```

#### 4.1.7 worktree-parser/ and execFileNoThrow/

```kotlin
object WorktreeParser {
    fun parseGitWorktreeOutput(output: String): List<WorktreeInfo> {
        // Direct port of regex-based parsing
    }
}

suspend fun execFileNoThrow(
    command: String,
    args: List<String>,
    workingDir: Path? = null
): ProcessResult {
    return withContext(Dispatchers.IO) {
        try {
            val process = ProcessBuilder(listOf(command) + args)
                .directory(workingDir?.toFile())
                .redirectErrorStream(false)
                .start()
            val stdout = process.inputStream.bufferedReader().readText()
            val stderr = process.errorStream.bufferedReader().readText()
            val exitCode = process.waitFor()
            ProcessResult(exitCode, stdout, stderr)
        } catch (e: Exception) {
            ProcessResult(-1, "", e.message ?: "")
        }
    }
}

data class ProcessResult(val exitCode: Int, val stdout: String, val stderr: String)
```

### 4.2 Quality Gates — Phase 1

| Gate | Criteria | Tool |
|------|----------|------|
| Type parity | Every TypeScript type has a Kotlin equivalent | Manual review |
| Functional equivalence | Given same JSONL input, Kotlin scanner produces identical ConversationMeta output | JUnit 5 parametrized tests |
| Zero IDE imports | `grep -r "com.intellij" src/main/kotlin/com/claudehistory/core/` returns nothing | CI check |
| Test coverage | ≥90% line coverage on core/ package | Kover |
| Performance | Scanning 1000 conversations completes in <2s | JUnit benchmark test |

---

## 5. Phase 2 — Search Engine

**Goal:** Replace FlexSearch with Apache Lucene 9.x, maintaining the same search API surface.

**Duration:** 3–4 days

### 5.1 Lucene Index Design

```kotlin
class ConversationIndexer(
    private val cs: CoroutineScope
) {
    private val directory = ByteBuffersDirectory()  // In-memory
    private val analyzer = StandardAnalyzer()
    private var writer: IndexWriter? = null
    private var searcherManager: SearcherManager? = null

    fun initialize() {
        val config = IndexWriterConfig(analyzer).apply {
            openMode = IndexWriterConfig.OpenMode.CREATE_OR_APPEND
        }
        writer = IndexWriter(directory, config)
        searcherManager = SearcherManager(writer, true, true, SearcherFactory())
    }

    fun addDocument(meta: ConversationMeta) {
        val doc = Document().apply {
            // Stored + indexed fields
            add(StringField("id", meta.id, Field.Store.YES))
            add(TextField("firstMessage", meta.firstHumanMessage ?: "", Field.Store.YES))
            add(TextField("projectPath", meta.projectPath, Field.Store.YES))
            add(StringField("sessionId", meta.sessionId, Field.Store.YES))
            add(TextField("model", meta.model ?: "", Field.Store.YES))
            add(LongPoint("lastModified", meta.lastModified))
            add(StoredField("lastModified", meta.lastModified))
        }
        writer?.updateDocument(Term("id", meta.id), doc)
    }

    fun addDocuments(metas: List<ConversationMeta>) {
        metas.forEach { addDocument(it) }
        writer?.commit()
        searcherManager?.maybeRefresh()
    }

    fun search(query: String, limit: Int = 50): List<SearchResult> {
        if (query.isBlank()) return emptyList()

        searcherManager?.maybeRefresh()
        val searcher = searcherManager?.acquire() ?: return emptyList()

        try {
            val parser = MultiFieldQueryParser(
                arrayOf("firstMessage", "projectPath", "model", "sessionId"),
                analyzer
            ).apply {
                defaultOperator = QueryParser.Operator.OR
                allowLeadingWildcard = true
            }

            // Support prefix matching for partial queries
            val luceneQuery = try {
                parser.parse(QueryParser.escape(query) + "*")
            } catch (e: Exception) {
                parser.parse(QueryParser.escape(query))
            }

            val topDocs = searcher.search(luceneQuery, limit)
            return topDocs.scoreDocs.map { scoreDoc ->
                val doc = searcher.storedFields().document(scoreDoc.doc)
                SearchResult(
                    id = doc.get("id"),
                    score = scoreDoc.score,
                    projectPath = doc.get("projectPath"),
                    firstMessage = doc.get("firstMessage")
                )
            }
        } finally {
            searcherManager?.release(searcher)
        }
    }

    fun clear() {
        writer?.deleteAll()
        writer?.commit()
        searcherManager?.maybeRefresh()
    }

    fun dispose() {
        searcherManager?.close()
        writer?.close()
        directory.close()
    }
}

data class SearchResult(
    val id: String,
    val score: Float,
    val projectPath: String,
    val firstMessage: String?
)
```

### 5.2 Field Mapping: FlexSearch → Lucene

| FlexSearch Config | Lucene Equivalent |
|-------------------|-------------------|
| `Document({ id: "id", index: [...] })` | `Document()` with multiple `Field` objects |
| `index: "firstHumanMessage"` | `TextField("firstMessage", value, Store.YES)` |
| `index: "projectPath"` | `TextField("projectPath", value, Store.YES)` |
| `tokenize: "forward"` | `StandardAnalyzer` (similar tokenization) |
| `doc.search(query, { limit })` | `MultiFieldQueryParser.parse()` + `searcher.search(query, limit)` |
| `doc.add(id, data)` | `writer.updateDocument(Term("id", id), doc)` |
| `doc.remove(id)` | `writer.deleteDocuments(Term("id", id))` |

### 5.3 Quality Gates — Phase 2

| Gate | Criteria | Tool |
|------|----------|------|
| Search parity | Same queries return same conversations (order may differ) | Comparison test with FlexSearch output |
| Fuzzy search | "claud" matches "claude", "hlp" matches "help" | JUnit test |
| Empty query | Returns empty list (not all documents) | JUnit test |
| Thread safety | Concurrent reads during writes don't crash | JUnit concurrent test |
| Memory | Index of 10,000 conversations uses <50MB RAM | JUnit + JVM profiler |
| Dispose | No resource leaks after `dispose()` | JUnit + leak detector |

---

## 6. Phase 3 — Service Layer & Persistent State

**Goal:** Create the IntelliJ service layer that orchestrates core modules and manages plugin lifecycle.

**Duration:** 3–4 days

### 6.1 HistoryService (Project-Level)

```kotlin
@Service(Service.Level.PROJECT)
class HistoryServiceImpl(
    private val project: Project,
    private val cs: CoroutineScope
) : HistoryService, Disposable {

    private val scanner = ConversationScanner()
    private val indexer = ConversationIndexer(cs)
    private val profileManager = service<ProfileManager>()

    private var allMeta: List<ConversationMeta> = emptyList()
    private var isInitialized = false

    override suspend fun initialize(onProgress: (Int, Int) -> Unit) {
        indexer.initialize()
        refresh(onProgress)
        isInitialized = true
    }

    override suspend fun refresh(onProgress: (Int, Int) -> Unit) {
        val configDirs = profileManager.getConfigDirs()
        allMeta = scanner.scanAllMeta(configDirs, onProgress)
        indexer.clear()
        indexer.addDocuments(allMeta)
    }

    override fun search(query: String): List<SearchResult> {
        return indexer.search(query)
    }

    override fun getAllMeta(): List<ConversationMeta> = allMeta

    override suspend fun getConversation(id: String): Conversation? {
        return scanner.getConversation(id, profileManager.getConfigDirs())
    }

    override suspend fun exportConversation(
        conversation: Conversation,
        format: ExportFormat
    ): ExportContent {
        return ExportFormatter.buildExportContent(conversation, format)
    }

    override fun dispose() {
        indexer.dispose()
    }

    companion object {
        fun getInstance(project: Project): HistoryService = project.service()
    }
}
```

### 6.2 HistorySettings (Persistent State)

```kotlin
@Service(Service.Level.PROJECT)
@State(
    name = "ClaudeHistorySettings",
    storages = [Storage(StoragePathMacros.WORKSPACE_FILE)]
)
class HistorySettings : SimplePersistentStateComponent<HistorySettings.State>(State()) {

    class State : BaseState() {
        var sortBy by string("lastModified")
        var dateRange by string("")
        var lastSearchQuery by string("")
        var defaultProfileId by string("default")
    }

    companion object {
        fun getInstance(project: Project): HistorySettings = project.service()
    }
}
```

### 6.3 StartupActivity

```kotlin
class HistoryStartupActivity : ProjectActivity {
    override suspend fun execute(project: Project) {
        // Lightweight init — full indexing deferred to first tool window open
        val service = HistoryService.getInstance(project)
        // Pre-warm profiles only (fast)
        service<ProfileManager>().loadProfiles(getStoragePath())
    }
}
```

### 6.4 Quality Gates — Phase 3

| Gate | Criteria | Tool |
|------|----------|------|
| Service lifecycle | Service created on project open, disposed on project close | BasePlatformTestCase |
| State persistence | Settings survive IDE restart | Manual test + BasePlatformTestCase |
| Concurrent access | Multiple components can call HistoryService simultaneously | JUnit concurrent test |
| Lazy initialization | Plugin startup adds <50ms to IDE launch time | Startup profiler |

---

## 7. Phase 4 — Tree UI

**Goal:** Implement the sidebar conversation tree using Swing tree components.

**Duration:** 5–7 days

### 7.1 Tree Architecture

```
ClaudeHistoryToolWindowFactory
    └── creates SimpleToolWindowPanel
        ├── Toolbar (search, refresh, filter actions)
        └── ScrollPane
            └── Tree (AsyncTreeModel)
                └── StructureTreeModel
                    └── ConversationTreeStructure
                        └── RootNode
                            ├── ProjectPathNode ("~/myproject")
                            │   ├── SubPathNode ("src")
                            │   │   └── ConversationNode (session-abc, "Help with bug")
                            │   └── ConversationNode (session-def, "Add feature X")
                            └── ProjectPathNode ("~/other-project")
                                └── ConversationNode (session-ghi, "Refactor code")
```

### 7.2 Node Types

```kotlin
// Base node with shared behavior
abstract class ClaudeTreeNode(
    parent: SimpleNode?,
    protected val project: Project
) : CachingSimpleNode(parent) {

    abstract val sortKey: String

    override fun getEqualityObjects(): Array<Any> {
        return arrayOf(name, javaClass)
    }
}

// Folder node representing a path segment
class PathSegmentNode(
    parent: SimpleNode?,
    project: Project,
    val pathSegment: String,
    val fullPath: String,
    private val children: List<ClaudeTreeNode>
) : ClaudeTreeNode(parent, project) {

    override val sortKey = pathSegment

    override fun buildChildren(): Array<SimpleNode> {
        return children.sortedBy { it.sortKey }.toTypedArray()
    }

    override fun update(presentation: PresentationData) {
        presentation.presentableText = pathSegment
        presentation.setIcon(AllIcons.Nodes.Folder)
        val count = countConversations()
        if (count > 0) {
            presentation.locationString = "($count)"
        }
    }

    private fun countConversations(): Int {
        // Recursively count leaf ConversationNodes
    }
}

// Leaf node representing a single conversation
class ConversationNode(
    parent: SimpleNode?,
    project: Project,
    val meta: ConversationMeta
) : ClaudeTreeNode(parent, project) {

    override val sortKey = meta.lastModified.toString()

    override fun buildChildren(): Array<SimpleNode> = SimpleNode.NO_CHILDREN

    override fun update(presentation: PresentationData) {
        val title = meta.firstHumanMessage?.take(60) ?: "Untitled"
        presentation.addText(title, SimpleTextAttributes.REGULAR_ATTRIBUTES)

        val date = formatRelativeDate(meta.lastModified)
        presentation.addText("  $date", SimpleTextAttributes.GRAYED_ATTRIBUTES)

        presentation.setIcon(AllIcons.FileTypes.Text)
        presentation.tooltip = buildTooltip(meta)
    }
}
```

### 7.3 Tree Structure & Builder

```kotlin
class ConversationTreeStructure(
    private val project: Project,
    private val dataProvider: () -> List<ConversationMeta>
) : SimpleTreeStructure() {

    private var root = RootNode(project)

    override fun getRootElement(): SimpleNode = root

    fun rebuild(conversations: List<ConversationMeta>) {
        root = RootNode(project)
        val tree = buildFileTree(conversations)
        val compacted = compactTree(tree)
        root.setChildren(compacted)
    }

    private fun buildFileTree(conversations: List<ConversationMeta>): FileTreeNode {
        // Port the buildFileTree() logic from ConversationTreeProvider.ts
        // Group conversations by project path segments
    }

    private fun compactTree(node: FileTreeNode): List<ClaudeTreeNode> {
        // Port the compactTree() logic — collapse single-child path chains
        // e.g., "Users" → "ronen" → "project" becomes "Users/ronen/project"
    }
}
```

### 7.4 Tool Window Factory

```kotlin
class ClaudeHistoryToolWindowFactory : ToolWindowFactory, DumbAware {

    override fun createToolWindowContent(project: Project, toolWindow: ToolWindow) {
        val panel = SimpleToolWindowPanel(true, true)

        // Create tree
        val treeStructure = ConversationTreeStructure(project) {
            HistoryService.getInstance(project).getAllMeta()
        }
        val structureModel = StructureTreeModel(treeStructure, toolWindow.disposable)
        val asyncModel = AsyncTreeModel(structureModel, toolWindow.disposable)
        val tree = Tree(asyncModel).apply {
            isRootVisible = false
            emptyText.text = "No conversations found"
            emptyText.appendSecondaryText(
                "Open Claude Code to start a conversation",
                SimpleTextAttributes.LINK_ATTRIBUTES, null
            )
        }

        // Speed search
        TreeSpeedSearch.installOn(tree, false) { treePath ->
            val node = treePath.lastPathComponent
            when (val userObj = TreeUtil.getUserObject(node)) {
                is ConversationNode -> userObj.meta.firstHumanMessage ?: ""
                is PathSegmentNode -> userObj.pathSegment
                else -> ""
            }
        }

        // Double-click to open conversation
        tree.addMouseListener(object : MouseAdapter() {
            override fun mouseClicked(e: MouseEvent) {
                if (e.clickCount == 2) {
                    val node = tree.selectionPath?.lastPathComponent
                    val convNode = TreeUtil.getUserObject(node) as? ConversationNode ?: return
                    openConversation(project, convNode.meta)
                }
            }
        })

        // Context menu
        val contextMenu = createContextMenuGroup()
        PopupHandler.installPopupMenu(tree, contextMenu, "ClaudeHistoryTree")

        // Toolbar
        val toolbar = createToolbar(project, structureModel)
        panel.toolbar = toolbar.component
        panel.setContent(ScrollPaneFactory.createScrollPane(tree))

        // Add to tool window
        val content = toolWindow.contentManager.factory.createContent(panel, "", false)
        content.isCloseable = false
        toolWindow.contentManager.addContent(content)

        // Initialize data
        project.service<CoroutineScope>().launch {
            val service = HistoryService.getInstance(project)
            withModalProgress(project, "Indexing Claude conversations...") {
                service.initialize { scanned, total ->
                    reportProgress { reporter ->
                        reporter.text("Scanning conversations...")
                        if (total > 0) reporter.fraction(scanned.toDouble() / total)
                    }
                }
            }
            withContext(Dispatchers.EDT) {
                treeStructure.rebuild(service.getAllMeta())
                structureModel.invalidateAsync()
            }
        }
    }
}
```

### 7.5 Search Integration

```kotlin
// SearchAction — triggered from toolbar icon or keyboard shortcut
class SearchConversationsAction : AnAction(
    "Search Conversations",
    "Search through conversation history",
    AllIcons.Actions.Search
) {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return

        val query = Messages.showInputDialog(
            project,
            "Search conversations:",
            "Search Claude History",
            AllIcons.Actions.Search,
            "",
            null
        ) ?: return

        val service = HistoryService.getInstance(project)
        val results = service.search(query)

        // Update tree with search results
        // (communicate via project message bus or direct reference)
    }
}
```

### 7.6 Quality Gates — Phase 4

| Gate | Criteria | Tool |
|------|----------|------|
| Tree renders | Conversations appear grouped by project path | Manual + runIde |
| Path compaction | Single-child chains collapse (Users/ronen/project → one node) | JUnit test on compactTree() |
| Double-click opens | Clicking conversation opens webview panel | Manual test |
| Speed search | Typing in focused tree jumps to matching node | Manual test |
| Context menu | Right-click shows relevant actions | Manual test |
| Empty state | Shows helpful message when no conversations | Manual test |
| Refresh | Toolbar refresh button re-scans and updates tree | Manual test |
| Search | Search filters tree to matching conversations | Manual test |
| Performance | Tree renders 500+ conversations without lag | Manual test |

---

## 8. Phase 5 — JCEF WebView (Conversation Viewer)

**Goal:** Port the React conversation viewer to run inside JCEF, with a bridge adapter replacing `acquireVsCodeApi()`.

**Duration:** 7–10 days

### 8.1 Webview Bridge Adapter

Replace the VSCode-specific bridge in the React app:

```typescript
// webview/src/bridge.ts — NEW FILE (replaces vscodeApi.ts)

interface PluginBridge {
    postMessage(type: string, data?: unknown): void;
    onMessage(callback: (message: { type: string; [key: string]: unknown }) => void): void;
}

// Auto-detect environment
function createBridge(): PluginBridge {
    // IntelliJ JCEF environment
    if ((window as any).pluginBridge) {
        return (window as any).pluginBridge;
    }

    // VSCode environment (backward compatibility)
    if ((window as any).acquireVsCodeApi) {
        const vscode = (window as any).acquireVsCodeApi();
        return {
            postMessage: (type: string, data?: unknown) => {
                vscode.postMessage({ type, ...data });
            },
            onMessage: (callback) => {
                window.addEventListener('message', (e) => callback(e.data));
            }
        };
    }

    // Fallback (development)
    console.warn('No bridge available — running in standalone mode');
    return {
        postMessage: (type, data) => console.log('postMessage:', type, data),
        onMessage: () => {}
    };
}

export const bridge = createBridge();
```

Then update React components to use `bridge` instead of `vscodeApi`:
```typescript
// Before (VSCode):
import { vscodeApi } from './vscodeApi';
vscodeApi.postMessage({ type: 'copyMessage', content });

// After (universal):
import { bridge } from './bridge';
bridge.postMessage('copyMessage', { content });
```

### 8.2 Vite Configuration for JCEF

```typescript
// webview/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],
    base: './',
    build: {
        outDir: '../src/main/resources/webview',
        emptyOutDir: true,
        rollupOptions: {
            output: {
                // Predictable names for CefLocalRequestHandler registration
                entryFileNames: 'assets/main.js',
                chunkFileNames: 'assets/[name].js',
                assetFileNames: 'assets/[name].[ext]'
            }
        }
    }
});
```

### 8.3 Kotlin WebView Panel Manager

```kotlin
class ConversationWebViewPanel(
    private val project: Project,
    private val conversationId: String
) : Disposable {

    private val browser: JBCefBrowser = JBCefBrowser()
    private lateinit var toPluginQuery: JBCefJSQuery

    val component: JComponent get() = browser.component

    init {
        if (!JBCefApp.isSupported()) {
            throw IllegalStateException("JCEF is not supported in this environment")
        }

        setupResourceHandler()
        setupBridge()
        browser.loadURL("http://localhost/index.html")

        Disposer.register(this, browser)
    }

    private fun setupResourceHandler() {
        val handler = CefLocalRequestHandler("http", "localhost")
        browser.jbCefClient.addRequestHandler(handler, browser.cefBrowser)

        val resources = mapOf(
            "/index.html" to "text/html",
            "/assets/main.js" to "text/javascript",
            "/assets/main.css" to "text/css"
        )

        resources.forEach { (path, mimeType) ->
            handler.addResource(path) {
                val stream = javaClass.getResourceAsStream("/webview$path")
                    ?: throw IllegalStateException("Missing webview resource: $path")
                CefStreamResourceHandler(stream, mimeType, this)
            }
        }
    }

    private fun setupBridge() {
        toPluginQuery = JBCefJSQuery.create(browser as JBCefBrowserBase)

        toPluginQuery.addHandler { messageJson ->
            handleWebviewMessage(messageJson)
            null
        }

        // Inject bridge after page loads
        browser.jbCefClient.addLoadHandler(object : CefLoadHandlerAdapter() {
            override fun onLoadEnd(browser: CefBrowser, frame: CefFrame, httpStatusCode: Int) {
                injectBridge(browser)
                loadConversationData()
            }
        }, browser.cefBrowser)

        Disposer.register(this, toPluginQuery)
    }

    private fun injectBridge(cefBrowser: CefBrowser) {
        cefBrowser.executeJavaScript("""
            (function() {
                window.pluginBridge = {
                    postMessage: function(type, data) {
                        var message = JSON.stringify({ type: type, data: data || {} });
                        ${toPluginQuery.inject("message")}
                    },
                    onMessage: function(callback) {
                        window.__pluginMessageCallback = callback;
                    }
                };

                // Signal ready
                if (window.__pluginMessageCallback) {
                    // App already loaded, trigger ready
                } else {
                    // App will call onMessage when ready
                }
            })();
        """.trimIndent(), cefBrowser.url, 0)
    }

    private fun loadConversationData() {
        project.service<CoroutineScope>().launch {
            val conversation = HistoryService.getInstance(project)
                .getConversation(conversationId) ?: return@launch

            val json = Json.encodeToString(conversation)
            withContext(Dispatchers.EDT) {
                sendToWebview("loadConversation", json)
            }
        }
    }

    fun sendToWebview(type: String, data: String) {
        browser.cefBrowser.executeJavaScript(
            """
            if (window.__pluginMessageCallback) {
                window.__pluginMessageCallback({ type: '$type', data: $data });
            }
            """.trimIndent(),
            browser.cefBrowser.url, 0
        )
    }

    private fun handleWebviewMessage(messageJson: String) {
        val message = Json.parseToJsonElement(messageJson).jsonObject
        val type = message["type"]?.jsonPrimitive?.content ?: return

        when (type) {
            "ready" -> loadConversationData()

            "copyMessage" -> {
                val content = message["data"]?.jsonObject?.get("content")?.jsonPrimitive?.content ?: return
                CopyPasteManager.getInstance().setContents(StringSelection(content))
            }

            "exportConversation" -> {
                val format = message["data"]?.jsonObject?.get("format")?.jsonPrimitive?.content ?: return
                exportConversation(ExportFormat.valueOf(format.uppercase()))
            }

            "openExternal" -> {
                val url = message["data"]?.jsonObject?.get("url")?.jsonPrimitive?.content ?: return
                BrowserUtil.browse(url)
            }

            "continueChat" -> {
                val sessionId = message["data"]?.jsonObject?.get("sessionId")?.jsonPrimitive?.content ?: return
                val projectPath = message["data"]?.jsonObject?.get("projectPath")?.jsonPrimitive?.content
                TerminalManager.getInstance(project).resumeSession(sessionId, projectPath)
            }
        }
    }

    private fun exportConversation(format: ExportFormat) {
        project.service<CoroutineScope>().launch {
            val conversation = HistoryService.getInstance(project)
                .getConversation(conversationId) ?: return@launch
            val content = ExportFormatter.buildExportContent(conversation, format)

            withContext(Dispatchers.EDT) {
                val descriptor = FileSaverDescriptor("Export Conversation", "Save conversation",
                    content.suggestedFilename.substringAfterLast('.'))
                val dialog = FileChooserFactory.getInstance().createSaveFileDialog(descriptor, project)
                val result = dialog.save(null as VirtualFile?, content.suggestedFilename)
                result?.file?.writeText(content.content)
            }
        }
    }

    override fun dispose() {
        // JBCefBrowser and JBCefJSQuery disposed via Disposer chain
    }
}
```

### 8.4 Opening Conversations in Editor Area

```kotlin
// Use FileEditorProvider to open conversations as editor tabs
class ConversationEditorProvider : FileEditorProvider, DumbAware {

    override fun accept(project: Project, file: VirtualFile): Boolean {
        return file.fileType is ConversationFileType
    }

    override fun createEditor(project: Project, file: VirtualFile): FileEditor {
        val conversationId = file.nameWithoutExtension
        return ConversationFileEditor(project, file, conversationId)
    }

    override fun getEditorTypeId(): String = "claude-conversation-viewer"
    override fun getPolicy(): FileEditorPolicy = FileEditorPolicy.HIDE_DEFAULT_EDITOR
}

class ConversationFileEditor(
    private val project: Project,
    private val file: VirtualFile,
    conversationId: String
) : FileEditor {

    private val panel = ConversationWebViewPanel(project, conversationId)

    override fun getComponent(): JComponent = panel.component
    override fun getPreferredFocusedComponent(): JComponent = panel.component
    override fun getName(): String = "Claude Conversation"
    override fun isValid(): Boolean = true
    override fun isModified(): Boolean = false
    override fun addPropertyChangeListener(listener: PropertyChangeListener) {}
    override fun removePropertyChangeListener(listener: PropertyChangeListener) {}
    override fun dispose() { Disposer.dispose(panel) }

    // Required stubs
    override fun getState(level: FileEditorStateLevel): FileEditorState = FileEditorState.INSTANCE
    override fun setState(state: FileEditorState) {}
}
```

### 8.5 JCEF Unavailability Fallback

```kotlin
class ConversationFallbackPanel(
    private val project: Project,
    private val conversationId: String
) : JPanel(BorderLayout()) {

    init {
        val label = JBLabel(
            "<html><center>" +
            "<h3>JCEF Not Available</h3>" +
            "<p>Rich conversation viewing requires JCEF support.</p>" +
            "<p>You can export this conversation instead.</p>" +
            "</center></html>"
        )
        label.horizontalAlignment = SwingConstants.CENTER
        add(label, BorderLayout.CENTER)

        val exportButton = JButton("Export as Markdown")
        exportButton.addActionListener {
            // Trigger export
        }
        val buttonPanel = JPanel(FlowLayout())
        buttonPanel.add(exportButton)
        add(buttonPanel, BorderLayout.SOUTH)
    }
}
```

### 8.6 Quality Gates — Phase 5

| Gate | Criteria | Tool |
|------|----------|------|
| Webview loads | React app renders inside JCEF without errors | Manual + runIde |
| Bridge works | Clicking "copy" in webview copies to system clipboard | Manual test |
| Message parity | All 5 webview→host message types work (ready, copy, export, openExternal, continueChat) | Manual test |
| Host→webview | loadConversation and highlightQuery messages render correctly | Manual test |
| Theme sync | Webview respects IDE dark/light theme | Manual test |
| Disposal | No JCEF processes left after closing all panels | Process monitor |
| Fallback | Graceful message shown when JCEF unavailable | Manual test with `-Dide.browser.jcef.enabled=false` |
| Dev mode | Vite dev server works with `plugin.dev.mode=true` | Manual test |

---

## 9. Phase 6 — JCEF WebView (Folder List Panel)

**Goal:** Port the second webview (ConversationListPanel) for browsing conversations within a folder.

**Duration:** 3–4 days

### 6.1 Approach

Same pattern as Phase 5 but for the list panel:
- Port `webview-list/` React source alongside main webview
- Implement `FolderListWebViewPanel` in Kotlin using same JCEF bridge pattern
- Handle the ListExtensionMessage / ListWebviewMessage protocol
- Support session lifecycle messages (sessionOpened, sessionClosed, sessionFocused)

### 6.2 Shared Infrastructure

Extract common JCEF setup into a base class:

```kotlin
abstract class BaseWebViewPanel(
    protected val project: Project
) : Disposable {

    protected val browser: JBCefBrowser = JBCefBrowser()
    private lateinit var toPluginQuery: JBCefJSQuery

    val component: JComponent get() = browser.component

    protected fun initializeJcef(htmlResourcePath: String) {
        setupResourceHandler(htmlResourcePath)
        setupBridge()
        browser.loadURL("http://localhost/index.html")
        Disposer.register(this, browser)
    }

    abstract fun handleMessage(type: String, data: JsonObject)
    abstract fun onPageLoaded()

    fun sendToWebview(type: String, data: String) { /* ... */ }

    // ... shared resource handler, bridge setup, dispose ...
}
```

### 6.3 Quality Gates — Phase 6

| Gate | Criteria | Tool |
|------|----------|------|
| List renders | Folder conversations display in list format | Manual test |
| Sort/filter | Sort and date range preferences work and persist | Manual test |
| Session tracking | Active terminal sessions highlighted in list | Manual test |

---

## 10. Phase 7 — Terminal Integration

**Goal:** Enable resuming Claude Code sessions from conversation history via integrated terminal.

**Duration:** 3–4 days

### 7.1 Terminal Manager

```kotlin
@Service(Service.Level.PROJECT)
class TerminalManager(
    private val project: Project,
    private val cs: CoroutineScope
) : Disposable {

    private val activeSessions = ConcurrentHashMap<String, String>() // sessionId → terminalTabName

    fun resumeSession(sessionId: String, projectPath: String?, account: String? = null) {
        cs.launch(Dispatchers.EDT) {
            val tabName = "Claude: ${sessionId.take(8)}"

            val manager = TerminalToolWindowManager.getInstance(project)
            val workingDir = projectPath ?: project.basePath

            val widget = manager.createShellWidget(
                workingDir,
                tabName,
                true,  // activate
                true   // connect
            )

            // Wait briefly for shell to initialize
            delay(500)

            val command = buildResumeCommand(sessionId, account)
            widget.sendCommandToExecute(command)

            activeSessions[sessionId] = tabName
        }
    }

    private fun buildResumeCommand(sessionId: String, account: String?): String {
        val parts = mutableListOf("claude", "--resume", sessionId)
        if (account != null) {
            parts.addAll(listOf("--account", account))
        }
        return parts.joinToString(" ")
    }

    fun isSessionActive(sessionId: String): Boolean {
        return activeSessions.containsKey(sessionId)
    }

    fun getActiveSessions(): Map<String, String> = activeSessions.toMap()

    override fun dispose() {
        activeSessions.clear()
    }

    companion object {
        fun getInstance(project: Project): TerminalManager = project.service()
    }
}
```

### 7.2 Quality Gates — Phase 7

| Gate | Criteria | Tool |
|------|----------|------|
| Terminal creation | "Resume" action creates new terminal tab | Manual test |
| Command sent | Correct `claude --resume` command appears in terminal | Manual test |
| Session tracking | Active sessions tracked across the plugin | Unit test |
| Tab naming | Terminal tabs have descriptive names | Manual test |
| Working directory | Terminal opens in correct project directory | Manual test |

---

## 11. Phase 8 — Commands, Menus & Keybindings

**Goal:** Register all actions, toolbar buttons, context menus, and keyboard shortcuts.

**Duration:** 2–3 days

### 8.1 Action Mapping (VSCode → IntelliJ)

| VSCode Command | IntelliJ Action | Trigger |
|----------------|-----------------|---------|
| `claudeHistory.search` | `ClaudeHistory.Search` | Toolbar icon + Ctrl+Shift+H |
| `claudeHistory.refresh` | `ClaudeHistory.Refresh` | Toolbar icon |
| `claudeHistory.clearSearch` | `ClaudeHistory.ClearSearch` | Toolbar icon (when searching) |
| `claudeHistory.openConversation` | `ClaudeHistory.OpenConversation` | Double-click + context menu |
| `claudeHistory.openFolder` | `ClaudeHistory.OpenFolder` | Context menu on folder nodes |
| `claudeHistory.openLeafFolder` | (merged into OpenFolder) | Context menu |
| `claudeHistory.openWorkspace` | `ClaudeHistory.FilterByWorkspace` | Toolbar dropdown |

### 8.2 plugin.xml Actions

```xml
<actions>
    <!-- Toolbar actions for the tool window -->
    <group id="ClaudeHistory.ToolbarGroup">
        <action id="ClaudeHistory.Search"
                class="com.claudehistory.actions.SearchAction"
                text="Search Conversations"
                icon="AllIcons.Actions.Search"/>
        <action id="ClaudeHistory.ClearSearch"
                class="com.claudehistory.actions.ClearSearchAction"
                text="Clear Search"
                icon="AllIcons.Actions.Close"/>
        <action id="ClaudeHistory.Refresh"
                class="com.claudehistory.actions.RefreshAction"
                text="Refresh"
                icon="AllIcons.Actions.Refresh"/>
    </group>

    <!-- Context menu for tree nodes -->
    <group id="ClaudeHistory.TreeContextMenu">
        <action id="ClaudeHistory.OpenConversation"
                class="com.claudehistory.actions.OpenConversationAction"
                text="Open Conversation"
                icon="AllIcons.Actions.Preview"/>
        <action id="ClaudeHistory.OpenFolder"
                class="com.claudehistory.actions.OpenFolderAction"
                text="Browse Folder"
                icon="AllIcons.Nodes.Folder"/>
        <separator/>
        <action id="ClaudeHistory.ResumeSession"
                class="com.claudehistory.actions.ResumeSessionAction"
                text="Resume in Terminal"
                icon="AllIcons.Debugger.Console"/>
        <separator/>
        <action id="ClaudeHistory.ExportConversation"
                class="com.claudehistory.actions.ExportAction"
                text="Export..."
                icon="AllIcons.ToolbarDecorator.Export"/>
    </group>

    <!-- Global shortcut -->
    <action id="ClaudeHistory.SearchGlobal"
            class="com.claudehistory.actions.SearchAction"
            text="Search Claude History">
        <keyboard-shortcut keymap="$default"
                           first-keystroke="ctrl shift H"/>
        <add-to-group group-id="ToolsMenu" anchor="last"/>
    </action>
</actions>
```

### 8.3 Quality Gates — Phase 8

| Gate | Criteria | Tool |
|------|----------|------|
| All actions work | Every action triggers correct behavior | Manual test |
| Keyboard shortcut | Ctrl+Shift+H opens search from anywhere | Manual test |
| Context sensitivity | Actions enable/disable based on selected node type | Manual test |
| Menu visibility | Context menu shows correct items per node type | Manual test |

---

## 12. Phase 9 — Testing Strategy

**Goal:** Establish comprehensive test coverage ensuring the plugin is rock-solid.

**Duration:** 5–7 days (concurrent with other phases)

### 9.1 Test Pyramid

```
                    ┌──────────┐
                    │  Manual  │ (runIde smoke tests)
                    │  E2E     │
                   ┌┴──────────┴┐
                   │ Integration │ (BasePlatformTestCase)
                   │  Tests      │ (Service lifecycle, tree rendering)
                  ┌┴─────────────┴┐
                  │   Unit Tests   │ (Pure Kotlin, no IDE)
                  │   (Core layer) │ (Scanner, Indexer, Filters, Export)
                  └────────────────┘
```

### 9.2 Unit Tests (Core Layer)

```kotlin
// No IDE dependency — plain JUnit 5
class ConversationScannerTest {
    private val testDataDir = Path.of("src/test/testData/conversations")

    @Test
    fun `scanAllMeta finds all JSONL files`() = runBlocking {
        val scanner = ConversationScanner()
        val results = scanner.scanAllMeta(listOf(testDataDir))

        assertEquals(3, results.size)
        assertTrue(results.all { it.projectPath.isNotEmpty() })
    }

    @Test
    fun `scanAllMeta handles malformed JSONL gracefully`() = runBlocking {
        val scanner = ConversationScanner()
        val results = scanner.scanAllMeta(listOf(testDataDir.resolve("malformed")))

        // Should skip malformed files, not crash
        assertTrue(results.isEmpty())
    }

    @Test
    fun `getConversation returns full conversation with messages`() = runBlocking {
        val scanner = ConversationScanner()
        val meta = scanner.scanAllMeta(listOf(testDataDir)).first()
        val conversation = scanner.getConversation(meta.id, listOf(testDataDir))

        assertNotNull(conversation)
        assertTrue(conversation!!.messages.isNotEmpty())
    }
}

class ConversationIndexerTest {
    private lateinit var indexer: ConversationIndexer

    @BeforeEach
    fun setup() {
        indexer = ConversationIndexer(CoroutineScope(Dispatchers.Default))
        indexer.initialize()
    }

    @AfterEach
    fun teardown() {
        indexer.dispose()
    }

    @Test
    fun `search returns matching conversations`() {
        indexer.addDocuments(listOf(
            createMeta("1", firstMessage = "Help me fix a bug"),
            createMeta("2", firstMessage = "Add a new feature"),
            createMeta("3", firstMessage = "Refactor the code")
        ))

        val results = indexer.search("bug")
        assertEquals(1, results.size)
        assertEquals("1", results[0].id)
    }

    @Test
    fun `search with empty query returns empty list`() {
        indexer.addDocuments(listOf(createMeta("1")))
        assertTrue(indexer.search("").isEmpty())
    }

    @Test
    fun `fuzzy search matches partial terms`() {
        indexer.addDocuments(listOf(
            createMeta("1", firstMessage = "claude code assistant")
        ))

        val results = indexer.search("claud")
        assertTrue(results.isNotEmpty())
    }
}

class ExportFormatterTest {
    @Test
    fun `markdown export includes all messages`() {
        val conversation = createTestConversation(messageCount = 5)
        val export = ExportFormatter.buildExportContent(conversation, ExportFormat.MARKDOWN)

        assertTrue(export.content.contains("##"))
        assertTrue(export.suggestedFilename.endsWith(".md"))
        assertEquals("text/markdown", export.mimeType)
    }
}
```

### 9.3 Integration Tests (Platform)

```kotlin
class HistoryServiceTest : BasePlatformTestCase() {

    fun testServiceInitialization() {
        val service = HistoryService.getInstance(project)
        assertNotNull(service)
    }

    fun testSettingsPersistence() {
        val settings = HistorySettings.getInstance(project)
        settings.state.sortBy = "messageCount"
        settings.state.dateRange = "last7days"

        // Simulate save/load cycle
        assertEquals("messageCount", settings.state.sortBy)
        assertEquals("last7days", settings.state.dateRange)
    }
}

class ConversationTreeStructureTest : BasePlatformTestCase() {

    fun testTreeBuildsCorrectHierarchy() {
        val conversations = listOf(
            createMeta("1", projectPath = "/Users/dev/projectA"),
            createMeta("2", projectPath = "/Users/dev/projectA"),
            createMeta("3", projectPath = "/Users/dev/projectB")
        )

        val structure = ConversationTreeStructure(project) { conversations }
        structure.rebuild(conversations)

        val root = structure.rootElement as SimpleNode
        val children = root.children

        // Should have 2 project groups
        assertEquals(2, children.size)
    }

    fun testPathCompaction() {
        val conversations = listOf(
            createMeta("1", projectPath = "/Users/dev/deeply/nested/project")
        )

        val structure = ConversationTreeStructure(project) { conversations }
        structure.rebuild(conversations)

        // Single-child paths should be compacted
        val root = structure.rootElement as SimpleNode
        // Verify compaction happened (fewer intermediate nodes)
    }
}
```

### 9.4 Test Data

Create sample JSONL files in `src/test/testData/conversations/`:

```
testData/
├── conversations/
│   ├── valid/
│   │   ├── session-001.jsonl    # Normal conversation (3 messages)
│   │   ├── session-002.jsonl    # Long conversation (50 messages)
│   │   └── session-003.jsonl    # Conversation with tool results
│   ├── malformed/
│   │   ├── bad-json.jsonl       # Invalid JSON lines
│   │   └── empty.jsonl          # Empty file
│   └── edge-cases/
│       ├── unicode.jsonl        # Unicode content
│       └── large.jsonl          # Very long messages
```

### 9.5 Quality Gates — Phase 9

| Gate | Criteria | Tool |
|------|----------|------|
| Core coverage | ≥90% line coverage on core/ package | Kover |
| Integration tests | All BasePlatformTestCase tests pass | `./gradlew test` |
| Edge cases | Malformed JSONL, empty files, Unicode all handled | JUnit parametrized |
| No regressions | All tests pass on every commit | GitHub Actions CI |

---

## 13. Phase 10 — Build, Signing & Marketplace Release

**Goal:** Establish a production-grade build and release pipeline.

**Duration:** 3–4 days

### 10.1 GitHub Actions CI/CD

**Build Workflow (.github/workflows/build.yml):**
```yaml
name: Build
on: [push, pull_request]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: 21
      - uses: actions/setup-node@v4
        with:
          node-version: 20

      # Build React webview
      - run: cd webview && npm ci && npm run build

      # Build and test plugin
      - run: ./gradlew check

      # Verify plugin
      - run: ./gradlew verifyPlugin

      # Upload artifact
      - uses: actions/upload-artifact@v4
        with:
          name: plugin-zip
          path: build/distributions/*.zip
```

**Release Workflow (.github/workflows/release.yml):**
```yaml
name: Release
on:
  release:
    types: [published]

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: 21
      - uses: actions/setup-node@v4
        with:
          node-version: 20

      - run: cd webview && npm ci && npm run build
      - run: ./gradlew buildPlugin
      - run: ./gradlew signPlugin
        env:
          CERTIFICATE_CHAIN: ${{ secrets.CERTIFICATE_CHAIN }}
          PRIVATE_KEY: ${{ secrets.PRIVATE_KEY }}
          PRIVATE_KEY_PASSWORD: ${{ secrets.PRIVATE_KEY_PASSWORD }}
      - run: ./gradlew publishPlugin
        env:
          PUBLISH_TOKEN: ${{ secrets.PUBLISH_TOKEN }}
```

### 10.2 Plugin Signing Setup

```bash
# One-time setup — generate RSA key pair
openssl genpkey -aes-256-cbc -algorithm RSA \
  -out private_encrypted.pem -pkeyopt rsa_keygen_bits:4096
openssl rsa -in private_encrypted.pem -out private.pem
openssl req -key private.pem -new -x509 -days 365 -out chain.crt

# Add to GitHub Secrets:
# CERTIFICATE_CHAIN = contents of chain.crt
# PRIVATE_KEY = contents of private.pem
# PRIVATE_KEY_PASSWORD = passphrase used above
```

### 10.3 Marketplace Submission Checklist

- [ ] Plugin icon (400×400 PNG)
- [ ] Screenshots (1280×800 minimum, showing key features)
- [ ] Plugin description (HTML, feature list, requirements)
- [ ] Change notes (per version)
- [ ] License (Apache 2.0 or MIT)
- [ ] Compatible IDE versions declared (`sinceBuild`/`untilBuild`)
- [ ] First upload via web UI at plugins.jetbrains.com
- [ ] Subsequent versions via `./gradlew publishPlugin`

### 10.4 Quality Gates — Phase 10

| Gate | Criteria | Tool |
|------|----------|------|
| CI green | Build + test passes on Linux, macOS, Windows | GitHub Actions matrix |
| Plugin verifies | `./gradlew verifyPlugin` passes (no deprecated APIs, correct manifest) | Gradle |
| Signed | Plugin ZIP is signed with valid certificate | `signPlugin` task |
| Qodana clean | No critical/high code quality issues | Qodana |
| Marketplace ready | Plugin loads in fresh WebStorm installation | Manual smoke test |

---

## 14. API Mapping Reference

Complete mapping of every VSCode API used in the extension to its IntelliJ equivalent:

| # | VSCode API | File | IntelliJ Equivalent | Phase |
|---|-----------|------|---------------------|-------|
| 1 | `vscode.window.createTreeView()` | extension.ts | `Tree` + `AsyncTreeModel` in ToolWindow | 4 |
| 2 | `vscode.TreeDataProvider` | ConversationTreeProvider.ts | `SimpleTreeStructure` + `SimpleNode` | 4 |
| 3 | `vscode.TreeItem` | ConversationTreeProvider.ts | `PresentationData` via `SimpleNode.update()` | 4 |
| 4 | `vscode.TreeItemCollapsibleState` | ConversationTreeProvider.ts | `CachingSimpleNode.buildChildren()` | 4 |
| 5 | `vscode.ThemeIcon` | ConversationTreeProvider.ts | `AllIcons.*` or custom SVG | 4 |
| 6 | `vscode.ThemeColor` | ConversationTreeProvider.ts | `JBColor` or `SimpleTextAttributes` | 4 |
| 7 | `vscode.window.createWebviewPanel()` | ConversationPanel.ts | `JBCefBrowser` in `FileEditor` or `ToolWindow` | 5 |
| 8 | `webview.onDidReceiveMessage()` | ConversationPanel.ts | `JBCefJSQuery.addHandler()` | 5 |
| 9 | `webview.postMessage()` | ConversationPanel.ts | `cefBrowser.executeJavaScript()` | 5 |
| 10 | `webview.asWebviewUri()` | ConversationPanel.ts | `CefLocalRequestHandler.addResource()` | 5 |
| 11 | `vscode.window.createOutputChannel()` | extension.ts | `Logger.getInstance()` | 0 |
| 12 | `vscode.window.withProgress()` | extension.ts | `Task.Backgroundable.queue()` | 3 |
| 13 | `vscode.window.showInputBox()` | extension.ts | `Messages.showInputDialog()` | 8 |
| 14 | `vscode.window.showErrorMessage()` | various | `Notification` with `NotificationType.ERROR` | 3 |
| 15 | `vscode.window.showInformationMessage()` | various | `Notification` with `NotificationType.INFORMATION` | 3 |
| 16 | `vscode.window.showSaveDialog()` | ConversationPanel.ts | `FileSaverDialog.save()` | 5 |
| 17 | `vscode.window.showOpenDialog()` | extension.ts | `FileChooser.chooseFiles()` | 8 |
| 18 | `vscode.window.createTerminal()` | TerminalManager.ts | `TerminalToolWindowManager.createShellWidget()` | 7 |
| 19 | `terminal.sendText()` | TerminalManager.ts | `TerminalWidget.sendCommandToExecute()` | 7 |
| 20 | `vscode.window.onDidCloseTerminal()` | extension.ts | Terminal lifecycle via widget reference | 7 |
| 21 | `vscode.commands.registerCommand()` | extension.ts | `<action>` in plugin.xml + `AnAction` subclass | 8 |
| 22 | `vscode.commands.executeCommand()` | various | `ActionManager.getInstance().getAction().actionPerformed()` | 8 |
| 23 | `context.globalState` | various | `PersistentStateComponent` / `PropertiesComponent` | 3 |
| 24 | `context.globalStorageUri` | extension.ts | `PathManager.getSystemPath()` or custom app storage | 3 |
| 25 | `vscode.env.clipboard.writeText()` | ConversationPanel.ts | `CopyPasteManager.setContents(StringSelection(...))` | 5 |
| 26 | `vscode.env.openExternal()` | ConversationPanel.ts | `BrowserUtil.browse()` | 5 |
| 27 | `vscode.workspace.workspaceFolders` | extension.ts | `project.basePath` | 3 |
| 28 | `vscode.ViewColumn` | ConversationPanel.ts | `FileEditorManager` split positioning | 5 |

---

## 15. Risk Register

| # | Risk | Likelihood | Impact | Mitigation |
|---|------|-----------|--------|-----------|
| R1 | JCEF unavailable (Android Studio, remote dev, alternative JDK) | Medium | High | Phase 5 includes Swing fallback panel with export capability |
| R2 | JCEF out-of-process mode (2025.1+) causes NPE/crashes | Medium | High | Test with `-Dide.browser.jcef.out-of-process.enabled=false`; report upstream |
| R3 | Terminal API breaking changes (Reworked Terminal, 2025.2+) | High | Medium | Use `TerminalWidget` interface only; avoid casting to implementation classes |
| R4 | Feature drift between VSCode and IntelliJ implementations | Medium | Medium | Shared TypeScript type definitions; periodic sync reviews |
| R5 | Lucene version conflict with IntelliJ's bundled Lucene | Low | High | Use `compileOnly` if IntelliJ bundles compatible version; otherwise shade |
| R6 | Large conversation history (>10k files) causes slow startup | Medium | Medium | Lazy indexing (defer to first tool window open); incremental scan |
| R7 | React webview bundle size impacts plugin distribution | Low | Low | Vite tree-shaking + code splitting; measure final plugin ZIP |
| R8 | WebStorm compatibility gaps (missing APIs present in IDEA) | Low | Medium | Test in both WebStorm and IDEA; avoid Java PSI dependencies |
| R9 | Plugin marketplace review rejection | Low | Medium | Follow all guidelines; `verifyPlugin` task catches common issues |
| R10 | JSONL format changes in future Claude Code versions | Medium | High | Defensive parsing with graceful fallback; version detection |

---

## 16. Glossary

| Term | Definition |
|------|-----------|
| **JCEF** | Java Chromium Embedded Framework — JetBrains' wrapper around CEF for embedding Chromium in Swing |
| **JBCefBrowser** | JetBrains' high-level API for creating a JCEF browser component |
| **JBCefJSQuery** | JetBrains API for JavaScript→Kotlin function calls in JCEF |
| **CefLocalRequestHandler** | CEF handler that serves local resources over a virtual HTTP URL |
| **SimpleNode** | IntelliJ's abstract tree node with `update(PresentationData)` for rendering |
| **CachingSimpleNode** | SimpleNode variant that caches children (build once, invalidate to rebuild) |
| **StructureTreeModel** | IntelliJ's model layer for tree structures with async invalidation |
| **AsyncTreeModel** | Wraps StructureTreeModel for background tree updates |
| **ToolWindowFactory** | Factory interface for creating sidebar tool windows |
| **FileEditorProvider** | Factory for creating custom editor tabs |
| **PersistentStateComponent** | Interface for auto-persisted plugin state/settings |
| **BasePlatformTestCase** | JetBrains' test base class providing a mock IDE environment |
| **AnAction** | Base class for all IntelliJ actions (menu items, toolbar buttons, shortcuts) |
| **EDT** | Event Dispatch Thread — Swing's UI thread, required for all UI operations |
| **OSR** | Off-Screen Rendering — JCEF mode that renders in a background thread |

---

## Phase Timeline Summary

```
Week 1    ████████  Phase 0 (Scaffolding) + Phase 1 (Core Port) start
Week 2    ████████  Phase 1 (Core Port) + Phase 2 (Search Engine)
Week 3    ████████  Phase 3 (Services) + Phase 4 (Tree UI)
Week 4    ████████  Phase 4 (Tree UI) complete + Phase 5 (WebView) start
Week 5-6  ████████  Phase 5 (Conversation WebView)
Week 7    ████████  Phase 6 (List WebView) + Phase 7 (Terminal)
Week 8    ████████  Phase 8 (Commands) + Phase 9 (Testing)
Week 9-10 ████████  Phase 9 (Testing) + Phase 10 (Build/Release)
Week 11   ████████  Polish, edge cases, marketplace submission
Week 12   ████████  Buffer / beta testing / bug fixes
```

**Testing runs continuously from Week 2 onward** — unit tests written alongside each phase.

---

*Generated by Claude Code Agent Team — 5 parallel research agents synthesized into unified playbook.*
*Research covered: VSCode API inventory (26 APIs), IntelliJ Platform SDK (2025-2026), JCEF WebView patterns, Tree/Terminal APIs, reference plugin analysis (ProxyAI, Continue.dev, Refact.ai, Cody).*
