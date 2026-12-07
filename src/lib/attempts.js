// How a quiz_attempts row is labelled and grouped. History and Dashboard both read from here.
import { mockVariant } from './exam'

// quiz_attempts.test_type -> tab. Values come from Quiz.jsx (chapter, cee_mock, CEE, weekly).
// Live tests are stored in live_test_attempts, not quiz_attempts, so 'live' matches nothing yet.
export const TYPE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'practice', label: 'Practice', types: ['chapter'] },
  { key: 'mock', label: 'Mock', types: ['cee_mock', 'CEE', 'weekly'] },
  { key: 'live', label: 'Live', types: ['live'] },
]
export const MOCK_TYPES = TYPE_TABS.find(t => t.key === 'mock').types

export function badgeOf(testType) {
  const tab = TYPE_TABS.find(t => t.types?.includes(testType))
  return tab ? { key: tab.key, label: tab.label } : { key: 'test', label: 'Test' }
}

export function titleOf(a) {
  if (a.test_type === 'cee_mock') {
    if (a.total === 200) return 'Full Mock — 200 Q'
    if (a.total === 100) return 'Half Mock — 100 Q'
    return `Mock — ${a.total} Q`
  }
  // For these two the label is just the paper number/name
  if (a.test_type === 'CEE') return a.test_label ? `Model Paper ${a.test_label}` : 'Model Paper'
  if (a.test_type === 'weekly') return a.test_label ? `Weekly Test ${a.test_label}` : 'Weekly Test'
  if (a.test_label) return a.test_label
  return [a.subject, a.chapter].filter(Boolean).join(' · ') || 'Test'
}

// Full-length papers: CEE model papers, weekly tests, and the Full cee_mock variant
// (legacy cee_mock rows without a label are classified by question count).
export const FULL_PAPER_TYPES = ['cee_mock', 'CEE', 'weekly']
export function isFullMock(a) {
  if (a.test_type === 'CEE' || a.test_type === 'weekly') return true
  if (a.test_type === 'cee_mock') return mockVariant(a.test_label, a.total).label === 'Full'
  return false
}

export function fmtTime(sec) {
  if (sec == null) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}
