// Results: profile summary, "What I assumed" row, top 3 cards, radar comparison.
// Covers requirement 6 of the brief: profile summary, semantic scores, per-category scores,
// ranked recommendations and a visualisation.

import { Info, RotateCcw } from 'lucide-react'
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { EXAMPLES } from '@/lib/firstVisit'
import { TIER_PRICE } from '@/lib/fuzzy'
import { cn } from '@/lib/utils'
import type { Adjustment, Recommendation, RecommendResponse, Relaxation, ScoreBreakdown } from '@/types'

const LABELS: Record<keyof ScoreBreakdown, string> = {
  description: 'Description',
  family: 'Family',
  emotion: 'Emotion',
  occasion: 'Occasion',
  season: 'Season',
  intensity: 'Strength & wear',
}
const KEYS = Object.keys(LABELS) as (keyof ScoreBreakdown)[]
type Weights = RecommendResponse['weights']
/** One shade of the accent per signal, so the stacked bar and its legend match (description darkest). */
const TONE: Record<keyof ScoreBreakdown, string> = {
  description: 'bg-brand', family: 'bg-brand/70', season: 'bg-brand/50',
  occasion: 'bg-brand/40', intensity: 'bg-brand/30', emotion: 'bg-brand/20',
}
const ADJUSTMENT_LABEL: Record<Adjustment['reason'], string> = {
  budget: 'a bit over your budget',
  gender: 'made for the other gender',
  avoid: 'contains a scent you avoid',
}
const pct = (x: number) => Math.round(x * 100)
/** "$180 / 100 ml". Without an exact price (73 of 255 perfumes), the engine uses a typical price for the
 *  perfume's price tier (TIER_PRICE, same values as the engine): "about $60", with a small tag. */
function Price({ r }: { r: Recommendation }) {
  if (r.price != null) return <>{`$${Math.round(r.price)} / 100 ml`}</>
  const typical = r.priceTier ? TIER_PRICE[r.priceTier] : undefined
  if (!typical) return <>price unknown</>
  return (
    <>
      {`about $${typical} / 100 ml`}
      <Badge variant="outline" className="ml-1.5 align-middle font-normal text-muted-foreground"
        title={`No exact price in the dataset: typical price of a ${r.priceTier} perfume`}>
        price is an estimate
      </Badge>
    </>
  )
}

/**
 * The perfume's bottle (contract v4.11), from Fragrantica's image server. The pictures have a white
 * background, so they sit on a white tile. A link that fails hides the tile instead of a broken icon.
 */
function Bottle({ r, className }: { r: Recommendation; className: string }) {
  const [failed, setFailed] = useState(false)
  if (!r.image || failed) return null
  return (
    <div className={cn('shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-border', className)}>
      <img src={r.image} alt={`${r.name} bottle`} loading="lazy" referrerPolicy="no-referrer"
        className="size-full object-contain" onError={() => setFailed(true)} />
    </div>
  )
}

// Reveal choreography (Design, screen 5): title, then #1 alone, then #2 and #3 ~120 ms later,
// then the Sharpen panel, the radar and "How we read this".
const EASE = [0.22, 1, 0.36, 1] as const
const CARD_DELAY = (i: number) => (i === 0 ? 0.1 : 0.22 + (i - 1) * 0.08)
const AFTER_CARDS = 0.55

interface Props {
  data: RecommendResponse | null
  loading: boolean
  /** "What I assumed": the readings and open details, between the title and the cards. */
  assumed?: ReactNode
  /** Start over: empty box, no results. */
  onNewSearch: () => void
  /** "How we read this": the engine's readings, shown after the results. */
  readingDetails?: ReactNode
  /** Fewer than 3 results: loosen a limit (rewrites the sentence, then searches again). */
  onRelax: (r: Relaxation) => void
  /** Nothing understood: rank the closest perfumes anyway (contract v4.12). */
  onAnyway: () => void
  /** Nothing understood: search with an example sentence instead. */
  onExample: (sentence: string) => void
  /** The budget searched with ($ per 100 ml), null without one. For the estimated-prices note (B3). */
  budget?: number | null
}

