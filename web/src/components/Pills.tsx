// The minimal hover card (Bruce Liu's Feedforward look): one short grey question, then the
// choices as rounded pills. The current choice is filled. Nothing else.

import { ICONS } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface PillOption {
  label: string
  value: string
  icon?: string
  /** Shown as a native tooltip (notes, hints), so the card itself stays clean. */
  hint?: string
}

interface Props {
  question: string
  options: PillOption[]
  value?: string | null
  onPick: (value: string) => void
}

export function Pills({ question, options, value, onPick }: Props) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-muted-foreground">{question}</p>
      <div role="radiogroup" aria-label={question} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value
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
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'border-foreground bg-foreground text-background' : 'border-border bg-background hover:bg-muted',
              )}
            >
              {Icon && <Icon className="size-3.5" aria-hidden />}
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
