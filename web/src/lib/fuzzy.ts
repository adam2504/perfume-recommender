// Fuzzy budget: "around $150" is a soft limit, "under $150" a strict one.
//
// Fuzzy logic in one line: instead of "in the budget: yes / no", each price gets a degree of
// membership mu in [0, 1] to the set "within budget" (Zadeh, 1965).
//
//   strict ("under $150"):  mu = 1 if price <= B, else 0                (a classic filter)
//   soft   ("around $150"): mu = 1 if price <= B,
//                           then a straight line down to 0 at B * (1 + TOLERANCE),
//                           so $165 -> 0.6, $180 -> 0.2, $190 -> 0
//
// The engine multiplies the match score by (FLOOR + (1 - FLOOR) * mu): a perfect perfume a bit
// over budget can still beat an average one within budget, but never by much.
// The Python engine must use the same constants (docs/api-contract.md).

export const TOLERANCE = 0.25 // soft budget: fully out at +25%
export const FLOOR = 0.5 // score multiplier at mu = 0+ (just inside the tolerance)

/** Words that make a budget soft. */
export const SOFT_WORDS = /\b(?:around|about|roughly|approximately|approx\.?|ideally|ish|max(?:imum)?\s+around)\b|~/i

/** Typical price of a tier, for the 73 perfumes without an exact price. */
export const TIER_PRICE: Record<string, number> = { budget: 60, 'mid-range': 140, luxury: 300 }

/** Membership of a price to "within budget". */
export function budgetMembership(price: number, budget: number, soft: boolean): number {
  if (price <= budget) return 1
  if (!soft) return 0
  const top = budget * (1 + TOLERANCE)
  return price >= top ? 0 : Math.round(((top - price) / (top - budget)) * 100) / 100
}

/** Score multiplier for a membership in ]0, 1]. */
export const budgetFactor = (mu: number) => FLOOR + (1 - FLOOR) * mu

/**
 * Budget phrases in a sentence. Shared by the mock engine (reading) and the Refine sync
 * (rewriting), so both always agree on where the budget is. Groups 1-3 = the amount.
 */
const SOFT = String.raw`(?:(?:around|about|roughly|approximately|approx\.?|ideally|max(?:imum)?)\s+)?`
const LIMIT = String.raw`(?:(?:under|below|less than|max|up to)\s*)?`
const UNIT = String.raw`(?:\$|usd|dollars?|€|eur|euros?)`
const ISH = String.raw`(?:\s*-?ish)?`
const NO_LIMIT = String.raw`no budget limit|any budget|price doesn'?t matter`
export const BUDGET_SOURCE =
  `${NO_LIMIT}|${SOFT}${LIMIT}(?:~\\s*)?\\$\\s*(\\d{2,4})${ISH}|${SOFT}${LIMIT}(\\d{2,4})\\s*${UNIT}${ISH}|` +
  String.raw`${SOFT}(?:under|below|less than|max|up to)\s+(\d{2,4})${ISH}`

export interface BudgetMatch {
  span: [number, number]
  text: string
  /** null = "no budget limit" */
  max: number | null
  soft: boolean
}

/** Every budget phrase in the text, in order. */
export function findBudgets(text: string): BudgetMatch[] {
  return [...text.matchAll(new RegExp(BUDGET_SOURCE, 'gi'))].map((m) => {
    const noLimit = !m[1] && !m[2] && !m[3]
    return {
      span: [m.index, m.index + m[0].length] as [number, number],
      text: m[0],
      max: noLimit ? null : Number(m[1] ?? m[2] ?? m[3]),
      soft: !noLimit && SOFT_WORDS.test(m[0]),
    }
  })
}
