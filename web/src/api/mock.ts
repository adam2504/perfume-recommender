// MOCK engine, so the UI works before the Python engine exists.
// It runs on the REAL dataset (255 perfumes, data/perfumes.csv -> src/data/catalogue.json) and
// its real vocabulary (64 accords, 415 notes, 9 families), but the "NLP" is keyword matching:
// the similarity scores are fake. The real engine (SBERT + cosine) replaces this behind the
// same contract (docs/api-contract.md).

import { budgetFactor, budgetMembership, findBudgets, LEVEL_PHRASE, LEVEL_TOLERANCE, TIER_PRICE } from '@/lib/fuzzy'
import { NICE_BEFORE } from '@/lib/importance'
import { findIntensity, INTENSITY, intensityPhrase, levelFit, likertToLevel, LONGEVITY, type Range } from '@/lib/levels'
import { BUDGET_OPTIONS, FAMILY_INFO, OCCASION_INFO, SEASONS } from '@/lib/vocab'
import { isRemoved } from '@/lib/readings'
import type {
  Adjustment,
  Answers,
  Blank,
  BlankOption,
  Chip,
  InterpretRequest,
  InterpretResponse,
  Recommendation,
  RecommendRequest,
  RecommendResponse,
  Span,
} from '../types'

// ---------- Catalogue (loaded once, on first use, so the first page load stays small) ----------

interface Perfume {
  id: string
  name: string
  brand: string
  gender: string
  family: string
  family2: string | null
  accords: string[] // strongest first
  notes: string[]
  description: string
  seasons: string[]
  time: string[]
  occasion: string[]
  intensity: string
  image: string | null // bottle picture, Fragrantica's server
  longevity: string // ESTIMATE (no longevity column in the dataset), see scripts/build_catalogue.py
  price: number | null // US$ / 100 ml
  tier: string
}
interface Catalogue {
  vocab: { families: string[]; accords: Record<string, string | null>; notes: string[] }
  perfumes: Perfume[]
}

let catalogue: Promise<Catalogue> | null = null
const load = () => (catalogue ??= import('../data/catalogue.json').then((m) => m.default as unknown as Catalogue))

// ---------- Lexicon: which words of the sentence become readings ----------

/** Everyday words -> dataset accord. (Exact accord and note names are matched directly.) */
const ALIASES: Record<string, string> = {
  citrusy: 'citrus', lemony: 'citrus', zesty: 'citrus',
  flowery: 'floral', flower: 'floral', flowers: 'floral',
  fruit: 'fruity', fruits: 'fruity',
  spice: 'warm spicy', spices: 'warm spicy', spicy: 'warm spicy',
  sugary: 'sweet', smoke: 'smoky', leathery: 'leather',
  wood: 'woody', woods: 'woody',
  sea: 'aquatic', ocean: 'aquatic', beach: 'aquatic',
  herbs: 'herbal', herby: 'herbal', earth: 'earthy', powder: 'powdery',
  clean: 'soapy', soap: 'soapy', creamy: 'lactonic', milky: 'lactonic', boozy: 'alcohol',
}

/** Refine's 11 families (the engine's) -> the 9 families of this offline catalogue.
 *  Musky & Powdery has no old equivalent, so it matches nothing here. */
const NEW_TO_OLD_FAMILY: Record<string, string[]> = {
  Citrus: ['Citrus & Fresh'], 'Fresh & Aquatic': ['Aquatic', 'Citrus & Fresh'], 'Aromatic & Green': ['Aromatic'],
  Floral: ['Floral'], Fruity: ['Fruity'], 'Sweet & Gourmand': ['Gourmand'], Spicy: ['Amber & Spicy'],
  'Amber & Resins': ['Amber & Spicy'], 'Woods & Mosses': ['Woody'], 'Musky & Powdery': [], 'Leather & Smoky': ['Leather & Smoky'],
}
const oldFamilies = (f: string) => NEW_TO_OLD_FAMILY[f] ?? [f]
/** Same weights as the real engine. */
const WEIGHTS = { description: 0.4, family: 0.25, season: 0.1, occasion: 0.1, intensity: 0.1, emotion: 0.05 }

/**
 * Vague words: the engine cannot rank on them alone, so it asks "what kind of X?".
 * value = accord the answer means, text = word written before the vague word ("citrusy fresh").
 */
