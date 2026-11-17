// Body of the "What kind of fresh?" popover: the options of one blank.
// Used for vague words (anchored on the word) and for missing fields (anchored on the chip).

import { Button } from '@/components/ui/button'
import { PopoverDescription, PopoverHeader, PopoverTitle } from '@/components/ui/popover'
import type { Blank, BlankOption } from '@/types'

interface Props {
  blank: Blank
  onPick: (blank: Blank, option: BlankOption | null) => void
}

export function BlankMenu({ blank, onPick }: Props) {
  return (
    <>
      <PopoverHeader>
        <PopoverTitle>{blank.question}</PopoverTitle>
        {blank.word && (
          <PopoverDescription>“{blank.word}” can mean several things. Pick the closest.</PopoverDescription>
        )}
      </PopoverHeader>
      <div className="flex flex-col">
        {blank.options.map((opt) => (
          <Button
            key={String(opt.value)}
            variant="ghost"
            className="h-auto flex-col items-start gap-0 py-1.5 text-left"
            onClick={() => onPick(blank, opt)}
          >
            <span>{opt.label}</span>
            {opt.hint && <span className="text-xs font-normal text-muted-foreground">{opt.hint}</span>}
          </Button>
        ))}
      </div>
      {/* Skip: never block the user. The engine decides with what it has. */}
      <Button variant="link" size="sm" className="self-start text-muted-foreground" onClick={() => onPick(blank, null)}>
        Skip, let the engine decide
      </Button>
    </>
  )
}
