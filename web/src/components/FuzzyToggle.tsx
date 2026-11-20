// 3-position toggle from Peiling Jiang's fuzzy UI demo (18 s): Not needed · Nice to have · Must have.
// The middle position is the fuzzy answer ("Not sure? Leave it open."). Click a third of the
// track to jump there, or use the arrow keys.

import { IMPORTANCE_LABEL, type Importance } from '@/lib/importance'
import { cn } from '@/lib/utils'

const ORDER: Importance[] = ['off', 'nice', 'must']

interface ToggleProps {
  value: Importance
  onChange: (v: Importance) => void
  label: string
}

export function FuzzyToggle({ value, onChange, label }: ToggleProps) {
  const i = ORDER.indexOf(value)
  return (
    <button
      type="button"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={2}
      aria-valuenow={i}
      aria-valuetext={IMPORTANCE_LABEL[value]}
      title={value === 'nice' ? 'Not sure? Leave it open.' : undefined}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        onChange(ORDER[Math.min(2, Math.floor(((e.clientX - r.left) / r.width) * 3))])
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(ORDER[Math.min(2, i + 1)]) }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(ORDER[Math.max(0, i - 1)]) }
      }}
      className={cn(
        'relative h-7 w-14 shrink-0 cursor-pointer rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        value === 'off' ? 'bg-muted' : value === 'must' ? 'bg-brand' : 'bg-gradient-to-r from-brand to-muted',
      )}
    >
      <span
        aria-hidden
        className="absolute top-1 size-5 rounded-full bg-background shadow transition-[left] duration-200 ease-out"
        style={{ left: value === 'off' ? 4 : value === 'nice' ? 'calc(50% - 10px)' : 'calc(100% - 24px)' }}
      />
    </button>
  )
}

interface RowProps {
  name: string
  hint?: string
  value: Importance
  onChange: (v: Importance) => void
}

/** One line as in the demo: name, state under it (accent when "nice to have"), toggle on the right. */
export function ImportanceRow({ name, hint, value, onChange }: RowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col">
        <span className="truncate capitalize">{name}</span>
        <span className={cn('text-xs', value === 'nice' ? 'text-brand' : 'text-muted-foreground')} title={hint}>
          {IMPORTANCE_LABEL[value]}
        </span>
      </div>
      <FuzzyToggle value={value} onChange={onChange} label={`How much do you want ${name}?`} />
    </div>
  )
}
