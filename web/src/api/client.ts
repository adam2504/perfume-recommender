// API client: the only place the UI talks to the engine.
//
// Two engines behind one interface, so components never know which one answered:
// - live    : the FastAPI server (Render). It sleeps when idle, so the first request can take a minute.
// - offline : the mock engine in ./mock.ts, a small sample catalogue that runs in the browser.
//             VITE_USE_MOCK=true starts in offline mode (development). Otherwise the user can switch
//             to it from the error banner when the live engine does not answer.
//
// The mock is loaded with a dynamic import(): Vite puts it in a separate file that the browser
// downloads only when offline mode is first used, so normal visitors don't pay for it.
//
// This module also keeps a tiny store (in-flight requests, offline mode) that React reads with
// useSyncExternalStore (see hooks/useEngine.ts), to show "Waking up the engine…".

import type { InterpretRequest, InterpretResponse, RecommendRequest, RecommendResponse } from '../types'

export const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? 'true') === 'true'
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

/** After this long without an answer, a request counts as failed (a cold start can take a minute or two). */
export const TIMEOUT_MS = 120_000

/** Why a request failed. The UI words it, so keep the kinds few and meaningful. */
export class EngineError extends Error {
  kind: 'network' | 'timeout' | 'server'
  constructor(kind: EngineError['kind'], message: string) {
    super(message)
    this.kind = kind
  }
}

// ---------- Store: offline mode + start time of the oldest request still waiting ----------

type Snapshot = { offline: boolean; waitingSince: number | null }
let snapshot: Snapshot = { offline: USE_MOCK, waitingSince: null }
const inFlight = new Map<number, number>() // request id -> start time
let nextId = 0
const listeners = new Set<() => void>()

function emit(patch: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...patch }
  listeners.forEach((l) => l())
}
function updateWaiting() {
  const oldest = inFlight.size ? Math.min(...inFlight.values()) : null
  if (oldest !== snapshot.waitingSince) emit({ waitingSince: oldest })
}

export const engineStore = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
  get: () => snapshot,
}

export function setOffline(offline: boolean) {
  if (offline !== snapshot.offline) emit({ offline })
}

// ---------- Live engine ----------

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const id = nextId++
  inFlight.set(id, Date.now())
  updateWaiting()
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!res.ok) throw new EngineError('server', `${path} failed: ${res.status}`)
    return (await res.json()) as T
  } catch (e) {
    if (signal?.aborted) throw e // cancelled by the caller (a newer request): not a failure
    if (e instanceof EngineError) throw e
    if (timeout.aborted) throw new EngineError('timeout', `${path}: no answer after ${TIMEOUT_MS / 1000} s`)
    throw new EngineError('network', `${path}: ${e instanceof Error ? e.message : 'network error'}`)
  } finally {
    inFlight.delete(id)
    updateWaiting()
  }
}

/**
 * Wake the server as soon as the page loads, while the user is still typing.
 * Silent: not counted as "waiting" (nobody waits for it), errors ignored.
 */
export function wakeEngine() {
  if (snapshot.offline) return
  fetch(`${API_URL}/health`, { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {})
}

// ---------- Public calls ----------

const loadMock = () => import('./mock')

/** Feedforward: what the engine understood from the text so far. */
export async function interpret(req: InterpretRequest, signal?: AbortSignal): Promise<InterpretResponse> {
  if (snapshot.offline) return (await loadMock()).mockInterpret(req)
  return post('/interpret', req, signal)
}

/** Top 3 recommendations with per-category scores and explanations. */
export async function recommend(req: RecommendRequest, signal?: AbortSignal): Promise<RecommendResponse> {
  if (snapshot.offline) return (await loadMock()).mockRecommend(req)
  return post('/recommend', req, signal)
}
