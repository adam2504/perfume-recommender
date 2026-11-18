// Feedforward hook: asks the engine what it understood, while the user is still typing.
//
// Two mechanisms keep it cheap and correct:
// - Debounce: wait DELAY ms after the last change before calling the engine,
//   so we send one request per pause, not one per keystroke.
// - AbortController: when a newer request starts, cancel the older one, so a slow
//   outdated answer can never overwrite a newer one.

import { useEffect, useState } from 'react'
import { interpret } from '@/api/client'
import type { Answers, InterpretResponse } from '@/types'

const DELAY = 350
const EMPTY: InterpretResponse = { reading: null, openQuestion: null, chips: [], blanks: [] }

export function useInterpret(answers: Answers, removed: string[]) {
  // `key` = the input this data was computed for, so callers know if it is up to date.
  const [data, setData] = useState<InterpretResponse & { key: string | null }>({ ...EMPTY, key: null })
  const [pending, setPending] = useState(false)

  // Re-run when the text, the answers or the removed readings change.
  // JSON key = cheap deep comparison for a small object.
  const key = JSON.stringify([answers, removed])

  useEffect(() => {
    if (answers.description.trim().length < 3) {
      if (data.key !== key) setData({ ...EMPTY, key })
      return
    }
    const ctrl = new AbortController()
    if (!pending) setPending(true) // no update when already pending (runs on every keystroke)
    const timer = setTimeout(() => {
      interpret({ text: answers.description, answers, removed }, ctrl.signal)
        .then((res) => {
          if (!ctrl.signal.aborted) setData({ ...res, key })
        })
        .catch(() => {
          /* aborted or network error: keep the previous chips */
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setPending(false)
        })
    }, DELAY)
    // Cleanup runs before the next effect: cancels the timer AND the in-flight request.
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // ready = the readings match the current text and answers (no newer request in flight).
  return { ...data, pending, ready: data.key === key }
}
