import type { CSSProperties } from 'react'
import type { SortOption, DateRangeOption } from '../../core/types'

interface Props {
  sortBy: SortOption
  dateRange: DateRangeOption
  onSortChange: (v: SortOption) => void
  onDateRangeChange: (v: DateRangeOption) => void
  lockFilters: boolean
  onLockChange: (v: boolean) => void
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

const lockLabel: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  fontSize: 12,
  color: 'var(--vscode-descriptionForeground)',
  cursor: 'pointer',
  userSelect: 'none',
  marginLeft: 'auto',
}

export function FilterBar({ sortBy, dateRange, onSortChange, onDateRangeChange, lockFilters, onLockChange }: Props) {
  return (
    <div style={{ display: 'flex', gap: 8, padding: '5px 12px', borderBottom: '1px solid var(--vscode-widget-border)', flexWrap: 'wrap', flexShrink: 0, alignItems: 'center' }}>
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
      <label style={lockLabel} title="Keep these filters when switching folders">
        <input
          type="checkbox"
          checked={lockFilters}
          onChange={e => onLockChange(e.target.checked)}
          style={{ cursor: 'pointer' }}
        />
        Lock
      </label>
    </div>
  )
}