export function Results({ data, loading, assumed, onNewSearch, readingDetails, onRelax, onAnyway, onExample, budget = null }: Props) {
  // When the results first arrive, move the focus to the title so screen readers announce it.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const hasData = data != null
  useEffect(() => {
    if (hasData) titleRef.current?.focus({ preventScroll: true })
  }, [hasData])

  // Searching: skeletons with the final layout (hero + 2 small), coming in one after the other.
  if (!data) {
    return (
      <section aria-busy className="flex flex-col gap-5">
        <div className="flex flex-col gap-1 px-1">
          <h2 className="animate-pulse text-3xl font-semibold tracking-tight text-muted-foreground">Finding your top 3…</h2>
          <p className="text-sm text-muted-foreground">Comparing your description with every perfume.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-[3fr_2fr] md:grid-rows-2">
          {[0, 1, 2].map((i) => (
            <motion.div key={i} className={cn(i === 0 && 'md:row-span-2')} initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE, delay: 0.15 + i * 0.06 } }}>
              <Skeleton className={cn('rounded-xl', i === 0 ? 'h-[400px]' : 'h-[192px]')} />
            </motion.div>
          ))}
        </div>
      </section>
    )
  }

  const [first, ...others] = data.results
  const n = data.results.length
  const lost = data.notUnderstood ?? null
  const title = lost ? LOST_TITLE[lost]
    : n >= 3 ? 'Your top 3' : n === 0 ? 'No perfume fits all of that.' : `Only ${n} perfume${n > 1 ? 's' : ''} fit${n > 1 ? '' : 's'}.`

  return (
    // While re-ranking, keep the old cards visible but dimmed (no flash of empty content).
    <section aria-busy={loading} className={cn('flex flex-col gap-5 transition-opacity', loading && 'opacity-60')}>
      {/* The results are the point of the page: a large title, the summary under it. */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } }}
        className="flex flex-wrap items-end gap-3 px-1">
        <div className="flex flex-col gap-1">
          <h2 ref={titleRef} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">{title}</h2>
          <p className="text-sm text-muted-foreground">{data.profileSummary}</p>
          {budget != null && <EstimateNote results={data.results} />}
        </div>
        <Button variant="ghost" size="sm" className="ml-auto rounded-full text-muted-foreground" onClick={onNewSearch}>
          <RotateCcw data-icon="inline-start" />
          New search
        </Button>
      </motion.div>

      {/* Design screen 11: right under the title, visible without scrolling. */}
      {assumed && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE, delay: 0.05 } }}>
          {assumed}
        </motion.div>
      )}

      {lost && <NotUnderstoodPanel reason={lost} onAnyway={onAnyway} onExample={onExample} disabled={loading} />}

      {!lost && n < 3 && <RelaxPanel shown={n} relaxations={data.relaxations ?? []} onRelax={onRelax} disabled={loading} />}

      {first && (
        // #1 is the hero (left, two rows tall), #2 and #3 are stacked on the right.
        <ol className="grid gap-4 md:grid-cols-[3fr_2fr] md:grid-rows-2">
          <AnimatePresence>
            {[first, ...others].map((r, i) => (
              // layout: when the ranking changes, cards move to their new slot.
              <motion.li key={r.id} layout className={cn('relative', i === 0 && 'md:row-span-2')}
                initial={{ opacity: 0, y: 16, filter: 'blur(2px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.4, ease: EASE, delay: CARD_DELAY(i) } }}
                exit={{ opacity: 0 }}>
                {i === 0
                  ? <HeroCard r={r} weights={data.weights} delay={CARD_DELAY(0)} />
                  : <SmallCard r={r} rank={i + 1} delay={CARD_DELAY(i)} />}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      {/* Then the radar (compares) and how we read it. */}
      <motion.div initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE, delay: AFTER_CARDS } }}
        className="flex flex-col gap-5">
        {data.results.length > 0 && <RadarCard results={data.results} />}
        {readingDetails}
      </motion.div>
    </section>
  )
}

/**
 * B3: 73 of the 255 perfumes have no exact price. The engine then checks the budget against the typical
 * price of the perfume's tier (TIER_PRICE), so say so where the budget is, naming the perfumes concerned.
 */
function EstimateNote({ results }: { results: Recommendation[] }) {
  const estimated = results.filter((r) => r.price == null && r.priceTier && TIER_PRICE[r.priceTier])
  if (estimated.length === 0) return null
  const names = estimated.map((r) => r.name)
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  const one = estimated.length === 1
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Info className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>
        {list} {one ? 'has' : 'have'} no exact price in the dataset. {one ? 'Its' : 'Their'} budget check
        uses a typical price for {one ? 'its' : 'their'} range
        {one && ` (about $${TIER_PRICE[estimated[0].priceTier!]} for a ${estimated[0].priceTier} perfume)`}, so estimated prices count.
      </span>
    </p>
  )
}

type Lost = NonNullable<RecommendResponse['notUnderstood']>
const LOST_TITLE: Record<Lost, string> = {
  unreadable: "I couldn't tell what you're looking for.",
  onlyLimits: "I know what to avoid, but not what you'd like.",
}
const LOST_WHY: Record<Lost, string> = {
  unreadable: 'None of your words reads as a scent, a season, an occasion or a mood, and your sentence is not close to any perfume description. Showing a top 3 would mean guessing.',
  onlyLimits: 'Your sentence only says what to leave out (or a budget). Every perfume without it would tie, so a top 3 would be a guess. Add what you like, for example "something fresh for summer".',
}

/**
 * Nothing understood (B1 and B2): the engine ranks nothing rather than a confident top 3 for "asdf"
 * or "I hate vanilla". Says why, offers example sentences, and the closest perfumes on request.
 */
function NotUnderstoodPanel({ reason, onAnyway, onExample, disabled }:
  { reason: Lost; onAnyway: () => void; onExample: (s: string) => void; disabled: boolean }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-dashed px-4 py-3">
      <p className="text-sm text-muted-foreground">{LOST_WHY[reason]}</p>
      <p className="text-sm text-muted-foreground">Try one of these:</p>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((s) => (
          <Button key={s} size="sm" variant="outline" className="rounded-full" disabled={disabled} onClick={() => onExample(s)}>
            {s}
          </Button>
        ))}
      </div>
      <div>
        <Button size="sm" variant="ghost" className="rounded-full text-muted-foreground" disabled={disabled} onClick={onAnyway}>
          Show the closest anyway
        </Button>
      </div>
    </div>
  )
}

