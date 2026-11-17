// MOCK engine, so the UI can be built before the real one exists.
// Everything here is fake example data and naive keyword matching, NOT the real NLP.
// The real engine (embeddings + cosine similarity) replaces this behind the same contract.

import type {
  Blank,
  Chip,
  Intent,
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
  spicy: 'amber', amber: 'amber', musk: 'musky', clean: 'musky', green: 'green',
}

/**
 * Vague words: the engine cannot rank on them alone, so it asks "what kind of X?".
 * Options map to accords (the value is what the engine will use).
 */
const VAGUE_WORDS: Record<string, Pick<Blank, 'question' | 'options'>> = {
  fresh: {
    question: 'What kind of fresh?',
    options: [
      { label: 'Citrus', value: 'citrus', hint: 'lemon, bergamot, grapefruit' },
      { label: 'Aquatic', value: 'aquatic', hint: 'sea breeze, salt, ozone' },
      { label: 'Green', value: 'green', hint: 'cut grass, leaves, fig' },
      { label: 'Clean and airy', value: 'musky', hint: 'soap, linen, white musk' },
    ],
  },
  warm: {
    question: 'What kind of warm?',
    options: [
      { label: 'Spicy amber', value: 'amber', hint: 'cinnamon, amber, resin' },
      { label: 'Woody', value: 'woody', hint: 'sandalwood, cedar' },
      { label: 'Sweet', value: 'gourmand', hint: 'vanilla, tonka, caramel' },
    ],
  },
  elegant: {
    question: 'Elegant how?',
    options: [
      { label: 'Powdery floral', value: 'floral', hint: 'iris, violet, rose' },
      { label: 'Refined woods', value: 'woody', hint: 'vetiver, cedar' },
      { label: 'Clean musk', value: 'musky', hint: 'white musk, aldehydes' },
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
/** Occasion value -> natural phrase for the intent sentence. */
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

const FIELD_BLANKS: Record<'budgetMax' | 'occasion' | 'seasons', Omit<Blank, 'id' | 'span' | 'word'>> = {
  budgetMax: {
    key: 'budgetMax', label: 'Budget', question: 'Budget up to…',
    options: [
      { label: '≤ 50 €', value: 50 }, { label: '≤ 80 €', value: 80 },
      { label: '≤ 120 €', value: 120 }, { label: 'No limit', value: null },
    ],
  },
  occasion: {
    key: 'occasion', label: 'Occasion', question: 'Mostly for…',
    options: ['daily / work', 'evening / date', 'gift', 'sport / casual'].map((o) => ({ label: o, value: o })),
  },
  seasons: {
    key: 'seasons', label: 'Season', question: 'Worn in…',
    options: SEASONS.map((s) => ({ label: s, value: s })),
  },
}

// ---------- POST /interpret ----------

export async function mockInterpret({ text, answers }: InterpretRequest): Promise<InterpretResponse> {
  await sleep(120) // simulate network latency so loading states are visible
  const chips: Chip[] = []
  const blanks: Blank[] = []

  // 1. Negations first: "not too sweet" -> avoid chip. Words inside are not read as wishes.
  const negRanges: Span[] = []
  for (const m of text.matchAll(NEGATIONS)) {
    const span: Span = [m.index, m.index + m[0].length]
    negRanges.push(span)
    const target = ACCORD_WORDS[m[1].toLowerCase()] ?? m[1].toLowerCase()
    chips.push({ id: `avoid:${target}`, type: 'avoid', label: `No ${target}`, value: target,
      score: null, source: 'rule', span })
  }

  // 2. Vague words -> a blank, unless the user already clarified (or skipped) them.
  for (const { word, span } of findWords(text, Object.keys(VAGUE_WORDS))) {
    if (inside(span, negRanges)) continue
    const key = word.toLowerCase()
    if (key in answers.clarifications) {
      const v = answers.clarifications[key]
      if (v) chips.push({ id: `clarify:${key}`, type: 'accord', label: `${key}: ${v}`, value: v,
        score: 0.9, source: 'embedding', span })
      continue
    }
    blanks.push({ id: `clarify:${key}`, key: 'clarify', label: `Kind of ${key}`, word: key, span,
      ...VAGUE_WORDS[key] })
  }

  // 3. Accord words -> "embedding" chips (fake cosine score, deterministic).
  const seen = new Set(chips.map((c) => c.id))
  for (const { word, span } of findWords(text, Object.keys(ACCORD_WORDS))) {
    const accord = ACCORD_WORDS[word]
    if (inside(span, negRanges) || seen.has(`accord:${accord}`)) continue
    seen.add(`accord:${accord}`)
    chips.push({ id: `accord:${accord}`, type: 'accord', label: accord, value: accord,
      score: Math.round((0.62 + (accord.length % 5) * 0.06) * 100) / 100, source: 'embedding', span })
  }

  // 4. Rule chips: occasion, audience, season, budget.
  // An occasion chosen explicitly (questionnaire or "Did you mean…") beats the one read in the text.
  if (answers.occasion) {
    seen.add('occasion:*')
    chips.push({ id: `occasion:${answers.occasion}`, type: 'occasion', label: `Occasion: ${answers.occasion}`,
      value: answers.occasion, score: null, source: 'rule', span: null })
  }
  for (const { word, span } of findWords(text, Object.keys(OCCASION_WORDS))) {
    const v = OCCASION_WORDS[word]
    if (!seen.has('occasion:*') && !seen.has(`occasion:${v}`)) {
      seen.add(`occasion:${v}`)
      chips.push({ id: `occasion:${v}`, type: 'occasion', label: `Occasion: ${v}`, value: v, score: null, source: 'rule', span })
    }
  }
  for (const { word, span } of findWords(text, Object.keys(AUDIENCE_WORDS))) {
    const v = AUDIENCE_WORDS[word]
    if (!seen.has(`audience:${v}`)) {
      seen.add(`audience:${v}`)
      chips.push({ id: `audience:${v}`, type: 'audience', label: v, value: v, score: null, source: 'rule', span })
    }
  }
  for (const { word, span } of findWords(text, SEASONS)) {
    chips.push({ id: `season:${word}`, type: 'season', label: word, value: word, score: null, source: 'rule', span })
  }
  const budget = /(?:under|below|moins de|max|up to)\s*(\d{2,4})\s*(?:€|eur|euros)?|(\d{2,4})\s*(?:€|eur|euros)/i.exec(text)
  if (budget) {
    const v = Number(budget[1] ?? budget[2])
    chips.push({ id: 'budget', type: 'budget', label: `≤ ${v} €`, value: v, score: null, source: 'rule',
      span: [budget.index, budget.index + budget[0].length] })
  }

  // 5. Missing context -> field blanks. Only once the text says something.
  if (text.trim().length >= 12) {
    const has = (t: string) => chips.some((c) => c.type === t)
    if (answers.budgetMax == null && !has('budget') && !('budgetMax' in answers.clarifications))
      blanks.push({ id: 'field:budgetMax', span: null, word: null, ...FIELD_BLANKS.budgetMax })
    if (!answers.occasion && !has('occasion'))
      blanks.push({ id: 'field:occasion', span: null, word: null, ...FIELD_BLANKS.occasion })
    if (answers.seasons.length === 0 && !has('season'))
      blanks.push({ id: 'field:seasons', span: null, word: null, ...FIELD_BLANKS.seasons })
  }

  return { intent: buildIntent(text, chips, blanks), chips, blanks }
}

/** "a fresh gift scent for her" + "what kind of fresh?". Rule-based sentence template. */
function buildIntent(text: string, chips: Chip[], blanks: Blank[]): Intent | null {
  if (text.trim().length < 8) return null
  const vague = blanks.filter((b) => b.key === 'clarify').map((b) => b.word!)
  const accords = chips.filter((c) => c.type === 'accord').map((c) => String(c.value))
  const adjectives = [...new Set([...vague, ...accords])].slice(0, 2).join(', ')
  const occasion = chips.find((c) => c.type === 'occasion')?.value
  const audience = chips.find((c) => c.type === 'audience')?.label.toLowerCase()
  const season = chips.find((c) => c.type === 'season')?.value

  const parts = [
    'a',
    adjectives || null,
    occasion === 'gift' ? 'gift scent' : 'scent',
    audience ?? null,
    season ? `for ${season}` : occasion && occasion !== 'gift' ? OCCASION_PHRASE[String(occasion)] ?? `for ${occasion}` : null,
  ].filter(Boolean)

  return {
    text: parts.join(' '),
    openQuestion: blanks.find((b) => b.key === 'clarify')?.question.toLowerCase() ?? null,
    // Alternatives = other readings. Picking one patches the answers.
    alternatives: [
      { label: 'something for every day', patch: { occasion: 'daily / work' } },
      { label: 'something for the evening', patch: { occasion: 'evening / date' } },
      { label: 'a gift', patch: { occasion: 'gift' } },
    ].filter((a) => a.patch.occasion !== occasion),
  }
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
  const budgetChip = kept.find((c) => c.type === 'budget')?.value as number | undefined
  const maxPrice = a.budgetMax ?? budgetChip ?? Infinity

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

  return { profileSummary: summarise(accords, avoid, occasion, seasons, maxPrice), results: scored, blanks,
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

/** Rule-based profile summary. */
function summarise(accords: Set<string>, avoid: Set<string>, occasion: string | undefined, seasons: string[], max: number): string {
  const parts = [
    accords.size ? `${[...accords].join(', ')} scents` : 'a scent close to your description',
    seasons.length ? `for ${seasons.join(' and ')}` : null,
    occasion ? `for ${occasion}` : null,
    avoid.size ? `nothing ${[...avoid].join(' or ')}` : null,
    Number.isFinite(max) ? `under ${max} €` : null,
  ].filter(Boolean)
  return `You want ${parts.join(', ')}.`
}
