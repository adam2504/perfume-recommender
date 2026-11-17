// App shell. Three states, all on one page:
// 1. typing       : headline + "Searching for…" line + text box with underlined words
// 2. in between   : same, but vague words (amber "?") and missing details ("+ budget") are asked inline
// 3. results      : text box moves to the top, top 3 + "Sharpen" blanks + radar below
// Each thing is said once, where you act on it: the words carry the interaction, the line
// summarises, the results show the outcome. Nothing is a separate "turn".

import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { recommend, USE_MOCK } from '@/api/client'
import { Composer, type Active } from '@/components/Composer'
import { EngineDetails } from '@/components/EngineDetails'
import { FeedforwardLine } from '@/components/FeedforwardLine'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { useInterpret } from '@/hooks/useInterpret'
import { EMPTY_ANSWERS } from '@/questionnaire/questions'
import { RefinePanel } from '@/questionnaire/RefinePanel'
import { Results } from '@/results/Results'
import type { Answers, Blank, BlankOption, Chip, RecommendResponse } from '@/types'

const STORAGE_KEY = 'perfume.answers.v3' // v3: inline answers live in the text, older saves are dropped

export default function App() {
  // 1. Answers (restored from localStorage so a refresh does not lose them).
  const [answers, setAnswers] = useState<Answers>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? { ...EMPTY_ANSWERS, ...JSON.parse(saved) } : EMPTY_ANSWERS
  })
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(answers)), [answers])

  const [removed, setRemoved] = useState<string[]>([]) // reading ids removed from the search
  const [active, setActive] = useState<Active>(null) // word/token whose popover is open
  const [refineOpen, setRefineOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const [result, setResult] = useState<RecommendResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 2. Feedforward: what the engine understood so far (debounced while typing).
  const interp = useInterpret(answers, removed)
  const kept = interp.chips.filter((c) => !removed.includes(c.id))

  const update = <K extends keyof Answers>(key: K, value: Answers[K]) =>
    setAnswers((prev) => ({ ...prev, [key]: value }))

  // 3. Answer a blank OR change a reading. The TEXT is the source of truth for anything answered
  //    inline, so a new sentence never inherits answers from an old one:
  //    - 'insert' : answer a vague word              "fresh"         -> "aquatic fresh"
  //    - 'append' : answer a missing field           "…not too sweet" -> "…not too sweet, as a gift"
  //    Options without `text` (e.g. "Skip") are stored in `answers` like before.
  type Target = Pick<Blank, 'key' | 'word' | 'span'>
  function pick(target: Target, option: BlankOption | null) {
    if (option?.text != null) {
      const insert = option.text
      setAnswers((prev) => {
        const t = prev.description
        const [s] = target.span ?? [t.length]
        let description: string
        if (target.span) {
          description = t.slice(0, s) + insert + ' ' + t.slice(s)
        } else {
          const base = t.trimEnd().replace(/[.!]+$/, '')
          description = base ? `${base}, ${insert}` : insert
        }
        // The text now says it: drop any stored answer for the same field, so they cannot disagree.
        const clarifications = { ...prev.clarifications }
        if (target.word) delete clarifications[target.word.toLowerCase()]
        const cleared: Partial<Answers> =
          target.key === 'seasons' ? { seasons: [] }
          : target.key === 'occasion' ? { occasion: null }
          : target.key === 'budgetMax' ? { budgetMax: null }
          : {}
        if (target.key === 'budgetMax') delete clarifications.budgetMax
        return { ...prev, ...cleared, description, clarifications }
      })
      return
    }
    // No text to write (Skip, or an option without wording): store the answer.
    setAnswers((prev) => {
      if (target.key === 'clarify') {
        const word = target.word!.toLowerCase()
        return { ...prev, clarifications: { ...prev.clarifications, [word]: (option?.value as string) ?? null } }
      }
      if (target.key === 'budgetMax') {
        return { ...prev, budgetMax: (option?.value as number) ?? null, clarifications: { ...prev.clarifications, budgetMax: null } }
      }
      if (target.key === 'seasons') return { ...prev, seasons: option ? [String(option.value)] : prev.seasons }
      return option ? { ...prev, [target.key]: option.value } : prev
    })
  }

  // 4. Sentence-scoped state follows the sentence.
  //    - Clarifications for words no longer in the text are dropped.
  //    - Removed readings that no longer exist are dropped.
  //    - Clearing the text resets both.
  useEffect(() => {
    const text = answers.description.toLowerCase()
    setAnswers((prev) => {
      const keys = Object.keys(prev.clarifications)
      const keep = keys.filter((k) => k === 'budgetMax' ? text.trim() !== '' : new RegExp(`(?<!\\p{L})${k}(?!\\p{L})`, 'u').test(text))
      if (keep.length === keys.length) return prev
      return { ...prev, clarifications: Object.fromEntries(keep.map((k) => [k, prev.clarifications[k]])) }
    })
    if (!text.trim()) setRemoved([])
  }, [answers.description])
  useEffect(() => {
    if (interp.pending) return
    setRemoved((r) => {
      const next = r.filter((id) => interp.chips.some((c) => c.id === id))
      return next.length === r.length ? r : next
    })
  }, [interp.chips, interp.pending])

  const toggleRemoved = (chip: Chip) =>
    setRemoved((r) => (r.includes(chip.id) ? r.filter((id) => id !== chip.id) : [...r, chip.id]))

  // 5. Recommendations. Once results are shown, any change re-ranks in place (debounced).
  //    Only on an explicit request: Enter / arrow, "Show top 3 now", "Update results", or a blank
  //    answered in the Sharpen panel. Editing the text after a search does NOT re-run it: the UI
  //    says the search changed and offers "Update results" (or "New search" to start over).
  const requestKey = JSON.stringify({ answers, kept })
  const [searchId, setSearchId] = useState(0) // incremented by each explicit request
  const lastRun = useRef(0)
  const [searchedKey, setSearchedKey] = useState<string | null>(null) // input of the shown results

  function requestSearch() {
    if (answers.description.trim().length < 3) return
    setShowResults(true)
    setSearchId((n) => n + 1)
  }

  // Run a requested search once the readings match the current text (the text may have just
  // changed, e.g. a Sharpen answer appended ", as a gift", and /interpret needs a moment).
  useEffect(() => {
    if (searchId === lastRun.current || !interp.ready) return
    lastRun.current = searchId
    const ctrl = new AbortController()
    const key = requestKey
    const run = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await recommend({ answers, chips: { kept, removed } }, ctrl.signal)
        if (!ctrl.signal.aborted) {
          setResult(res)
          setSearchedKey(key)
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Unknown error')
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchId, interp.ready])

  const outdated = showResults && result != null && !loading && searchedKey !== requestKey

  // Blanks shown under the results: vague words from /interpret + missing fields from /recommend.
  const resultBlanks = useMemo(() => {
    const all = [...interp.blanks.filter((b) => b.key === 'clarify'), ...(result?.blanks ?? [])]
    return all.filter((b, i) => all.findIndex((x) => x.id === b.id) === i)
  }, [interp.blanks, result])

  function exportAnswers() {
    const blob = new Blob([JSON.stringify(answers, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'answers.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // "New search": start over from an empty box (questionnaire answers included).
  function reset() {
    setAnswers(EMPTY_ANSWERS)
    setRemoved([])
    setActive(null)
    setShowResults(false)
    setResult(null)
    setSearchedKey(null)
    setError(null)
    window.scrollTo({ top: 0 })
    // Focus the empty box once it is rendered again.
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label]')?.focus(), 0)
  }

  // Typing in the box after a search = writing a new search: go back to the starting layout
  // (box centred, headline, no results) and keep the text, so the user just continues.
  // Only real typing does this. A Sharpen answer also edits the text, but it is a re-rank request.
  function backToStart() {
    setShowResults(false)
    setResult(null)
    setSearchedKey(null)
    setError(null)
    setActive(null)
    window.scrollTo({ top: 0 })
  }

  const hasText = answers.description.trim().length >= 12
  const inBetween = hasText && interp.blanks.length > 0
  const headline = inBetween ? 'Almost. A couple of details would sharpen this.' : 'Describe the perfume you want.'

  const composer = (
    <Composer
      value={answers.description}
      onChange={(t) => {
        update('description', t)
        if (showResults) backToStart()
      }}
      chips={interp.chips}
      removed={removed}
      blanks={interp.blanks}
      // In results mode, missing fields live in the Sharpen panel instead of "+ budget" tokens.
      showTokens={!showResults}
      active={active}
      setActive={setActive}
      onPick={pick}
      onToggleRemoved={toggleRemoved}
      onSubmit={requestSearch}
      loading={loading}
      refineOpen={refineOpen}
      onToggleRefine={() => setRefineOpen((o) => !o)}
      compact={showResults}
    />
  )

  return (
    // reducedMotion="user": Motion follows the OS "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      <div className="min-h-svh bg-background text-foreground">
          <header className="flex items-center justify-between px-6 py-4 text-sm">
            <button type="button" onClick={reset} className="font-semibold">Scentwise</button>
            <span className="text-muted-foreground">
              {result ? `Top 3 of ${result.catalogueSize} perfumes` : 'Perfume finder'}
              {USE_MOCK && ' · mock data'}
            </span>
          </header>

          <main
            className={
              showResults
                ? 'mx-auto flex max-w-5xl flex-col gap-6 px-6 pb-24'
                : 'mx-auto flex min-h-[75svh] max-w-2xl flex-col justify-center gap-4 px-6 pb-24'
            }
          >
            {!showResults && (
              <motion.h1 key={headline} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className="mb-2 text-center text-3xl font-semibold tracking-tight text-balance md:text-4xl">
                {headline}
              </motion.h1>
            )}

            <div className="flex flex-col gap-3">
              {!showResults && (
                <FeedforwardLine
                  reading={interp.reading}
                  openQuestion={interp.openQuestion}
                  pending={interp.pending}
                  onOpenQuestion={() => {
                    const id = interp.blanks.find((b) => b.key === 'clarify')?.id
                    if (id) setActive({ id, pinned: true })
                  }}
                />
              )}
              {composer}
              {interp.chips.length + interp.blanks.length > 0 && (
                <div className="flex flex-wrap items-baseline gap-x-2 px-2 text-xs text-muted-foreground">
                  <span>Underlined words are what the engine understood. Hover one to see how it was read and its similarity score.</span>
                  <Button variant="link" size="xs" className="h-auto px-0 text-xs" aria-expanded={detailsOpen}
                    onClick={() => setDetailsOpen((o) => !o)}>
                    {detailsOpen ? 'Hide engine details' : 'Engine details'}
                  </Button>
                </div>
              )}
              <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
                <CollapsibleContent>
                  <EngineDetails
                    chips={interp.chips}
                    removed={removed}
                    blanks={showResults ? interp.blanks.filter((b) => b.span) : interp.blanks}
                    onOpen={(id) => setActive({ id, pinned: true })}
                  />
                </CollapsibleContent>
              </Collapsible>
              {/* Inside the same group, so the closed panel adds no empty gap. */}
              <Collapsible open={refineOpen} onOpenChange={setRefineOpen}>
                <CollapsibleContent>
                  <RefinePanel answers={answers} onChange={update} onExport={exportAnswers} />
                </CollapsibleContent>
              </Collapsible>
            </div>

            <AnimatePresence>
              {inBetween && !showResults && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="flex flex-wrap items-center gap-3 px-1">
                  {/* Never block the user: they can search with blanks still open. */}
                  <Button className="rounded-full" onClick={requestSearch}>Show top 3 now</Button>
                  <span className="text-xs text-muted-foreground">Open blanks stay editable under the results.</span>
                </motion.div>
              )}
            </AnimatePresence>

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            {/* After a search, Refine changes or removed words do not re-run it: say so, let the user choose.
                (Typing in the box goes back to the start instead, see backToStart.) */}
            <AnimatePresence>
              {outdated && (
                <motion.div role="status" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="-mt-2 flex flex-wrap items-center gap-3 px-2 text-sm text-muted-foreground">
                  <span>Your search changed. The results below are for the previous one.</span>
                  <Button size="sm" className="rounded-full" onClick={requestSearch}>Update results</Button>
                </motion.div>
              )}
            </AnimatePresence>

            {showResults && (
              <Results
                data={result}
                loading={loading}
                blanks={resultBlanks}
                // A Sharpen answer is an explicit request: write it in the text, then re-rank.
                onPick={(b, o) => {
                  pick(b, o)
                  requestSearch()
                }}
                onNewSearch={reset}
              />
            )}
          </main>
      </div>
    </MotionConfig>
  )
}
