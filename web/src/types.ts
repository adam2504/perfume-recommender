// Shared types for the UI <-> engine contract.
// Source of truth: docs/api-contract.md. Keep both in sync when one changes.

// ---------- Questionnaire answers (what the UI sends) ----------

/** Everything the user gave us, in one structured object (stored as JSON). */
export interface Answers {
  /** Open question: free-text description of the wanted perfume. The core NLP input. */
  description: string
  /** Scent families with a 3-position toggle (fuzzy UI): must have / nice to have. Absent = not needed. */
  familyPrefs: Record<string, 'must' | 'nice'>
  /** Checkboxes: notes the user loves / wants to avoid (dataset note names, e.g. "bergamot"). */
  notesLiked: string[]
  notesAvoided: string[]
  /** Single choice: who wears it. Dataset values: "for women" | "for men" | "unisex". */
  gender: string | null
  /** Checkboxes: feelings the perfume should bring (e.g. "confident", "calm"). */
  emotions: string[]
  /** Open question: extra emotional context in the user's own words (optional). */
  emotionText: string
  /** Single choice: main occasion. */
  occasion: string | null
  /** Multiple choice: seasons of use. */
  seasons: string[]
  /** Likert 1 to 5: how strong the perfume should be (1 = skin scent, 5 = very loud). */
  intensity: number | null
  /** Likert 1 to 5: how long it should last (1 = a few hours, 5 = all day+). */
  longevity: number | null
  /** Max budget in US$ per 100 ml (dataset prices). null = no limit or not answered. */
  budgetMax: number | null
  /** Guided question: does the user already love a perfume? If yes, which one. */
  hasReference: boolean | null
  referencePerfume: string
  /** Open question: notes to avoid (e.g. "too sweet, vanilla"). */
  avoid: string
  /**
   * Answers to "what kind of X?" questions on vague words of the description.
   * e.g. { "fresh": "citrus" }. null = the user chose "skip, let the engine decide".
   */
  clarifications: Record<string, string | null>
}

/** Character range [start, end) inside Answers.description. */
export type Span = [number, number]

// ---------- Feedforward (POST /interpret) ----------

export type ChipType =
  | 'accord'
  | 'note'
  | 'season'
  | 'budget'
  | 'avoid'
  | 'occasion'
  | 'audience'
  | 'intensity'
  | 'emotion'

/**
 * Something the engine understood ("a reading"). Read-only: it EXPLAINS, it does not ask.
 * With a span: shown as a dotted underline on that word. Hovering it shows the reading and the
 * score, plus "Remove from the search" for false positives. To change it, the user edits the text.
 * Without a span: only part of the "Searching for…" sentence.
 */
export interface Chip {
  id: string
  type: ChipType
  label: string
  value: string | number
  /** Cosine similarity for embedding chips, null for rule-based chips. */
  score: number | null
  source: 'rule' | 'embedding'
  /** Where it was found in the description. null when it comes from elsewhere. */
  span: Span | null
  /** The word(s) it was read from, e.g. "citrusy". null without span. */
  word: string | null
  /**
   * Fuzzy limit (budget only for now): true = soft ("around $150", "ideally under $150"),
   * false/absent = strict ("under $150"). See lib/fuzzy.ts.
   */
  soft?: boolean
  /** Accords and notes: plain "woody" = must, "ideally woody" / "a bit woody" = nice (fuzzy toggle). */
  importance?: 'must' | 'nice'
  /** Budget only: tolerance above the limit (0 strict, 0.25 "around", 0.5 "flexible around"). */
  tolerance?: number
  /**
   * Feedforward (Bruce Liu): what the engine is about to decide from this word, already filled
   * with its best guess. Hovering the word lets the user change it. See docs/feedforward-study.md.
   */
  decision?: Decision
}

export interface DecisionOption {
  label: string
  value: string
  /** Small grey line, e.g. "lemon, bergamot, grapefruit" or "in 42% of woody perfumes". */
  hint?: string
  /** How likely this option is (cosine similarity or share). The top one is the guess. */
  score?: number
  /** Short label under a stop of a range control ("Skin scent"). */
  tick?: string
  /** Icon name for tile controls ("heart", "party", "dinner"). */
  icon?: string
}

export interface Decision {
  /** Key under which the user's choice is stored (Answers.clarifications[key]). Usually the word. */
  key: string
  /** Question shown on hover: "What kind of fresh?" */
  ask: string
  /** Sentence with the current value in {}: "Fresh means {citrus}." */
  say: string
  options: DecisionOption[]
  /** Current value (the guess, the user's choice, or what the words already say). */
  value: string
  /** said = the text already says it, guess = engine default the user can keep, yours = user's choice. */
  state: 'said' | 'guess' | 'yours'
  /** How the options are drawn in the card: list (default), range (ordered stops), tiles (icons). */
  ui?: 'list' | 'range' | 'tiles'
  /** One line under the control, e.g. "Sets intensity for you." */
  note?: string
}

export interface BlankOption {
  label: string
  value: string | number | null
  /** Small grey line under the label, e.g. "lemon, bergamot, grapefruit". */
  hint?: string
  /**
   * Text to write into the description when this option is picked. The text stays the single
   * source of truth for everything typed or answered inline:
   * - vague-word blank: INSERTED before the word ("fresh" -> "aquatic fresh")
   * - missing-field blank: APPENDED to the sentence (", as a gift")
   * Missing = no text change (e.g. "Skip"): the answer goes to `answers` instead.
   */
  text?: string
  /** Icon name (see web/src/lib/icons.ts), e.g. "citrus", "water". */
  icon?: string
}

