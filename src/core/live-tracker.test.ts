import { describe, it, expect } from 'vitest'

// Mirror of the live tracking logic in extension.ts

const LIVE_WINDOW_MS = 30_000

function pruneStale(liveFilePaths: Map<string, number>, now: number): void {
  for (const [path, ts] of liveFilePaths) {
    if (now - ts > LIVE_WINDOW_MS) {
      liveFilePaths.delete(path)
    }
  }
}

describe('live chat badge — live window logic', () => {
  it('keeps file paths modified within LIVE_WINDOW_MS', () => {
    const map = new Map<string, number>()
    const now = Date.now()
    map.set('/a/conv.jsonl', now - 10_000) // 10s ago — still live
    pruneStale(map, now)
    expect(map.has('/a/conv.jsonl')).toBe(true)
  })

  it('removes file paths modified more than LIVE_WINDOW_MS ago', () => {
    const map = new Map<string, number>()
    const now = Date.now()
    map.set('/a/conv.jsonl', now - 31_000) // 31s ago — expired
    pruneStale(map, now)
    expect(map.has('/a/conv.jsonl')).toBe(false)
  })

  it('keeps recent entries and removes stale ones simultaneously', () => {
    const map = new Map<string, number>()
    const now = Date.now()
    map.set('/a/live.jsonl', now - 5_000)  // live
    map.set('/b/old.jsonl', now - 35_000)  // expired
    map.set('/c/live.jsonl', now - 25_000) // live (just within window)
    pruneStale(map, now)
    expect(map.has('/a/live.jsonl')).toBe(true)
    expect(map.has('/b/old.jsonl')).toBe(false)
    expect(map.has('/c/live.jsonl')).toBe(true)
  })

  it('returns empty set after all entries expire', () => {
    const map = new Map<string, number>()
    const now = Date.now()
    map.set('/a/conv.jsonl', now - 31_000)
    map.set('/b/conv.jsonl', now - 60_000)
    pruneStale(map, now)
    expect(map.size).toBe(0)
  })
})
