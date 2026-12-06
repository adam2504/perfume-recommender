// The big pill-shaped text box. The engine's reading lives on the words themselves, in 3 styles:
//   1. understood word  : dotted underline, hover = how it was read + score (read-only)
//   2. vague word       : amber + "?", click = "What kind of fresh?" (answer is written in the text)
//   3. missing field    : ghost "+ budget" token after the text, click = a short question
// Only 2 and 3 ask something, so only they get the pointer cursor.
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

import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ReadingCard } from '@/components/ReadingCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import type { Importance } from '@/lib/importance'
import { budgetValue, onItsWord, wordReadings } from '@/lib/readings'
import type { BudgetValue } from '@/lib/textFields'
import { cn } from '@/lib/utils'
import type { Blank, BlankOption, Chip } from '@/types'

/** Which word/token has its popover open. `pinned` = opened by click or keyboard (stays open). */
export type Active = { id: string; pinned: boolean } | null

// Must be IDENTICAL on the textarea and the mirror, otherwise the highlights drift.
const TEXT = 'w-full px-5 pt-4 pb-2 font-sans text-base leading-7 whitespace-pre-wrap break-words'
const OPEN_DELAY = 120
const CLOSE_DELAY = 220
const PINNED_CLOSE_DELAY = 450 // a clicked card waits a bit longer before closing
// Design rules, so the box never looks like a form:
const MAX_AMBER = 2 // vague words flagged at the same time
const MAX_TOKENS = 3 // "+ field" tokens at the same time
const TOKEN_PAUSE = 1000 // tokens only appear after a typing pause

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
  onPick: (target: Pick<Blank, 'key' | 'word' | 'span'>, option: BlankOption | null) => void
  onToggleRemoved: (chip: Chip) => void
  /** Price rule changed from the hover card on the price words (rewrites the sentence). */
  onBudget: (v: BudgetValue | null) => void
  /** A decision changed from its card (Feedforward): store the user's choice for this word. */
  onDecide: (key: string, value: string) => void
  /** Must have / nice to have / not needed on an accord or note (3-position toggle). */
  onImportance: (chip: Chip, v: Importance) => void
  onSubmit: () => void
  loading: boolean
  refineOpen: boolean
  onToggleRefine: () => void
  /** Reading whose row is hovered in the list above the box: its word is tinted (Design screen 13). */
  linkedId?: string | null
  /** Results mode: the box becomes a slim one-line bar. Clicking it calls onExpand. */
  compact?: boolean
  onExpand?: () => void
}

