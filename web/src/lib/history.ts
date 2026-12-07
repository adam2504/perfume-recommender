// The stored profile (R13, brief requirement 1: "store the user's profile").
// The last 5 searches are kept in this browser (localStorage), never on the server: what was typed,
// the questionnaire, what the engine understood and the top 3. "Recent" in the header reopens one.
// A server store (behind an anonymous id) would be the production path, see docs/deployment.md section 8.

import { MAX_TEXT } from '@/lib/limits'
import { EMPTY_ANSWERS } from '@/questionnaire/questions'
import type { Answers, RecommendResponse } from '@/types'

const KEY = 'perfume.history.v1'
export const MAX_SAVED = 5

export interface SavedSearch {
  /** When it was searched (ISO date). Also its id. */
  at: string
  /** What was typed and answered in the questionnaire. */
  answers: Answers
  /** Readings the user switched off. */
  removed: string[]
  /** What the engine understood ("Searched for: a fresh, citrus scent, for summer…"). */
  understood: string
  /** The top 3 at the time. */
  top: { id: string; name: string; brand: string; score: number }[]
}

export function loadHistory(): SavedSearch[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((s) => s && typeof s.answers?.description === 'string') : []
  } catch {
    return [] // unreadable storage: start again rather than break the page
  }
}

/**
 * Add a search on top. The same search again (same text, answers and switched-off readings) moves up
 * instead of being kept twice. `replaceLatest`: a re-rank of the results on screen (a questionnaire
 * answer, a removed reading) updates the latest entry, so one search doesn't fill the 5 places.
 */
export function saveSearch(answers: Answers, removed: string[], res: RecommendResponse, replaceLatest: boolean): SavedSearch[] {
  const entry: SavedSearch = {
    at: new Date().toISOString(), answers, removed, understood: res.profileSummary,
    top: res.results.map((r) => ({ id: r.id, name: r.name, brand: r.brand, score: r.score })),
  }
  const same = (s: SavedSearch) => JSON.stringify([s.answers, s.removed]) === JSON.stringify([answers, removed])
  const rest = loadHistory().filter((s, i) => !same(s) && !(replaceLatest && i === 0))
  const next = [entry, ...rest].slice(0, MAX_SAVED)
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

export function clearHistory(): SavedSearch[] {
  localStorage.removeItem(KEY)
  return []
}

/**
 * Read a file from "Export answers (JSON)" (or a saved search, which holds answers). Unknown fields are
 * dropped and the text is cut at the app's limit, so a hand-edited file can't break the page.
 */
export function parseImported(json: string): Answers | null {
  try {
    const data = JSON.parse(json)
    const raw = data && typeof data === 'object' && 'answers' in data ? data.answers : data
    if (!raw || typeof raw !== 'object' || typeof raw.description !== 'string') return null
    const known = Object.fromEntries(Object.entries(raw).filter(([k]) => k in EMPTY_ANSWERS))
    return { ...EMPTY_ANSWERS, ...known, description: raw.description.slice(0, MAX_TEXT) }
  } catch {
    return null
  }
}

/** "just now", "5 min ago", "2 h ago", "3 days ago". */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.round((now - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return `${d} day${d > 1 ? 's' : ''} ago`
}
