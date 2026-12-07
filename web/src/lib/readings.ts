// Helpers shared by the text box (Composer) and the "What I assumed" row on the results screen,
// so both show the same readings, with the same cards.

import { findBudgets, LEVEL_PHRASE, LEVEL_TOLERANCE } from '@/lib/fuzzy'
import { sameWord } from '@/lib/textFields'
import type { Chip, Span } from '@/types'

/**
 * The price reading, rebuilt from the text itself (same parser as the engine), so the price card
 * stays anchored while its own changes rewrite the sentence.
 */
export function budgetChip(text: string): Chip | null {
  const b = findBudgets(text)[0]
  if (!b) return null
  return {
    id: 'budget', type: 'budget', source: 'rule', score: null, span: b.span, word: b.text,
    value: b.max ?? 'none', soft: b.soft, tolerance: LEVEL_TOLERANCE[b.level],
    label: b.max == null ? 'No limit' : `${LEVEL_PHRASE[b.level]} $${b.max}`,
  }
}

/** The price rule as the budget slider wants it, or null when the text has no price. */
export function budgetValue(text: string) {
  const b = findBudgets(text)[0]
  return b ? { max: b.max, level: b.level } : null
}

/**
 * The readings can be a moment older than the text: the engine answers ~0.5 s after the user typed on.
 * Put a reading back on its word: same place if the word is still there, else the nearest copy of
 * the word, else null (the word was deleted, or the reading has no word in the text).
 * Before, a reading whose word had moved was hidden until the new answer came, so editing early in
 * the sentence made every later underline blink. The returned copy carries the corrected span, so
 * popovers and answers ("pick") use the right place.
 */
export function onItsWord<T extends { span: Span | null; word: string | null }>(text: string, item: T): T | null {
  if (!item.span || !item.word) return null
  if (sameWord(text, item.span, item.word)) return item
  const lower = text.toLowerCase()
  const w = item.word.toLowerCase()
  let best = -1
  for (let i = lower.indexOf(w); i >= 0; i = lower.indexOf(w, i + 1)) {
    if (best < 0 || Math.abs(i - item.span[0]) < Math.abs(best - item.span[0])) best = i
  }
  return best < 0 ? null : { ...item, span: [best, best + w.length] }
}

/** The readings on the words of `text`, in reading order: engine chips put back on their words, plus the price. */
export function wordReadings(text: string, chips: Chip[]): Chip[] {
  const budget = budgetChip(text)
  return [
    ...chips.filter((c) => c.type !== 'budget').map((c) => onItsWord(text, c)).filter((c) => c != null),
    ...(budget ? [budget] : []),
  ]
}

/** A reading's id without its repeat number: "season:spring:2" -> "season:spring" (contract v4.6). */
export const baseId = (id: string) => id.replace(/:\d+$/, '')

/** Switched off by the user. Removing a reading removes its repeats too, as in the engine (is_removed). */
export const isRemoved = (id: string, removed: string[]) => removed.includes(id) || removed.includes(baseId(id))

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Short label of a reading for the "What I assumed" row, and whether it carries a tag.
 * The user's own words stay as typed ("Not too sweet", "Around $120") and carry no tag.
 * Only what the engine decided gets one: a guess ("Fresh means citrus"), a meaning found by
 * embeddings ("Warm means warm spicy"), or the user's own choice made in a card.
 */
export function rowLabel(chip: Chip): { text: string; tag: 'guess' | 'yours' | null } {
  // No word in the text: the engine read it from the whole sentence (a guessed season). Always a guess.
  if (!chip.span) return { text: cap(String(chip.value)), tag: 'guess' }
  const word = chip.word ?? String(chip.value)
  const d = chip.decision
  if (d && d.state !== 'said') {
    const opt = d.options.find((o) => o.value === d.value)
    const meaning = (opt?.label ?? d.value).toLowerCase()
    // "Date means a date" says nothing: when the choice repeats the word, the word alone is enough.
    if (meaning.replace(/^(an?|the) /, '') === word.toLowerCase()) return { text: cap(word), tag: d.state }
    return { text: `${cap(word)} means ${meaning}`, tag: d.state }
  }
  const value = String(chip.value).toLowerCase()
  if (chip.source === 'embedding' && (chip.type === 'accord' || chip.type === 'note') && value !== word.toLowerCase()) {
    return { text: `${cap(word)} means ${value}`, tag: 'guess' }
  }
  return { text: cap(word), tag: null }
}
