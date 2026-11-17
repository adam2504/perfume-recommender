// Popover body for a word the engine understood: how it was read, the similarity score,
// options to change the reading, and "Remove this from the search" / "Add back".

import { Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PopoverHeader, PopoverTitle } from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { TYPE_LABEL } from '@/lib/labels'
import type { BlankOption, Chip } from '@/types'

interface Props {
  chip: Chip
  removed: boolean
  onChange: (chip: Chip, option: BlankOption) => void
  onToggleRemoved: (chip: Chip) => void
}

export function ReadingMenu({ chip, removed, onChange, onToggleRemoved }: Props) {
  return (
    <>
      <PopoverHeader>
        <span className="text-xs tracking-wide text-muted-foreground uppercase">{TYPE_LABEL[chip.type]}</span>
        <PopoverTitle className="text-base capitalize">{chip.label}</PopoverTitle>
      </PopoverHeader>

      <p className="text-xs text-muted-foreground">
        Read from “{chip.word}”.
        {chip.score != null && <> Similarity with the text: <span className="tabular-nums text-foreground">{chip.score.toFixed(2)}</span></>}
        {chip.score == null && ' Found by a rule (keyword or pattern).'}
      </p>
      {chip.score != null && <Progress value={chip.score * 100} aria-label={`Similarity ${chip.score.toFixed(2)}`} />}

      {removed ? (
        <>
          <p className="text-sm">Not used in the search.</p>
          <Button variant="outline" size="sm" className="self-start" onClick={() => onToggleRemoved(chip)}>
            <Undo2 data-icon="inline-start" />
            Add back to the search
          </Button>
        </>
      ) : (
        <>
          {chip.options.length > 0 && (
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              className="flex-wrap"
              aria-label={`Change ${TYPE_LABEL[chip.type].toLowerCase()}`}
              value={String(chip.value)}
              onValueChange={(v) => {
                const opt = chip.options.find((o) => String(o.value) === v)
                if (opt) onChange(chip, opt)
              }}
            >
              {chip.options.map((o) => (
                <ToggleGroupItem key={String(o.value)} value={String(o.value)}>{o.label}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          <Button variant="link" size="sm" className="self-start px-0 text-destructive" onClick={() => onToggleRemoved(chip)}>
            <Trash2 data-icon="inline-start" />
            Remove this from the search
          </Button>
        </>
      )}
    </>
  )
}
