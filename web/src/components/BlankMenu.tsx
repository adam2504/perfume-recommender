// Card of a "+ budget / + occasion / + season" token: the question and the choices as pills.

import { Pills } from '@/components/Pills'
import type { Blank, BlankOption } from '@/types'

interface Props {
  blank: Blank
  onPick: (blank: Blank, option: BlankOption | null) => void
}

export function BlankMenu({ blank, onPick }: Props) {
  const key = (o: BlankOption) => String(o.value)
  return (
    <Pills
      question={blank.question}
      options={blank.options.map((o) => ({ label: o.label, value: key(o), icon: o.icon, hint: o.hint }))}
      onPick={(v) => onPick(blank, blank.options.find((o) => key(o) === v) ?? null)}
    />
  )
}
