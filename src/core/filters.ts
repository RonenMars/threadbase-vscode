import type { ConversationMeta, SearchResult, SortOption, DateRangeOption } from './types'

export interface FilterOptions {
  project?: string
  account?: string
  dateRange?: DateRangeOption
  sortBy?: SortOption
}

export function applyFilters(items: ConversationMeta[], opts: FilterOptions): ConversationMeta[] {
  let result = [...items]

  if (opts.project) {
    result = result.filter(m => m.projectPath === opts.project || m.projectName.includes(opts.project!))
  }

  if (opts.account) {
    result = result.filter(m => m.account === opts.account)
  }

  if (opts.dateRange && opts.dateRange !== 'all') {
    const cutoff = getDateRangeCutoff(opts.dateRange)
    result = result.filter(m => new Date(m.timestamp) >= cutoff)
  }

  return applySorting(result, opts.sortBy ?? 'recent')
}

export function applyFiltersToResults(items: SearchResult[], opts: FilterOptions): SearchResult[] {
  let result = [...items]

  if (opts.project) {
    result = result.filter(m => m.projectPath === opts.project)
  }

  if (opts.account) {
    result = result.filter(m => m.account === opts.account)
  }

  if (opts.dateRange && opts.dateRange !== 'all') {
    const cutoff = getDateRangeCutoff(opts.dateRange)
    result = result.filter(m => new Date(m.timestamp) >= cutoff)
  }

  return result
}

export function applySorting(items: ConversationMeta[], sortBy: SortOption): ConversationMeta[] {
  return [...items].sort((a, b) => {
    switch (sortBy) {
      case 'recent':
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      case 'oldest':
        return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      case 'most-messages':
        return b.messageCount - a.messageCount
      case 'least-messages':
        return a.messageCount - b.messageCount
      case 'alphabetical':
        return a.projectName.localeCompare(b.projectName)
      default: {
        const _exhaustive: never = sortBy
        return 0
      }
    }
  })
}

function getDateRangeCutoff(range: DateRangeOption): Date {
  const now = new Date()
  switch (range) {
    case 'today': {
      const d = new Date(now)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case 'week': {
      const d = new Date(now)
      d.setDate(d.getDate() - 7)
      return d
    }
    case 'month': {
      const d = new Date(now)
      d.setMonth(d.getMonth() - 1)
      return d
    }
    default:
      return new Date(0)
  }
}
