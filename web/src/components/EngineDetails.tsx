// "Engine details": the same readings as the underlined words, as a plain list.
// Two jobs:
// - Accessibility: hover does not exist on keyboard or touch. Each row opens the word's popover.
// - Demo/grading: shows every reading with its similarity score without hovering one by one.

import { Button } from '@/components/ui/button'
import { TYPE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Blank, Chip } from '@/types'
import { isRemoved } from '@/lib/readings'

interface Props {
  chips: Chip[]
  removed: string[]
  blanks: Blank[]
  /** null = read-only list (results mode: the words are not on screen to anchor a popover). */
  onOpen: ((id: string) => void) | null
}

export function EngineDetails({ chips, removed, blanks, onOpen }: Props) {
  if (chips.length === 0 && blanks.length === 0) {
    return <p className="px-2 text-xs text-muted-foreground">Nothing read yet.</p>
  }
  return (
    <ul className="flex flex-col rounded-2xl border bg-card p-2 text-sm">
      {blanks.map((b) => (
        <li key={b.id} className="flex items-center gap-3 px-2 py-1">
          <span className="w-28 shrink-0 text-xs text-muted-foreground uppercase">Needs a detail</span>
          <span className="flex-1 text-warning-foreground">
            {b.label}
            {b.word && <span className="text-muted-foreground"> · from “{b.word}”</span>}
          </span>
          {onOpen && <Button variant="ghost" size="sm" onClick={() => onOpen(b.id)}>Answer</Button>}
        </li>
      ))}
      {chips.map((c) => {
        const off = isRemoved(c.id, removed)
        return (
          <li key={c.id} className="flex items-center gap-3 px-2 py-1">
            <span className="w-28 shrink-0 text-xs text-muted-foreground uppercase">{TYPE_LABEL[c.type]}</span>
            <span className={cn('flex-1', off && 'text-muted-foreground line-through')}>
              {c.label}
              {c.word && <span className="text-muted-foreground"> · from “{c.word}”</span>}
            </span>
            <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">
              {c.score != null ? `similarity ${c.score.toFixed(2)}` : 'rule'}
            </span>
            {c.span && onOpen && (
              <Button variant="ghost" size="sm" onClick={() => onOpen(c.id)}>
                {off ? 'Add back' : 'Show'}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