/**
 * Fewer than 3 results: say why, and offer the limits to loosen (from the engine, which checked
 * that each one brings perfumes back). Above the cards, because it explains the empty places.
 */
function RelaxPanel({ shown, relaxations, onRelax, disabled }:
  { shown: number; relaxations: Relaxation[]; onRelax: (r: Relaxation) => void; disabled: boolean }) {
  const why = shown === 0
    ? 'Your budget is the limit that rules out every perfume that matches the rest of your sentence.'
    : `The ${shown === 1 ? 'other two places are' : 'third place is'} empty, because the other perfumes are over your budget.`
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-dashed px-4 py-3">
      <p className="text-sm text-muted-foreground">{why}</p>
      {relaxations.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {relaxations.map((r, i) => (
            <Button key={r.label} size="sm" variant={i === 0 ? 'default' : 'outline'} className="rounded-full"
              disabled={disabled} onClick={() => onRelax(r)}>
              {r.label}
              <span className="opacity-70">· {r.found} fit</span>
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Try a higher budget or remove a word.</p>
      )}
    </div>
  )
}

/** A number that counts up to its value (and between values when the ranking changes). */
function CountUp({ value, delay }: { value: number; delay: number }) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(reduce ? value : 0)
  const text = useTransform(mv, (v) => Math.round(v))
  useEffect(() => {
    const controls = animate(mv, value, { duration: reduce ? 0 : 0.8, ease: EASE, delay })
    return () => controls.stop()
  }, [mv, value, delay, reduce])
  return <motion.span>{text}</motion.span>
}

/** Score bar that grows from 0 to its value once its card is in. `tone` sets the colour. */
function GrowingBar({ value, delay, label, tone }: { value: number; delay: number; label: string; tone: 'brand' | 'muted' }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const t = window.setTimeout(() => setShown(value), delay * 1000 + 150)
    return () => window.clearTimeout(t)
  }, [value, delay])
  return (
    <Progress
      value={shown}
      aria-label={label}
      className={cn(
        '[&_[data-slot=progress-indicator]]:duration-700 [&_[data-slot=progress-indicator]]:ease-out',
        tone === 'brand' ? 'h-1.5 [&_[data-slot=progress-indicator]]:bg-brand' : '[&_[data-slot=progress-indicator]]:bg-muted-foreground/50',
      )}
    />
  )
}