const VAGUE_WORDS: Record<string, Pick<Blank, 'question' | 'options'>> = {
  fresh: {
    question: 'What kind of fresh?',
    options: [
      { label: 'Citrus', icon: 'citrus', value: 'citrus', hint: 'lemon, bergamot, grapefruit', text: 'citrusy' },
      { label: 'Sea & clean water', icon: 'water', value: 'aquatic', hint: FAMILY_INFO['Fresh & Aquatic'].examples, text: 'aquatic' },
      { label: 'Herbs & lavender', icon: 'leaf', value: 'herbal', hint: FAMILY_INFO['Aromatic & Green'].examples, text: 'herbal' },
      { label: 'Clean and soapy', icon: 'clean', value: 'soapy', hint: 'soap, linen, white musk', text: 'clean' },
    ],
  },
  warm: {
    question: 'What kind of warm?',
    options: [
      { label: 'Warm & spicy', icon: 'flame', value: 'warm spicy', hint: FAMILY_INFO.Spicy.examples, text: 'spicy' },
      { label: 'Woody', icon: 'tree', value: 'woody', hint: FAMILY_INFO['Woods & Mosses'].examples, text: 'woody' },
      { label: 'Sweet & edible', icon: 'candy', value: 'sweet', hint: FAMILY_INFO['Sweet & Gourmand'].examples, text: 'sweet' },
    ],
  },
  elegant: {
    question: 'Elegant how?',
    options: [
      { label: 'Flowers', icon: 'flower', value: 'floral', hint: FAMILY_INFO.Floral.examples, text: 'floral' },
      { label: 'Refined woods', icon: 'tree', value: 'woody', hint: 'vetiver, cedar, sandalwood', text: 'woody' },
      { label: 'Soft & powdery', icon: 'feather', value: 'powdery', hint: 'iris, violet, makeup powder', text: 'powdery' },
    ],
  },
}

/** "evening" -> what kind (sets a default strength). */
const EVENING_KINDS = [
  { label: 'a date', value: 'a date', tick: 'Date', icon: 'heart', hint: 'close, warm, noticeable', score: 0.62, strength: 'moderate' },
  { label: 'a party', value: 'a party', tick: 'Party', icon: 'party', hint: 'bold, lasts all night', score: 0.24, strength: 'strong' },
  { label: 'a dinner', value: 'a dinner', tick: 'Dinner', icon: 'dinner', hint: 'discreet near food', score: 0.14, strength: 'light' },
]

/** Typical notes of perfumes whose 3 main accords include `accord`, with their share. */
const notesCache = new Map<string, { label: string; value: string; hint: string; score: number }[]>()
function notesOf(cat: Catalogue, accord: string) {
  if (notesCache.has(accord)) return notesCache.get(accord)!
  const with_ = cat.perfumes.filter((p) => p.accords.slice(0, 3).includes(accord))
  const count = new Map<string, number>()
  for (const p of with_) for (const n of p.notes) count.set(n, (count.get(n) ?? 0) + 1)
  // Lift = how much more often a note appears with this accord than in all perfumes.
  // "woody" -> vetiver, cedar, not bergamot (which is everywhere).
  const overall = new Map<string, number>()
  for (const p of cat.perfumes) for (const n of p.notes) overall.set(n, (overall.get(n) ?? 0) + 1)
  const lift = (n: string, c: number) => (c / with_.length) / ((overall.get(n) ?? 1) / cat.perfumes.length)
  // Keep typical notes (>= 1.5x more frequent here than overall), then sort by share, so the
  // option with the biggest score is also the guess.
  const top = [...count.entries()].filter(([n, c]) => n !== accord && c / with_.length >= 0.08 && lift(n, c) >= 1.5)
    .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, c]) => ({
    label: n, value: n, hint: `in ${Math.round((c / with_.length) * 100)}% of ${accord} perfumes`,
    score: Math.round((c / with_.length) * 100) / 100,
  }))
  const out = with_.length >= 3 ? top : []
  notesCache.set(accord, out)
  return out
}

const SEASON_WORDS: Record<string, string> = { spring: 'spring', summer: 'summer', fall: 'fall', autumn: 'fall', winter: 'winter' }
const OCCASION_WORDS: Record<string, string> = {
  office: 'office', work: 'office', school: 'office', job: 'office',
  everyday: 'casual', 'every day': 'casual', daily: 'casual', weekend: 'casual', weekends: 'casual', casual: 'casual',
  evening: 'evening', evenings: 'evening', night: 'evening', nights: 'evening', date: 'evening', party: 'evening', dinner: 'evening',
  cozy: 'cozy winter', cosy: 'cozy winter',
}
/** Occasion -> phrase in the reading sentence AND appended by "+ occasion" (same as lib/textFields). */
const OCCASION_PHRASE: Record<string, string> = {
  office: 'for work', casual: 'for every day', evening: 'for the evening', 'cozy winter': 'for cozy days',
}
const GENDER_WORDS: Record<string, string> = {
  her: 'for women', woman: 'for women', women: 'for women', girlfriend: 'for women', wife: 'for women',
  mother: 'for women', mom: 'for women', sister: 'for women', feminine: 'for women',
  him: 'for men', man: 'for men', men: 'for men', boyfriend: 'for men', husband: 'for men',
  father: 'for men', dad: 'for men', brother: 'for men', masculine: 'for men',
  unisex: 'unisex', anyone: 'unisex', everyone: 'unisex',
}
const GENDER_LABEL: Record<string, string> = { 'for women': 'For her', 'for men': 'For him', unisex: 'Unisex' }
/** Feelings of the questionnaire -> accords that usually carry them (for the "emotion" score). */
const EMOTION_ACCORDS: Record<string, string[]> = {
  confident: ['woody', 'leather', 'amber', 'aromatic'],
  elegant: ['floral', 'powdery', 'iris', 'white floral'],
  calm: ['lavender', 'herbal', 'aquatic', 'soapy'],
  joyful: ['citrus', 'fruity', 'tropical'],
  seductive: ['amber', 'vanilla', 'sweet', 'animalic'],
  energetic: ['citrus', 'fresh spicy', 'fresh', 'green'],
  cozy: ['vanilla', 'warm spicy', 'caramel', 'sweet'],
  mysterious: ['smoky', 'oud', 'incense', 'animalic', 'patchouli'],
}

