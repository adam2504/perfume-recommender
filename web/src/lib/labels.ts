// Human labels for the reading types (popover header, Engine details).

import type { ChipType } from '@/types'

export const TYPE_LABEL: Record<ChipType, string> = {
  accord: 'Scent family',
  note: 'Note',
  season: 'Season',
  budget: 'Budget',
  avoid: 'Avoid',
  occasion: 'Occasion',
  audience: 'For whom',
  emotion: 'Emotion',
}
