// Card of a decision (Feedforward): the question and the choices as pills, the engine's guess
// already selected. Hints (notes, what a choice means) are tooltips, scores are in Engine details.

import { Pills } from '@/components/Pills'
import type { Chip } from '@/types'

interface Props {
  chip: Chip
  onDecide: (key: string, value: string) => void
}

export function DecisionMenu({ chip, onDecide }: Props) {
  const d = chip.decision!
  return (
    <Pills
      question={d.ask}
      // Range and tile decisions use their short labels ("Skin scent", "Date") as pill text.
      options={d.options.map((o) => ({ label: o.tick ?? o.label, value: o.value, icon: o.icon, hint: o.hint }))}
      value={d.value}
      onPick={(v) => onDecide(d.key, v)}
    />
  )
}
