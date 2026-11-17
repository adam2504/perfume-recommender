// "✨ You want [a fresh gift scent for her] · what kind of fresh?"
// One quiet line ABOVE the text box that says what the engine understood, before any search.
// - The underlined intent opens a popover with other readings (correct a wrong guess in one click).
// - The amber question opens the first open blank.

import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import type { Answers, Intent } from '@/types'

interface Props {
  intent: Intent | null
  pending: boolean
  onAlternative: (patch: Partial<Answers>) => void
  onOpenQuestion: () => void
}

export function FeedforwardLine({ intent, pending, onAlternative, onOpenQuestion }: Props) {
  // Controlled, so picking an alternative closes the popover (visible feedback that it worked).
  const [open, setOpen] = useState(false)
  return (
    // aria-live: screen readers announce the new reading. The hook already limits updates (350 ms).
    <p aria-live="polite" className="flex min-h-7 flex-wrap items-center gap-x-1.5 px-2 text-sm text-muted-foreground">
      <Sparkles className="size-4 shrink-0" aria-hidden />
      {!intent ? (
        <span className={pending ? 'animate-pulse' : undefined}>
          {pending ? 'Reading…' : 'Start typing, I will tell you what I understand.'}
        </span>
      ) : (
        <>
          <span>You want</span>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="rounded-sm text-foreground underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {intent.text}
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64">
              <PopoverHeader>
                <PopoverTitle>Did you mean…</PopoverTitle>
              </PopoverHeader>
              <div className="flex flex-col">
                {intent.alternatives.map((alt) => (
                  <Button key={alt.label} variant="ghost" className="justify-start" onClick={() => { onAlternative(alt.patch); setOpen(false) }}>
                    {alt.label}
                  </Button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          {intent.openQuestion && (
            <>
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={onOpenQuestion}
                className="rounded-sm text-warning-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {intent.openQuestion}
              </button>
            </>
          )}
        </>
      )}
    </p>
  )
}
