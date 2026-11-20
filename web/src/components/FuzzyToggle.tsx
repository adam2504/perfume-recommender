// Fuzzy toggle, as in Peiling Jiang's demo (15-19 s):
// - At rest it is a normal yes / no switch (Must have / Not needed), narrow.
// - Hovering, focusing or pressing it STRETCHES it wider and reveals a middle stop.
// - The middle stop is the fuzzy answer, "Nice to have": the switch stays wide, with a gradient,
//   and a short bubble says "Not sure? Left it open.".
// Click a third of the stretched track to land there. Keyboard: arrows move, Space toggles yes/no.

import { useEffect, useState } from 'react'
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
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  // Bubble shown for a moment each time the middle ("left it open") is chosen.
  const [bubble, setBubble] = useState(false)
  useEffect(() => {
    if (!bubble) return
    const t = window.setTimeout(() => setBubble(false), 1600)
    return () => window.clearTimeout(t)
  }, [bubble])
  const set = (v: Importance) => {
    if (v === 'nice' && value !== 'nice') setBubble(true)
    onChange(v)
  }
  const wide = hover || focus || value === 'nice'

  return (
    <span className="relative inline-flex shrink-0 justify-end">
      {bubble && (
        <span role="status" className="pointer-events-none absolute -top-9 right-0 animate-in rounded-full border bg-popover px-3 py-1 text-xs whitespace-nowrap shadow-md fade-in-0 slide-in-from-bottom-1">
          Not sure? Left it open.
        </span>
      )}
      <button
        type="button"
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={i}
        aria-valuetext={IMPORTANCE_LABEL[value]}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onClick={(e) => {
          if (!e.detail) return // keyboard "click" (Space/Enter) is handled in onKeyDown
          const r = e.currentTarget.getBoundingClientRect()
          set(ORDER[Math.max(0, Math.min(2, Math.floor(((e.clientX - r.left) / r.width) * 3)))])
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); set(ORDER[Math.min(2, i + 1)]) }
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); set(ORDER[Math.max(0, i - 1)]) }
          else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); set(value === 'must' ? 'off' : 'must') }
        }}
        className={cn(
          'relative h-7 cursor-pointer rounded-full transition-[width,background-color,box-shadow] duration-200 ease-out outline-none',
          wide ? 'w-[76px]' : 'w-12',
          hover && !focus && 'ring-4 ring-brand/15',
          'focus-visible:ring-4 focus-visible:ring-brand/30',
          value === 'off' ? 'bg-muted' : value === 'must' ? 'bg-brand' : 'bg-gradient-to-r from-brand via-brand/60 to-muted',
        )}
      >
        {/* Middle stop marker, only while stretched. */}
        <span aria-hidden className={cn('absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full bg-background/70 transition-opacity', wide && value !== 'nice' ? 'opacity-100' : 'opacity-0')} />
        <span
          aria-hidden
          className="absolute top-[3px] size-[22px] rounded-full bg-background shadow transition-[left] duration-200 ease-out"
          style={{ left: value === 'off' ? 3 : value === 'nice' ? 'calc(50% - 11px)' : 'calc(100% - 25px)' }}
        />
      </button>
    </span>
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
