import { describe, it, expect } from 'vitest'

// Pure function mirroring isValidJson in CollapsibleJson.tsx
function isValidJson(s: string): boolean {
  const trimmed = s.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false
  try {
    JSON.parse(trimmed)
    return true
  } catch {
    return false
  }
}

function lineCount(s: string): number {
  return s.split('\n').length
}

function shouldUseCollapsibleJson(s: string): boolean {
  return isValidJson(s) && lineCount(s) > 5
}

describe('isValidJson', () => {
  it('returns true for a valid JSON object', () => {
    expect(isValidJson('{"key": "value"}')).toBe(true)
  })

  it('returns true for a valid JSON array', () => {
    expect(isValidJson('[1, 2, 3]')).toBe(true)
  })

  it('returns false for plain text', () => {
    expect(isValidJson('hello world')).toBe(false)
  })

  it('returns false for malformed JSON', () => {
    expect(isValidJson('{"key": }')).toBe(false)
  })

  it('returns false for JSON number/string (not object or array)', () => {
    expect(isValidJson('"just a string"')).toBe(false)
    expect(isValidJson('42')).toBe(false)
  })

  it('handles whitespace-padded JSON', () => {
    expect(isValidJson('  {"a": 1}  ')).toBe(true)
  })
})

describe('shouldUseCollapsibleJson', () => {
  it('returns false for non-JSON content', () => {
    expect(shouldUseCollapsibleJson('not json')).toBe(false)
  })

  it('returns false for short JSON (≤5 lines)', () => {
    const json = '{\n  "a": 1\n}'
    expect(lineCount(json)).toBeLessThanOrEqual(5)
    expect(shouldUseCollapsibleJson(json)).toBe(false)
  })

  it('returns true for JSON with more than 5 lines', () => {
    const json = JSON.stringify({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 }, null, 2)
    expect(lineCount(json)).toBeGreaterThan(5)
    expect(shouldUseCollapsibleJson(json)).toBe(true)
  })
})
