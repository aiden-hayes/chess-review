import type { Classification } from '../analysis/types'
import { CLASSIFICATION_INFO } from './classificationInfo'

export function ClassificationBadge({ value, size = 'sm' }: { value: Classification; size?: 'sm' | 'md' }) {
  const info = CLASSIFICATION_INFO[value]
  const dims = size === 'sm' ? 'size-4 text-[9px]' : 'size-6 text-xs'
  return (
    <span
      title={info.label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${dims}`}
      style={{ backgroundColor: info.color }}
    >
      {value === 'excellent' ? '!' : info.symbol}
    </span>
  )
}
