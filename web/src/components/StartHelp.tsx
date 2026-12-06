// Help for a first visit (Design screens 9 and 10), for users who type and press Enter at once:
// - example sentences under the empty box: one click fills it, so the underlines, the questions
//   and the "+ detail" tokens show up at once, before any search
// - the English-only line, said before the user types rather than after a miss
// - the hint box on the underlined words (replaces the grey line), until "Got it" or a word opened

import { CornerDownLeft, Globe, Info } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { EXAMPLES } from '@/lib/firstVisit'

export function ExampleSentences({ onPick }: { onPick: (sentence: string) => void }) {
  return (
    <div className="flex flex-col items-start gap-2 px-1 pt-2">
      <p id="examples-label" className="text-sm text-muted-foreground">Not sure where to start? Try one:</p>
      <ul aria-labelledby="examples-label" className="flex flex-col items-start gap-2">
        {EXAMPLES.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="flex items-center gap-2.5 rounded-full border bg-card px-4 py-2 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function EnglishOnlyLine() {
  return (
    <p className="flex items-center gap-2 px-1 pt-3 text-sm text-muted-foreground">
      <Globe className="size-4 shrink-0" aria-hidden />
      English only for now. Describe your perfume in English.
    </p>
  )
}

/** Black hint box under the box while readings exist. It never delays Enter. */
export function ReadingsHint({ onDismiss, details }: { onDismiss: () => void; details?: ReactNode }) {
  return (
    <motion.div role="status" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
      className="flex w-fit items-center gap-3 rounded-xl bg-foreground py-2 pr-2 pl-3.5 text-sm text-background">
      <Info className="size-4 shrink-0" aria-hidden />
      <span>Underlined words can be adjusted. Hover or tap one.</span>
      {details}
      <Button size="xs" variant="secondary" className="rounded-lg" onClick={onDismiss}>Got it</Button>
    </motion.div>
  )
}
