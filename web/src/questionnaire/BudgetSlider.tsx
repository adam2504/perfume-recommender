// Fuzzy price rule (idea: Peiling Jiang's "fuzzy UI", look: Design screens 6 and 7).
// Histogram of the dataset's real prices (click a bar = set the limit there), a slider with the
// ideal handle, a price axis, and a segmented switch:
// - Strict: bars after the limit go pale (filtered out).
// - Around / the loosest level: bars after the limit fade (tolerance +25% / +50%, lib/fuzzy.ts).
// Used in the hover card on the price words of the sentence (compact) and in Refine.
// The value is written into the sentence ("under $150", "around $150", ...).

import { Slider as SliderPrimitive, ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { useState } from 'react'
import { Field, FieldLabel } from '@/components/ui/field'
import hist from '@/data/price_histogram.json'
import { budgetMembership, LEVEL_TOLERANCE, type BudgetLevel } from '@/lib/fuzzy'
import type { BudgetValue } from '@/lib/textFields'
import { cn } from '@/lib/utils'

const STEP = hist.step // $20 per bar
const SCALE = hist.bins.length * STEP // $0 .. $420, the last bar is "$400 and more"
// Empty leading bins (no perfume under $20) are not drawn: the chart, slider and axis start at
// the first price band that has perfumes.
const FIRST = hist.bins.findIndex((c) => c > 0)
const START = FIRST * STEP
const MIN = START
const LEVELS: { value: BudgetLevel; label: string }[] = [
  { value: 'strict', label: 'Strict max' },
  { value: 'around', label: 'Around' },
  { value: 'flexible', label: 'Flexible' },
]
const pos = (v: number) => `${((Math.min(Math.max(v, START), SCALE) - START) / (SCALE - START)) * 100}%`
const money = (v: number) => (v >= SCALE - STEP ? `$${SCALE - STEP}+` : `$${v}`)

interface Props {
  title: string
  value: BudgetValue | null
  onCommit: (v: BudgetValue | null) => void
  /** Hover card in the sentence: no field label, tighter. */
  compact?: boolean
}

export function BudgetSlider({ title, value, onCommit, compact }: Props) {
  // While dragging, show the draft. The sentence is only rewritten when the thumb is released.
  // The draft remembers which value it started from: if the sentence changes meanwhile (typing,
  // a commit), the draft is stale and ignored, so this control always follows the text.
  const valueKey = JSON.stringify(value)
  const [drag, setDrag] = useState<{ v: number; from: string } | null>(null)
  const draft = drag && drag.from === valueKey ? drag.v : null
  const max = draft ?? value?.max ?? null
  // A rough answer is the default, as in the demo (also when coming back from "no limit").
  const level = value?.max != null ? value.level : 'around'
  const tolerance = LEVEL_TOLERANCE[level]
  // Clamp to the slider range: while typing "around $120" the text briefly says "$12", and an
  // out-of-range value made the slider correct itself on every render (update loop).
  // No limit = everything fits: handle at the far right, all bars full.
  const shown = Math.min(SCALE, Math.max(MIN, max ?? SCALE))
  const top = Math.round(shown * (1 + tolerance))
  // The last bar / the end of the slider is "$400 and more": it means no limit.
  const set = (v: number, l: BudgetLevel = level) => onCommit({ max: v >= SCALE ? null : Math.max(MIN, v), level: l })

  // How many priced perfumes fit fully / stay in the tolerance zone (from the histogram).
  const mid = (i: number) => (i + 0.5) * STEP
  const fullCount = hist.bins.reduce((n, c, i) => n + (mid(i) <= shown ? c : 0), 0)
  const softCount = hist.bins.reduce((n, c, i) => n + (mid(i) > shown && budgetMembership(mid(i), shown, tolerance) > 0 ? c : 0), 0)
  const peak = Math.max(...hist.bins.slice(0, -1)) // tallest regular bin (the $400+ one is capped to it)
  const [hover, setHover] = useState<number | null>(null)

  return (
    <Field className={cn('gap-3', compact && 'gap-2.5')}>
      {!compact && <FieldLabel>{title}</FieldLabel>}

      {/* Summary in words: the rule, before the chart. */}
      <p className="text-sm">
        {max == null ? (
          <span className="text-muted-foreground">No price limit. Click a bar or drag to set one.</span>
        ) : level === 'strict' ? (
          <>Up to <strong>{money(shown)}</strong>, nothing above <span className="text-muted-foreground">/ 100 ml</span></>
        ) : (
          <>Ideally up to <strong>{money(shown)}</strong>, flexible to ~<strong>{money(top)}</strong> <span className="text-muted-foreground">/ 100 ml</span></>
        )}
      </p>

      {/* Histogram: one bar per $20 of real prices. Click a bar to put the limit at its top. */}
      {/* Bar chart (Design spec, 18/11). Hit columns are gapless (steady pointer, full hit area);
          the visible bar is inset 1.5 px each side, so bars still look separate.
          Hovering (or focusing) a column previews the new limit and shows a tooltip. */}
      <div className="relative pt-6" onMouseLeave={() => setHover(null)}>
        {hover != null && (
          <span
            role="status"
            className={cn(
              'pointer-events-none absolute top-0 z-10 rounded-md bg-foreground px-1.5 py-0.5 text-[11px] whitespace-nowrap text-background tabular-nums',
              hover - FIRST < 3 ? '' : hover > hist.bins.length - 4 ? '-translate-x-full' : '-translate-x-1/2',
            )}
            style={{ left: hover - FIRST < 3 ? pos(hover * STEP) : hover > hist.bins.length - 4 ? pos((hover + 1) * STEP) : pos((hover + 0.5) * STEP) }}
          >
            {hover === hist.bins.length - 1 ? `No limit · all ${hist.count} perfumes` : `Limit ${money((hover + 1) * STEP)} · ${hist.bins.slice(0, hover + 1).reduce((a, b) => a + b, 0)} perfumes`}
          </span>
        )}
        <div className="flex h-[88px] cursor-pointer items-end border-b border-[#EFEAE3]">
          {hist.bins.map((count, i) => {
            if (i < FIRST) return null // empty leading bins are not drawn
            const target = Math.min(SCALE, (i + 1) * STEP)
            // Preview: while hovering, show the chart as if the limit were this column.
            const limit = hover != null ? Math.min(SCALE, (hover + 1) * STEP) : max == null ? null : shown
            const mu = limit == null || limit >= SCALE ? 1 : budgetMembership(mid(i), limit, tolerance)
            // The $400+ bin sums every expensive perfume: cap it at the tallest regular bin.
            const h = count === 0 ? 1 : Math.max(4, (Math.min(count, peak) / peak) * 80)
            return (
              <button
                key={i}
                type="button"
                aria-label={`${i === hist.bins.length - 1 ? 'Remove the price limit' : `Set the price limit to ${money(target)}`} (${count} perfumes between $${i * STEP} and $${(i + 1) * STEP})`}
                onClick={() => set(target)}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="relative flex h-full flex-1 cursor-pointer items-end rounded-md px-[1.5px] outline-none hover:bg-brand/10 focus-visible:bg-brand/10"
              >
                <span
                  className={cn(
                    'block w-full rounded-t-[3px] transition-[background-color,opacity] duration-150',
                    hover === i ? 'bg-brand' : mu >= 1 ? 'bg-brand' : mu > 0 ? 'bg-brand/45' : 'bg-[#E4DED6]',
                  )}
                  style={{ height: h, opacity: hover != null && hover !== i && mu > 0 ? 0.6 : undefined }}
                />
              </button>
            )
          })}
        </div>
      </div>

      {/* Slider: thin track, filled up to the ideal limit, faded up to the tolerance limit. */}
      <SliderPrimitive.Root
        min={START}
        max={SCALE}
        step={10}
        value={[shown]}
        onValueChange={([v]) => v !== shown && setDrag({ v, from: valueKey })}
        onValueCommit={([v]) => {
          setDrag(null)
          set(v)
        }}
        aria-label={title}
        className="relative flex h-5 w-full cursor-pointer touch-none items-center select-none"
      >
        <SliderPrimitive.Track className="relative h-1 grow rounded-full bg-muted">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-brand" />
          {max != null && tolerance > 0 && (
            <span aria-hidden className="absolute h-full bg-brand/30" style={{ left: pos(shown), width: `calc(${pos(top)} - ${pos(shown)})` }} />
          )}
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-valuetext={max == null ? 'No limit' : `Ideal budget ${shown} dollars, ${level}`}
          className="block size-4 cursor-pointer rounded-full border-2 border-brand bg-background shadow-sm transition-shadow outline-none hover:ring-4 hover:ring-brand/15 focus-visible:ring-4 focus-visible:ring-brand/30"
        />
      </SliderPrimitive.Root>

      {/* Price axis. */}
      <div aria-hidden className="relative -mt-1.5 h-4 text-[10px] text-muted-foreground tabular-nums">
        {[START, 100, 200, 300, SCALE - STEP].map((v, i, a) => (
          <span key={v} className={cn('absolute', i === 0 ? '' : i === a.length - 1 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: pos(v === SCALE - STEP ? SCALE : v) }}>
            {money(v)}
          </span>
        ))}
      </div>

      {/* Strictness: segmented control (Design). */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroupPrimitive.Root
          type="single"
          aria-label="How strict is your budget?"
          value={max == null ? '' : level}
          onValueChange={(v) => v && set(shown, v as BudgetLevel)}
          className="inline-flex rounded-full bg-muted p-0.5"
        >
          {LEVELS.map((l) => (
            <ToggleGroupPrimitive.Item
              key={l.value}
              value={l.value}
              className="h-7 cursor-pointer rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm"
            >
              {l.label}
            </ToggleGroupPrimitive.Item>
          ))}
        </ToggleGroupPrimitive.Root>
        <span className="text-xs text-muted-foreground tabular-nums">
          {max == null ? `All ${hist.count} priced perfumes fit` : level === 'strict' ? `${fullCount} fit` : `${fullCount} fit · ${softCount} more stay in`}
        </span>
      </div>

      {/* Legend (Design): explains the colours without the word "fuzzy". */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2 rounded-[2px] bg-brand" />Fits</span>
        {max != null && level !== 'strict' && <span className="flex items-center gap-1"><span className="size-2 rounded-[2px] bg-brand/45" />Ranked a little lower</span>}
        {max != null && <span className="flex items-center gap-1"><span className="size-2 rounded-[2px] bg-[#E4DED6]" />Left out</span>}
        {max != null && (
          <button type="button" className="ml-auto cursor-pointer underline-offset-2 hover:underline" onClick={() => onCommit({ max: null, level })}>
            Remove the limit
          </button>
        )}
      </div>
    </Field>
  )
}
