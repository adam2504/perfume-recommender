// Results: profile summary, top 3 cards, radar comparison, and the "Sharpen" blanks.
// Covers requirement 6 of the brief: profile summary, semantic scores, per-category scores,
// ranked recommendations and a visualisation.

import { RotateCcw } from 'lucide-react'
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import type { Blank, BlankOption, Recommendation, RecommendResponse, Relaxation, ScoreBreakdown } from '@/types'

const LABELS: Record<keyof ScoreBreakdown, string> = {
  description: 'Description',
  family: 'Family',
  emotion: 'Emotion',
  occasion: 'Occasion',
  season: 'Season',
  intensity: 'Strength & wear',
}
const KEYS = Object.keys(LABELS) as (keyof ScoreBreakdown)[]
const pct = (x: number) => Math.round(x * 100)
/** "$180 / 100 ml", or the dataset tier when there is no exact price. */
const priceLabel = (r: Recommendation) =>
  r.price != null ? `$${Math.round(r.price)} / 100 ml` : r.priceTier ? `${r.priceTier} (no exact price)` : 'price unknown'

// Reveal choreography (Design, screen 5): title, then #1 alone, then #2 and #3 ~120 ms later,
// then the Sharpen panel, the radar and "How we read this".
const EASE = [0.22, 1, 0.36, 1] as const
const CARD_DELAY = (i: number) => (i === 0 ? 0.1 : 0.22 + (i - 1) * 0.08)
const AFTER_CARDS = 0.55

interface Props {
  data: RecommendResponse | null
  loading: boolean
  blanks: Blank[]
  onPick: (blank: Blank, option: BlankOption | null) => void
  /** Start over: empty box, no results. */
  onNewSearch: () => void
  /** "How we read this": the engine's readings, shown after the results. */
  readingDetails?: ReactNode
  /** Fewer than 3 results: loosen a limit (rewrites the sentence, then searches again). */
  onRelax: (r: Relaxation) => void
}

export function Results({ data, loading, blanks, onPick, onNewSearch, readingDetails, onRelax }: Props) {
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
  const title = n >= 3 ? 'Your top 3' : n === 0 ? 'No perfume fits all of that.' : `Only ${n} perfume${n > 1 ? 's' : ''} fit${n > 1 ? '' : 's'}.`

  return (
    // While re-ranking, keep the old cards visible but dimmed (no flash of empty content).
    <section aria-busy={loading} className={cn('flex flex-col gap-5 transition-opacity', loading && 'opacity-60')}>
      {/* The results are the point of the page: a large title, the summary under it. */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } }}
        className="flex flex-wrap items-end gap-3 px-1">
        <div className="flex flex-col gap-1">
          <h2 ref={titleRef} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">{title}</h2>
          <p className="text-sm text-muted-foreground">{data.profileSummary}</p>
        </div>
        <Button variant="ghost" size="sm" className="ml-auto rounded-full text-muted-foreground" onClick={onNewSearch}>
          <RotateCcw data-icon="inline-start" />
          New search
        </Button>
      </motion.div>

      {n < 3 && <RelaxPanel shown={n} relaxations={data.relaxations ?? []} onRelax={onRelax} disabled={loading} />}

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
                {i === 0 ? <HeroCard r={r} delay={CARD_DELAY(0)} /> : <SmallCard r={r} rank={i + 1} delay={CARD_DELAY(i)} />}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      {/* Then, in this order: Sharpen (acts on the ranking), radar (compares), how we read it. */}
      <motion.div initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE, delay: AFTER_CARDS } }}
        className="flex flex-col gap-5">
        {blanks.length > 0 && <SharpenPanel blanks={blanks} onPick={onPick} />}
        {data.results.length > 0 && <RadarCard results={data.results} />}
        {readingDetails}
      </motion.div>
    </section>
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
    // Per-category affinity. This is what shows HOW the score is obtained.
    // null = not asked: left out of the score, so no bar (a 0.5 bar would read as "half a match").
    <dl className="flex flex-col gap-1.5">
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
function HeroCard({ r, delay }: { r: Recommendation; delay: number }) {
  const reduce = useReducedMotion()
  return (
    <>
      <Card className="h-full border-brand/40 shadow-lg ring-1 ring-brand/20">
        <CardHeader>
          <Badge className="mb-1 bg-brand text-[10px] tracking-wider text-brand-foreground uppercase">Best match</Badge>
          <CardTitle className="text-2xl">{r.name}</CardTitle>
          <CardDescription>
            {r.brand}
            {` · ${priceLabel(r)}`}
            {/* Fuzzy budget: kept although a bit over a soft budget ("around $X"). */}
            {r.budgetFit < 1 && (
              <Badge variant="outline" className="ml-1.5 align-middle text-warning-foreground">a bit over budget</Badge>
            )}
          </CardDescription>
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
          <Bars r={r} keys={KEYS} delay={delay} tone="brand" />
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
        <span className="text-xs text-muted-foreground">#{rank}</span>
        <CardTitle>{r.name}</CardTitle>
        <CardDescription>
          {r.brand}
          {` · ${priceLabel(r)}`}
          {/* Fuzzy budget: kept although a bit over a soft budget ("around $X"). */}
          {r.budgetFit < 1 && (
            <Badge variant="outline" className="ml-1.5 align-middle text-warning-foreground">a bit over budget</Badge>
          )}
        </CardDescription>
        <CardAction className="text-2xl font-semibold tabular-nums">
          <CountUp value={pct(r.score)} delay={delay + 0.1} />%
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="line-clamp-2 text-sm text-muted-foreground">{r.explanation}</p>
        <Bars r={r} keys={['description', ...strongest]} delay={delay} tone="muted" />
      </CardContent>
    </Card>
  )
}

/** "Sharpen these results": the open blanks, answered inline. The top 3 updates in place. */
function SharpenPanel({ blanks, onPick }: Pick<Props, 'blanks' | 'onPick'>) {
  return (
    <Card className="bg-muted/50">
      <CardHeader>
        <CardTitle>Sharpen these results</CardTitle>
        <CardDescription>
          You skipped {blanks.length === 1 ? 'one question' : `${blanks.length} questions`} that would change the
          ranking. Fill a blank and the top 3 updates in place, no new search.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {blanks.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-3">
            <span className="min-w-36 text-sm">
              {b.word ? `${b.question.replace('?', '')}` : b.question} <span aria-hidden className="text-warning-foreground">___</span>
            </span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              className="flex-wrap"
              aria-label={b.question}
              onValueChange={(v) => {
                const opt = b.options.find((o) => String(o.value) === v)
                if (opt) onPick(b, opt)
              }}
            >
              {b.options.map((o) => (
                <ToggleGroupItem key={String(o.value)} value={String(o.value)}>{o.label}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ))}
      </CardContent>
    </Card>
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
        <CardTitle>Score by category</CardTitle>
        <CardDescription>
          Description = cosine similarity between your text and each perfume description (semantic).
          The other axes compare your answers with the perfume attributes.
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
