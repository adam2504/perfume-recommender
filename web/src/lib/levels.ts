// Fuzzy 3-level scales: intensity (dataset column) and longevity (ESTIMATE, see
// scripts/build_catalogue.py). The user picks a RANGE of levels ("light to moderate"):
//   inside the range -> fit 1, one level away -> 0.5 (still considered, ranked lower), two -> 0.
// Shared by the mock engine (reading + scoring) and the UI (sentence sync, slider).

export type Range = [number, number] // level indices, lo <= hi

export interface Scale {
  key: 'intensity' | 'longevity'
  levels: string[] // dataset values
  ticks: string[] // slider labels
  question: string
}

export const INTENSITY: Scale = {
  key: 'intensity', levels: ['light', 'moderate', 'strong'],
  ticks: ['Skin scent', 'Moderate', 'Projecting'], question: 'How strong?',
}
export const LONGEVITY: Scale = {
  key: 'longevity', levels: ['short', 'moderate', 'long'],
  ticks: ['A few hours', 'Half a day', 'All day'], question: 'How long should it last?',
}

/** Fit of a level to a range: 1 inside, 0.5 next to it, 0 further. */
export function levelFit(level: number, [lo, hi]: Range): number {
  const d = level < lo ? lo - level : level > hi ? level - hi : 0
  return d === 0 ? 1 : d === 1 ? 0.5 : 0
}

/** Words of the sentence -> intensity level. */
const WORDS: Record<string, number> = {
  light: 0, subtle: 0, soft: 0, discreet: 0, delicate: 0, 'skin scent': 0,
  moderate: 1, medium: 1,
  strong: 2, intense: 2, powerful: 2, bold: 2, loud: 2, heavy: 2, projecting: 2,
}
const W = Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')
const RE = new RegExp(`(?<![\\p{L}-])(?:any strength|(${W})(?:\\s+(?:to|or)\\s+(${W}))?)(?![\\p{L}-])`, 'iu')

export interface IntensityMatch { span: [number, number]; text: string; range: Range }

/** The strength phrase of the sentence: "light", "light to moderate", "any strength". */
export function findIntensity(text: string): IntensityMatch | null {
  const m = RE.exec(text)
  if (!m) return null
  const a = m[1] ? WORDS[m[1].toLowerCase()] : 0
  const b = m[2] ? WORDS[m[2].toLowerCase()] : m[1] ? a : 2
  return { span: [m.index, m.index + m[0].length], text: m[0], range: [Math.min(a, b), Math.max(a, b)] }
}

/** The words written for a range: "light", "light to moderate", "any strength". */
export function intensityPhrase([lo, hi]: Range): string {
  if (lo === 0 && hi === 2) return 'any strength'
  return lo === hi ? INTENSITY.levels[lo] : `${INTENSITY.levels[lo]} to ${INTENSITY.levels[hi]}`
}

/** Readable range for a scale: "Skin scent to Moderate". */
export const rangeLabel = (s: Scale, [lo, hi]: Range) =>
  lo === hi ? s.ticks[lo] : `${s.ticks[lo]} to ${s.ticks[hi]}`

/** Likert 1..5 of the questionnaire -> level index (1-2 low, 3 middle, 4-5 high). */
export const likertToLevel = (n: number) => (n <= 2 ? 0 : n === 3 ? 1 : 2)
