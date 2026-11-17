// Results: profile summary, top 3 cards, radar comparison, and the "Sharpen" blanks.
// Covers requirement 6 of the brief: profile summary, semantic scores, per-category scores,
// ranked recommendations and a visualisation.

import { RotateCcw } from 'lucide-react'
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useEffect, useState } from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import type { Blank, BlankOption, Recommendation, RecommendResponse, ScoreBreakdown } from '@/types'

const LABELS: Record<keyof ScoreBreakdown, string> = {
  description: 'Description',
  family: 'Family',
  emotion: 'Emotion',
  occasion: 'Occasion',
  season: 'Season',
  intensity: 'Intensity',
}
const KEYS = Object.keys(LABELS) as (keyof ScoreBreakdown)[]
const pct = (x: number) => Math.round(x * 100)

// Reveal choreography (Design): header, then cards 80 ms apart, then Sharpen + radar.
const EASE = [0.22, 1, 0.36, 1] as const
const CARD_DELAY = (i: number) => 0.1 + i * 0.08
const AFTER_CARDS = CARD_DELAY(3) + 0.15

interface Props {
  data: RecommendResponse | null
  loading: boolean
  blanks: Blank[]
  onPick: (blank: Blank, option: BlankOption | null) => void
  /** Start over: empty box, no results. */
  onNewSearch: () => void
}

export function Results({ data, loading, blanks, onPick, onNewSearch }: Props) {
  // Searching: skeleton cards with the final size, coming in one after the other.
  if (!data) {
    return (
      <section aria-busy className="flex flex-col gap-6">
        <div className="flex flex-col gap-1 px-2">
          <h2 className="animate-pulse text-2xl font-semibold tracking-tight text-muted-foreground">Finding your top 3…</h2>
          <p className="text-sm text-muted-foreground">Comparing your description with every perfume.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE, delay: 0.15 + i * 0.06 } }}>
              <Skeleton className="h-[340px] rounded-xl" />
            </motion.div>
          ))}
        </div>
      </section>
    )
  }

  return (
    // While re-ranking, keep the old cards visible but dimmed (no flash of empty content).
    <section aria-busy={loading} className={cn('flex flex-col gap-6 transition-opacity', loading && 'opacity-60')}>
      {/* The results are the point of the page: a real heading, the summary under it. */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } }}
        className="flex flex-wrap items-end gap-3 px-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-semibold tracking-tight">Your top 3</h2>
          <p className="text-sm text-muted-foreground">{data.profileSummary}</p>
        </div>
        <Button variant="outline" size="sm" className="ml-auto rounded-full" onClick={onNewSearch}>
          <RotateCcw data-icon="inline-start" />
          New search
        </Button>
      </motion.div>

      {data.results.length === 0 ? (
        <p className="px-2">No perfume matches these constraints. Try a higher budget or remove a word.</p>
      ) : (
        <ol className="grid gap-4 md:grid-cols-3">
          {/* initial must stay true: these cards replace the skeletons and need their entrance. */}
          <AnimatePresence>
            {data.results.map((r, i) => (
              // Cards come in one after the other, then slide to their new place when the ranking changes.
              <motion.li key={r.id} layout
                initial={{ opacity: 0, y: 16, filter: 'blur(2px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.4, ease: EASE, delay: CARD_DELAY(i) } }}
                exit={{ opacity: 0 }}>
                <ResultCard r={r} rank={i + 1} delay={CARD_DELAY(i)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      <motion.div initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE, delay: AFTER_CARDS } }}
        className="flex flex-col gap-6">
        {blanks.length > 0 && <SharpenPanel blanks={blanks} onPick={onPick} />}
        {data.results.length > 0 && <RadarCard results={data.results} />}
      </motion.div>
    </section>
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

/** Progress bar that grows from 0 to its value once its card is in. */
function GrowingBar({ value, delay, label }: { value: number; delay: number; label: string }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const t = window.setTimeout(() => setShown(value), delay * 1000 + 150)
    return () => window.clearTimeout(t)
  }, [value, delay])
  return (
    <Progress
      value={shown}
      aria-label={label}
      className="[&_[data-slot=progress-indicator]]:duration-700 [&_[data-slot=progress-indicator]]:ease-out"
    />
  )
}

function ResultCard({ r, rank, delay }: { r: Recommendation; rank: number; delay: number }) {
  const best = rank === 1
  return (
    // The best match stands out: stronger border and shadow, plus a label.
    <Card className={cn('h-full', best && 'shadow-md ring-2 ring-primary/15')}>
      <CardHeader>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          #{rank}
          {best && <Badge>Best match</Badge>}
        </span>
        <CardTitle className="text-lg">{r.name}</CardTitle>
        <CardDescription>
          {r.brand}
          {r.price != null && ` · ${r.price} €`}
        </CardDescription>
        <CardAction className={cn('font-semibold tabular-nums', best ? 'text-3xl' : 'text-2xl')}>
          <CountUp value={pct(r.score)} delay={delay + 0.1} />%
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {r.matched.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="Matched notes">
            {r.matched.map((m) => (
              <li key={m}><Badge variant="secondary">{m}</Badge></li>
            ))}
          </ul>
        )}
        <p className="text-sm">{r.explanation}</p>
        {/* Per-category affinity. This is what shows HOW the score is obtained. */}
        <dl className="flex flex-col gap-1.5">
          {KEYS.map((k) => (
            <div key={k} className="grid grid-cols-[5.5rem_1fr_2.25rem] items-center gap-2 text-xs">
              <dt className="text-muted-foreground">{LABELS[k]}</dt>
              <dd><GrowingBar value={pct(r.breakdown[k])} delay={delay} label={`${LABELS[k]} ${r.breakdown[k].toFixed(2)}`} /></dd>
              <dd className="text-right tabular-nums">{r.breakdown[k].toFixed(2)}</dd>
            </div>
          ))}
        </dl>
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
  // recharts wants one row per axis: { category, m1: 0.8, m3: 0.6, ... }
  const rows = KEYS.map((k) => ({
    category: LABELS[k],
    ...Object.fromEntries(results.map((r) => [r.id, r.breakdown[k]])),
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Score by category</CardTitle>
        <CardDescription>
          Description = cosine similarity between your text and each perfume description (semantic).
          The other axes compare your answers with the perfume attributes.
        </CardDescription>
      </CardHeader>
      <CardContent>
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
      </CardContent>
    </Card>
  )
}
