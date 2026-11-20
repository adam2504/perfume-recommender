// 3-position toggle values (fuzzy UI): must have / nice to have / not needed.
export type Importance = 'off' | 'nice' | 'must'
export const IMPORTANCE_LABEL: Record<Importance, string> = { off: 'Not needed', nice: 'Nice to have', must: 'Must have' }

/** Words right before an accord/note that make it a must. The toggle writes "definitely". */
export const MUST_BEFORE = /\b(?:definitely|absolutely|really|must[- ]have|must be|must)\s+$/i
