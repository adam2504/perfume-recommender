// MOCK engine, so the UI can be built before the real one exists.
// Everything here is fake example data and naive keyword matching, NOT the real NLP.
// The real engine (embeddings + cosine similarity) replaces this behind the same contract.

import type {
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

// ---------- Fake catalogue (example data, fictional perfumes) ----------

interface MockPerfume {
  id: string
  name: string
  brand: string
  family: string
  price: number
  notes: string[]
  emotions: string[]
  occasion: string
  seasons: string[]
  intensity: number // 1..5
}

const CATALOGUE: MockPerfume[] = [
  { id: 'm1', name: 'Mock Office Citrus', brand: 'Example House', family: 'citrus', price: 65,
    notes: ['bergamot', 'lemon', 'neroli', 'cedar'], emotions: ['energetic', 'confident'],
    occasion: 'daily / work', seasons: ['spring', 'summer'], intensity: 2 },
  { id: 'm2', name: 'Mock Velvet Night', brand: 'Example House', family: 'amber', price: 120,
    notes: ['vanilla', 'amber', 'tonka', 'patchouli'], emotions: ['seductive', 'mysterious'],
    occasion: 'evening / date', seasons: ['autumn', 'winter'], intensity: 5 },
  { id: 'm3', name: 'Mock Quiet Woods', brand: 'Sample Atelier', family: 'woody', price: 90,
    notes: ['cedar', 'vetiver', 'iris', 'musk'], emotions: ['elegant', 'calm'],
    occasion: 'daily / work', seasons: ['autumn', 'spring'], intensity: 3 },
  { id: 'm4', name: 'Mock Sea Breeze', brand: 'Sample Atelier', family: 'aquatic', price: 55,
    notes: ['sea salt', 'grapefruit', 'mint', 'ambergris'], emotions: ['joyful', 'energetic'],
    occasion: 'sport / casual', seasons: ['summer'], intensity: 2 },
  { id: 'm5', name: 'Mock White Petals', brand: 'Demo Parfums', family: 'floral', price: 80,
    notes: ['jasmine', 'peony', 'pear', 'white musk'], emotions: ['elegant', 'joyful'],
    occasion: 'gift', seasons: ['spring', 'summer'], intensity: 3 },
  { id: 'm6', name: 'Mock Cocoa Fire', brand: 'Demo Parfums', family: 'gourmand', price: 70,
    notes: ['cocoa', 'caramel', 'vanilla', 'cinnamon'], emotions: ['cozy', 'seductive'],
    occasion: 'evening / date', seasons: ['winter'], intensity: 4 },
  { id: 'm7', name: 'Mock Green Garden', brand: 'Sample Atelier', family: 'green', price: 75,
    notes: ['fig leaf', 'galbanum', 'tomato leaf', 'vetiver'], emotions: ['calm', 'joyful'],
    occasion: 'daily / work', seasons: ['spring', 'summer'], intensity: 2 },
  { id: 'm8', name: 'Mock Clean Linen', brand: 'Example House', family: 'musky', price: 48,
    notes: ['aldehydes', 'white musk', 'cotton flower', 'iris'], emotions: ['calm', 'elegant'],
    occasion: 'gift', seasons: ['spring', 'summer', 'autumn'], intensity: 1 },
]

// ---------- Tiny "NLP" lexicons (stand-ins for embeddings) ----------

/** word in the text -> accord. Fake similarity score per accord. */
const ACCORD_WORDS: Record<string, string> = {
  citrus: 'citrus', citrusy: 'citrus', lemon: 'citrus', bergamot: 'citrus', orange: 'citrus',
  woody: 'woody', boisé: 'woody', wood: 'woody', cedar: 'woody',
  floral: 'floral', flower: 'floral', florales: 'floral', rose: 'floral', jasmine: 'floral',
  sea: 'aquatic', ocean: 'aquatic', aquatic: 'aquatic', marine: 'aquatic',
  vanilla: 'gourmand', sweet: 'gourmand', sucré: 'gourmand', chocolate: 'gourmand',
  spicy: 'amber', amber: 'amber', musk: 'musky', musky: 'musky', clean: 'musky', green: 'green',
}

/**
 * Vague words: the engine cannot rank on them alone, so it asks "what kind of X?".
 * Options map to accords (the value is what the engine will use).
 */
const VAGUE_WORDS: Record<string, Pick<Blank, 'question' | 'options'>> = {
  fresh: {
    question: 'What kind of fresh?',
    options: [
      { label: 'Citrus', value: 'citrus', hint: 'lemon, bergamot, grapefruit', text: 'citrusy' },
      { label: 'Aquatic', value: 'aquatic', hint: 'sea breeze, salt, ozone', text: 'aquatic' },
      { label: 'Green', value: 'green', hint: 'cut grass, leaves, fig', text: 'green' },
      { label: 'Clean and airy', value: 'musky', hint: 'soap, linen, white musk', text: 'clean' },
    ],
  },
  warm: {
    question: 'What kind of warm?',
    options: [
      { label: 'Spicy amber', value: 'amber', hint: 'cinnamon, amber, resin', text: 'spicy' },
      { label: 'Woody', value: 'woody', hint: 'sandalwood, cedar', text: 'woody' },
      { label: 'Sweet', value: 'gourmand', hint: 'vanilla, tonka, caramel', text: 'sweet' },
    ],
  },
  elegant: {
    question: 'Elegant how?',
    options: [
      { label: 'Powdery floral', value: 'floral', hint: 'iris, violet, rose', text: 'floral' },
      { label: 'Refined woods', value: 'woody', hint: 'vetiver, cedar', text: 'woody' },
      { label: 'Clean musk', value: 'musky', hint: 'white musk, aldehydes', text: 'musky' },
    ],
  },
}
VAGUE_WORDS.frais = VAGUE_WORDS.fresh

/** Phrases that put the following word in the "avoid" list. */
const NEGATIONS = /\b(?:not too|not|no|without|pas trop|sans)\s+(\w+)/gi

const OCCASION_WORDS: Record<string, string> = {
  office: 'daily / work', work: 'daily / work', everyday: 'daily / work', bureau: 'daily / work',
  evening: 'evening / date', date: 'evening / date', night: 'evening / date', soirée: 'evening / date',
  gift: 'gift', cadeau: 'gift', sport: 'sport / casual', gym: 'sport / casual',
}
/** Occasion value -> natural phrase for the reading sentence. */
const OCCASION_PHRASE: Record<string, string> = {
  'daily / work': 'for every day', 'evening / date': 'for the evening', 'sport / casual': 'for sport',
}
const AUDIENCE_WORDS: Record<string, string> = {
  girlfriend: 'For her', wife: 'For her', her: 'For her', mother: 'For her', sister: 'For her',
  boyfriend: 'For him', husband: 'For him', him: 'For him', father: 'For him', brother: 'For him',
}
const SEASONS = ['spring', 'summer', 'autumn', 'winter']

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Every whole-word occurrence of the lexicon in the text, with its character range. */
function findWords(text: string, words: string[]): { word: string; span: Span }[] {
  const out: { word: string; span: Span }[] = []
  for (const w of words) {
    const re = new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, 'giu')
    for (const m of text.matchAll(re)) out.push({ word: w, span: [m.index, m.index + m[0].length] })
  }
  return out.sort((a, b) => a.span[0] - b.span[0])
}