/** Phrases that put what follows in the "avoid" list ("not too sweet", "no vanilla", "hate oud"). */
const NEGATION = /\b(?:not too|not|no|without|avoid|hate|nothing)\s+/giu

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// No '-' in the set: with the 'u' flag, an escaped hyphen outside a [class] is invalid.
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Deterministic fake "similarity" in [lo, hi] (the real engine computes a cosine). */
const fakeScore = (s: string, lo: number, hi: number) => {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 997
  return Math.round((lo + (h / 997) * (hi - lo)) * 100) / 100
}

type Entry = { phrase: string; kind: 'accord' | 'note'; target: string; exact: boolean }

/** All recognisable phrases, longest first (so "orange blossom" wins over "orange"). */
let entries: Entry[] | null = null
function lexicon(cat: Catalogue): Entry[] {
  if (entries) return entries
  const accords = Object.keys(cat.vocab.accords)
  const list: Entry[] = [
    ...accords.map((a) => ({ phrase: a, kind: 'accord' as const, target: a, exact: true })),
    ...Object.entries(ALIASES).map(([w, a]) => ({ phrase: w, kind: 'accord' as const, target: a, exact: false })),
    ...cat.vocab.notes
      .filter((n) => n.length >= 3 && !accords.includes(n) && !(n in ALIASES))
      .map((n) => ({ phrase: n, kind: 'note' as const, target: n, exact: true })),
  ]
  entries = list.sort((a, b) => b.phrase.length - a.phrase.length)
  return entries
}

/** Whole-phrase matches of `phrases` in the text, longest first, never overlapping `taken`. */
function findPhrases<T extends { phrase: string }>(text: string, items: T[], taken: Span[]): { item: T; span: Span }[] {
  const out: { item: T; span: Span }[] = []
  for (const item of items) {
    const re = new RegExp(`(?<![\\p{L}-])${escape(item.phrase)}(?![\\p{L}-])`, 'giu')
    for (const m of text.matchAll(re)) {
      const span: Span = [m.index, m.index + m[0].length]
      if (taken.some((t) => span[0] < t[1] && t[0] < span[1])) continue
      taken.push(span)
      out.push({ item, span })
    }
  }
  return out.sort((a, b) => a.span[0] - b.span[0])
}
const dict = (d: Record<string, string>) => Object.entries(d).map(([phrase, value]) => ({ phrase, value }))
  .sort((a, b) => b.phrase.length - a.phrase.length)

// ---------- Blanks for questionnaire fields that are still empty ----------

const FIELD_BLANKS: Record<'budgetMax' | 'occasion' | 'seasons', Omit<Blank, 'id' | 'span' | 'word'>> = {
  budgetMax: {
    key: 'budgetMax', label: 'Budget', question: 'Budget, roughly… ($ per 100 ml)',
    // A menu answer is a rough answer: "around $150" (soft). Typing "under $150" keeps it strict.
    options: [
      ...BUDGET_OPTIONS.map((v): BlankOption => ({ label: `≈ $${v}`, value: v, text: `around $${v}` })),
      { label: 'No limit', value: null, text: 'no budget limit' },
    ],
  },
  occasion: {
    key: 'occasion', label: 'Occasion', question: 'Mostly for…',
    options: Object.entries(OCCASION_INFO).map(([o, hint]) => ({ label: o, value: o, hint, text: OCCASION_PHRASE[o] })),
  },
  seasons: {
    key: 'seasons', label: 'Season', question: 'Worn in…',
    options: SEASONS.map((s) => ({ label: s, value: s, text: `for ${s}` })),
  },
}

// ---------- POST /interpret ----------

