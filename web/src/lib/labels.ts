// Human labels for the reading types (popover header, Engine details).

import type { ChipType } from '@/types'

export const TYPE_LABEL: Record<ChipType, string> = {
  accord: 'Accord',
  note: 'Note',
  season: 'Season',
  budget: 'Budget',
  avoid: 'Avoid',
  occasion: 'Occasion',
  audience: 'For whom',
  intensity: 'Intensity',
  emotion: 'Emotion',
}

/** States of a decision (Feedforward): who set the current value. */
export const STATE_LABEL = { said: 'your words', guess: 'engine guess', yours: 'you chose' } as const
