// Readings list ABOVE the text box (Design screens 10 and 13, spec `readings-list-spec.md`):
// one row per reading, in the order of the words, each with an icon, a short sentence and a tag:
//   Fresh scent          from your words
//   For the evening      from your words
//   Ideally up to $150   from your words
//   Warm spicy scent     engine guess      (found by embeddings, or a guess the user can change)
// The whole row is a button: hovering it tints it and its word in the box, a click opens the
// word's card. Hovering the word tints its row too. With 5 readings or more: two columns.

import {
  Ban, Briefcase, Candy, CandyOff, Citrus, Coffee, Droplets, Flame, Flower2, Gauge, Heart, Leaf, Moon,
  PartyPopper, Snowflake, Sun, Trees, Users, WavesHorizontal, type LucideIcon,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { ICONS } from '@/lib/icons'
import { STATE_LABEL } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Chip } from '@/types'
import { baseId, isRemoved } from '@/lib/readings'

interface Props {
  chips: Chip[]
  removed: string[]
  onOpen: (id: string) => void
  /** Reading whose card is open, or whose word is hovered in the box: its row is tinted. */
  activeId: string | null
  /** Row hovered or focused (null when none), so the box can tint its word. */
  onHover: (id: string | null) => void
}

type State = 'said' | 'guess' | 'yours'
type Row = { id: string; icon: LucideIcon; text: string; state: State }

const SEASON_ICON: Record<string, LucideIcon> = { summer: Sun, winter: Snowflake, spring: Flower2, fall: Leaf, autumn: Leaf }
const OCCASION_ICON: Record<string, LucideIcon> = { evening: Moon, night: Moon, office: Briefcase, casual: Coffee, date: Heart, party: PartyPopper }
const OCCASION_TEXT: Record<string, string> = { evening: 'the evening', night: 'the night', office: 'the office', casual: 'every day', date: 'a date', party: 'a party' }
/** Accord icon by the first matching word of its value ("warm spicy" -> flame). */
const ACCORD_ICON: [RegExp, LucideIcon][] = [
  [/citrus|lemon|bergamot|orange/, Citrus], [/fresh|green|aromatic|herbal|lavender/, Leaf], [/wood|moss|earthy/, Trees],
  [/spic|warm|smok|leather/, Flame], [/flor|rose|jasmine|tuberose/, Flower2], [/sweet|vanilla|gourmand|candy|edible/, Candy],
  [/aquatic|marine|water|ozonic/, WavesHorizontal],
]
const MAX_NARROW = 4 // rows shown on a phone before "+N more"

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const lower = (v: string | number) => String(v).toLowerCase()

export function DecisionList({ chips, removed, onOpen, activeId, onHover }: Props) {
  const [allOnPhone, setAllOnPhone] = useState(false)
  const rows = buildRows(chips.filter((c) => !isRemoved(c.id, removed)))
  if (!rows.length) return null
  const twoCols = rows.length >= 5
  return (
    <div className="flex flex-col gap-1 px-1">
      <ul
        aria-label="What the engine understood"
        // Two columns filled top to bottom (left column first), so the box drops by 4 rows at most.
        className={cn('grid gap-x-6 gap-y-0.5', twoCols && 'sm:grid-flow-col sm:grid-cols-2')}
        style={twoCols ? { gridTemplateRows: `repeat(${Math.ceil(rows.length / 2)}, auto)` } : undefined}
        onMouseLeave={() => onHover(null)}
      >
        {rows.map((r, i) => (
          <motion.li key={r.id} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2, delay: Math.min(i, 7) * 0.06 } }}
            className={cn(i >= MAX_NARROW && !allOnPhone && 'max-sm:hidden')}>
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              onMouseEnter={() => onHover(r.id)}
              onFocus={() => onHover(r.id)}
              onBlur={() => onHover(null)}
              className={cn(
                'flex w-fit max-w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left text-sm text-foreground outline-none transition-colors duration-150',
                'hover:bg-brand-muted focus-visible:bg-brand-muted focus-visible:ring-2 focus-visible:ring-ring/40',
                activeId === r.id && 'bg-brand-muted',
              )}
            >
              <r.icon className={cn('size-4 shrink-0 text-muted-foreground', activeId === r.id && 'text-brand')} aria-hidden />
              <span>{r.text}</span>
              <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[11px] leading-4',
                r.state === 'guess' ? 'bg-warning text-warning-foreground' : r.state === 'yours' ? 'bg-brand/15 text-foreground' : 'bg-muted text-muted-foreground')}>
                {r.state === 'said' ? 'from your words' : STATE_LABEL[r.state]}
              </span>
            </button>
          </motion.li>
        ))}
      </ul>
      {rows.length > MAX_NARROW && !allOnPhone && (
        <button type="button" onClick={() => setAllOnPhone(true)} className="w-fit px-2 text-xs text-muted-foreground underline underline-offset-4 sm:hidden">
          +{rows.length - MAX_NARROW} more
        </button>
      )}
    </div>
  )
}

