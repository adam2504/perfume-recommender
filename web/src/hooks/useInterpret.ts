// Feedforward hook: asks the engine what it understood, while the user is still typing.
//
// Mechanisms that keep it cheap and correct:
// - Debounce: wait DELAY ms after the last change before calling the engine,
//   so we send one request per pause, not one per keystroke.
// - AbortController: when a newer request starts, cancel the older one, so a slow
//   outdated answer can never overwrite a newer one.
// - Keep the last readings on screen until the new answer arrives (never clear them while waiting).
// - On failure, retry after 3 s and then 10 s, and say so (`failed`), so the search
//   does not wait forever for readings that will never come.

import { useEffect, useRef, useState } from 'react'
import { interpret } from '@/api/client'
import type { Answers, InterpretResponse } from '@/types'

const DELAY = 350
const RETRIES = [3_000, 10_000] // waits before the 2nd and 3rd attempt
const SLOW_AFTER = 1_000 // after this, the shown readings are probably out of date
const EMPTY: InterpretResponse = { reading: null, openQuestion: null, chips: [], blanks: [] }

export function useInterpret(answers: Answers, removed: string[], offline: boolean) {
  // `key` = the input this data was computed for, so callers know if it is up to date.
  const [data, setData] = useState<InterpretResponse & { key: string | null }>({ ...EMPTY, key: null })
  const [pending, setPending] = useState(false)
  const [slow, setSlowState] = useState(false)
  // Only call setState when the value really changes. This effect runs on every keystroke, and
  // a setState there each time (even to the same value) chained re-renders during fast typing
  // until React stopped with "Maximum update depth exceeded" (and dropped a typed letter).
  const slowRef = useRef(false)
  const setSlow = (v: boolean) => {
    if (slowRef.current === v) return
    slowRef.current = v
    setSlowState(v)
  }
  const [failedKey, setFailedKey] = useState<string | null>(null)

  // Re-run when the text, the answers, the removed readings or the engine change.
  // JSON key = cheap deep comparison for a small object.
  const key = JSON.stringify([answers, removed, offline])

  useEffect(() => {
    if (answers.description.trim().length < 3) {
      if (data.key !== key) setData({ ...EMPTY, key })
      if (pending) setPending(false)
      return
    }
    const ctrl = new AbortController()
    const timers: number[] = []
    if (!pending) setPending(true) // no update when already pending (runs on every keystroke)

    const attempt = (n: number) => {
      const slowTimer = window.setTimeout(() => setSlow(true), SLOW_AFTER)
      timers.push(slowTimer)
      interpret({ text: answers.description, answers, removed }, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return
          setData({ ...res, key })
          setFailedKey(null)
          setPending(false)
        })
        .catch(() => {
          if (ctrl.signal.aborted) return
          // Keep the previous readings. Say it failed, then retry (or give up until the next change).
          setFailedKey(key)
          if (n < RETRIES.length) timers.push(window.setTimeout(() => attempt(n + 1), RETRIES[n]))
          else setPending(false)
        })
        .finally(() => {
          clearTimeout(slowTimer)
          if (!ctrl.signal.aborted) setSlow(false)
        })
    }
    timers.push(window.setTimeout(() => attempt(0), DELAY))

    // Cleanup runs before the next effect: cancels the timers AND the in-flight request.
    return () => {
      timers.forEach(clearTimeout)
      ctrl.abort()
      setSlow(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return {
    ...data,
    pending,
    // ready = the readings match the current text and answers (no newer request in flight).
    ready: data.key === key,
    // failed = the engine did not answer for the current text (retrying, or gave up).
    failed: failedKey === key,
    // slow = waiting more than 1 s: the readings on screen may be out of date.
    slow,
  }
}