export function Composer(props: Props) {
  const { value, chips, removed, blanks, active, setActive, onPick, loading } = props
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)

  // Readings may be older than the text (it may have changed since the engine answered):
  // each one is moved back onto its word (see `onItsWord`), or left out if the word is gone.
  // The price reading is rebuilt from the text itself (see lib/readings.ts).
  const wordChips = wordReadings(value, chips)
  const wordBlanks = blanks.map((b) => onItsWord(value, b)).filter((b) => b != null).slice(0, MAX_AMBER)

  // "+ field" tokens wait for a typing pause, then show (max 3).
  // `settled` = the text as it was after the last pause. While typing, value !== settled.
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), TOKEN_PAUSE)
    return () => window.clearTimeout(t)
  }, [value])
  const paused = settled === value
  const tokens = props.showTokens && paused ? blanks.filter((b) => !b.span).slice(0, MAX_TOKENS) : []
  const openCount = wordBlanks.length + tokens.length

  // ---------- keyboard path (Design screen 10) ----------
  // With the caret at the end of the text, the down arrow moves into the readings: arrows go from
  // one to the next, Enter opens its card, Escape goes back to typing. The focus stays in the
  // textarea, so typing any other key just continues the sentence. Enter still searches otherwise.
  const navIds = drawnIds(wordChips, wordBlanks).concat(tokens.map((b) => b.id))
  const [kbId, setKbId] = useState<string | null>(null)
  const kbOn = kbId != null && navIds.includes(kbId)
  const kbChip = wordChips.find((c) => c.id === kbId)
  const kbBlank = blanks.find((b) => b.id === kbId)
  const kbSay = !kbOn ? '' : `${kbChip ? kbChip.word : kbBlank?.word ?? kbBlank?.label ?? ''}: ${
    kbChip ? kbChip.label : kbBlank?.question ?? ''}. ${navIds.indexOf(kbId!) + 1} of ${navIds.length}. Enter opens it, Escape goes back to typing.`

  function handleKeys(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (kbOn) {
      const i = navIds.indexOf(kbId!)
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault()
        setKbId(navIds[Math.min(i + 1, navIds.length - 1)])
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault()
        setKbId(i === 0 ? null : navIds[i - 1])
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        clearTimers()
        setActive({ id: kbId!, pinned: true })
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setKbId(null)
      } else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        setKbId(null) // any other key: back to typing, the key does its usual job
      }
      return
    }
    const atEnd = e.currentTarget.selectionStart === value.length && e.currentTarget.selectionEnd === value.length
    if (e.key === 'ArrowDown' && atEnd && navIds.length > 0) {
      e.preventDefault()
      setKbId(navIds[0])
      return
    }
    // Enter = search, Shift+Enter = new line (chat convention).
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      props.onSubmit()
    }
  }

  // ---------- hover / click logic ----------

  const clearTimers = () => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
  }
  useEffect(() => clearTimers, [])

  // Latest `active`, readable from timers.
  const latest = useRef<Active>(active)
  useLayoutEffect(() => {
    latest.current = active
    if (active?.pinned) clearTimers()
  }, [active])

  // Pointer held down inside the card (e.g. dragging the price slider): never close meanwhile.
  const dragging = useRef(false)
  useEffect(() => {
    const up = () => { dragging.current = false }
    window.addEventListener('pointerup', up)
    return () => window.removeEventListener('pointerup', up)
  }, [])

  // Leaving the word and the card closes it, also after a click (a click no longer locks it).
  // A clicked card just waits a little longer, so moving the mouse into it is easy.
  const scheduleClose = () => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      if (dragging.current) return scheduleClose()
      setActive(null)
    }, latest.current?.pinned ? PINNED_CLOSE_DELAY : CLOSE_DELAY)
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
    // Pointer only on what asks something (amber words, tokens). Understood words keep the text cursor.
    if (textareaRef.current) textareaRef.current.style.cursor = isAsk(id) || wordChips.some((c) => c.id === id && c.decision) ? 'pointer' : ''
    if (!id) return scheduleClose()
    window.clearTimeout(closeTimer.current)
    if (latest.current?.id === id) return
    // Hovering another word switches to it, even if the current card was opened by a click.
    window.clearTimeout(openTimer.current)
    openTimer.current = window.setTimeout(() => setActive({ id, pinned: false }), OPEN_DELAY)
  }

  function handleClick(e: React.MouseEvent) {
    clearTimers()
    const id = hitTest(e.clientX, e.clientY)
    // Click on a word pins its popover. Click elsewhere closes a pinned one.
    setActive(id ? { id, pinned: true } : null)
  }

  // ---------- popover content ----------

  // The card keeps showing the last word while it animates out (closing must not empty it).
  const [shownId, setShownId] = useState<string | null>(null)
  if (active && active.id !== shownId) setShownId(active.id)
  // Right after a card rewrites the sentence (e.g. "ideally " before the word), the chips are
  // stale until the engine re-reads the text, so the word is briefly missing from wordChips.
  // Keep showing the last known chip meanwhile, otherwise the card empties and closes.
  const [lastChip, setLastChip] = useState<Chip | null>(null)
  const foundChip = wordChips.find((c) => c.id === shownId)
  // Compare by content: some chips (the price one) are rebuilt on every render, so comparing
  // objects would set state on every render and loop ("Too many re-renders").
  if (foundChip && JSON.stringify(foundChip) !== JSON.stringify(lastChip)) setLastChip(foundChip)
  const activeChip = foundChip ?? (lastChip?.id === shownId ? lastChip : undefined)
  const activeBlank = blanks.find((b) => b.id === shownId)
  const open = !!active && (activeChip?.id === active.id || blanks.some((b) => b.id === active.id))
  // Virtual anchor: the popover positions itself under the active word in the mirror.
  // It keeps the last word while closing, so the card fades out in place instead of jumping.
  // The anchor is frozen where the word was when the card opened (relative to the box), so a
  // rewrite of the sentence (e.g. "ideally " inserted before the word) does not slide the card
  // out from under the pointer, which would close it.
  const activeIdRef = useRef<string | null>(null)
  const anchorOffset = useRef<DOMRect | null>(null)
  const activeId = active?.id ?? null
  useLayoutEffect(() => {
    if (!activeId) return
    activeIdRef.current = activeId
    const el = mirrorRef.current?.querySelector(`[data-id="${CSS.escape(activeId)}"]`)
    const r = el?.getClientRects()[0]
    const m = mirrorRef.current?.getBoundingClientRect()
    anchorOffset.current = r && m ? new DOMRect(r.left - m.left, r.top - m.top, r.width, r.height) : null
  }, [activeId])
  const anchorRef = useRef({
    getBoundingClientRect: () => {
      const m = mirrorRef.current?.getBoundingClientRect()
      const o = anchorOffset.current
      return m && o ? new DOMRect(m.left + o.x, m.top + o.y, o.width, o.height) : new DOMRect()
    },
  })

  const back = () => textareaRef.current?.focus()

  // After a search the box steps back: a calm one-line bar, so the results lead.
  // It is a button, not a squeezed textarea (one line + in-text decorations do not truncate well).
  if (props.compact) {
    return (
      <button
        type="button"
        onClick={props.onExpand}
        aria-label={`Edit your search: ${value}`}
        className="group flex w-full items-center gap-3 rounded-full border bg-card px-5 py-2.5 text-left text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex-1 truncate">{value}</span>
        <span className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs text-muted-foreground group-hover:bg-background">
          <Pencil className="size-3" aria-hidden />
          Edit
        </span>
      </button>
    )
  }

  return (
    <div
      className="relative rounded-[28px] border bg-card shadow-sm transition-shadow focus-within:ring-[3px] focus-within:ring-ring/30"
    >
      <div className="relative" onMouseMove={handleMouseMove} onMouseLeave={scheduleClose}>
        {/* Mirror: the visible text + decorations. Hidden from screen readers (the textarea has the text,
            and "Engine details" lists the readings). */}
        <div ref={mirrorRef} aria-hidden className={cn(TEXT, 'pointer-events-none min-h-14 text-foreground')}>
          {renderMirror(value, wordChips, wordBlanks, removed, active?.id ?? (kbOn ? kbId : null), props.linkedId ?? null)}
          {tokens.map((b) => (
            // Type 3, "ghost" style: dashed outline + "+" icon, no fill (Design).
            <span
              key={b.id}
              data-id={b.id}
              className={cn(
                'ml-1.5 inline-flex items-center gap-0.5 rounded-full border border-dashed border-muted-foreground/50 px-2 py-0.5 align-[1px] text-xs leading-none text-muted-foreground',
                (active?.id === b.id || (kbOn && kbId === b.id)) && 'border-foreground/60 text-foreground',
              )}
            >
              <Plus className="size-3" aria-hidden />
              {b.label.toLowerCase()}
            </span>
          ))}
          {/* Zero-width space keeps the last empty line when the text ends with a newline. */}
          {'​'}
        </div>

        <textarea
          ref={textareaRef}
          aria-label="Describe the perfume you want"
          placeholder="Something fresh for summer, not too sweet, around $150"
          className={cn(
            TEXT,
            'absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-transparent caret-foreground outline-none placeholder:text-muted-foreground selection:bg-primary/15',
          )}
          value={value}
          onChange={(e) => props.onChange(e.target.value)}
          onClick={(e) => {
            setKbId(null)
            handleClick(e)
          }}
          onKeyDown={handleKeys}
          // Leaving the box ends the keyboard path, unless the focus went into the card it opened.
          onBlur={() => !latest.current?.pinned && setKbId(null)}
        />
        <span className="sr-only" aria-live="polite">{kbSay}</span>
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
          Questionnaire
        </Button>
        {openCount > 0 && (
          <Badge className="bg-warning text-warning-foreground">
            {openCount} {openCount === 1 ? 'detail' : 'details'} open
          </Badge>
        )}
        {/* Keyboard path hint: only when there are readings to review, and not on touch screens. */}
        {navIds.length > 0 && (
          <span className="ml-auto hidden items-center gap-1.5 text-xs text-muted-foreground [@media(hover:hover)]:flex">
            <kbd className="flex size-5 items-center justify-center rounded border bg-background font-sans">
              <ArrowDown className="size-3" aria-hidden />
              <span className="sr-only">Down arrow</span>
            </kbd>
            {kbOn ? 'Enter opens it, Esc goes back' : `to review the ${navIds.length === 1 ? 'reading' : `${navIds.length} readings`}`}
          </span>
        )}
        <Button
          type="button"
          size="icon"
          className={cn('rounded-full', navIds.length > 0 ? 'ml-2' : 'ml-auto')}
          aria-label="Find my perfume"
          disabled={value.trim().length < 3 || loading}
          onClick={props.onSubmit}
        >
          {loading ? <Loader2 className="animate-spin" /> : <ArrowUp />}
        </Button>
      </div>

      {/* ONE popover for every word/token, anchored on the active one. */}
      <Popover open={open} onOpenChange={(o) => !o && setActive(null)}>
        <PopoverAnchor virtualRef={anchorRef} />
        <PopoverContent
          align="start"
          sideOffset={8}
          className={cn(
            // Motion (in): fade + slight rise + scale from 97%, 200 ms ease-out.
            // Motion (out): faster fade + scale to 97%, 150 ms, so leaving feels responsive.
            'duration-200 ease-out data-[state=closed]:duration-150 data-[state=open]:slide-in-from-top-1 data-[state=closed]:slide-out-to-top-1 data-[state=open]:zoom-in-[0.97] data-[state=closed]:zoom-out-[0.97]',
            activeChip?.type === 'budget' ? 'w-80' : 'w-auto max-w-sm rounded-2xl p-3.5',
          )}
          // Using a control inside the card pins it, so dragging the slider out of it keeps it open.
          onPointerDownCapture={() => {
            dragging.current = true
            if (active && !active.pinned) setActive({ id: active.id, pinned: true })
          }}
          // Hover must not steal the focus while the user types. Click/keyboard may.
          onOpenAutoFocus={(e) => !active?.pinned && e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            back()
          }}
          onMouseEnter={() => window.clearTimeout(closeTimer.current)}
          onMouseLeave={scheduleClose}
        >
          <ReadingCard
            chip={activeChip}
            blank={activeBlank}
            removed={removed}
            budget={budgetValue(value)}
            onBudget={props.onBudget}
            onImportance={props.onImportance}
            onDecide={props.onDecide}
            onToggleRemoved={props.onToggleRemoved}
            onPick={onPick}
            onDone={() => setActive(null)}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}