export async function mockInterpret({ text, answers, removed }: InterpretRequest): Promise<InterpretResponse> {
  const [cat] = await Promise.all([load(), sleep(120)]) // latency so loading states are visible
  const lex = lexicon(cat)
  const chips: Chip[] = []
  const blanks: Blank[] = []
  const taken: Span[] = [] // ranges already read, so one word gives one reading
  const word = (span: Span) => text.slice(span[0], span[1])
  const familyOf = (accord: string) => cat.vocab.accords[accord] ?? null

  // 1. Budget first ("no budget limit" must not be read as a negation). Shared parser: lib/fuzzy.ts.
  //    A soft word ("around", "ideally under", "~") makes the limit fuzzy.
  const b = findBudgets(text)[0]
  if (b) {
    taken.push(b.span)
    const v = b.max == null ? null : answers.budgetMax ?? b.max
    chips.push({ id: 'budget', type: 'budget', soft: b.soft, tolerance: LEVEL_TOLERANCE[b.level],
      label: v == null ? 'No limit' : `${LEVEL_PHRASE[b.level]} $${v} / 100 ml (${b.level})`,
      value: v ?? 'none', score: null, source: 'rule', span: b.span, word: word(b.span) })
  }

  // 2. Negations: "not too sweet", "no vanilla", "hate oud" -> avoid readings (accord or note).
  for (const m of text.matchAll(NEGATION)) {
    const after = text.slice(m.index + m[0].length)
    const hit = lex.find((e) => new RegExp(`^${escape(e.phrase)}(?![\\p{L}-])`, 'iu').test(after))
    if (!hit) continue
    const span: Span = [m.index, m.index + m[0].length + hit.phrase.length]
    if (taken.some((t) => span[0] < t[1] && t[0] < span[1])) continue
    taken.push(span)
    chips.push({ id: `avoid:${hit.target}`, type: 'avoid', label: `No ${hit.target}`, value: hit.target, score: null,
      source: 'rule', span, word: word(span) })
  }

  // 3. Vague words ("fresh") -> a decision already filled with the engine's guess (top option),
  //    unless the text already clarifies it ("citrusy fresh"). Feedforward, docs/feedforward-study.md.
  for (const { item, span } of findPhrases(text, Object.keys(VAGUE_WORDS).map((phrase) => ({ phrase })), taken)) {
    const key = item.phrase
    const before = /([\p{L}-]+)[\s,]*$/u.exec(text.slice(0, span[0]))?.[1].toLowerCase()
    if (before && (before in ALIASES || before in cat.vocab.accords)) continue
    const options = VAGUE_WORDS[key].options
      .map((o) => ({ label: o.label, value: String(o.value), hint: o.hint, icon: o.icon, score: fakeScore(`${key}:${o.value}`, 0.55, 0.9) }))
      .sort((a, b) => b.score - a.score)
    const chosen = answers.clarifications[key]
    const value = chosen ?? options[0].value
    chips.push({
      id: `clarify:${key}`, type: 'accord', label: `${value} (${familyOf(value) ?? 'texture'})`, value,
      score: options.find((o) => o.value === value)?.score ?? null, source: 'embedding', span, word: word(span),
      decision: { key, ask: VAGUE_WORDS[key].question, say: `${cap(key)} means {}.`, options, value, state: chosen ? 'yours' : 'guess' },
    })
  }

  // 4. Accords and notes from the dataset -> "embedding" readings (fake similarity).
  const seenIds: Record<string, number> = {}
  const notesInText = new Set(findPhrases(text, lex.filter((e) => e.kind === 'note'), []).map((f) => f.item.target))
  for (const { item, span } of findPhrases(text, lex, taken)) {
    const fam = item.kind === 'accord' ? familyOf(item.target) : null
    // Accord -> "which notes?": options = its most common notes in the dataset (share of perfumes).
    const notes = item.kind === 'accord' ? notesOf(cat, item.target) : []
    const w = word(span).toLowerCase()
    const said = notes.find((n) => notesInText.has(n.value))
    const chosen = answers.clarifications[w]
    const decision = notes.length ? {
      key: w, ask: `Which ${item.target} notes?`, say: `${cap(item.target)} like {}.`, options: notes,
      value: chosen ?? said?.value ?? notes[0].value, state: (chosen ? 'yours' : said ? 'said' : 'guess') as 'yours' | 'said' | 'guess',
    } : undefined
    // Plain word -> must have. "ideally woody", "a bit woody" -> nice to have (the fuzzy toggle).
    const importance = NICE_BEFORE.test(text.slice(0, span[0])) ? 'nice' as const : 'must' as const
    chips.push({
      importance,
      decision,
      // Stable id (not the position): rewriting the sentence around the word must not change it.
      id: `${item.kind}:${item.target}${(seenIds[item.target] = (seenIds[item.target] ?? 0) + 1) > 1 ? `:${seenIds[item.target]}` : ''}`,
      type: item.kind,
      label: item.kind === 'accord' ? `${item.target}${fam ? ` (${fam})` : ''}` : item.target,
      value: item.target,
      score: item.exact ? fakeScore(item.target, 0.86, 0.97) : fakeScore(item.target, 0.7, 0.84),
      source: 'embedding', span, word: word(span),
    })
  }

  // 5. Rule readings: season, occasion, gender, gift, intensity.
  for (const { item, span } of findPhrases(text, dict(SEASON_WORDS), taken)) {
    const v = item.value
    chips.push({ id: `season:${v}`, type: 'season', label: v, value: v, score: null, source: 'rule', span, word: word(span) })
  }
  for (const { item, span } of findPhrases(text, dict(OCCASION_WORDS), taken)) {
    const v = answers.occasion ?? item.value
    const w = word(span).toLowerCase()
    const chosen = answers.clarifications[w]
    const decision = v === 'evening' ? {
      key: w, ask: 'What kind of evening?', say: 'It is for {}.', options: EVENING_KINDS, ui: 'tiles' as const,
      note: 'Sets the strength for you: a date is noticeable, a party bold, a dinner discreet.',
      value: chosen ?? EVENING_KINDS[0].value, state: (chosen ? 'yours' : 'guess') as 'yours' | 'guess',
    } : undefined
    chips.push({ id: `occasion:${span[0]}`, type: 'occasion', label: v, value: v, score: null, source: 'rule', span, word: word(span), decision })
  }
  for (const { span } of findPhrases(text, [{ phrase: 'gift' }, { phrase: 'present' }], taken)) {
    chips.push({ id: 'gift', type: 'audience', label: 'As a gift', value: 'gift', score: null, source: 'rule', span, word: word(span) })
  }
  for (const { item, span } of findPhrases(text, dict(GENDER_WORDS), taken)) {
    chips.push({ id: `gender:${span[0]}`, type: 'audience', label: GENDER_LABEL[item.value], value: item.value,
      score: null, source: 'rule', span, word: word(span) })
  }
  // Strength phrase ("light", "light to moderate", "any strength"): a fuzzy range of levels.
  const strength = findIntensity(text)
  if (strength && !taken.some((t) => strength.span[0] < t[1] && t[0] < strength.span[1])) {
    taken.push(strength.span)
    const phrase = intensityPhrase(strength.range)
    chips.push({ id: 'intensity', type: 'intensity', label: phrase, value: strength.range.join('-'),
      score: null, source: 'rule', span: strength.span, word: word(strength.span),
      decision: { key: 'intensity', ask: INTENSITY.question, say: 'It should be {}.', value: phrase, state: 'said',
        options: INTENSITY.levels.map((l, i) => ({ label: l, value: l, tick: INTENSITY.ticks[i] })) } })
  }

  chips.sort((a, b) => a.span![0] - b.span![0])
  const kept = chips.filter((c) => !isRemoved(c.id, removed))

  // 6. Missing context -> field blanks ("+ budget" tokens). Only once the text says something.
  if (text.trim().length >= 12) {
    const has = (t: string) => kept.some((c) => c.type === t)
    if (answers.budgetMax == null && !has('budget') && !('budgetMax' in answers.clarifications))
      blanks.push({ id: 'field:budgetMax', span: null, word: null, ...FIELD_BLANKS.budgetMax })
    if (!answers.occasion && !has('occasion'))
      blanks.push({ id: 'field:occasion', span: null, word: null, ...FIELD_BLANKS.occasion })
    if (answers.seasons.length === 0 && !has('season'))
      blanks.push({ id: 'field:seasons', span: null, word: null, ...FIELD_BLANKS.seasons })
  }

  const openVague = blanks.filter((b) => b.key === 'clarify').map((b) => b.word!)
  return {
    reading: text.trim().length < 8 ? null : buildReading(kept, answers, openVague),
    openQuestion: blanks.find((b) => b.key === 'clarify')?.question.toLowerCase() ?? null,
    chips,
    blanks,
  }
}

