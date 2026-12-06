// First-visit help (Design screens 9 and 10): the example sentences and the one-time hint flag.

export const EXAMPLES = [
  'Fresh citrus for summer, not too sweet, around $120',
  'A warm woody perfume for an evening date',
  'Light everyday scent for the office, under $80',
]

// The hint box comes back on each new visit (sessionStorage), until "Got it" or a word opened on purpose.
const HINT_KEY = 'perfume.hint.readings'
export const hintSeen = () => sessionStorage.getItem(HINT_KEY) === 'seen'
export const markHintSeen = () => sessionStorage.setItem(HINT_KEY, 'seen')