/** Ids of things that ask the user something: vague words and missing-field tokens. */
const isAsk = (id: string | null) => !!id && (id.startsWith('clarify:') || id.startsWith('field:') || id === 'budget')

/**
 * Split the text into plain parts and decorated parts.
 * Blanks win over chips when ranges overlap (a word that needs a detail matters more).
 */
function renderMirror(text: string, chips: Chip[], blanks: Blank[], removed: string[], activeId: string | null, linkedId: string | null): ReactNode[] {
  type Range = { span: [number, number]; id: string; blank?: Blank; chip?: Chip }
  const ranges: Range[] = [
    ...blanks.map((b): Range => ({ span: b.span!, id: b.id, blank: b })),
    ...chips.map((c): Range => ({ span: c.span!, id: c.id, chip: c })),
  ].sort((a, b) => a.span[0] - b.span[0] || (a.blank ? -1 : 1))

  const out: ReactNode[] = []
  const seen = new Map<string, number>()
  let cursor = 0
  for (const r of ranges) {
    const [start, end] = r.span
    if (start < cursor) continue // overlaps a range already drawn
    // React key: the reading id, so a word that stays keeps its element (no blink). A repeated word
    // ("for spring, for spring") gives the same id twice: number the copies, or React mixes them up.
    const n = seen.get(r.id) ?? 0
    seen.set(r.id, n + 1)
    const key = n ? `${r.id}#${n}` : r.id
    if (start > cursor) out.push(text.slice(cursor, start))
    const word = text.slice(start, end)
    const isActive = activeId === r.id
    // box-shadow instead of padding: highlights must not change the text layout.
    const activeBg = isActive ? 'rounded-sm bg-accent shadow-[0_0_0_3px_var(--accent)]'
      // Its row is hovered above the box: the same warm tint as the row, so the eye links them.
      : linkedId === r.id ? 'rounded-sm bg-brand-muted shadow-[0_0_0_3px_var(--brand-muted)]' : null

    if (r.blank) {
      out.push(
        <span key={key} data-id={r.id} className="relative rounded-sm bg-warning text-warning-foreground shadow-[0_0_0_3px_var(--warning)]">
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
          key={key}
          data-id={r.id}
          className={cn(
            // New readings fade their underline in. Readings that stay keep their element (key = id), so they don't blink.
            'decoration-2 underline-offset-4 transition-[background-color,box-shadow] duration-150 motion-safe:animate-[underline-in_150ms_ease-out]',
            isRemoved
              ? 'text-muted-foreground line-through decoration-muted-foreground/70'
              : r.chip!.type === 'avoid'
                ? 'text-destructive underline decoration-destructive/50 decoration-dotted'
                : r.chip!.decision?.state === 'yours'
                  // Answered: the underline becomes solid.
                  ? 'underline decoration-foreground/60 decoration-solid'
                : r.chip!.decision?.state === 'guess'
                  // The engine guessed something here: brand underline, the word invites a look.
                  ? 'underline decoration-brand decoration-dotted'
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

/** Ids of the decorated words, in text order, as renderMirror draws them (overlaps skipped, blanks first). */
function drawnIds(chips: Chip[], blanks: Blank[]): string[] {
  const ranges = [
    ...blanks.map((b) => ({ span: b.span!, id: b.id, blank: true })),
    ...chips.map((c) => ({ span: c.span!, id: c.id, blank: false })),
  ].sort((a, b) => a.span[0] - b.span[0] || (a.blank ? -1 : 1))
  const ids: string[] = []
  let cursor = 0
  for (const r of ranges) {
    if (r.span[0] < cursor) continue
    if (!ids.includes(r.id)) ids.push(r.id)
    cursor = r.span[1]
  }
  return ids
}
