// 3-position toggle values (fuzzy UI): must have / nice to have / not needed.
export type Importance = 'off' | 'nice' | 'must'
export const IMPORTANCE_LABEL: Record<Importance, string> = { off: 'Not needed', nice: 'Nice to have', must: 'Must have' }

/** Hedge words right before an accord/note that make it "nice to have". The toggle writes "ideally". */
export const NICE_BEFORE = /\b(?:ideally|maybe|perhaps|possibly|a (?:bit|touch|hint) (?:of )?|slightly|a little|if possible)\s*$/i
