// Fuzzy 3-level slider (intensity, longevity): two handles you pull apart to accept more levels.
// Bars = how many perfumes have each level. Inside the range: fits. Next to it: ranked a little
// lower (faded). Further: left out (pale). Same look as the price card.

import { Slider as SliderPrimitive } from 'radix-ui'
import { levelFit, rangeLabel, type Range, type Scale } from '@/lib/levels'
import { cn } from '@/lib/utils'

interface Props {
  scale: Scale
  counts: number[]
  value: Range | null
  onCommit: (v: Range | null) => void
  /** Small note under the control (e.g. "estimated from concentration and base notes"). */
  note?: string
}

export function LevelRange({ scale, counts, value, onCommit, note }: Props) {
  const range: Range = value ?? [0, scale.levels.length - 1]
  const peak = Math.max(...counts, 1)
  const fits = counts.reduce((n, c, i) => n + (levelFit(i, range) === 1 ? c : 0), 0)
  const lower = counts.reduce((n, c, i) => n + (levelFit(i, range) === 0.5 ? c : 0), 0)
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-muted-foreground">
        {scale.question}
        {value && <span className="text-foreground"> · {rangeLabel(scale, range)}</span>}
      </p>
      <div className="flex h-12 items-end gap-2 px-2">
        {counts.map((c, i) => {
          const fit = value ? levelFit(i, range) : 1
          return (
            <button
              key={i}
              type="button"
              aria-label={`Only ${scale.ticks[i]} (${c} perfumes)`}
              onClick={() => onCommit([i, i])}
              className="flex h-full flex-1 cursor-pointer items-end rounded-md px-1 outline-none hover:bg-brand/10 focus-visible:bg-brand/10"
            >
              <span
                className={cn('block w-full rounded-t-[3px] transition-colors', fit === 1 ? 'bg-brand' : fit > 0 ? 'bg-brand/45' : 'bg-[#E4DED6]')}
                style={{ height: `${Math.max(8, (c / peak) * 100)}%` }}
              />
            </button>
          )
        })}
      </div>
      <SliderPrimitive.Root
        min={0}
        max={scale.levels.length - 1}
        step={1}
        minStepsBetweenThumbs={0}
        value={range}
        onValueChange={(v) => (v[0] !== range[0] || v[1] !== range[1]) && onCommit([v[0], v[1]])}
        aria-label={scale.question}
        className="relative flex h-5 w-full cursor-pointer touch-none items-center px-2 select-none"
      >
        <SliderPrimitive.Track className="relative h-1 grow rounded-full bg-muted">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-brand" />
        </SliderPrimitive.Track>
        {range.map((v, i) => (
          <SliderPrimitive.Thumb
            key={i}
            aria-label={i === 0 ? 'From' : 'To'}
            aria-valuetext={scale.ticks[v]}
            className="block size-4 cursor-pointer rounded-full border-2 border-brand bg-background shadow-sm outline-none hover:ring-4 hover:ring-brand/15 focus-visible:ring-4 focus-visible:ring-brand/30"
          />
        ))}
      </SliderPrimitive.Root>
      <div className="flex justify-between px-1 text-[11px] text-muted-foreground">
        {scale.ticks.map((t) => <span key={t}>{t}</span>)}
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {value ? `${fits} fit · ${lower} more ranked a little lower` : 'Any level. Pull the handles together to choose.'}
        {note && <> · {note}</>}
      </p>
    </div>
  )
}