function Bars({ r, keys, delay, tone }: { r: Recommendation; keys: (keyof ScoreBreakdown)[]; delay: number; tone: 'brand' | 'muted' }) {
  return (
    // Per-category coverage score (the brief's "score de couverture"): how well the perfume covers
    // each asked category, from 0 to 1. This is what shows HOW the score is obtained.
    // null = not asked: left out of the score, so no bar (a 0.5 bar would read as "half a match").
    <dl className="flex flex-col gap-1.5" aria-label="Coverage score per category">
      {keys.map((k) => {
        const v = r.breakdown[k]
        return (
          <div key={k} className="grid grid-cols-[5.5rem_1fr_2.25rem] items-center gap-2 text-xs">
            <dt className="text-muted-foreground">{LABELS[k]}</dt>
            {v == null ? (
              <dd className="col-span-2 text-muted-foreground/70 italic">not asked, left out of the score</dd>
            ) : (
              <>
                <dd><GrowingBar value={pct(v)} delay={delay} tone={tone} label={`${LABELS[k]} ${v.toFixed(2)}`} /></dd>
                <dd className="text-right tabular-nums">{v.toFixed(2)}</dd>
              </>
            )}
          </div>
        )
      })}
    </dl>
  )
}

/** #1: large card, warm accent, full breakdown, brief ring pulse when it lands. */
function HeroCard({ r, weights, delay }: { r: Recommendation; weights: Weights; delay: number }) {
  const reduce = useReducedMotion()
  return (
    <>
      <Card className="h-full border-brand/40 shadow-lg ring-1 ring-brand/20">
        <CardHeader>
          <div className="flex items-start gap-4">
            <Bottle r={r} className="h-28 w-21" />
            <div className="flex flex-col gap-1.5">
              <Badge className="mb-1 bg-brand text-[10px] tracking-wider text-brand-foreground uppercase">Best match</Badge>
              <CardTitle className="text-2xl">{r.name}</CardTitle>
              <CardDescription>
                {r.brand}
                {' · '}
                <Price r={r} />
                {/* Fuzzy budget: kept although a bit over a soft budget ("around $X"). */}
                {r.budgetFit < 1 && (
                  <Badge variant="outline" className="ml-1.5 align-middle text-warning-foreground">a bit over budget</Badge>
                )}
              </CardDescription>
            </div>
          </div>
          <CardAction className="text-5xl font-semibold text-brand tabular-nums">
            <CountUp value={pct(r.score)} delay={delay + 0.1} />%
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {r.matched.length > 0 && (
            <ul className="flex flex-wrap gap-1" aria-label="Matched notes">
              {r.matched.map((m) => (
                <li key={m}><Badge className="bg-brand-muted text-foreground">{m}</Badge></li>
              ))}
            </ul>
          )}
          <p>{r.explanation}</p>
          <Evidence r={r} />
          {r.contributions && weights ? (
            <ScoreBuild r={r} contributions={r.contributions} weights={weights} delay={delay} />
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-medium text-muted-foreground">Coverage score per category</p>
              <Bars r={r} keys={KEYS} delay={delay} tone="brand" />
            </div>
          )}
        </CardContent>
      </Card>
      {/* "This is the answer" moment: one soft accent ring that grows and fades. */}
      {!reduce && (
        <motion.span aria-hidden className="pointer-events-none absolute inset-0 rounded-xl border-2 border-brand"
          initial={{ opacity: 0, scale: 1 }}
          animate={{ opacity: [0, 0.6, 0], scale: [1, 1, 1.03], transition: { duration: 0.9, ease: EASE, delay: delay + 0.35 } }} />
      )}
    </>
  )
}

