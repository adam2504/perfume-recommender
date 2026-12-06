// States that exist because the engine runs on a remote server (Design spec "UI states for a
// remote engine"): waking up, live reading paused, engine not answering, offline demo.
// Rule for all of them: the text box stays usable, nothing blocks a search the user can still run.

import { CloudOff, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { WaitPhase } from '@/hooks/useEngine'
import { cn } from '@/lib/utils'

/** Above the box (or above the results placeholders) while a request waits more than 3 s. */
export function WakeLine({ phase, className }: { phase: Exclude<WaitPhase, 'ok'>; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col gap-1.5 px-2 text-sm', className)}>
      <p className="flex items-center gap-1.5 text-foreground">
        <Sparkles className="size-4 shrink-0 motion-safe:animate-pulse" aria-hidden />
        {phase === 'waking' ? 'Waking up the engine…' : 'Still waking up. This can take up to a minute.'}
      </p>
      <p className="pl-5.5 text-xs text-muted-foreground">The free server sleeps when nobody uses it.</p>
      {phase === 'slow' && (
        // Thin indeterminate bar: says "still working" without promising a duration.
        <div className="relative ml-5.5 h-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="absolute inset-y-0 w-1/3 rounded-full bg-brand/70 motion-safe:animate-[indeterminate_1.4s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:opacity-40" />
        </div>
      )}
    </div>
  )
}

/** Above the box when /interpret failed: the old underlines stay, the hook retries by itself. */
export function ReadingPausedLine() {
  return (
    <p role="status" className="flex min-h-7 items-center gap-1.5 px-2 text-sm text-muted-foreground">
      <CloudOff className="size-4 shrink-0" aria-hidden />
      Live reading paused. Retrying…
    </p>
  )
}

/** In the results area when /recommend failed. Calm, not a red alert: the sentence is not lost. */
export function EngineDownBanner({ onRetry, onOffline }: { onRetry: () => void; onOffline: () => void }) {
  return (
    <section role="alert" className="flex flex-col gap-3 rounded-xl border bg-card px-5 py-4">
      <h2 className="font-semibold">The engine isn't answering.</h2>
      <p className="text-sm text-muted-foreground">
        Your sentence is saved. You can try again, or use the offline demo. It runs in your browser with simple
        word matching instead of the semantic model, so its results are less precise.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="rounded-full" onClick={onRetry}>Try again</Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={onOffline}>Use the offline demo</Button>
      </div>
    </section>
  )
}

/** Persistent tag while the offline demo answers, so nobody mistakes its perfumes for real results. */
export function OfflineTag({ onBack }: { onBack: (() => void) | null }) {
  return (
    <span className="flex items-center gap-2">
      <span className="rounded-full border border-warning-foreground/30 bg-warning px-2 py-0.5 text-xs font-medium text-warning-foreground">
        Offline demo
      </span>
      {onBack && (
        <Button variant="link" size="xs" className="h-auto px-0 text-xs" onClick={onBack}>
          Back to the live engine
        </Button>
      )}
    </span>
  )
}

/** Under the box: the sentence has no scent word, season, budget or strength the engine knows. */
export function UnreadableLine() {
  return (
    <p role="status" className="px-2 text-xs text-muted-foreground">
      I couldn't pick out a scent, season or budget. I'll compare your whole sentence with the perfume descriptions.
      (The engine reads English only.)
    </p>
  )
}
