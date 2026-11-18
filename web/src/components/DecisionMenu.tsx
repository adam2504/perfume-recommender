// Card of a decision (Feedforward, Design screen 8): "You wrote '<word>'", the question, the
// assumption with the current value in bold, then a control that fits the kind of word:
// - list  : options with hint and score bar (top score = the guess), e.g. "fresh", "woody"
// - range : ordered stops on a slider, e.g. "light" (Skin scent, Moderate, Projecting)
// - tiles : icon tiles, e.g. "evening" (Date, Party, Dinner)

import { Check, X } from 'lucide-react'
import { Slider as SliderPrimitive } from 'radix-ui'
import { ICONS } from '@/lib/icons'
import { STATE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Chip, Decision } from '@/types'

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
  const pick = (v: string) => onDecide(d.key, v)
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[11px] tracking-wide text-muted-foreground uppercase">You wrote “{chip.word}”</p>
          <span className="text-[11px] text-muted-foreground">{STATE_LABEL[d.state]}</span>
        </div>
        <p className="font-medium">{d.ask}</p>
        <p className="text-sm text-muted-foreground">
          {before}<strong className="text-foreground">{current?.label ?? d.value}</strong>{after}
        </p>
      </div>

      {d.ui === 'range' ? <RangeBody d={d} onPick={pick} /> : d.ui === 'tiles' ? <TilesBody d={d} onPick={pick} /> : <ListBody d={d} onPick={pick} />}

      {d.note && <p className="text-xs text-muted-foreground">{d.note}</p>}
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

type BodyProps = { d: Decision; onPick: (v: string) => void }

function ListBody({ d, onPick }: BodyProps) {
  const maxScore = Math.max(...d.options.map((o) => o.score ?? 0), 0.01)
  return (
    <div role="radiogroup" aria-label={d.ask} className="-mx-1 flex flex-col">
      {d.options.map((o) => {
        const on = o.value === d.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-brand/10 focus-visible:bg-brand/10',
              on && 'bg-brand/10',
            )}
          >
            <Check className={cn('size-3.5 shrink-0 text-brand', !on && 'invisible')} aria-hidden />
            {o.icon && ICONS[o.icon] && (() => {
              const Icon = ICONS[o.icon]
              return (
                <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-md', on ? 'bg-brand/15 text-brand' : 'bg-muted text-muted-foreground')}>
                  <Icon className="size-4" aria-hidden />
                </span>
              )
            })()}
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
  )
}

function RangeBody({ d, onPick }: BodyProps) {
  const index = Math.max(0, d.options.findIndex((o) => o.value === d.value))
  const last = d.options.length - 1
  return (
    <div className="flex flex-col gap-1.5">
      <SliderPrimitive.Root
        min={0}
        max={last}
        step={1}
        value={[index]}
        onValueChange={([i]) => i !== index && onPick(d.options[i].value)}
        aria-label={d.ask}
        className="relative flex h-5 w-full cursor-pointer touch-none items-center select-none"
      >
        <SliderPrimitive.Track className="relative h-1 grow rounded-full bg-muted">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-brand" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-valuetext={d.options[index]?.label}
          className="block size-4 cursor-pointer rounded-full border-2 border-brand bg-background shadow-sm outline-none hover:ring-4 hover:ring-brand/15 focus-visible:ring-4 focus-visible:ring-brand/30"
        />
      </SliderPrimitive.Root>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        {d.options.map((o, i) => (
          <button key={o.value} type="button" onClick={() => onPick(o.value)}
            className={cn('cursor-pointer hover:text-foreground', i === index && 'font-medium text-foreground')}>
            {o.tick ?? o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function TilesBody({ d, onPick }: BodyProps) {
  return (
    <div role="radiogroup" aria-label={d.ask} className="grid grid-cols-3 gap-2">
      {d.options.map((o) => {
        const on = o.value === d.value
        const Icon = o.icon ? ICONS[o.icon] : null
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.hint}
            onClick={() => onPick(o.value)}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-xs outline-none transition-colors hover:bg-brand/10 focus-visible:ring-2 focus-visible:ring-ring',
              on ? 'border-brand bg-brand/10 font-medium' : 'border-border',
            )}
          >
            {Icon && <Icon className={cn('size-4', on ? 'text-brand' : 'text-muted-foreground')} aria-hidden />}
            {o.tick ?? o.label}
          </button>
        )
      })}
    </div>
  )
}
