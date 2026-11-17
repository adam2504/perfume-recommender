// Hover card of an understood word (type 1). Read-only: it EXPLAINS how the word was read.
//   "SEASON · summer · rule"   or   "SCENT FAMILY · woody · similarity 0.82 [bar]"
// To change a reading, the user edits the text. The only action is "Remove from the search",
// for false positives the user cannot fix by typing (e.g. "her" in "like her old perfume").

import { Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { TYPE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Chip } from '@/types'

interface Props {
  chip: Chip
  removed: boolean
  onToggleRemoved: (chip: Chip) => void
}

export function ReadingMenu({ chip, removed, onToggleRemoved }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
        <span className="text-xs tracking-wide text-muted-foreground uppercase">{TYPE_LABEL[chip.type]}</span>
        <span aria-hidden className="text-muted-foreground">·</span>
        <span className={cn('font-medium', removed && 'text-muted-foreground line-through')}>{chip.label}</span>
        <span aria-hidden className="text-muted-foreground">·</span>
        {/* "similarity", never "confidence": a cosine score is a closeness, not a probability. */}
        <span className="text-xs text-muted-foreground tabular-nums">
          {chip.score != null ? `similarity ${chip.score.toFixed(2)}` : 'rule'}
        </span>
      </p>
      {chip.score != null && <Progress value={chip.score * 100} aria-label={`Similarity ${chip.score.toFixed(2)}`} />}
      <p className="text-xs text-muted-foreground">
        Read from “{chip.word}”{chip.score == null && ' by a keyword rule'}. Edit the text to change it.
      </p>
      <Button
        variant="link"
        size="xs"
        className={cn('h-auto self-start px-0', !removed && 'text-muted-foreground hover:text-destructive')}
        onClick={() => onToggleRemoved(chip)}
      >
        {removed ? <Undo2 data-icon="inline-start" /> : <X data-icon="inline-start" />}
        {removed ? 'Add back to the search' : 'Remove from the search'}
      </Button>
    </div>
  )
}
