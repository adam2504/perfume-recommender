// "What I understood, and what is still open."
// Green chips = understood (removable, with the similarity score).
// Amber chips = still open (click to answer).

import { Check, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { BlankMenu } from '@/components/BlankMenu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { Blank, BlankOption, Chip } from '@/types'

interface Props {
  chips: Chip[]
  blanks: Blank[]
  removedCount: number
  onRemove: (id: string) => void
  onRestore: () => void
  openBlankId: string | null
  setOpenBlankId: (id: string | null) => void
  onPick: (blank: Blank, option: BlankOption | null) => void
}

const pop = {
  initial: { opacity: 0, scale: 0.9 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.9 },
  transition: { duration: 0.15 },
}

export function StatusChips(props: Props) {
  const { chips, blanks, openBlankId, setOpenBlankId, onPick } = props
  if (chips.length === 0 && blanks.length === 0) return null

  return (
    <section aria-label="What the engine understood" className="flex flex-col gap-2 px-1">
      <p className="text-xs text-muted-foreground">What I understood, and what is still open</p>
      <ul className="flex flex-wrap gap-1.5">
        <AnimatePresence initial={false}>
          {chips.map((c) => (
            <motion.li key={c.id} layout {...pop}>
              <Badge
                className={cn(
                  'h-7 gap-1.5 pr-1 pl-2.5 text-sm font-normal',
                  c.type === 'avoid' ? 'bg-destructive/10 text-destructive' : 'bg-success text-success-foreground',
                )}
              >
                {c.type === 'avoid' ? <X aria-hidden /> : <Check aria-hidden />}
                {c.label}
                {c.score != null && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      {/* The engine's real number, shown as text (not colour only). */}
                      <span tabIndex={0} className="tabular-nums opacity-70">
                        {c.score.toFixed(2)}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Cosine similarity with “{c.label}” (1 = same meaning)</TooltipContent>
                  </Tooltip>
                )}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="rounded-full"
                  aria-label={`Remove ${c.label}`}
                  onClick={() => props.onRemove(c.id)}
                >
                  <X />
                </Button>
              </Badge>
            </motion.li>
          ))}

          {blanks.map((b) => {
            const chip = (
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1 rounded-4xl border border-dashed border-warning-foreground/40 bg-warning px-2.5 text-sm text-warning-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={b.span ? () => setOpenBlankId(b.id) : undefined}
              >
                {b.label} <span aria-hidden>___</span>
              </button>
            )
            return (
              <motion.li key={b.id} layout {...pop}>
                {b.span ? (
                  // Vague word: its popover is anchored on the word inside the text box.
                  chip
                ) : (
                  // Missing field: the popover is anchored on this chip.
                  <Popover open={openBlankId === b.id} onOpenChange={(o) => setOpenBlankId(o ? b.id : null)}>
                    <PopoverTrigger asChild>{chip}</PopoverTrigger>
                    <PopoverContent align="start">
                      <BlankMenu blank={b} onPick={onPick} />
                    </PopoverContent>
                  </Popover>
                )}
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
      {props.removedCount > 0 && (
        <Button variant="link" size="sm" className="self-start px-0 text-muted-foreground" onClick={props.onRestore}>
          {props.removedCount} removed · restore
        </Button>
      )}
    </section>
  )
}
