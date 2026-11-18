// "What I'm about to decide for you": one short statement per decision, under the text box.
// Each statement shows the current value and its state (your words / engine guess / you chose).
// Clicking a statement opens the same card as hovering its word.

import { STATE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Chip } from '@/types'

interface Props {
  chips: Chip[]
  removed: string[]
  onOpen: (id: string) => void
}

export function DecisionList({ chips, removed, onOpen }: Props) {
  const decisions = chips.filter((c) => c.decision && !removed.includes(c.id))
  if (!decisions.length) return null
  return (
    <ul aria-label="What the engine is about to decide" className="flex flex-col gap-0.5 px-2">
      {decisions.map((c) => {
        const d = c.decision!
        const [before, after] = d.say.split('{}')
        const label = d.options.find((o) => o.value === d.value)?.label ?? d.value
        return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onOpen(c.id)}
              className="group flex cursor-pointer items-baseline gap-2 rounded-md px-1 text-left text-sm outline-none hover:bg-brand/10 focus-visible:bg-brand/10"
            >
              <span>
                {before}
                <span className={cn('font-medium underline decoration-dotted underline-offset-4', d.state === 'guess' ? 'decoration-brand' : 'decoration-muted-foreground/50')}>
                  {label}
                </span>
                {after}
              </span>
              <span className={cn('text-[11px]', d.state === 'guess' ? 'text-brand' : 'text-muted-foreground')}>{STATE_LABEL[d.state]}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
