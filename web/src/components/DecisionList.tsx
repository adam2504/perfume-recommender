// Feedforward lines ABOVE the text box (Design screen 8): what the engine is about to decide,
// one short line per decision with an icon, the value (dotted underline) and a state tag.
// They replace the single "Searching for..." line. Clicking a line opens the word's card.

import { Gauge, Moon, Sparkles, Tag, type LucideIcon } from 'lucide-react'
import { STATE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Chip } from '@/types'

const ICON: Partial<Record<Chip['type'], LucideIcon>> = { accord: Sparkles, occasion: Moon, intensity: Gauge, budget: Tag }

interface Props {
  chips: Chip[]
  removed: string[]
  onOpen: (id: string) => void
}

type Line = { id: string; icon: LucideIcon; before: string; value: string; after: string; state: 'said' | 'guess' | 'yours' }

export function DecisionList({ chips, removed, onOpen }: Props) {
  const lines: Line[] = []
  for (const c of chips) {
    if (removed.includes(c.id)) continue
    if (c.decision) {
      const d = c.decision
      const [before, after] = d.say.split('{}')
      lines.push({ id: c.id, icon: ICON[c.type] ?? Sparkles, before, after, state: d.state,
        value: d.options.find((o) => o.value === d.value)?.label ?? d.value })
    } else if (c.type === 'budget') {
      // The price rule, as in the mockup: "Ideally up to $150 · from your words".
      const strict = !c.tolerance
      lines.push({ id: c.id, icon: Tag, state: 'said', after: '',
        before: c.value === 'none' ? 'No price ' : strict ? 'Up to ' : 'Ideally up to ',
        value: c.value === 'none' ? 'limit' : `$${c.value}` })
    }
  }
  if (!lines.length) return null
  return (
    <ul aria-label="What the engine is about to decide" className="flex flex-col gap-0.5 px-2">
      {lines.map((l) => (
        <li key={l.id}>
          <button
            type="button"
            onClick={() => onOpen(l.id)}
            className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-left text-sm text-muted-foreground outline-none hover:bg-brand/10 focus-visible:bg-brand/10"
          >
            <l.icon className="size-3.5 shrink-0" aria-hidden />
            <span>
              {l.before}
              <span className={cn('font-medium text-foreground underline decoration-dotted underline-offset-4',
                l.state === 'guess' ? 'decoration-warning-foreground' : l.state === 'yours' ? 'decoration-solid decoration-brand' : 'decoration-muted-foreground/50')}>
                {l.value}
              </span>
              {l.after}
            </span>
            <span className={cn('rounded-full px-1.5 py-px text-[10px] leading-4',
              l.state === 'guess' ? 'bg-warning text-warning-foreground' : l.state === 'yours' ? 'bg-brand-muted text-foreground' : 'bg-muted text-muted-foreground')}>
              {l.state === 'said' ? 'from your words' : STATE_LABEL[l.state]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