const inside = (s: Span, ranges: Span[]) => ranges.some((r) => s[0] >= r[0] && s[1] <= r[1])

// ---------- Blanks for questionnaire fields that are still empty ----------

/** Occasion value -> phrase appended by the "+ occasion" token (must be readable by OCCASION_WORDS). */
const OCCASION_PHRASES: Record<string, string> = {
  'daily / work': 'for work', 'evening / date': 'for the evening', gift: 'as a gift', 'sport / casual': 'for sport',
}

const FIELD_BLANKS: Record<'budgetMax' | 'occasion' | 'seasons', Omit<Blank, 'id' | 'span' | 'word'>> = {
  budgetMax: {
    key: 'budgetMax', label: 'Budget', question: 'Budget up to…',
    options: [
      { label: '≤ 50 €', value: 50, text: 'under 50€' }, { label: '≤ 80 €', value: 80, text: 'under 80€' },
      { label: '≤ 120 €', value: 120, text: 'under 120€' }, { label: 'No limit', value: null, text: 'no budget limit' },
    ],
  },
  occasion: {
    key: 'occasion', label: 'Occasion', question: 'Mostly for…',
    options: Object.entries(OCCASION_PHRASES).map(([o, text]) => ({ label: o, value: o, text })),
  },
  seasons: {
    key: 'seasons', label: 'Season', question: 'Worn in…',
    options: SEASONS.map((s) => ({ label: s, value: s, text: `for ${s}` })),
  },
}

