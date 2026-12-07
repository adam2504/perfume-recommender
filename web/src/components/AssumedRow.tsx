// "What I assumed" (Design screen 11, option A): one row right under "Your top 3", above the cards.
// It answers the question a user who typed and pressed Enter never got to ask: what did the engine
// take from my sentence? Each token opens the same card as the word in the text box, and a choice
// re-ranks the top 3 in place. Words the user typed carry no tag, only what the engine decided does
// (including a season guessed from the whole sentence, which has no word),
// so the row stays short. Dashed "+ occasion" tokens add a missing detail.

import { Plus } from 'lucide-react'
import { useState } from 'react'
import { ReadingCard, type ReadingActions } from '@/components/ReadingCard'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { STATE_LABEL } from '@/lib/labels'
import { baseId, budgetValue, isRemoved, onItsWord, rowLabel, wordReadings } from '@/lib/readings'
import { cn } from '@/lib/utils'
import type { Blank, Chip } from '@/types'

interface Props extends ReadingActions {
  text: string
  chips: Chip[]
  /** Vague words and missing details still open. */
  blanks: Blank[]
  removed: string[]
  disabled?: boolean
}

type Token =
  | { kind: 'chip'; id: string; chip: Chip; at: number }
  | { kind: 'blank'; id: string; blank: Blank; at: number }

export function AssumedRow({ text, chips, blanks, removed, disabled, ...actions }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)

  // Readings in sentence order, each once (the engine can return one reading for two words,
  // "evening" and "date" both mean the evening occasion). Vague words sit where they are typed,
  // missing details go last.
  const seen = new Set<string>()
  const tokens: Token[] = []
  for (const c of wordReadings(text, chips)) {
    // Repeats have their own id ("season:spring:2", contract v4.6) but say the same thing: shown once.
    if (seen.has(baseId(c.id))) continue
    seen.add(baseId(c.id))
    tokens.push({ kind: 'chip', id: c.id, chip: c, at: c.span![0] })
  }
  // Readings with no word in the text: the season the engine guessed from the whole sentence
  // ("when it's hot during july" -> summer). They go after the words, before the missing details.
  for (const c of chips) {
    if (c.span || c.type === 'budget' || seen.has(baseId(c.id))) continue
    seen.add(baseId(c.id))
    tokens.push({ kind: 'chip', id: c.id, chip: c, at: text.length })
  }
  for (const b of blanks) {
    if (seen.has(b.id)) continue
    seen.add(b.id)
    const placed = b.span ? onItsWord(text, b) : null
    tokens.push({ kind: 'blank', id: b.id, blank: placed ?? b, at: placed ? placed.span![0] : Infinity })
  }
  tokens.sort((a, b) => a.at - b.at)
  if (!tokens.length) return null

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted/60 px-4 py-2.5">
      <span id="assumed-label" className="mr-1 text-sm text-muted-foreground">What I assumed</span>
      <ul aria-labelledby="assumed-label" className="contents">
        {tokens.map((t) => (
          <li key={t.id}>
            <Popover open={openId === t.id} onOpenChange={(o) => setOpenId(o ? t.id : null)}>
              <PopoverTrigger asChild disabled={disabled}>
                {t.kind === 'chip' ? <ChipToken chip={t.chip} removed={isRemoved(t.id, removed)} /> : <BlankToken blank={t.blank} />}
              </PopoverTrigger>
              <PopoverContent align="start" sideOffset={8}
                className={cn(t.kind === 'chip' && t.chip.type === 'budget' ? 'w-80' : 'w-auto max-w-sm rounded-2xl p-3.5')}>
                <ReadingCard
                  chip={t.kind === 'chip' ? t.chip : undefined}
                  blank={t.kind === 'blank' ? t.blank : undefined}
                  removed={removed}
                  budget={budgetValue(text)}
                  onDone={() => setOpenId(null)}
                  {...actions}
                />
                <p className="mt-3 max-w-72 text-xs text-muted-foreground">Pick one and the top 3 re-ranks right here.</p>
              </PopoverContent>
            </Popover>
          </li>
        ))}
      </ul>
    </div>
  )
}

const TOKEN = 'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60'

function ChipToken({ chip, removed, ...rest }: { chip: Chip; removed: boolean }) {
  const { text, tag } = rowLabel(chip)
  return (
    <button type="button" {...rest}
      className={cn(TOKEN, 'bg-card hover:bg-muted',
        tag === 'guess' && !removed && 'border-brand/50 bg-brand/5',
        chip.type === 'avoid' && 'text-foreground',
        removed && 'text-muted-foreground line-through')}>
      {text}
      {tag && !removed && (
        <span className={cn('rounded-full px-1.5 py-px text-[11px] leading-4 no-underline',
          tag === 'guess' ? 'bg-warning text-warning-foreground' : 'bg-brand-muted text-foreground')}>
          {STATE_LABEL[tag]}
        </span>
      )}
    </button>
  )
}

function BlankToken({ blank, ...rest }: { blank: Blank }) {
  // A vague word ("fresh?") asks which kind, a missing detail ("+ occasion") asks for it.
  if (blank.key === 'clarify' && blank.word) {
    return (
      <button type="button" {...rest} className={cn(TOKEN, 'border-warning-foreground/30 bg-warning text-warning-foreground hover:bg-warning/80')}>
        {blank.word}?
      </button>
    )
  }
  return (
    <button type="button" {...rest}
      className={cn(TOKEN, 'border-dashed border-muted-foreground/50 bg-transparent text-muted-foreground hover:border-foreground/60 hover:text-foreground')}>
      <Plus className="size-3.5" aria-hidden />
      {blank.label.toLowerCase()}
    </button>
  )
}
