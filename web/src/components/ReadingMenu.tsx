// Card of a word the engine read but has nothing to ask about (notes, season, who, gift, avoid):
// one line saying how it was read, and a single pill to remove or add it back.

import { Pills } from '@/components/Pills'
import { TYPE_LABEL } from '@/lib/labels'
import type { Chip } from '@/types'

interface Props {
  chip: Chip
  removed: boolean
  onToggleRemoved: (chip: Chip) => void
}

export function ReadingMenu({ chip, removed, onToggleRemoved }: Props) {
  return (
    <Pills
      question={`Read as ${TYPE_LABEL[chip.type].toLowerCase()}: ${chip.label}`}
      options={[{ label: removed ? 'Add back to the search' : 'Remove from the search', value: 'toggle' }]}
      onPick={() => onToggleRemoved(chip)}
    />
  )
}
