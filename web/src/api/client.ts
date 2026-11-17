// API client: the only place the UI talks to the engine.
// With VITE_USE_MOCK=true (default for now) it calls the local mock instead of the network,
// so components never know whether the engine is real or fake.

import type { InterpretRequest, InterpretResponse, RecommendRequest, RecommendResponse } from '../types'
import { mockInterpret, mockRecommend } from './mock'

export const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? 'true') === 'true'
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`)
  return res.json() as Promise<T>
}

/** Feedforward: what the engine understood from the text so far. */
export function interpret(req: InterpretRequest, signal?: AbortSignal): Promise<InterpretResponse> {
  return USE_MOCK ? mockInterpret(req) : post('/interpret', req, signal)
}

/** Top 3 recommendations with per-category scores and explanations. */
export function recommend(req: RecommendRequest, signal?: AbortSignal): Promise<RecommendResponse> {
  return USE_MOCK ? mockRecommend(req) : post('/recommend', req, signal)
}