/** Everything the search asks for, merged from the readings (text) and the questionnaire. */
function profile(kept: Chip[], a: Answers) {
  const values = (t: string) => kept.filter((c) => c.type === t).map((c) => String(c.value))
  const audience = values('audience')
  const intensityText = values('intensity')[0] // "lo-hi" level indices
  // Decisions: note chosen/guessed for an accord, kind of evening (sets a default strength).
  const decided = (t: string) => kept.filter((c) => c.type === t && c.decision).map((c) => c.decision!.value)
  const eveningKind = decided('occasion')[0]
  const budgetReading = kept.find((c) => c.type === 'budget')
  const budgetChip = budgetReading?.value
  return {
    accords: new Set(values('accord')),
    notes: new Set([...values('note'), ...decided('accord').filter((n) => !values('accord').includes(n)), ...a.notesLiked]),
    // Refine uses the engine's 11 families; this offline catalogue still has the 9 older ones.
    families: new Set(Object.keys(a.familyPrefs).flatMap(oldFamilies)),
    // "Nice to have" (fuzzy toggle middle): counts half.
    niceFamilies: new Set(Object.keys(a.familyPrefs).filter((f) => a.familyPrefs[f] === 'nice').flatMap(oldFamilies)),
    nice: new Set(kept.filter((c) => (c.type === 'accord' || c.type === 'note') && c.importance === 'nice').map((c) => String(c.value))),
    avoid: new Set([...values('avoid'), ...a.notesAvoided]),
    seasons: a.seasons.length ? a.seasons : [...new Set(values('season'))],
    occasion: a.occasion ?? values('occasion')[0] ?? null,
    gender: a.gender ?? audience.find((v) => v !== 'gift') ?? null,
    gift: audience.includes('gift'),
    // Strength range: from the sentence, else from the kind of evening (date = moderate...).
    // Refine answer first (explicit choice), else the sentence, else the kind of evening.
    intensity: (a.intensity ? [likertToLevel(a.intensity), likertToLevel(a.intensity)] : intensityText ? intensityText.split('-').map(Number)
      : (() => { const s = EVENING_KINDS.find((k) => k.value === eveningKind)?.strength; const i = s ? INTENSITY.levels.indexOf(s) : -1; return i >= 0 ? [i, i] : null })()) as Range | null,
    longevity: (a.longevity ? [likertToLevel(a.longevity), likertToLevel(a.longevity)] : null) as Range | null,
    budget: a.budgetMax ?? (typeof budgetChip === 'number' ? budgetChip : null),
    budgetTolerance: a.budgetMax != null ? 0 : budgetReading?.tolerance ?? 0,
  }
}

