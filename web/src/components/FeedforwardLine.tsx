// "✨ Searching for a fresh scent for her, as a gift · what kind of fresh?"
// One quiet, read-only line ABOVE the text box: the engine's reading of the whole request,
// before any search. Corrections happen on the words themselves, not here.
// Only the amber open question is clickable: it opens that question on its word.

import { Sparkles } from 'lucide-react'

interface Props {
  reading: string | null
  openQuestion: string | null
  pending: boolean
  onOpenQuestion: () => void
}

export function FeedforwardLine({ reading, openQuestion, pending, onOpenQuestion }: Props) {
  return (
    // aria-live: screen readers announce the new reading. The hook already limits updates (350 ms).
    <p aria-live="polite" className="flex min-h-7 flex-wrap items-center gap-x-1.5 px-2 text-sm text-muted-foreground">
      <Sparkles className="size-4 shrink-0" aria-hidden />
      {!reading ? (
        <span className={pending ? 'animate-pulse' : undefined}>
          {pending ? 'Reading…' : 'Start typing, I will tell you what I understand.'}
        </span>
      ) : (
        <>
          <span>Searching for</span>
          <span className="text-foreground">{reading}</span>
          {openQuestion && (
            <>
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={onOpenQuestion}
                className="rounded-sm text-warning-foreground underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {openQuestion}
              </button>
            </>
          )}
        </>
      )}
    </p>
  )
}
