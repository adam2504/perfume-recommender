// The big pill-shaped text box. All the interaction with the engine's reading lives on the
// words themselves: hover or click a word to see how it was read, change it or remove it.
//
// How it works (a <textarea> cannot style or listen to single words):
// 1. A "mirror" <div> renders the same text, with each recognised word wrapped in a <span>
//    (dotted underline, red for "avoid", amber with "?" when a detail is needed).
//    The mirror is in the normal flow, so it also sets the height of the box.
// 2. The real <textarea> sits exactly on top (absolute, same font/padding/wrapping) with
//    transparent text: it only provides the caret, selection and typing.
// 3. On mouse move / click over the textarea, we hit-test the pointer against the mirror
//    spans' rectangles to know which word is under it, and open ONE popover anchored there.
// The engine gives the character range of each word (`span`), see docs/api-contract.md.

import { ArrowUp, Loader2, SlidersHorizontal } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { BlankMenu } from '@/components/BlankMenu'
import { ReadingMenu } from '@/components/ReadingMenu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { Blank, BlankOption, Chip } from '@/types'

/** Which word/token has its popover open. `pinned` = opened by click or keyboard (stays open). */
export type Active = { id: string; pinned: boolean } | null

// Must be IDENTICAL on the textarea and the mirror, otherwise the highlights drift.
const TEXT = 'w-full px-5 pt-4 pb-2 font-sans text-base leading-7 whitespace-pre-wrap break-words'
const OPEN_DELAY = 120
const CLOSE_DELAY = 220

interface Props {
  value: string
  onChange: (text: string) => void
  chips: Chip[]
  removed: string[]
  blanks: Blank[]
  /** Show missing-field blanks as "+ budget" tokens after the text (off in results mode). */
  showTokens: boolean
  active: Active
  setActive: (a: Active) => void
  onPick: (target: Pick<Blank, 'key' | 'word' | 'span'>, option: BlankOption | null, mode?: 'replace') => void
  onToggleRemoved: (chip: Chip) => void
  onSubmit: () => void
  loading: boolean
  refineOpen: boolean
  onToggleRefine: () => void
  compact?: boolean
}