/**
 * The engine's reading as one sentence, from a template (no LLM):
 * "a light, citrus, woody scent for her with bergamot, for summer, for work, under $150, no sweet".
 * Used for the "Searching for…" line AND the "Searched for: …" summary, so they always match.
 */
/**
 * The user's own words for each scent to avoid (B5, same rule as the engine's avoid_phrase): "not too
 * sweet" is kept, "hate vanilla" reads oddly alone so it becomes "no vanilla".
 */
function avoidWords(kept: Chip[]): Map<string, string> {
  return new Map(kept.filter((c) => c.type === 'avoid').map((c) => {
    const w = (c.word ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
    return [String(c.value), /^(not|no|without|nothing|never)\b/.test(w) ? w : `no ${c.value}`]
  }))
}

function buildReading(kept: Chip[], a: Answers, openVague: string[] = []): string {
  const p = profile(kept, a)
  const adjectives = [p.intensity ? intensityPhrase(p.intensity) : null, ...openVague, ...p.accords, ...[...p.families].map((f) => f.toLowerCase())]
    .filter(Boolean)
  const adj = [...new Set(adjectives)].slice(0, 4).join(', ')
  const who = p.gender === 'for women' ? 'for her' : p.gender === 'for men' ? 'for him' : p.gender === 'unisex' ? 'unisex' : null
  const rest = [adj || null, p.gift ? 'gift scent' : 'scent', who].filter(Boolean).join(' ')
  const notes = [...p.notes].slice(0, 3)
  return [
    `${/^[aeiou]/i.test(rest) ? 'an' : 'a'} ${rest}${notes.length ? ` with ${notes.join(' and ')}` : ''}`,
    p.seasons.length ? `for ${p.seasons.join(' and ')}` : null,
    p.occasion ? OCCASION_PHRASE[p.occasion] ?? `for ${p.occasion}` : null,
    p.budget != null ? `${p.budgetTolerance >= 0.5 ? 'flexibly around' : p.budgetTolerance > 0 ? 'around' : 'under'} $${p.budget}` : null,
    ...[...p.avoid].sort().map((x) => avoidWords(kept).get(x) ?? `no ${x}`),
  ].filter(Boolean).join(', ')
}

// ---------- POST /recommend ----------

const STOP = new Set(['something', 'perfume', 'scent', 'fragrance', 'with', 'that', 'this', 'for', 'and', 'the',
  'very', 'little', 'bit', 'like', 'want', 'would', 'looking', 'smell', 'smells', 'really', 'quite', 'touch'])
const tokens = (s: string) => (s.toLowerCase().match(/[\p{L}-]{4,}/gu) ?? []).filter((t) => !STOP.has(t))

export async function mockRecommend(req: RecommendRequest): Promise<RecommendResponse> {
  const [cat] = await Promise.all([load(), sleep(450)])
  const a = req.answers
  const p = profile(req.chips.kept, a)
  const familyOf = (accord: string) => cat.vocab.accords[accord] ?? null
  const wantedFamilies = new Set([...p.families, ...[...p.accords].map(familyOf).filter((f): f is string => !!f)])
  const textTokens = new Set(tokens(a.description))

  // Nothing to rank (contract v4.12, B1 and B2): same rule as the engine, with "shares a word with a
  // description" in place of its cosine. "Show the closest anyway" (req.anyway) ranks regardless.
  const wish = p.accords.size || p.notes.size || p.families.size || p.seasons.length || p.occasion || p.intensity ||
    a.emotions.length || a.emotionText.trim() || a.referencePerfume.trim()
  // Words read as a limit ("hate vanilla", "under $100") are not a wish, so they do not count here.
  let rest = a.description
  for (const c of req.chips.kept) if (c.span && ['avoid', 'budget', 'audience'].includes(c.type)) {
    const [start, end] = c.span
    rest = rest.slice(0, start) + ' '.repeat(end - start) + rest.slice(end)
  }
  const wishWords = tokens(rest)
  const close = cat.perfumes.some((x) => tokens(x.description).some((t) => wishWords.includes(t)))
  if (!req.anyway && !wish && !close) {
    const notUnderstood = p.avoid.size || p.budget != null || p.gender ? 'onlyLimits' as const : 'unreadable' as const
    return { profileSummary: `Searched for: ${buildReading(req.chips.kept, a)}.`, results: [], blanks: [],
      catalogueSize: cat.perfumes.length, relaxations: [], weights: WEIGHTS, notUnderstood }
  }

  // Budget as a fuzzy set (lib/fuzzy.ts): membership 1 inside, 0 outside, in between for a soft
  // budget a bit exceeded. Perfumes without an exact price use their tier's typical price.
  const fit = (x: Perfume) => p.budget == null ? 1
    : budgetMembership(x.price ?? TIER_PRICE[x.tier] ?? 140, p.budget, p.budgetTolerance)
  const affordable = (x: Perfume) => fit(x) > 0
  // Rejected: the avoided note is in it, the avoided accord is among its 4 main accords, or one of its
  // 3 main accords belongs to the same family (no "sweet" also means no vanilla-first perfume).
  const rejected = (x: Perfume) => [...p.avoid].some((v) => {
    const fam = familyOf(v)
    return x.notes.includes(v) || x.accords.slice(0, 4).includes(v) ||
      (!!fam && x.accords.slice(0, 3).some((acc) => familyOf(acc) === fam))
  })
  let pool = cat.perfumes.filter((x) => affordable(x) && !rejected(x))
  const softAvoid = pool.length < 3 // too strict: keep rejected ones, with a penalty instead
  if (softAvoid) pool = cat.perfumes.filter(affordable)

  const scored = pool.map((x) => {
    // "Semantic" part (stand-in for SBERT cosine): wanted accords (stronger when listed first),
    // wanted notes, and words shared between the description and the perfume's text.
    // Weighted means: a "nice to have" accord or note weighs half of a "must have" one.
    const w = (v: string) => (p.nice.has(v) ? 0.5 : 1)
    const wsum = (set: Set<string>) => [...set].reduce((s, v) => s + w(v), 0)
    const accordScore = p.accords.size
      ? [...p.accords].reduce((s, acc) => {
          const i = x.accords.indexOf(acc)
          const fam = familyOf(acc)
          return s + w(acc) * (i >= 0 ? 1 - i * 0.07 : fam && (fam === x.family || fam === x.family2) ? 0.4 : 0)
        }, 0) / wsum(p.accords)
      : 0
    const noteScore = p.notes.size ? [...p.notes].reduce((s, n) => s + (x.notes.includes(n) ? w(n) : 0), 0) / wsum(p.notes) : 0
    const own = new Set(tokens(`${x.description} ${x.accords.join(' ')} ${x.notes.join(' ')}`))
    const shared = [...textTokens].filter((t) => own.has(t)).length
    const wordScore = Math.min(1, shared / Math.max(3, textTokens.size * 0.5))
    const description = p.accords.size || p.notes.size
      ? Math.min(1, 0.55 * accordScore + 0.3 * noteScore + 0.15 * wordScore + (p.accords.size && !p.notes.size ? 0.3 * accordScore : 0))
      : 0.2 + 0.6 * wordScore

    const breakdown = {
      description: Math.round(description * 100) / 100,
      // A "nice to have" family (Refine toggle middle) gives at most 0.75 instead of 1.
      family: !wantedFamilies.size ? null : (wantedFamilies.has(x.family) ? 1 : x.family2 && wantedFamilies.has(x.family2) ? 0.6 : 0)
        * (p.niceFamilies.has(x.family) ? 0.75 : 1),
      emotion: !a.emotions.length ? null
        : a.emotions.filter((e) => (EMOTION_ACCORDS[e] ?? []).some((acc) => x.accords.includes(acc))).length / a.emotions.length,
      occasion: !p.occasion ? null : x.occasion.includes(p.occasion) ? 1 : 0,
      season: !p.seasons.length ? null : p.seasons.filter((s) => x.seasons.includes(s)).length / p.seasons.length,
      // "Strength & wear": fuzzy level fit (1 inside the range, 0.5 next to it), intensity and the
      // longevity ESTIMATE averaged when both are asked.
      intensity: (() => {
        const fits = [
          p.intensity ? levelFit(INTENSITY.levels.indexOf(x.intensity), p.intensity) : null,
          p.longevity ? levelFit(LONGEVITY.levels.indexOf(x.longevity), p.longevity) : null,
        ].filter((f): f is number => f != null)
        return fits.length ? fits.reduce((a, b) => a + b, 0) / fits.length : null
      })(),
    }
    // Weighted mean over the categories the user asked about (null = not asked, left out),
    // with the real engine's weights (engine/perfume_engine.py, WEIGHTS).
    const asked = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).filter((k) => breakdown[k] != null)
    const total = asked.reduce((s, k) => s + WEIGHTS[k], 0)
    // Points of each signal (contract v4.10): share of the asked weights x coverage score.
    const points = (k: keyof typeof WEIGHTS) => breakdown[k] == null ? null : Math.round((WEIGHTS[k] / total) * (breakdown[k] ?? 0) * 1000) / 1000
    const contributions = { description: points('description'), family: points('family'), emotion: points('emotion'),
      occasion: points('occasion'), season: points('season'), intensity: points('intensity') }
    let score = asked.reduce((s, k) => s + WEIGHTS[k] * (breakdown[k] ?? 0), 0) / total
    const adjustments: Adjustment[] = []
    const mu = fit(x)
    if (mu < 1) adjustments.push({ reason: 'budget', factor: Math.round(budgetFactor(mu) * 100) / 100 }) // a bit over a soft budget
    if (p.gender && p.gender !== 'unisex' && x.gender !== 'unisex' && x.gender !== p.gender) adjustments.push({ reason: 'gender', factor: 0.7 })
    if (softAvoid && rejected(x)) adjustments.push({ reason: 'avoid', factor: 0.5 })
    for (const adj of adjustments) score *= adj.factor

    const matched = [...[...p.accords].filter((acc) => x.accords.includes(acc)), ...[...p.notes].filter((n) => x.notes.includes(n))]
    const rec: Recommendation = {
      id: x.id, name: x.name, brand: x.brand, family: x.family, price: x.price, priceTier: x.tier, budgetFit: mu, image: x.image,
      score: Math.round(score * 100) / 100, breakdown, contributions, adjustments, matched: matched.slice(0, 5),
      explanation: explain(x, matched, p.seasons, p.occasion, p.avoid, avoidWords(req.chips.kept)) +
        (mu < 1 ? ` A bit over your budget (${x.price != null ? `$${Math.round(x.price)}` : `${x.tier} range`} vs around $${p.budget}), kept because it matches well.` : ''),
    }
    return rec
  })
    .sort((m, n) => n.score - m.score)
    .slice(0, 3)

  // "Leaving Blanks": ask only what is still unknown and would change the ranking.
  const blanks: Blank[] = []
  if (p.budget == null && !req.chips.kept.some((c) => c.type === 'budget') && !('budgetMax' in a.clarifications))
    blanks.push({ id: 'field:budgetMax', span: null, word: null, ...FIELD_BLANKS.budgetMax })
  if (!p.occasion) blanks.push({ id: 'field:occasion', span: null, word: null, ...FIELD_BLANKS.occasion })
  if (!p.seasons.length) blanks.push({ id: 'field:seasons', span: null, word: null, ...FIELD_BLANKS.seasons })

  return { profileSummary: `Searched for: ${buildReading(req.chips.kept, a)}.`, results: scored, blanks,
    catalogueSize: cat.perfumes.length, relaxations: [], weights: WEIGHTS, notUnderstood: null } // the offline demo does not suggest relaxations
}

