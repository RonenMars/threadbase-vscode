import { readFile, writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { homedir } from 'os'
import type { Profile, ProfilesConfig } from './types'

export const DEFAULT_PROFILE: Profile = {
  id: 'default',
  label: 'Default',
  emoji: '🤖',
  configDir: join(homedir(), '.claude'),
  enabled: true,
}

export async function loadProfilesConfig(storageDir: string): Promise<ProfilesConfig> {
  const profilesPath = join(storageDir, 'profiles.json')
  try {
    const data = await readFile(profilesPath, 'utf-8')
    const parsed = JSON.parse(data) as ProfilesConfig
    if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
      return parsed
    }
  } catch {
    // Missing or malformed — fall through to default
  }
  return { profiles: [DEFAULT_PROFILE] }
}

export async function saveProfilesConfig(storageDir: string, config: ProfilesConfig): Promise<void> {
  await mkdir(storageDir, { recursive: true })
  await writeFile(join(storageDir, 'profiles.json'), JSON.stringify(config, null, 2), 'utf-8')
}

export async function ensureProfilesExist(storageDir: string): Promise<ProfilesConfig> {
  const profilesPath = join(storageDir, 'profiles.json')
  try {
    const data = await readFile(profilesPath, 'utf-8')
    try {
      const parsed = JSON.parse(data) as ProfilesConfig
      if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        return parsed
      }
    } catch {
      // Malformed JSON — rewrite with defaults
    }
    const defaults = { profiles: [DEFAULT_PROFILE] }
    await saveProfilesConfig(storageDir, defaults)
    return defaults
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    const defaults = { profiles: [DEFAULT_PROFILE] }
    await saveProfilesConfig(storageDir, defaults)
    return defaults
  }
}
