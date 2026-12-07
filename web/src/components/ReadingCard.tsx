// What a reading's card shows, wherever it opens: on a word of the text box, or on a token of the
// "What I assumed" row (Design screen 11: "same cards, same words").
//   price words      : the price rule, editable (slider and its three levels)
//   accord or note   : must have / nice to have / not needed
//   decision         : the question and its choices, the engine's guess selected
//   other reading    : how it was read, and remove / add back
//   missing detail   : the question and its choices ("+ occasion")

import { BlankMenu } from '@/components/BlankMenu'
import { DecisionMenu } from '@/components/DecisionMenu'
import { ImportanceRow } from '@/components/FuzzyToggle'
import { ReadingMenu } from '@/components/ReadingMenu'
import type { Importance } from '@/lib/importance'
import type { BudgetValue } from '@/lib/textFields'
import { cn } from '@/lib/utils'
import { BudgetSlider } from '@/questionnaire/BudgetSlider'
import type { Blank, BlankOption, Chip } from '@/types'
import { isRemoved } from '@/lib/readings'

export interface ReadingActions {
  onBudget: (v: BudgetValue | null) => void
  onImportance: (chip: Chip, v: Importance) => void
  onDecide: (key: string, value: string) => void
  onToggleRemoved: (chip: Chip) => void
  onPick: (target: Pick<Blank, 'key' | 'word' | 'span'>, option: BlankOption | null) => void
}

interface Props extends ReadingActions {
  chip?: Chip
  blank?: Blank
  removed: string[]
  /** Current price rule, read from the text (for the price card). */
  budget: BudgetValue | null
  /** Called after a one-shot choice (remove, answer a blank), so the card can close. */
  onDone: () => void
}

export function ReadingCard({ chip, blank, removed, budget, onDone, ...a }: Props) {
  return (
    <>
      {chip?.type === 'budget' && (
        // The price is a rule the user tunes, not just a reading: edit it right here.
        <BudgetSlider compact title="Price rule" value={budget} onCommit={a.onBudget} />
      )}
      {(chip?.type === 'accord' || chip?.type === 'note') && chip.importance && (
        // Fuzzy UI: how much do you want it? Must / nice to have / not needed.
        <div className={cn('min-w-64', chip.decision && 'mb-3 border-b pb-3')}>
          <ImportanceRow
            name={String(chip.value)}
            value={isRemoved(chip.id, removed) ? 'off' : chip.importance}
            onChange={(v) => a.onImportance(chip, v)}
          />
        </div>
      )}
      {chip?.decision && chip.type !== 'budget' && <DecisionMenu chip={chip} onDecide={a.onDecide} />}
      {chip && chip.type !== 'budget' && !chip.decision && !chip.importance && (
        <ReadingMenu
          chip={chip}
          removed={isRemoved(chip.id, removed)}
          onToggleRemoved={(c) => {
            a.onToggleRemoved(c)
            onDone()
          }}
        />
      )}
      {blank && (
        <BlankMenu
          blank={blank}
          onPick={(b, opt) => {
            a.onPick(b, opt)
            onDone()
          }}
        />
      )}
    </>
  )
}