// Options of an understood word: the text REPLACES the word itself.
const SEASON_WORD_OPTIONS = SEASONS.map((s) => ({ label: s, value: s, text: s }))
const OCCASION_WORD_OPTIONS = [
  { label: 'daily / work', value: 'daily / work', text: 'work' },
  { label: 'evening / date', value: 'evening / date', text: 'evening' },
  { label: 'gift', value: 'gift', text: 'gift' },
  { label: 'sport / casual', value: 'sport / casual', text: 'sport' },
]
const BUDGET_WORD_OPTIONS: BlankOption[] = [
  ...[50, 80, 120].map((v) => ({ label: `≤ ${v} €`, value: v, text: `under ${v}€` })),
  { label: 'No limit', value: null, text: 'no budget limit' },
]

// ---------- POST /interpret ----------

const FAMILY_TEXT: Record<string, string> = {
  citrus: 'citrusy', floral: 'floral', woody: 'woody', amber: 'amber', aquatic: 'aquatic',
  gourmand: 'sweet', green: 'green', musky: 'musky',
}
const FAMILY_OPTIONS = Object.entries(FAMILY_TEXT).map(([f, text]) => ({ label: f, value: f, text }))

export async function mockInterpret({ text, answers, removed }: InterpretRequest): Promise<InterpretResponse> {
  await sleep(120) // simulate network latency so loading states are visible
  const chips: Chip[] = []
  const blanks: Blank[] = []
  const word = (span: Span) => text.slice(span[0], span[1])

  // 1. Negations first: "not too sweet" -> avoid reading. Words inside are not read as wishes.
  const negRanges: Span[] = []
  for (const m of text.matchAll(NEGATIONS)) {
    if (/^(budget|limit)$/i.test(m[1])) continue // "no budget limit" is a budget, not something to avoid
    const span: Span = [m.index, m.index + m[0].length]
    negRanges.push(span)
    const target = ACCORD_WORDS[m[1].toLowerCase()] ?? m[1].toLowerCase()
    chips.push({ id: `avoid:${target}`, type: 'avoid', label: `No ${target}`, value: target, score: null,
      source: 'rule', span, word: word(span), key: null, options: [] })
  }

  // 2. Vague words -> a blank, unless the user already clarified (or skipped) them.
  for (const { word: w, span } of findWords(text, Object.keys(VAGUE_WORDS))) {
    if (inside(span, negRanges)) continue
    // Already clarified IN THE TEXT: an accord word right before it ("aquatic fresh").
    const before = /(\p{L}+)[\s,]*$/u.exec(text.slice(0, span[0]))?.[1].toLowerCase()
    if (before && before in ACCORD_WORDS) continue
    const key = w.toLowerCase()
    if (key in answers.clarifications) {
      const v = answers.clarifications[key]
      if (v) chips.push({ id: `clarify:${key}`, type: 'accord', label: v, value: v, score: 0.9,
        source: 'embedding', span, word: word(span), key: 'clarify', options: VAGUE_WORDS[key].options })
      continue
    }
    blanks.push({ id: `clarify:${key}`, key: 'clarify', label: `Kind of ${key}`, word: key, span, ...VAGUE_WORDS[key] })
  }

  // 3. Accord words -> "embedding" readings (fake cosine score, deterministic).
  //    A family the user picked for this word (clarifications) replaces the automatic one.
  for (const { word: w, span } of findWords(text, Object.keys(ACCORD_WORDS))) {
    if (inside(span, negRanges)) continue
    const auto = ACCORD_WORDS[w]
    const chosen = answers.clarifications[w]
    const v = chosen ?? auto
    chips.push({ id: `accord:${w}`, type: 'accord', label: v, value: v,
      score: chosen ? 1 : Math.round((0.62 + (auto.length % 5) * 0.06) * 100) / 100,
      source: 'embedding', span, word: word(span), key: 'clarify', options: FAMILY_OPTIONS })
  }

  // 4. Rule readings. An answer given explicitly (questionnaire, blank, popover) beats the text.
  for (const { word: w, span } of findWords(text, Object.keys(OCCASION_WORDS))) {
    const v = answers.occasion ?? OCCASION_WORDS[w]
    chips.push({ id: `occasion:${w}`, type: 'occasion', label: v, value: v, score: null, source: 'rule',
      span, word: word(span), key: 'occasion', options: OCCASION_WORD_OPTIONS })
  }
  for (const { word: w, span } of findWords(text, Object.keys(AUDIENCE_WORDS))) {
    const v = AUDIENCE_WORDS[w]
    chips.push({ id: `audience:${w}`, type: 'audience', label: v, value: v, score: null, source: 'rule',
      span, word: word(span), key: null, options: [] })
  }
  for (const { word: w, span } of findWords(text, SEASONS)) {
    const v = answers.seasons[0] ?? w
    chips.push({ id: `season:${w}`, type: 'season', label: v, value: v, score: null, source: 'rule',
      span, word: word(span), key: 'seasons', options: SEASON_WORD_OPTIONS })
  }
  const noLimit = /no budget limit|any budget|sans limite/i.exec(text)
  if (noLimit) {
    const span: Span = [noLimit.index, noLimit.index + noLimit[0].length]
    chips.push({ id: 'budget', type: 'budget', label: 'No limit', value: 'none', score: null, source: 'rule',
      span, word: word(span), key: 'budgetMax', options: BUDGET_WORD_OPTIONS })
  }
  const budget = noLimit ? null : /(?:under|below|moins de|max|up to)\s*(\d{2,4})\s*(?:€|eur|euros)?|(\d{2,4})\s*(?:€|eur|euros)/i.exec(text)
  if (budget) {
    const v = answers.budgetMax ?? Number(budget[1] ?? budget[2])
    const span: Span = [budget.index, budget.index + budget[0].length]
    chips.push({ id: 'budget', type: 'budget', label: `≤ ${v} €`, value: v, score: null, source: 'rule',
      span, word: word(span), key: 'budgetMax', options: BUDGET_WORD_OPTIONS })
  }

  const kept = chips.filter((c) => !removed.includes(c.id))

  // 5. Missing context -> field blanks ("+ budget" tokens). Only once the text says something.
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

/**
 * The engine's reading as one sentence, from a template (no LLM):
 * "a fresh, citrus gift scent for her, for summer, under 80 €, no gourmand".
 * Used for the "Searching for…" line AND the "Searched for: …" summary, so they always match.
 */
function buildReading(kept: Chip[], a: Answers, openVague: string[] = []): string {
  const accords = [
    ...openVague,
    ...kept.filter((c) => c.type === 'accord').map((c) => String(c.value)),
    ...a.families,
  ]
  const adjectives = [...new Set(accords)].slice(0, 3).join(', ')
  const occasion = a.occasion ?? (kept.find((c) => c.type === 'occasion')?.value as string | undefined)
  const audience = kept.find((c) => c.type === 'audience')?.label.toLowerCase()
  const seasons = a.seasons.length ? a.seasons : kept.filter((c) => c.type === 'season').map((c) => String(c.value))
  const budgetChip = kept.find((c) => c.type === 'budget')?.value
  const budget = a.budgetMax ?? (typeof budgetChip === 'number' ? budgetChip : undefined)
  const avoid = kept.filter((c) => c.type === 'avoid').map((c) => `no ${c.value}`)

  const rest = [adjectives || null, occasion === 'gift' ? 'gift scent' : 'scent', audience ?? null].filter(Boolean).join(' ')
  const head = `${/^[aeiou]/i.test(rest) ? 'an' : 'a'} ${rest}`
  return [
    head,
    seasons.length ? `for ${seasons.join(' and ')}` : null,
    occasion && occasion !== 'gift' ? OCCASION_PHRASE[occasion] ?? `for ${occasion}` : null,
    budget != null ? `under ${budget} €` : null,
    ...avoid,
  ].filter(Boolean).join(', ')
}

// ---------- POST /recommend ----------

/** Share of `wanted` items present in `have`, in [0, 1]. 0.5 when nothing is wanted (neutral). */
const overlap = (wanted: string[], have: string[]) =>
  wanted.length === 0 ? 0.5 : wanted.filter((w) => have.includes(w)).length / wanted.length

export async function mockRecommend(req: RecommendRequest): Promise<RecommendResponse> {
  await sleep(450)
  const a = req.answers
  const words = a.description.toLowerCase()
  const kept = req.chips.kept

  // Merge what the text says (kept chips) with what the questionnaire says.
  const accords = new Set([
    ...kept.filter((c) => c.type === 'accord').map((c) => String(c.value)),
    ...Object.values(a.clarifications).filter((v): v is string => !!v),
  ])
  const avoid = new Set(kept.filter((c) => c.type === 'avoid').map((c) => String(c.value)))
  const occasion = a.occasion ?? (kept.find((c) => c.type === 'occasion')?.value as string | undefined)
  const seasons = a.seasons.length ? a.seasons : kept.filter((c) => c.type === 'season').map((c) => String(c.value))
  // Budget reading: a number, or 'none' for "no budget limit" (answered, no filter).
  const budgetChip = kept.find((c) => c.type === 'budget')?.value
  const maxPrice = a.budgetMax ?? (typeof budgetChip === 'number' ? budgetChip : Infinity)

  const scored: Recommendation[] = CATALOGUE
    // Hard constraints: budget, and families the user explicitly rejected.
    .filter((p) => p.price <= maxPrice && !avoid.has(p.family))
    .map((p) => {
      const breakdown = {
        // Fake "semantic" score: accords understood + notes named in the text.
        description: Math.min(1, (accords.has(p.family) ? 0.7 : 0.15) +
          p.notes.filter((n) => words.includes(n)).length * 0.15),
        family: overlap(a.families, [p.family]),
        emotion: overlap(a.emotions, p.emotions),
        occasion: occasion ? Number(occasion === p.occasion) : 0.5,
        season: overlap(seasons, p.seasons),
        intensity: a.intensity ? 1 - Math.abs(a.intensity - p.intensity) / 4 : 0.5,
      }
      // Weighted sum. The real weights must be justified in the report.
      const score =
        0.4 * breakdown.description + 0.15 * breakdown.family + 0.15 * breakdown.emotion +
        0.1 * breakdown.occasion + 0.1 * breakdown.season + 0.1 * breakdown.intensity
      const matched = [p.family, ...p.notes].filter((n) => accords.has(n) || words.includes(n) || a.families.includes(n))
      return {
        id: p.id, name: p.name, brand: p.brand, family: p.family, price: p.price,
        score: Math.round(score * 100) / 100, breakdown, matched,
        explanation: explain(p, accords, occasion, avoid),
      }
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, 3)

  // "Leaving Blanks": ask only what is still unknown and would change the ranking.
  const blanks: Blank[] = []
  if (a.budgetMax == null && budgetChip == null && !('budgetMax' in a.clarifications))
    blanks.push({ id: 'field:budgetMax', span: null, word: null, ...FIELD_BLANKS.budgetMax })
  if (!occasion) blanks.push({ id: 'field:occasion', span: null, word: null, ...FIELD_BLANKS.occasion })
  if (seasons.length === 0) blanks.push({ id: 'field:seasons', span: null, word: null, ...FIELD_BLANKS.seasons })

  return { profileSummary: `Searched for: ${buildReading(kept, a)}.`, results: scored, blanks,
    catalogueSize: CATALOGUE.length }
}

/** Template-based explanation, like the brief asks (rules, no LLM). */
function explain(p: MockPerfume, accords: Set<string>, occasion: string | undefined, avoid: Set<string>): string {
  const first = accords.has(p.family)
    ? `Matches your wish for a ${p.family} scent`
    : `A ${p.family} scent close to your description`
  const notes = ` (${p.notes.slice(0, 3).join(', ')})`
  const occ = occasion && occasion === p.occasion ? `, made for ${occasion}` : ''
  const av = avoid.size ? `. Nothing ${[...avoid].join(' or ')}` : ''
  return `${first}${notes}${occ}${av}.`
}