/** One row per reading, in the order of the words (the price where it is typed too). */
function buildRows(chips: Chip[]): Row[] {
  const seen = new Set<string>()
  // One row per meaning: "evening" and "date" both read as the evening occasion (occasion:evening,
  // occasion:evening:2) give one row, like "What I assumed".
  const once = chips.filter((c) => !seen.has(baseId(c.id)) && !!seen.add(baseId(c.id)))
    .sort((a, b) => (a.span?.[0] ?? Infinity) - (b.span?.[0] ?? Infinity))
  return once.map((c) => {
    const word = c.word ?? String(c.value)
    const d = c.decision
    // Tag: a choice made in a card > an engine guess (a decision, or a meaning found by embeddings) > the user's words.
    const state: State = d && d.state !== 'said' ? d.state : c.source === 'embedding' ? 'guess' : 'said'
    switch (c.type) {
      case 'accord':
      case 'note': {
        if (d && d.state !== 'said') {
          const opt = d.options.find((o) => o.value === d.value)
          const meaning = lower(opt?.label ?? d.value)
          const icon = (opt?.icon && ICONS[opt.icon]) || accordIcon(meaning)
          const text = meaning.replace(/^(an?|the) /, '') === lower(word) ? cap(word) : `${cap(word)} means ${meaning}`
          return { id: c.id, icon, text, state }
        }
        // Rule readings keep the user's word, embedding ones say what was found ("warm" -> "Warm spicy").
        const value = c.source === 'embedding' ? lower(c.value) : lower(word)
        const text = c.importance === 'nice' ? `Ideally ${value}` : c.type === 'note' ? `${cap(value)} note` : `${cap(value)} scent`
        return { id: c.id, icon: c.type === 'note' ? Flower2 : accordIcon(value), text, state }
      }
      case 'season':
        return { id: c.id, icon: SEASON_ICON[lower(c.value)] ?? Sun, text: `For ${lower(c.value)}`, state }
      case 'occasion':
        return { id: c.id, icon: OCCASION_ICON[lower(c.value)] ?? Moon, text: `For ${OCCASION_TEXT[lower(c.value)] ?? lower(c.value)}`, state }
      case 'intensity':
        return { id: c.id, icon: Gauge, text: cap(lower(word)), state }
      case 'emotion':
        return { id: c.id, icon: Heart, text: `Feels ${lower(c.label)}`, state }
      case 'audience':
        return { id: c.id, icon: Users, text: cap(c.label), state }
      case 'avoid':
        // The user's own words ("Not too sweet"), not the engine's "No sweet".
        return { id: c.id, icon: /sweet|sugar|vanilla/.test(lower(word)) ? CandyOff : Ban, text: cap(word), state }
      case 'budget': {
        const strict = !c.tolerance
        const text = c.value === 'none' ? 'No price limit' : `${strict ? 'Up to' : 'Ideally up to'} $${c.value}`
        return { id: c.id, icon: ICONS.budget, text, state: 'said' }
      }
      default:
        return { id: c.id, icon: Droplets, text: cap(word), state }
    }
  })
}

function accordIcon(value: string): LucideIcon {
  return ACCORD_ICON.find(([re]) => re.test(value))?.[1] ?? Droplets
}
