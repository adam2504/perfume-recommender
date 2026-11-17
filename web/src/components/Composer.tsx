// The big pill-shaped text box, with words highlighted INSIDE it.
//
// How the in-text highlights work (a textarea cannot style single words):
// a "mirror" <div> sits exactly behind the textarea, with the same font, padding and wrapping.
// The mirror renders the same text in transparent colour, but wraps recognised words in
// <span>s that draw a dotted underline (understood) or an amber background (needs a detail).
// The textarea on top has a transparent background, so the user sees its real text and caret
// with the mirror's decorations underneath. The engine gives us character ranges (`span`).

import { ArrowUp, Loader2, SlidersHorizontal } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { BlankMenu } from '@/components/BlankMenu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { Blank, BlankOption, Chip, Span } from '@/types'

// Must be IDENTICAL on the textarea and the mirror, otherwise the highlights drift.
const TEXT = 'w-full px-5 pt-4 pb-2 font-sans text-base leading-7 whitespace-pre-wrap break-words'

interface Props {
  value: string
  onChange: (text: string) => void
  chips: Chip[]
  blanks: Blank[]
  openBlankId: string | null
  setOpenBlankId: (id: string | null) => void
  onPick: (blank: Blank, option: BlankOption | null) => void
  onSubmit: () => void
  loading: boolean
  refineOpen: boolean
  onToggleRefine: () => void
  compact?: boolean
}

export function Composer(props: Props) {
  const { value, onChange, chips, blanks, openBlankId, setOpenBlankId, onPick, onSubmit, loading } = props
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const wordBlanks = blanks.filter((b) => b.span)
  const openCount = blanks.length

  // Clicking inside a flagged word opens its question.
  function handleClick(e: React.MouseEvent<HTMLTextAreaElement>) {
    const pos = e.currentTarget.selectionStart
    const hit = wordBlanks.find((b) => pos >= b.span![0] && pos <= b.span![1])
    if (hit) setOpenBlankId(hit.id)
  }

  function pick(blank: Blank, option: BlankOption | null) {
    onPick(blank, option)
    textareaRef.current?.focus() // give the focus back to the text box
  }

  return (
    <div
      className={cn(
        'relative rounded-[28px] border bg-card shadow-sm transition-shadow focus-within:ring-[3px] focus-within:ring-ring/30',
        props.compact && 'rounded-3xl',
      )}
    >
      <div className="relative">
        {/* Mirror: decorations only, hidden from screen readers (the chips row says the same thing). */}
        <div ref={mirrorRef} aria-hidden className={cn(TEXT, 'pointer-events-none absolute inset-0 text-transparent')}>
          {renderMirror(value, chips, wordBlanks, (blank, mark) => (
            <Popover
              key={blank.id}
              open={openBlankId === blank.id}
              onOpenChange={(o) => setOpenBlankId(o ? blank.id : null)}
            >
              <PopoverAnchor asChild>{mark}</PopoverAnchor>
              <PopoverContent align="start" sideOffset={10} className="pointer-events-auto">
                <BlankMenu blank={blank} onPick={pick} />
              </PopoverContent>
            </Popover>
          ))}
          {/* Trailing space keeps the mirror height in sync when the text ends with a newline. */}{' '}
        </div>

        <textarea
          ref={textareaRef}
          aria-label="Describe the perfume you want"
          placeholder="Something fresh for summer, not too sweet, under 80 €"
          className={cn(
            TEXT,
            'relative block field-sizing-content min-h-14 resize-none bg-transparent text-foreground outline-none placeholder:text-muted-foreground',
          )}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onClick={handleClick}
          // Keep the mirror aligned if the textarea ever scrolls.
          onScroll={(e) => mirrorRef.current && (mirrorRef.current.scrollTop = e.currentTarget.scrollTop)}
          onKeyDown={(e) => {
            // Enter = search, Shift+Enter = new line (chat convention).
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              onSubmit()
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
          onClick={onSubmit}
        >
          {loading ? <Loader2 className="animate-spin" /> : <ArrowUp />}
        </Button>
      </div>
    </div>
  )
}

/**
 * Split the text into plain parts and decorated parts.
 * Blanks win over chips when ranges overlap (a word that needs a detail matters more).
 */
function renderMirror(
  text: string,
  chips: Chip[],
  blanks: Blank[],
  wrapBlank: (blank: Blank, mark: ReactNode) => ReactNode,
): ReactNode[] {
  type Range = { span: Span; blank?: Blank; chip?: Chip }
  const ranges: Range[] = [
    ...blanks.map((b): Range => ({ span: b.span!, blank: b })),
    ...chips.filter((c) => c.span).map((c): Range => ({ span: c.span!, chip: c })),
  ]
    // Drop ranges that no longer fit the text (the text changed since the engine answered).
    .filter((r) => r.span[1] <= text.length)
    .sort((a, b) => a.span[0] - b.span[0] || (a.blank ? -1 : 1))

  const out: ReactNode[] = []
  let cursor = 0
  for (const r of ranges) {
    const [start, end] = r.span
    if (start < cursor) continue // overlaps a range already drawn
    if (start > cursor) out.push(text.slice(cursor, start))
    const word = text.slice(start, end)
    if (r.blank) {
      const mark = (
        <span className="relative rounded-sm bg-warning shadow-[0_0_0_3px_var(--warning)]">
          {word}
          {/* Small "?" badge, absolutely positioned so it does not shift the text. */}
          <span className="absolute -top-2.5 -right-2.5 flex size-4 items-center justify-center rounded-full bg-warning-foreground text-[10px] leading-none font-semibold text-background">
            ?
          </span>
        </span>
      )
      out.push(wrapBlank(r.blank, mark))
    } else {
      out.push(
        <span
          key={`${start}-${end}`}
          className={cn(
            'underline decoration-dotted decoration-2 underline-offset-4',
            r.chip!.type === 'avoid' ? 'decoration-destructive/60' : 'decoration-muted-foreground/60',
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
