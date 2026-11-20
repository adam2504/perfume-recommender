// Fuzzy 3-level range (intensity, longevity), copied from Peiling Jiang's fuzzy UI demo (27 s):
// the bars ARE the scale, two round handles sit on their baseline at the edges of the chosen
// bars, "Minimum" and "Maximum" boxes below, and a one-line summary.
// Inside the range: fits (brand). Next level: still considered, ranked lower (faded).
// Further: left out (pale). Bars are clickable (= only that level).

import { Slider as SliderPrimitive } from 'radix-ui'
import { levelFit, rangeLabel, type Range, type Scale } from '@/lib/levels'
import { cn } from '@/lib/utils'

interface Props {
  scale: Scale
  counts: number[]
  value: Range | null
  onCommit: (v: Range | null) => void
  /** Small note under the control (e.g. "estimated from concentration and accords"). */
  note?: string
}

export function LevelRange({ scale, counts, value, onCommit, note }: Props) {
  const n = scale.levels.length
  const range: Range = value ?? [0, n - 1]
  const peak = Math.max(...counts, 1)
  const fits = counts.reduce((s, c, i) => s + (levelFit(i, range) === 1 ? c : 0), 0)
  const lower = counts.reduce((s, c, i) => s + (levelFit(i, range) === 0.5 ? c : 0), 0)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{scale.question}</p>

      {/* Bars with the slider on their baseline. Handles sit on bar EDGES: positions 0..n. */}
      <div className="relative px-2.5 pb-2.5">
        <div className="flex h-16 items-end gap-1.5">
          {counts.map((c, i) => {
            const fit = value ? levelFit(i, range) : 1
            return (
              <button
                key={i}
                type="button"
                aria-label={`Only ${scale.ticks[i]} (${c} perfumes)`}
                onClick={() => onCommit([i, i])}
                className="flex h-full flex-1 cursor-pointer items-end outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn('block w-full rounded-t-[4px] transition-colors', fit === 1 ? 'bg-brand' : fit > 0 ? 'bg-brand/45' : 'bg-[#E4DED6]')}
                  style={{ height: `${Math.max(10, (c / peak) * 100)}%` }}
                />
              </button>
            )
          })}
        </div>
        <SliderPrimitive.Root
          min={0}
          max={n}
          step={1}
          minStepsBetweenThumbs={1}
          value={[range[0], range[1] + 1]}
          onValueChange={([a, b]) => (a !== range[0] || b - 1 !== range[1]) && onCommit([a, b - 1])}
          aria-label={scale.question}
          // Wider than the bars by half a handle on each side: Radix keeps handles inside the track,
          // so this puts their centres exactly on the bar edges.
          className="absolute inset-x-0 bottom-0 flex h-5 cursor-pointer touch-none items-center select-none"
        >
          <SliderPrimitive.Track className="relative h-[3px] grow rounded-full bg-transparent">
            <SliderPrimitive.Range className="absolute h-full rounded-full bg-brand" />
          </SliderPrimitive.Track>
          {[0, 1].map((i) => (
            <SliderPrimitive.Thumb
              key={i}
              aria-label={i === 0 ? 'Minimum' : 'Maximum'}
              aria-valuetext={i === 0 ? scale.ticks[range[0]] : scale.ticks[range[1]]}
              className="block size-5 cursor-pointer rounded-full border border-border bg-background shadow-md outline-none hover:ring-4 hover:ring-brand/15 focus-visible:ring-4 focus-visible:ring-brand/30"
            />
          ))}
        </SliderPrimitive.Root>
      </div>

      {/* Minimum / Maximum boxes (as in the demo). */}
      <div className="flex items-end justify-between gap-3">
        {(['Minimum', 'Maximum'] as const).map((label, i) => (
          <div key={label} className={cn('flex flex-col gap-1', i === 1 && 'items-end')}>
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="rounded-full border px-4 py-1.5 text-sm">{scale.ticks[range[i]]}</span>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground tabular-nums">
        {value ? `${rangeLabel(scale, range)} · ${fits} fit, ${lower} more ranked a little lower` : 'Any level. Drag the handles to choose.'}
        {note && <> · {note}</>}
      </p>
    </div>
  )
}
