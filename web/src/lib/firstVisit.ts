// First-visit help (Design screens 9 and 10): the example sentences and the one-time hint flag.

export const EXAMPLES = [
  'Fresh citrus for summer, not too sweet, around $120',
  'A warm woody perfume for an evening date',
  'Light everyday scent for the office, under $80',
]

const HINT_KEY = 'perfume.hint.readings'
export const hintSeen = () => localStorage.getItem(HINT_KEY) === 'seen'
export const markHintSeen = () => localStorage.setItem(HINT_KEY, 'seen')
