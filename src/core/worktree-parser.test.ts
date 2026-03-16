import { describe, it, expect } from 'vitest'
import { parseWorktrees } from './worktree-parser'

const MAIN_ONLY = `worktree /home/user/projects/myapp
HEAD abc1234def5678
branch refs/heads/main
`

const WITH_LINKED = `worktree /home/user/projects/myapp
HEAD abc1234def5678
branch refs/heads/main

worktree /home/user/projects/myapp/.worktrees/feature-x
HEAD beef1234abc567
branch refs/heads/feature/feature-x
`

const WITH_DETACHED = `worktree /home/user/projects/myapp
HEAD abc1234def5678
branch refs/heads/main

worktree /home/user/projects/myapp/.worktrees/detached
HEAD deadbeef123456
detached
`

describe('parseWorktrees', () => {
  it('returns empty array for empty input', () => {
    expect(parseWorktrees('')).toEqual([])
  })

  it('parses a single main worktree', () => {
    const result = parseWorktrees(MAIN_ONLY)
    expect(result).toHaveLength(1)
    expect(result[0].path).toBe('/home/user/projects/myapp')
    expect(result[0].branch).toBe('main')
    expect(result[0].head).toBe('abc1234')
    expect(result[0].isMain).toBe(true)
    expect(result[0].projectPath).toBe('/home/user/projects/myapp')
    expect(result[0].projectName).toBe('myapp')
  })

  it('parses main + linked worktree', () => {
    const result = parseWorktrees(WITH_LINKED)
    expect(result).toHaveLength(2)

    const main = result.find(w => w.isMain)!
    expect(main.branch).toBe('main')
    expect(main.projectPath).toBe('/home/user/projects/myapp')

    const linked = result.find(w => !w.isMain)!
    expect(linked.branch).toBe('feature/feature-x')
    expect(linked.isMain).toBe(false)
    // projectPath always points to main worktree
    expect(linked.projectPath).toBe('/home/user/projects/myapp')
    expect(linked.projectName).toBe('myapp')
  })

  it('marks detached HEAD worktrees correctly', () => {
    const result = parseWorktrees(WITH_DETACHED)
    const detached = result.find(w => !w.isMain)!
    expect(detached.branch).toBe('(detached)')
  })

  it('strips refs/heads/ prefix from branch names', () => {
    const result = parseWorktrees(WITH_LINKED)
    const linked = result.find(w => !w.isMain)!
    expect(linked.branch).not.toContain('refs/heads/')
  })

  it('truncates HEAD to 7 chars', () => {
    const result = parseWorktrees(MAIN_ONLY)
    expect(result[0].head).toHaveLength(7)
  })
})
