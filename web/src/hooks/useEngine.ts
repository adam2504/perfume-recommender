// Engine status for the UI: offline mode, and how long the oldest request has been waiting.
//
// The waiting time is turned into a phase, so the UI only re-renders when the phase changes:
//   ok      : nothing waiting, or waiting less than 3 s (a normal request)
//   waking  : waiting 3 to 8 s, the server is probably asleep ("Waking up the engine…")
//   slow    : waiting more than 8 s ("Still waking up. This can take up to a minute.")

import { useEffect, useState, useSyncExternalStore } from 'react'
import { engineStore } from '@/api/client'

export type WaitPhase = 'ok' | 'waking' | 'slow'
const WAKING_AFTER = 3_000
const SLOW_AFTER = 8_000

const phaseAt = (since: number | null, now: number): WaitPhase =>
  since == null ? 'ok' : now - since >= SLOW_AFTER ? 'slow' : now - since >= WAKING_AFTER ? 'waking' : 'ok'

export function useEngine() {
  const { offline, waitingSince } = useSyncExternalStore(engineStore.subscribe, engineStore.get)
  const [phase, setPhase] = useState<WaitPhase>('ok')

  useEffect(() => {
    // Recompute now, then once at each threshold still ahead (no polling).
    const update = () => setPhase(phaseAt(waitingSince, Date.now()))
    update()
    if (waitingSince == null) return
    const timers = [WAKING_AFTER, SLOW_AFTER]
      .map((t) => waitingSince + t - Date.now())
      .filter((ms) => ms > 0)
      .map((ms) => window.setTimeout(update, ms + 10))
    return () => timers.forEach(clearTimeout)
  }, [waitingSince])

  return { offline, phase }
}
