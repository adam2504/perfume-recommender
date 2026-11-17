// Results: profile summary, top 3 cards, radar comparison, and the "Sharpen" blanks.
// Covers requirement 6 of the brief: profile summary, semantic scores, per-category scores,
// ranked recommendations and a visualisation.

import { RotateCcw } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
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

interface Props {
  data: RecommendResponse | null
  loading: boolean
  blanks: Blank[]
  onPick: (blank: Blank, option: BlankOption | null) => void
  /** Start over: empty box, no results. */
  onNewSearch: () => void
}

export function Results({ data, loading, blanks, onPick, onNewSearch }: Props) {
  // First load: placeholders with the final layout, so nothing jumps.
  if (!data) {
    return (
      <div className="grid gap-4 md:grid-cols-3" aria-busy>
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
      </div>
    )
  }

  return (
    // While re-ranking, keep the old cards visible but dimmed (no flash of empty content).
    <section aria-busy={loading} className={cn('flex flex-col gap-6 transition-opacity', loading && 'opacity-60')}>
      <div className="flex flex-wrap items-center gap-3 px-2">
        <p className="text-sm text-muted-foreground">{data.profileSummary}</p>
        <Button variant="outline" size="sm" className="ml-auto rounded-full" onClick={onNewSearch}>
          <RotateCcw data-icon="inline-start" />
          New search
        </Button>
      </div>

      {data.results.length === 0 ? (
        <p className="px-2">No perfume matches these constraints. Try a higher budget or remove a chip.</p>
      ) : (
        <ol className="grid gap-4 md:grid-cols-3">
          <AnimatePresence initial={false}>
            {data.results.map((r, i) => (
              // layout: when the ranking changes, cards slide to their new place.
              // Cards come in one after the other (60 ms apart), then slide when the ranking changes.
              <motion.li key={r.id} layout initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: 0.15 + i * 0.06 } }}
                exit={{ opacity: 0 }}>
                <ResultCard r={r} rank={i + 1} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      {blanks.length > 0 && <SharpenPanel blanks={blanks} onPick={onPick} />}

      {data.results.length > 0 && <RadarCard results={data.results} />}
    </section>
  )
}

function ResultCard({ r, rank }: { r: Recommendation; rank: number }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <span className="text-xs text-muted-foreground">#{rank}</span>
        <CardTitle className="text-lg">{r.name}</CardTitle>
        <CardDescription>
          {r.brand}
          {r.price != null && ` · ${r.price} €`}
        </CardDescription>
        <CardAction className="text-2xl font-semibold tabular-nums">{pct(r.score)}%</CardAction>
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
              <dd><Progress value={pct(r.breakdown[k])} aria-label={`${LABELS[k]} ${r.breakdown[k].toFixed(2)}`} /></dd>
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
