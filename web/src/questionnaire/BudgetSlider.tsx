// Fuzzy price rule (idea: Peiling Jiang's "fuzzy UI", layout: Design screen 6).
// A slider over the histogram of the dataset's real prices, and three strictness levels:
// - Strict: bars after the limit go grey (filtered out).
// - Around / the loosest level: bars after the limit fade out (tolerance +25% / +50%, lib/fuzzy.ts).
// Used in two places: the hover card on the price words of the sentence (compact) and Refine.
// The value is written into the sentence, as "under $150", "around $150" or the loosest phrase.

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import hist from '@/data/price_histogram.json'
import { budgetMembership, LEVEL_TOLERANCE, type BudgetLevel } from '@/lib/fuzzy'
import type { BudgetValue } from '@/lib/textFields'
import { cn } from '@/lib/utils'

const MIN = 20
const MAX = 400 // the last bar is "$400 and more"
const DEFAULT = Math.round(hist.median / 10) * 10
const LEVELS: { value: BudgetLevel; label: string }[] = [
  { value: 'strict', label: 'Strict' },
  { value: 'around', label: 'Around' },
  { value: 'flexible', label: 'Flexible' },
]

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
  const level = value?.level ?? 'around' // a rough answer is the default, as in the demo
  const tolerance = LEVEL_TOLERANCE[level]
  // Clamp to the slider range: while typing "around $120" the text briefly says "$12", and an
  // out-of-range value made the slider correct itself on every render (update loop).
  const shown = Math.min(MAX, Math.max(MIN, max ?? DEFAULT))
  const top = Math.round(shown * (1 + tolerance))

  // How many priced perfumes fit fully / stay in the tolerance zone (from the histogram).
  const mid = (i: number) => (i + 0.5) * hist.step
  const fullCount = hist.bins.reduce((n, c, i) => n + (mid(i) <= shown ? c : 0), 0)
  const softCount = hist.bins.reduce((n, c, i) => n + (mid(i) > shown && budgetMembership(mid(i), shown, tolerance) > 0 ? c : 0), 0)

  return (
    <Field className={cn(compact && 'gap-2')}>
      {!compact && <FieldLabel>{title}</FieldLabel>}

      {/* Summary in words (Design): the rule, before the chart. */}
      <p className="text-sm">
        {max == null ? (
          <span className="text-muted-foreground">No price limit</span>
        ) : level === 'strict' ? (
          <>Up to <strong>${shown}</strong>, nothing above</>
        ) : (
          <>Ideally up to <strong>${shown}</strong>, flexible to around <strong>${top}</strong></>
        )}
        <span className="text-muted-foreground"> / 100 ml</span>
      </p>

      {/* Histogram of the real prices. Colour = membership to "within budget". */}
      <div aria-hidden className={cn('flex items-end gap-0.5 px-1.5', compact ? 'h-12' : 'h-16')}>
        {hist.bins.map((count, i) => {
          const mu = max == null ? 1 : budgetMembership(mid(i), shown, tolerance)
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
        aria-label={title}
        aria-valuetext={max == null ? 'No limit' : `Ideal budget ${shown} dollars, ${level}`}
        onValueChange={([v]) => v !== shown && setDrag({ v, from: valueKey })}
        onValueCommit={([v]) => {
          setDrag(null)
          onCommit({ max: v, level })
        }}
        className={cn(max == null && 'opacity-50')}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          aria-label="How strict is your budget?"
          value={max == null ? '' : level}
          onValueChange={(v) => v && onCommit({ max: shown, level: v as BudgetLevel })}
        >
          {LEVELS.map((l) => <ToggleGroupItem key={l.value} value={l.value}>{l.label}</ToggleGroupItem>)}
        </ToggleGroup>
        {max != null && (
          <Button variant="link" size="xs" className="h-auto px-0 text-muted-foreground" onClick={() => onCommit(null)}>
            No limit
          </Button>
        )}
      </div>

      {/* Legend (Design): explains the rule without the word "fuzzy". */}
      <FieldDescription className="text-xs">
        {max == null
          ? `Drag to set a budget. ${hist.count} perfumes have a known price (median $${Math.round(hist.median)}).`
          : level === 'strict'
            ? `${fullCount} of ${hist.count} priced perfumes fit. Anything above $${shown} is left out.`
            : `${fullCount} priced perfumes fit. ${softCount} more up to $${top} are still considered, ranked a little lower.`}
      </FieldDescription>
    </Field>
  )
}
