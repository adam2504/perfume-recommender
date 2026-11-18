// Hover card of a decision (Feedforward, docs/feedforward-study.md): the question, the sentence
// stating what the engine will assume (current value in bold), and the options with how likely
// each one is. The top option is the engine's guess. Picking another one makes it "yours".

import { Check, X } from 'lucide-react'
import { STATE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Chip } from '@/types'

interface Props {
  chip: Chip
  removed: boolean
  onDecide: (key: string, value: string) => void
  onToggleRemoved: (chip: Chip) => void
}

export function DecisionMenu({ chip, removed, onDecide, onToggleRemoved }: Props) {
  const d = chip.decision!
  const [before, after] = d.say.split('{}')
  const current = d.options.find((o) => o.value === d.value)
  const maxScore = Math.max(...d.options.map((o) => o.score ?? 0), 0.01)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs tracking-wide text-muted-foreground uppercase">{d.ask}</p>
        <span className="text-[11px] text-muted-foreground">{STATE_LABEL[d.state]}</span>
      </div>
      <p className="text-sm">
        {before}<strong>{current?.label ?? d.value}</strong>{after}
      </p>
      <div role="radiogroup" aria-label={d.ask} className="-mx-1 flex flex-col">
        {d.options.map((o) => {
          const on = o.value === d.value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onDecide(d.key, o.value)}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-brand/10 focus-visible:bg-brand/10',
                on && 'bg-brand/10',
              )}
            >
              <Check className={cn('size-3.5 shrink-0 text-brand', !on && 'invisible')} aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn(on && 'font-medium')}>{o.label}</span>
                {o.hint && <span className="truncate text-xs text-muted-foreground">{o.hint}</span>}
              </span>
              {o.score != null && (
                // Likelihood of each option (cosine similarity or share): the top one is the guess.
                <span className="flex w-16 shrink-0 items-center gap-1.5" title={`score ${o.score.toFixed(2)}`}>
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-brand/60" style={{ width: `${(o.score / maxScore) * 100}%` }} />
                  </span>
                  <span className="w-7 text-right text-[10px] text-muted-foreground tabular-nums">{o.score.toFixed(2)}</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        className="flex cursor-pointer items-center gap-1 self-start text-xs text-muted-foreground hover:text-destructive"
        onClick={() => onToggleRemoved(chip)}
      >
        <X className="size-3" aria-hidden />
        {removed ? 'Add back to the search' : 'Remove from the search'}
      </button>
    </div>
  )
}