/** Family -> adjective for the explanation sentence ("a floral scent"). */
const FAMILY_ADJ: Record<string, string> = {
  'Citrus & Fresh': 'fresh citrus', Aquatic: 'aquatic', Floral: 'floral', Fruity: 'fruity', Gourmand: 'gourmand',
  'Amber & Spicy': 'warm spicy', Woody: 'woody', Aromatic: 'aromatic', 'Leather & Smoky': 'leathery, smoky',
}

/** Template-based explanation, like the brief asks (rules, no LLM). */
function explain(x: Perfume, matched: string[], seasons: string[], occasion: string | null, avoid: Set<string>,
  words: Map<string, string>): string {
  const family = FAMILY_ADJ[x.family] ?? x.family.toLowerCase()
  const first = matched.length
    ? `Matches your wish for ${matched.slice(0, 2).join(' and ')}: a ${family} scent`
    : `A ${family} scent close to your description`
  const accords = ` with ${x.accords.slice(0, 3).join(', ')} accords.`
  const notesShown = [...new Set([...matched.filter((m) => x.notes.includes(m)), ...x.notes])].slice(0, 3)
  const notes = ` Notes of ${notesShown.slice(0, -1).join(', ')}${notesShown.length > 1 ? ' and ' : ''}${notesShown.at(-1)}.`
  const fitSeasons = seasons.filter((s) => x.seasons.includes(s))
  const context = occasion && x.occasion.includes(occasion)
    ? ` Made ${OCCASION_PHRASE[occasion] ?? `for ${occasion}`}${fitSeasons.length ? `, in ${fitSeasons.join(' and ')}` : ''}.`
    : fitSeasons.length ? ` Best in ${fitSeasons.join(' and ')}.` : ''
  // What to avoid, in the user's words. This catalogue has no accord strengths: present or absent only.
  const av = [...avoid].sort().map((v) => {
    const said = cap(words.get(v) ?? `no ${v}`)
    const has = x.accords.includes(v) || x.notes.includes(v)
    return ` \u201c${said}\u201d: ${has ? `${v} is in it, so it was ranked lower` : `no ${v} in it`}.`
  }).join('')
  return cap(`${first}${accords}${notes}${context}${av}`)
}
