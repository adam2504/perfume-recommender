// Fields that live BOTH in the sentence and in the Refine questionnaire: season, occasion, budget.
// The sentence is the single source of truth for them:
// - Refine READS its value from what the engine read in the text (readings with a span).
// - Refine WRITES by editing the text: replace the phrase that holds the field, or append one.
// So "+ season" in the box and "Seasons" in Refine can never disagree or duplicate.
//
// The phrases written here must be readable by the engine (contract: "Blank options carry the
// words to write"). They mirror the engine's own "+ field" option texts.

import { findBudgets, LEVEL_PHRASE, type BudgetLevel } from '@/lib/fuzzy'
import { findIntensity, intensityPhrase, type Range } from '@/lib/levels'
import type { Chip, ChipType, Span } from '@/types'

export type SyncedKey = 'seasons' | 'occasion' | 'budgetMax' | 'intensity'
export const SYNCED_KEYS: SyncedKey[] = ['seasons', 'occasion', 'budgetMax', 'intensity']

/** Budget as read in / written to the sentence: "under $150" (strict) or "around $150" (soft). */
export interface BudgetValue {
  /** null = "no budget limit" (answered, no filter). */
  max: number | null
  level: BudgetLevel
}

export interface SyncedValues {
  seasons: string[]
  occasion: string | null
  budgetMax: BudgetValue | null
  intensity: Range | null
}

const TYPE: Record<SyncedKey, ChipType> = { seasons: 'season', occasion: 'occasion', budgetMax: 'budget', intensity: 'intensity' }

/** Phrase appended when the field is not in the text yet. */
const OCCASION_PHRASE: Record<string, string> = {
  office: 'for work',
  casual: 'for every day',
  evening: 'for the evening',
  'cozy winter': 'for cozy days',
}
/** Single word used when the occasion word sits in the sentence without a preposition ("a fresh gift"). */
const OCCASION_WORD: Record<string, string> = {
  office: 'office',
  casual: 'casual',
  evening: 'evening',
  'cozy winter': 'cozy',
}

/** True when the text at `span` is still the word the engine read (case-insensitive). */
export function sameWord(text: string, span: Span, word: string | null) {
  if (span[1] > text.length) return false
  return !word || text.slice(span[0], span[1]).toLowerCase() === word.toLowerCase()
}

/** Readings of this field that are still valid for the current text, in text order. */
function readingsOf(key: SyncedKey, text: string, chips: Chip[]) {
  return chips
    .filter((c) => c.type === TYPE[key] && c.span && sameWord(text, c.span, c.word))
    .sort((a, b) => a.span![0] - b.span![0])
}

/** What Refine shows: the value read in the text. */
export function readFields(text: string, chips: Chip[]): SyncedValues {
  const seasons = readingsOf('seasons', text, chips).map((c) => String(c.value))
  const occasion = readingsOf('occasion', text, chips)[0]?.value
  // Budget is read from the text itself (no wait for the engine), with the engine's own parser.
  const budget = findBudgets(text)[0]
  return {
    seasons: [...new Set(seasons)],
    occasion: occasion != null ? String(occasion) : null,
    budgetMax: budget ? { max: budget.max, level: budget.level } : null,
    intensity: findIntensity(text)?.range ?? null,
  }
}

/** Extend a range backwards over a preposition: "summer" -> "for summer", "office" -> "for the office". */
function withPreposition(text: string, [s, e]: Span): { span: Span; hadPreposition: boolean } {
  const m = /(?:\b(?:for|as|in|during|pour|en)\s+(?:the\s+|a\s+|an\s+|le\s+|la\s+)?)$/i.exec(text.slice(0, s))
  return m ? { span: [s - m[0].length, e], hadPreposition: true } : { span: [s, e], hadPreposition: false }
}

/** Marker for a cut phrase (private-use character, never typed by a user). */
const CUT = '\uE000'

/** Tidy the sentence after cutting a phrase out: spaces, commas, dangling "and". */
function tidy(t: string) {
  return t
    .replace(/\s+(?:and|et|&)\s*(?=[,.;]|$)/gi, '')
    .replace(/([,;])\s*(?:and|et|&)\s+/gi, '$1 ')
    .replace(/\s+([,.;])/g, '$1')
    .replace(/([,;])\s*(?=[,;])/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;]+|[\s,;]+$/g, '')
}

/** The phrase that says this value, e.g. "for spring and summer", "under $80", "around $150". */
function phraseFor(key: SyncedKey, value: SyncedValues[SyncedKey]): string | null {
  if (key === 'seasons') {
    const list = value as string[]
    return list.length ? `for ${list.join(' and ')}` : null
  }
  if (key === 'occasion') return value ? OCCASION_PHRASE[value as string] ?? `for ${value}` : null
  if (key === 'intensity') return value ? intensityPhrase(value as Range) : null
  const b = value as BudgetValue | null
  if (!b) return null
  return b.max == null ? 'no budget limit' : `${LEVEL_PHRASE[b.level]} $${b.max}`
}

/**
 * New sentence after Refine sets `key` to `value`.
 * The phrase(s) holding the field are cut out, the new phrase goes where the first one was
 * (or at the end if the text did not mention the field).
 */
export function writeField(text: string, chips: Chip[], key: SyncedKey, value: SyncedValues[SyncedKey]): string {
  const phrase = phraseFor(key, value)

  // Budget: found in the text with the shared parser, so fast changes (slider, arrow keys)
  // replace the phrase even before the engine has re-read the sentence.
  if (key === 'budgetMax' || key === 'intensity') {
    const found = key === 'budgetMax' ? findBudgets(text) : [findIntensity(text)].filter((f) => f != null)
    if (!found.length) {
      if (!phrase) return text
      const base = text.trimEnd().replace(/[.!]+$/, '')
      return base ? `${base}, ${phrase}` : phrase
    }
    let t = text
    for (const f of [...found].reverse()) t = t.slice(0, f.span[0]) + CUT + t.slice(f.span[1])
    const first = t.indexOf(CUT)
    t = t.slice(0, first) + (phrase ? ` ${phrase} ` : ' ') + t.slice(first + 1)
    return tidy(t.replace(new RegExp(CUT, 'g'), ' '))
  }

  const readings = readingsOf(key, text, chips)

  // Occasion word used as a noun, without preposition ("a fresh gift for her"): swap the word only.
  if (key === 'occasion' && readings.length === 1) {
    const r = withPreposition(text, readings[0].span!)
    if (!r.hadPreposition) {
      const [s, e] = readings[0].span!
      const word = value ? OCCASION_WORD[value as string] ?? String(value) : ''
      return tidy(text.slice(0, s) + word + text.slice(e))
    }
  }

  if (readings.length === 0) {
    if (!phrase) return text
    const base = text.trimEnd().replace(/[.!]+$/, '')
    return base ? `${base}, ${phrase}` : phrase
  }

  // Cut every phrase of this field (with its preposition), from the end so offsets stay valid.
  const ranges = readings.map((r) => withPreposition(text, r.span!).span)
  let t = text
  for (const [s, e] of [...ranges].reverse()) t = t.slice(0, s) + CUT + t.slice(e)
  // Put the new phrase at the first cut, remove the other cut markers.
  const first = t.indexOf(CUT)
  t = t.slice(0, first) + (phrase ? ` ${phrase} ` : ' ') + t.slice(first + 1)
  t = t.replace(new RegExp(CUT, 'g'), ' ')
  return tidy(t)
}