/** #2 and #3: compact card, grey bars, 3 key scores (description + the 2 strongest others). */
function SmallCard({ r, rank, delay }: { r: Recommendation; rank: number; delay: number }) {
  // The 2 strongest categories the user asked about (unasked ones have no score to compare).
  const strongest = KEYS.filter((k) => k !== 'description' && r.breakdown[k] != null)
    .sort((a, b) => (r.breakdown[b] ?? 0) - (r.breakdown[a] ?? 0))
    .slice(0, 2)
  return (
    <Card size="sm" className="h-full">
      <CardHeader>
        <div className="flex items-start gap-3">
          <Bottle r={r} className="h-16 w-12" />
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">#{rank}</span>
            <CardTitle>{r.name}</CardTitle>
            <CardDescription>
              {r.brand}
              {' · '}
              <Price r={r} />
              {/* Fuzzy budget: kept although a bit over a soft budget ("around $X"). */}
              {r.budgetFit < 1 && (
                <Badge variant="outline" className="ml-1.5 align-middle text-warning-foreground">a bit over budget</Badge>
              )}
            </CardDescription>
          </div>
        </div>
        <CardAction className="text-2xl font-semibold tabular-nums">
          <CountUp value={pct(r.score)} delay={delay + 0.1} />%
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="line-clamp-2 text-sm text-muted-foreground">{r.explanation}</p>
        <Evidence r={r} compact />
        <Bars r={r} keys={['description', ...strongest]} delay={delay} tone="muted" />
        {r.contributions && (
          // Same columns as the bars above: "Points", the stacked points, the score.
          <div className="flex flex-col gap-1">
            <div className="grid grid-cols-[5.5rem_1fr_2.25rem] items-center gap-2 text-xs">
              <span className="text-muted-foreground">Points</span>
              <PointsBar r={r} contributions={r.contributions} delay={delay} slim />
              <span className="text-right font-medium tabular-nums">{r.score.toFixed(2)}</span>
            </div>
            {(r.adjustments ?? []).filter((a) => a.reason !== 'budget').map((a) => (
              // The budget already has its badge in the header. The others are said here.
              <p key={a.reason} className="text-xs text-warning-foreground">× {a.factor.toFixed(2)}, {ADJUSTMENT_LABEL[a.reason]}</p>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * The points of each signal, stacked (brief requirements 5 and 6, contract v4.10). Each segment is
 * coverage score x the signal's share of the asked weights, so the bar's length is the score before
 * penalties. A penalty shows as a striped end: the part of the bar the perfume lost.
 */
function PointsBar({ r, contributions, delay, slim }:
  { r: Recommendation; contributions: ScoreBreakdown; delay: number; slim?: boolean }) {
  const reduce = useReducedMotion()
  const asked = KEYS.filter((k) => contributions[k] != null)
  const sum = asked.reduce((s, k) => s + (contributions[k] ?? 0), 0)
  const lost = Math.max(0, sum - r.score)
  const summary = asked.map((k) => `${LABELS[k]} ${(contributions[k] ?? 0).toFixed(2)}`).join(', ')
  return (
    <div role="img" aria-label={`Points per category: ${summary}${lost > 0.005 ? `, minus ${lost.toFixed(2)} of penalties` : ''}. Score ${r.score.toFixed(2)}.`}
      className={cn('relative flex w-full overflow-hidden rounded-full bg-muted', slim ? 'h-1.5' : 'h-3')}>
      {asked.map((k, i) => (
        <motion.div key={k} title={`${LABELS[k]}: ${(contributions[k] ?? 0).toFixed(2)} points`}
          className={cn('h-full shrink-0 border-r-2 border-card last:border-r-0', TONE[k])}
          initial={{ width: reduce ? `${(contributions[k] ?? 0) * 100}%` : 0 }}
          animate={{ width: `${(contributions[k] ?? 0) * 100}%`, transition: { duration: 0.6, ease: EASE, delay: delay + 0.2 + i * 0.08 } }} />
      ))}
      {lost > 0.005 && (
        <motion.div aria-hidden title={`Lost to penalties: ${lost.toFixed(2)}`}
          className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,var(--card)_0_3px,transparent_3px_6px)]"
          style={{ left: `${r.score * 100}%`, width: `${lost * 100}%` }}
          initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: delay + 0.2 + asked.length * 0.08 + 0.4 } }} />
      )}
    </div>
  )
}

/**
 * #1 card: how the score is built, as a stacked bar, then one row per category:
 * coverage score x share of the weights = points. Then the penalties, then the final score.
 */
function ScoreBuild({ r, contributions, weights, delay }:
  { r: Recommendation; contributions: ScoreBreakdown; weights: NonNullable<Weights>; delay: number }) {
  const asked = KEYS.filter((k) => contributions[k] != null)
  const total = asked.reduce((s, k) => s + weights[k], 0)
  const sum = asked.reduce((s, k) => s + (contributions[k] ?? 0), 0)
  const adjustments = r.adjustments ?? []
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">How the score is built</p>
        <p className="text-xs text-muted-foreground">coverage × share of the weights = points</p>
      </div>
      <PointsBar r={r} contributions={contributions} delay={delay} />
      <dl className="flex flex-col gap-1.5" aria-label="Coverage score, weight share and points per category">
        {KEYS.map((k) => {
          const v = r.breakdown[k]
          const points = contributions[k]
          return (
            <div key={k} className="grid grid-cols-[0.5rem_5.5rem_1fr_2.25rem_3rem_3rem] items-center gap-2 text-xs">
              <span aria-hidden className={cn('size-2 rounded-sm', points == null ? 'bg-muted' : TONE[k])} />
              <dt className="text-muted-foreground">{LABELS[k]}</dt>
              {v == null || points == null ? (
                <dd className="col-span-4 text-muted-foreground/70 italic">not asked, left out of the score</dd>
              ) : (
                <>
                  <dd><GrowingBar value={pct(v)} delay={delay} tone="brand" label={`${LABELS[k]} coverage ${v.toFixed(2)}`} /></dd>
                  <dd className="text-right tabular-nums">{v.toFixed(2)}</dd>
                  <dd className="text-right text-muted-foreground tabular-nums">× {Math.round((weights[k] / total) * 100)}%</dd>
                  <dd className="text-right font-medium tabular-nums">{points.toFixed(2)}</dd>
                </>
              )}
            </div>
          )
        })}
      </dl>
      <div className="flex flex-col gap-0.5 border-t pt-2 text-xs tabular-nums">
        {adjustments.length > 0 && (
          <>
            <div className="flex justify-between text-muted-foreground"><span>Sum of points</span><span>{sum.toFixed(2)}</span></div>
            {adjustments.map((a) => (
              <div key={a.reason} className="flex justify-between text-warning-foreground">
                <span>× {a.factor.toFixed(2)}, {ADJUSTMENT_LABEL[a.reason]}</span>
              </div>
            ))}
          </>
        )}
        <div className="flex justify-between font-medium"><span>Score</span><span>{r.score.toFixed(2)}</span></div>
      </div>
    </div>
  )
}

/**
 * Semantic evidence (brief requirement 6, contract v4.9): the sentence of the perfume's description
 * that is closest to the user's text, with its raw cosine similarity. It shows WHY the description
 * score is high, in the perfume's own words.
 */
function Evidence({ r, compact }: { r: Recommendation; compact?: boolean }) {
  if (!r.evidence) return null
  const { sentence, cosine } = r.evidence
  const quote = sentence.replace(/^[“"\s]+|[”"\s]+$/g, '')
  return (
    <figure className={cn('border-l-2 border-brand/40 pl-3', compact ? 'text-xs' : 'text-sm')}>
      <figcaption className="mb-0.5 text-xs text-muted-foreground">
        Closest sentence of its description · cosine <span className="tabular-nums">{cosine.toFixed(2)}</span>
      </figcaption>
      <blockquote className={cn('text-foreground/90 italic', compact && 'line-clamp-2')}>“{quote}”</blockquote>
    </figure>
  )
}

/** One polygon per perfume, one axis per category. Shows at a glance where each one wins. */
function RadarCard({ results }: { results: Recommendation[] }) {
  const config = Object.fromEntries(
    results.map((r, i) => [r.id, { label: r.name, color: `var(--chart-${i + 1})` }]),
  ) satisfies ChartConfig
  // Only the categories the user asked about get an axis (the others have no score).
  const asked = KEYS.filter((k) => results.some((r) => r.breakdown[k] != null))
  const notAsked = KEYS.filter((k) => !asked.includes(k)).map((k) => LABELS[k].toLowerCase())
  // recharts wants one row per axis: { category, m1: 0.8, m3: 0.6, ... }
  const rows = asked.map((k) => ({
    category: LABELS[k],
    ...Object.fromEntries(results.map((r) => [r.id, r.breakdown[k] ?? 0])),
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Coverage score by category</CardTitle>
        <CardDescription>
          How well each perfume covers each category you asked for, from 0 to 1. Description = cosine
          similarity between your text and the perfume's description (semantic), rescaled over the 255
          perfumes. The other axes compare your answers with the perfume's attributes.
          {notAsked.length > 0 && ` Not asked, so left out: ${notAsked.join(', ')}.`}
        </CardDescription>
      </CardHeader>
      {/* A radar needs at least 3 axes. With fewer, the bars on the cards already say it all. */}
      {asked.length >= 3 && <CardContent>
        <ChartContainer config={config} className="mx-auto aspect-square max-h-80">
          <RadarChart data={rows} outerRadius="70%">
            <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
            <PolarGrid />
            <PolarAngleAxis dataKey="category" />
            {/* Fixed 0..1 scale: without it recharts zooms on the data and 0.5 looks like 1. */}
            <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
            {results.map((r) => (
              <Radar key={r.id} dataKey={r.id} fill={`var(--color-${r.id})`} stroke={`var(--color-${r.id})`} fillOpacity={0.12} strokeWidth={2} />
            ))}
            <ChartLegend content={<ChartLegendContent />} />
          </RadarChart>
        </ChartContainer>
      </CardContent>}
    </Card>
  )
}
