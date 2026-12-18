import type { Classification } from '../analysis/types'

/** Display info for each label. `color` matches the theme tokens in index.css. */
export const CLASSIFICATION_INFO: Record<Classification, { label: string; symbol: string; color: string }> = {
  brilliant: { label: 'Brilliant', symbol: '!!', color: 'var(--color-brilliant)' },
  tricky: { label: 'Tricky', symbol: '⚡', color: 'var(--color-tricky)' },
  best: { label: 'Best', symbol: '★', color: 'var(--color-best)' },
  excellent: { label: 'Excellent', symbol: '👍', color: 'var(--color-excellent)' },
  good: { label: 'Good', symbol: '✓', color: 'var(--color-good)' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: 'var(--color-inaccuracy)' },
  mistake: { label: 'Mistake', symbol: '?', color: 'var(--color-mistake)' },
  blunder: { label: 'Blunder', symbol: '??', color: 'var(--color-blunder)' },
}