export function Composer(props: Props) {
  const { value, chips, removed, blanks, active, setActive, onPick, loading } = props
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)

  // Only decorate ranges that still match the text (it may have changed since the engine answered).
  const wordChips = chips.filter((c) => c.span && sameWord(value, c.span, c.word))
  const wordBlanks = blanks.filter((b) => b.span && sameWord(value, b.span, b.word))
  const tokens = props.showTokens ? blanks.filter((b) => !b.span) : []
  const openCount = wordBlanks.length + tokens.length

  // ---------- hover / click logic ----------

  const clearTimers = () => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
  }
  useEffect(() => clearTimers, [])

  // Latest `active`, readable from timers (a timer created before a click must not close
  // the popover that the click pinned in the meantime).
  const latest = useRef<Active>(active)
  useLayoutEffect(() => {
    latest.current = active
    if (active?.pinned) clearTimers()
  }, [active])

  const scheduleClose = () => {
    if (latest.current?.pinned) return
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      if (!latest.current?.pinned) setActive(null)
    }, CLOSE_DELAY)
  }

  /** Id of the decorated word/token under the pointer, if any. */
  function hitTest(x: number, y: number): string | null {
    const els = mirrorRef.current?.querySelectorAll<HTMLElement>('[data-id]') ?? []
    for (const el of els) {
      for (const r of el.getClientRects()) {
        if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return el.dataset.id!
      }
    }
    return null
  }

  function handleMouseMove(e: React.MouseEvent) {
    const id = hitTest(e.clientX, e.clientY)
    if (textareaRef.current) textareaRef.current.style.cursor = id?.startsWith('field:') ? 'pointer' : ''
    if (!id) return scheduleClose()
    window.clearTimeout(closeTimer.current)
    if (latest.current?.pinned || latest.current?.id === id) return
    window.clearTimeout(openTimer.current)
    openTimer.current = window.setTimeout(() => {
      if (!latest.current?.pinned) setActive({ id, pinned: false })
    }, OPEN_DELAY)
  }

  function handleClick(e: React.MouseEvent) {
    clearTimers()
    const id = hitTest(e.clientX, e.clientY)
    // Click on a word pins its popover. Click elsewhere closes a pinned one.
    setActive(id ? { id, pinned: true } : null)
  }

  // ---------- popover content ----------

  const activeChip = chips.find((c) => c.id === active?.id)
  const activeBlank = blanks.find((b) => b.id === active?.id)
  // Virtual anchor: the popover positions itself under the active word in the mirror.
  const activeIdRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    activeIdRef.current = active?.id ?? null
  }, [active])
  const anchorRef = useRef({
    getBoundingClientRect: () => {
      const el = mirrorRef.current?.querySelector(`[data-id="${CSS.escape(activeIdRef.current ?? '')}"]`)
      return el?.getClientRects()[0] ?? new DOMRect()
    },
  })

  const back = () => textareaRef.current?.focus()

  return (
    <div
      className={cn(
        'relative rounded-[28px] border bg-card shadow-sm transition-shadow focus-within:ring-[3px] focus-within:ring-ring/30',
        props.compact && 'rounded-3xl',
      )}
    >
      <div className="relative" onMouseMove={handleMouseMove} onMouseLeave={scheduleClose}>
        {/* Mirror: the visible text + decorations. Hidden from screen readers (the textarea has the text,
            and "Engine details" lists the readings). */}
        <div ref={mirrorRef} aria-hidden className={cn(TEXT, 'pointer-events-none min-h-14 text-foreground')}>
          {renderMirror(value, wordChips, wordBlanks, removed, active?.id ?? null)}
          {tokens.map((b) => (
            <span
              key={b.id}
              data-id={b.id}
              className={cn(
                'ml-1.5 inline-block rounded-full border border-dashed border-warning-foreground/50 bg-warning px-2 py-0.5 align-[1px] text-xs leading-none text-warning-foreground',
                active?.id === b.id && 'ring-2 ring-warning-foreground/30',
              )}
            >
              + {b.label.toLowerCase()}
            </span>
          ))}
          {/* Zero-width space keeps the last empty line when the text ends with a newline. */}
          {'​'}
        </div>

        <textarea
          ref={textareaRef}
          aria-label="Describe the perfume you want"
          placeholder="Something fresh for summer, not too sweet, under 80 €"
          className={cn(
            TEXT,
            'absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-transparent caret-foreground outline-none placeholder:text-muted-foreground selection:bg-primary/15',
          )}
          value={value}
          onChange={(e) => props.onChange(e.target.value)}
          onClick={handleClick}
          onKeyDown={(e) => {
            // Enter = search, Shift+Enter = new line (chat convention).
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              props.onSubmit()
            }
          }}
        />
      </div>

      {/* Bottom bar */}
      <div className="flex items-center gap-2 px-3 pb-3">
        <Button
          type="button"
          variant={props.refineOpen ? 'secondary' : 'outline'}
          size="sm"
          className="rounded-full"
          aria-expanded={props.refineOpen}
          onClick={props.onToggleRefine}
        >
          <SlidersHorizontal data-icon="inline-start" />
          Refine
        </Button>
        {openCount > 0 && (
          <Badge className="bg-warning text-warning-foreground">
            {openCount} {openCount === 1 ? 'detail' : 'details'} open
          </Badge>
        )}
        <Button
          type="button"
          size="icon"
          className="ml-auto rounded-full"
          aria-label="Find my perfume"
          disabled={value.trim().length < 3 || loading}
          onClick={props.onSubmit}
        >
          {loading ? <Loader2 className="animate-spin" /> : <ArrowUp />}
        </Button>
      </div>

      {/* ONE popover for every word/token, anchored on the active one. */}
      <Popover open={!!(activeChip || activeBlank)} onOpenChange={(o) => !o && setActive(null)}>
        <PopoverAnchor virtualRef={anchorRef} />
        <PopoverContent
          align="start"
          sideOffset={8}
          // Hover must not steal the focus while the user types. Click/keyboard may.
          onOpenAutoFocus={(e) => !active?.pinned && e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            back()
          }}
          onMouseEnter={() => window.clearTimeout(closeTimer.current)}
          onMouseLeave={scheduleClose}
        >
          {activeChip && (
            <ReadingMenu
              chip={activeChip}
              removed={removed.includes(activeChip.id)}
              onChange={(chip, opt) => {
                // Changing an understood word rewrites that word in the text.
                onPick(chip as Pick<Blank, 'key' | 'word' | 'span'>, opt, 'replace')
                setActive(null)
              }}
              onToggleRemoved={(chip) => {
                props.onToggleRemoved(chip)
                setActive(null)
              }}
            />
          )}
          {activeBlank && (
            <BlankMenu
              blank={activeBlank}
              onPick={(b, opt) => {
                onPick(b, opt)
                setActive(null)
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}

/** True when the text at `span` is still the word the engine read (case-insensitive). */
function sameWord(text: string, span: [number, number], word: string | null) {
  if (span[1] > text.length) return false
  return !word || text.slice(span[0], span[1]).toLowerCase() === word.toLowerCase()
}

/**
 * Split the text into plain parts and decorated parts.
 * Blanks win over chips when ranges overlap (a word that needs a detail matters more).
 */
function renderMirror(text: string, chips: Chip[], blanks: Blank[], removed: string[], activeId: string | null): ReactNode[] {
  type Range = { span: [number, number]; id: string; blank?: Blank; chip?: Chip }
  const ranges: Range[] = [
    ...blanks.map((b): Range => ({ span: b.span!, id: b.id, blank: b })),
    ...chips.map((c): Range => ({ span: c.span!, id: c.id, chip: c })),
  ].sort((a, b) => a.span[0] - b.span[0] || (a.blank ? -1 : 1))

  const out: ReactNode[] = []
  let cursor = 0
  for (const r of ranges) {
    const [start, end] = r.span
    if (start < cursor) continue // overlaps a range already drawn
    if (start > cursor) out.push(text.slice(cursor, start))
    const word = text.slice(start, end)
    const isActive = activeId === r.id
    // box-shadow instead of padding: highlights must not change the text layout.
    const activeBg = isActive && 'rounded-sm bg-accent shadow-[0_0_0_3px_var(--accent)]'

    if (r.blank) {
      out.push(
        <span key={r.id} data-id={r.id} className="relative rounded-sm bg-warning text-warning-foreground shadow-[0_0_0_3px_var(--warning)]">
          {word}
          {/* Small "?" badge, absolutely positioned so it does not shift the text. */}
          <span className="absolute -top-2.5 -right-2.5 flex size-4 items-center justify-center rounded-full bg-warning-foreground text-[10px] leading-none font-semibold text-background">
            ?
          </span>
        </span>,
      )
    } else {
      const isRemoved = removed.includes(r.id)
      out.push(
        <span
          key={r.id}
          data-id={r.id}
          className={cn(
            'decoration-2 underline-offset-4',
            isRemoved
              ? 'text-muted-foreground line-through decoration-muted-foreground/70'
              : r.chip!.type === 'avoid'
                ? 'text-destructive underline decoration-destructive/50 decoration-dotted'
                : 'underline decoration-muted-foreground/60 decoration-dotted',
            activeBg,
          )}
        >
          {word}
        </span>,
      )
    }
    cursor = end
  }
  out.push(text.slice(cursor))
  return out
}
