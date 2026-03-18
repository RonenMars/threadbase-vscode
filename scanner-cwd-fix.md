# Scanner `cwd`-Based Project Path Fix

## Problem

`decodeProjectName` replaced every `-` with `/`, making the encoding lossy.
Folder `-Users-ronen-Desktop-dev-briya-backend-deployments-local` decoded to
`/Users/ronen/Desktop/dev/briya/backend/deployments/local` instead of the
correct `/Users/ronen/Desktop/dev/briya/backend/deployments-local`.

## Root Cause

The Claude Code encoding (`/` → `-`) is many-to-one: a literal hyphen in a
directory name is indistinguishable from a path separator after encoding.
Decoding can never be lossless.

## Fix

Use the `cwd` field embedded in each JSONL entry as the authoritative project
path. Since Claude Code names the project folder after the exact `cwd` at
session start, every file in a folder shares the same `cwd` — no decoding
is needed.

## Actions (in order)

1. **Replaced `readdir`-based file discovery with `fast-glob`**
   - `fg("**/*.jsonl", { cwd: projectsDir, absolute: true })` replaces the
     manual `readdir` + recursive `findJsonlFiles` traversal.
   - Glob handles subdir recursion and skips dotfiles automatically.

2. **Removed `fallbackProjectName` parameter from `parseConversationMeta` and `parseConversation`**
   - The decoded name was the only reason the parameter existed.
   - Both methods now derive `projectPath` directly from `cwd` read off the
     first JSONL entry.

3. **Changed `projectPath` assignment in `parseConversationMeta` (line 208)**
   - Before: `const projectPath = fallbackProjectName;`
   - After: `const projectPath = cwd;`

4. **Changed `projectPath` assignment in `parseConversation` (line 386)**
   - Same change: `const projectPath = cwd;`

5. **Deleted `decodeProjectName` method**
   - The method was the only consumer of the lossy `-` → `/` substitution.
   - With `cwd` as the source of truth it is no longer referenced anywhere.

6. **Removed `readdir` import** (no longer needed after switching to fast-glob)

## Result

`-Users-ronen-Desktop-dev-briya-backend-deployments-local` now produces
`projectPath = "/Users/ronen/Desktop/dev/briya/backend/deployments-local"`
(read from `cwd`) rather than the bogus decoded path.
