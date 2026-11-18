// Fuzzy budget control (idea: Peiling Jiang's "fuzzy UI").
// A slider over the histogram of the dataset's real prices, and a Strict / Around switch:
// - Strict: bars after the limit go grey (they are filtered out).
// - Around: bars just after the limit fade out instead of stopping dead (tolerance zone, lib/fuzzy.ts).
// The value is written into the sentence ("under $150" / "around $150"), so the text box and this
// control always say the same thing.

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import hist from '@/data/price_histogram.json'
import { budgetMembership, TOLERANCE } from '@/lib/fuzzy'
import type { BudgetValue } from '@/lib/textFields'
import { cn } from '@/lib/utils'

const MIN = 20
const MAX = 400 // the last bar is "$400 and more"
const DEFAULT = Math.round(hist.median / 10) * 10

interface Props {
  title: string
  value: BudgetValue | null
  onCommit: (v: BudgetValue | null) => void
}

export function BudgetSlider({ title, value, onCommit }: Props) {
  // While dragging, show the draft. The sentence is only rewritten when the thumb is released.
  // The draft remembers which value it started from: if the sentence changes meanwhile (typing,
  // a commit), the draft is stale and ignored, so this control always follows the text.
  const valueKey = JSON.stringify(value)
  const [drag, setDrag] = useState<{ v: number; from: string } | null>(null)
  const draft = drag && drag.from === valueKey ? drag.v : null
  const max = draft ?? value?.max ?? null
  const soft = value?.soft ?? true // a rough answer is the default, as in the demo
  // Clamp to the slider range: while typing "around $120" the text briefly says "$12". An
  // out-of-range value makes the slider correct itself and report a change on every render
  // (an infinite update loop that ate keystrokes).
  const shown = Math.min(MAX, Math.max(MIN, max ?? DEFAULT))

  // How many priced perfumes fit (fully / in the tolerance zone), from the histogram.
  const fullCount = hist.bins.reduce((n, c, i) => n + ((i + 0.5) * hist.step <= shown ? c : 0), 0)
  const softCount = soft
    ? hist.bins.reduce((n, c, i) => {
        const mid = (i + 0.5) * hist.step
        return n + (mid > shown && budgetMembership(mid, shown, true) > 0 ? c : 0)
      }, 0)
    : 0

  return (
    <Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldLabel>{title}</FieldLabel>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          aria-label="How strict is your budget?"
          value={max == null ? '' : soft ? 'around' : 'strict'}
          onValueChange={(v) => v && onCommit({ max: shown, soft: v === 'around' })}
        >
          <ToggleGroupItem value="strict">Strict max</ToggleGroupItem>
          <ToggleGroupItem value="around">Around</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {/* Histogram of the real prices. Colour = membership to "within budget". */}
      <div aria-hidden className="flex h-16 items-end gap-0.5 px-1.5">
        {hist.bins.map((count, i) => {
          const mid = (i + 0.5) * hist.step
          const mu = max == null ? 1 : budgetMembership(mid, shown, soft)
          return (
            <div
              key={i}
              className={cn('flex-1 rounded-t-sm transition-colors', max == null ? 'bg-muted-foreground/25' : mu > 0 ? 'bg-brand' : 'bg-muted')}
              style={{
                height: `${Math.max(4, (count / Math.max(...hist.bins)) * 100)}%`,
                opacity: max != null && mu > 0 && mu < 1 ? 0.25 + 0.6 * mu : 1,
              }}
            />
          )
        })}
      </div>

      <Slider
        min={MIN}
        max={MAX}
        step={10}
        value={[shown]}
        aria-label={`${title}: ${max == null ? 'no limit' : `${soft ? 'around' : 'under'} $${shown}`}`}
        onValueChange={([v]) => v !== shown && setDrag({ v, from: valueKey })}
        onValueCommit={([v]) => {
          setDrag(null)
          onCommit({ max: v, soft })
        }}
        className={cn(max == null && 'opacity-50')}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={cn('tabular-nums', max == null && 'text-muted-foreground')}>
          {max == null ? 'No limit' : <>{soft ? 'around' : 'under'} <strong>${shown}{shown >= MAX ? '+' : ''}</strong> / 100 ml</>}
        </span>
        {max != null && (
          <Button variant="link" size="xs" className="h-auto px-0 text-muted-foreground" onClick={() => onCommit(null)}>
            No limit
          </Button>
        )}
      </div>

      <FieldDescription className="text-xs">
        {max == null
          ? `Drag to set a budget. ${hist.count} perfumes have a known price (median $${Math.round(hist.median)}).`
          : soft
            ? `${fullCount} priced perfumes fit, ${softCount} more up to $${Math.round(shown * (1 + TOLERANCE))} stay in, ranked a bit lower.`
            : `${fullCount} of ${hist.count} priced perfumes fit. Anything above $${shown} is left out.`}
      </FieldDescription>
    </Field>
  )
}