/**
 * Something the engine needs to rank better ("Leaving Blanks").
 * - key = 'clarify': a vague word in the text (span + word are set). The answer goes to
 *   Answers.clarifications[word].
 * - otherwise: a questionnaire field the user has not filled (span is null).
 */
export interface Blank {
  id: string
  key: keyof Answers | 'clarify'
  /** Short label, e.g. "Kind of fresh", "budget" (shown as a "+ budget" token in the text box). */
  label: string
  question: string
  options: BlankOption[]
  span: Span | null
  word: string | null
}

export interface InterpretRequest {
  text: string
  /** Sent so the engine does not ask again what the questionnaire already answers. */
  answers: Answers
  /** Chip ids the user removed from the search. Left out of `reading`. */
  removed: string[]
}

export interface InterpretResponse {
  /**
   * The engine's reading of the whole request, one sentence built from a template:
   * shown as "Searching for <reading>". null while the text is too short.
   * The same sentence comes back as RecommendResponse.profileSummary.
   */
  reading: string | null
  /** The main open question, shown after the reading: "what kind of fresh?". */
  openQuestion: string | null
  chips: Chip[]
  blanks: Blank[]
}

// ---------- Recommendation (POST /recommend) ----------

export interface RecommendRequest {
  answers: Answers
  /** kept: used by the offline mock. The live engine re-reads the text itself and only uses
   *  `removed`, the readings the user switched off (contract v4.8). */
  chips: { kept: Chip[]; removed: string[] }
  /** "Show the closest anyway": rank even when nothing was understood (contract v4.12). */
  anyway?: boolean
}

/** Per-category affinity scores in [0, 1]. Drives the bars and the radar chart.
 *  null = the user did not ask about this category: it is left out of the score, and the UI
 *  shows "not asked" instead of a bar (contract v4.7). */
export interface ScoreBreakdown {
  description: number | null // cosine(user description, perfume description)
  family: number | null
  emotion: number | null
  occasion: number | null
  season: number | null
  intensity: number | null
}

export interface Recommendation {
  id: string
  name: string
  brand: string
  family: string
  /** US$ per 100 ml. null = no exact price in the dataset, see priceTier. */
  price: number | null
  /** Dataset price tier: "budget" (< $80) | "mid-range" ($80-200) | "luxury" (> $200). */
  priceTier: string | null
  /**
   * Budget membership in [0, 1] (fuzzy budget, lib/fuzzy.ts). 1 = within budget.
   * Between 0 and 1 = a bit over a soft budget ("around $150"): kept, but penalised.
   */
  budgetFit: number
  /** Bottle picture on Fragrantica's image server (contract v4.11). null when unknown. */
  image?: string | null
  /** Final weighted score in [0, 1]. */
  score: number
  breakdown: ScoreBreakdown
  /** Notes / accords that drove the match, shown as highlights. */
  matched: string[]
  /** Template-based explanation built from the scores (no LLM required). */
  explanation: string
  /**
   * Semantic evidence (contract v4.9): the sentence of the perfume's description closest to the
   * user's text, and its raw cosine similarity. null or absent (offline mock) when not available.
   */
  evidence?: { sentence: string; cosine: number } | null
  /**
   * How the score is built (contract v4.10): the points each signal adds, = coverage score x the
   * signal's share of the asked weights. null = not asked. They add up to the score before penalties.
   */
  contributions?: ScoreBreakdown
  /** Penalties applied after that: score = sum of contributions x every factor. */
  adjustments?: Adjustment[]
}

export interface Adjustment {
  /** budget: a bit over a soft budget. gender: made for the other gender. avoid: contains an avoided scent. */
  reason: 'budget' | 'gender' | 'avoid'
  factor: number
}

export interface RecommendResponse {
  /** "Searched for: <reading>." Same sentence as InterpretResponse.reading, shown above the results. */
  profileSummary: string
  results: Recommendation[] // max 3, sorted by score desc
  /** Skipped questions that would change the ranking. Same shape as in /interpret. */
  blanks: Blank[]
  /** Number of perfumes in the reference set (header: "Top 3 of N perfumes"). */
  catalogueSize: number
  /** Only when fewer than 3 perfumes pass the filters: limits to loosen, each checked by the engine
   *  to bring back more perfumes. Empty otherwise (contract v4.8). */
  relaxations: Relaxation[]
  /**
   * Why there is nothing to rank (contract v4.12): "unreadable" = nothing in the request says what the
   * user wants ("asdf qwerty"), "onlyLimits" = only things to avoid, a budget or a gender ("I hate
   * vanilla"). results is then empty. null otherwise.
   */
  notUnderstood?: 'unreadable' | 'onlyLimits' | null
  /** The engine's weights per signal (contract v4.10). Absent from older answers. */
  weights?: Record<keyof ScoreBreakdown, number>
}

/** One way to get more results. Same field and value format as a Refine change (lib/textFields.ts),
 *  so the app applies it like one, then searches again. */
export interface Relaxation {
  field: 'budgetMax'
  /** The new budget. null = remove the budget from the sentence. */
  value: { max: number; level: 'strict' | 'around' | 'flexible' } | null
  /** Button text, e.g. "Make the budget soft (up to $50)". */
  label: string
  /** How many perfumes would pass the filters with this change. */
  found: number
}
