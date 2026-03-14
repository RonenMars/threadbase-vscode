Here's the complete toolkit:

---

## Required

**1. IntelliJ IDEA** (for writing the plugin itself)
- You develop IntelliJ plugins *inside* IntelliJ IDEA — not WebStorm
- **Community Edition is free** and fully sufficient
- Download: [jetbrains.com/idea](https://www.jetbrains.com/idea/)

**2. JDK 21**
- The playbook targets Java 21
- Easiest install: via [sdkman.io](https://sdkman.io) → `sdk install java 21-tem`
- Or IntelliJ IDEA can download it for you on first Gradle sync

**3. Node.js 20+**
- For building the React webview (`npm run build`)
- Install via [nvm](https://github.com/nvm-sh/nvm) → `nvm install 20`

**4. Gradle**
- Already included as a wrapper in the project (`./gradlew`) — no separate install needed

---

## Running & Testing

You **don't need to manually install WebStorm** for testing. The Gradle plugin handles it:

```bash
# Downloads a sandboxed WebStorm, installs your plugin, launches it
./gradlew runIde

# Run all unit tests (JUnit 5, no IDE needed)
./gradlew test

# Verify plugin structure (catches manifest errors before publishing)
./gradlew verifyPlugin
```

`★ Insight ─────────────────────────────────────`
`runIde` is one of IntelliJ's most useful development tools — it downloads a completely isolated copy of the target IDE (WebStorm 2025.3 in your case) into `build/idea-sandbox/` and launches it with only your plugin installed. This means you test in a clean environment identical to what a user would have, without touching your real WebStorm installation.
`─────────────────────────────────────────────────`

---

## Optional but Recommended

| Tool | Why |
|------|-----|
| **IntelliJ IDEA Ultimate** | Better Kotlin support, Spring tooling — Community is fine though |
| **Plugin DevKit** | Bundled with IDEA — enables `.xml` completion for `plugin.xml` |
| **Qodana CLI** | `brew install qodana` — runs the same quality checks as CI locally |
| **JetBrains Toolbox** | Manages multiple IDE versions side by side — useful for testing against WebStorm + IDEA |

---

## First-time Setup Sequence

```bash
# 1. Install JDK 21
sdk install java 21-tem

# 2. Install Node.js 20
nvm install 20

# 3. Open the project in IntelliJ IDEA
# File → Open → select the cloned repo

# 4. Let Gradle sync (downloads the IntelliJ Platform SDK automatically)

# 5. Build the React webview
cd webview && npm install && npm run build && cd ..

# 6. Launch the sandboxed WebStorm to verify everything works
./gradlew runIde
```

That's it — Gradle handles the IntelliJ Platform SDK download entirely, so there's no manual SDK wrangling.