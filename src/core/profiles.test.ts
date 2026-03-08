import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { tmpdir } from 'os'
import { mkdtemp, rm } from 'fs/promises'
import { join } from 'path'
import { loadProfilesConfig, saveProfilesConfig, ensureProfilesExist, DEFAULT_PROFILE } from './profiles'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'claude-ext-test-'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

describe('loadProfilesConfig', () => {
  it('returns default profile when file does not exist', async () => {
    const config = await loadProfilesConfig(tempDir)
    expect(config.profiles).toHaveLength(1)
    expect(config.profiles[0].id).toBe('default')
  })

  it('returns saved profiles when file exists', async () => {
    const profiles = [{ ...DEFAULT_PROFILE, id: 'work', label: 'Work', emoji: '💼' }]
    await saveProfilesConfig(tempDir, { profiles })

    const config = await loadProfilesConfig(tempDir)
    expect(config.profiles[0].id).toBe('work')
  })
})

describe('ensureProfilesExist', () => {
  it('creates default profile and persists it', async () => {
    const config = await ensureProfilesExist(tempDir)
    expect(config.profiles[0].id).toBe('default')

    // Re-read — should persist
    const config2 = await loadProfilesConfig(tempDir)
    expect(config2.profiles[0].id).toBe('default')
  })
})
