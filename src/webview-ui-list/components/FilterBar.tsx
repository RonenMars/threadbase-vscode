import type { CSSProperties } from 'react'
import type { SortOption, DateRangeOption } from '../types'

interface Props {
  sortBy: SortOption
  dateRange: DateRangeOption
  onSortChange: (v: SortOption) => void
  onDateRangeChange: (v: DateRangeOption) => void
}

const sel: CSSProperties = {
  backgroundColor: 'var(--vscode-dropdown-background)',
  color: 'var(--vscode-dropdown-foreground)',
  border: '1px solid var(--vscode-dropdown-border)',
  borderRadius: 2,
  padding: '2px 6px',
  fontSize: 12,
  cursor: 'pointer',
}

export function FilterBar({ sortBy, dateRange, onSortChange, onDateRangeChange }: Props) {
  return (
    <div style={{ display: 'flex', gap: 8, padding: '5px 12px', borderBottom: '1px solid var(--vscode-widget-border)', flexWrap: 'wrap', flexShrink: 0 }}>
      <select style={sel} value={sortBy} onChange={e => onSortChange(e.target.value as SortOption)}>
        <option value="recent">Recent</option>
        <option value="oldest">Oldest</option>
        <option value="most-messages">Most messages</option>
        <option value="least-messages">Fewest messages</option>
        <option value="alphabetical">Alphabetical</option>
      </select>
      <select style={sel} value={dateRange} onChange={e => onDateRangeChange(e.target.value as DateRangeOption)}>
        <option value="all">All time</option>
        <option value="today">Today</option>
        <option value="week">This week</option>
        <option value="month">This month</option>
      </select>
    </div>
  )
}
