// App shell. Three states, all on one page:
// 1. typing       : headline + "Searching for…" line + text box with underlined words
// 2. in between   : same, but vague words (amber "?") and missing details ("+ budget") are asked inline
// 3. results      : text box moves to the top, "What I assumed" row, top 3, radar below
// Each thing is said once, where you act on it: the words carry the interaction, the line
// summarises, the results show the outcome. Nothing is a separate "turn".

import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { recommend, setOffline, USE_MOCK, wakeEngine } from '@/api/client'
import { AssumedRow } from '@/components/AssumedRow'
import { Composer, type Active } from '@/components/Composer'
import { DecisionList } from '@/components/DecisionList'
import { EngineDetails } from '@/components/EngineDetails'
import { EngineDownBanner, OfflineTag, ReadingPausedLine, UnreadableLine, WakeLine } from '@/components/EngineStatus'
import { FeedforwardLine } from '@/components/FeedforwardLine'
import { RecentMenu } from '@/components/RecentMenu'
import { EnglishOnlyLine, ExampleSentences, ReadingsHint } from '@/components/StartHelp'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useEngine } from '@/hooks/useEngine'
import { useInterpret } from '@/hooks/useInterpret'
import { NICE_BEFORE, type Importance } from '@/lib/importance'
import { hintSeen, markHintSeen } from '@/lib/firstVisit'
import { clearHistory, loadHistory, saveSearch, type SavedSearch } from '@/lib/history'
import { INTENSITY } from '@/lib/levels'
import { readFields, writeField, type BudgetValue, type SyncedKey, type SyncedValues } from '@/lib/textFields'
import { cn } from '@/lib/utils'
import { EMPTY_ANSWERS } from '@/questionnaire/questions'
import { RefinePanel } from '@/questionnaire/RefinePanel'
import { Results } from '@/results/Results'
import type { Answers, Blank, BlankOption, Chip, RecommendResponse, Relaxation } from '@/types'
import { isRemoved } from '@/lib/readings'

// Transition tokens (values from transitions.dev: "panel reveal" ease and durations).
const EASE = [0.22, 1, 0.36, 1] as const
const MOVE = { duration: 0.45, ease: EASE } // the box gliding between centre and top
const FADE_OUT = { opacity: 0, y: -8, filter: 'blur(2px)', transition: { duration: 0.2, ease: EASE } }

const STORAGE_KEY = 'perfume.answers.v7' // v7: familyPrefs, Likert intensity/longevity again

export default function App() {
  // 1. Answers (restored from localStorage so a refresh does not lose them).
  const [answers, setAnswers] = useState<Answers>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? { ...EMPTY_ANSWERS, ...JSON.parse(saved) } : EMPTY_ANSWERS
  })
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(answers)), [answers])

  const [removed, setRemoved] = useState<string[]>([]) // reading ids removed from the search
  const [linkedId, setLinkedId] = useState<string | null>(null) // row hovered above the box (its word is tinted)
  const [active, setActive] = useState<Active>(null) // word/token whose popover is open
  const [refineOpen, setRefineOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const [result, setResult] = useState<RecommendResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The stored profile (R13): the last 5 searches, in this browser only.
  const [history, setHistory] = useState<SavedSearch[]>(loadHistory)

  // Remote engine: wake the server now, while the user starts typing (Render's free plan sleeps).
  const engine = useEngine()
  useEffect(() => wakeEngine(), [])

  // 2. Feedforward: what the engine understood so far (debounced while typing).
  const interp = useInterpret(answers, removed, engine.offline)
  const kept = interp.chips.filter((c) => !isRemoved(c.id, removed))

  const update = <K extends keyof Answers>(key: K, value: Answers[K]) =>
    setAnswers((prev) => ({ ...prev, [key]: value }))

  // Season / occasion / budget: Refine reads them from the sentence and writes them into it.
  const syncedValues = readFields(answers.description, kept)
  function setSynced<K extends SyncedKey>(key: K, value: SyncedValues[K]) {
    setAnswers((prev) => {
      const description = writeField(prev.description, interp.chips, key, value)
      const clarifications = { ...prev.clarifications }
      if (key === 'budgetMax') delete clarifications.budgetMax
      // The text now holds the value: clear any stored copy so they cannot disagree.
      return { ...prev, description, clarifications, seasons: [], occasion: null, budgetMax: null, intensity: null }
    })
  }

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
  // Only schedule an update when something really changes: this runs on every keystroke, and
  // no-op updates on every keystroke added up (with Refine open) to React's nested-update limit.
  useEffect(() => {
    const text = answers.description.toLowerCase()
    const stillThere = (k: string) =>
      k === 'budgetMax' ? text.trim() !== '' : new RegExp(`(?<!\\p{L})${k}(?!\\p{L})`, 'u').test(text)
    if (!Object.keys(answers.clarifications).every(stillThere)) {
      setAnswers((prev) => ({
        ...prev,
        clarifications: Object.fromEntries(Object.entries(prev.clarifications).filter(([k]) => stillThere(k))),
      }))
    }
    if (!text.trim() && removed.length) setRemoved([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers.description])
  useEffect(() => {
    if (interp.pending || !removed.length) return
    if (removed.every((id) => interp.chips.some((c) => c.id === id))) return
    setRemoved((r) => r.filter((id) => interp.chips.some((c) => c.id === id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interp.chips, interp.pending])

  const toggleRemoved = (chip: Chip) =>
    setRemoved((r) => (r.includes(chip.id) ? r.filter((id) => id !== chip.id) : [...r, chip.id]))

  // A decision changed from its card (Feedforward). Strength pills rewrite the strength words
  // ("light" -> "moderate"). Others store the user's choice for this word.
  function decide(key: string, value: string) {
    if (key === 'intensity') {
      const i = INTENSITY.levels.indexOf(value)
      if (i >= 0) setSynced('intensity', [i, i])
      return
    }
    setAnswers((prev) => ({ ...prev, clarifications: { ...prev.clarifications, [key]: value } }))
  }

  // Fuzzy toggle on an accord/note, written into the sentence:
  // must = plain "<word>", nice = "ideally <word>", not needed = removed from the search.
  function setImportance(chip: Chip, v: Importance) {
    setRemoved((r) => (v === 'off' ? (r.includes(chip.id) ? r : [...r, chip.id]) : r.filter((id) => id !== chip.id)))
    if (v === 'off' || !chip.span) return
    setAnswers((prev) => {
      // The span may be stale for a moment after a rewrite: find the word near it.
      const s0 = chip.word ? prev.description.indexOf(chip.word, Math.max(0, chip.span![0] - 20)) : chip.span![0]
      if (s0 < 0) return prev
      const before = prev.description.slice(0, s0)
      const m = NICE_BEFORE.exec(before)
      const head = v === 'nice' ? (m ? before : `${before}ideally `) : m ? before.slice(0, m.index) : before
      return { ...prev, description: head + prev.description.slice(s0) }
    })
  }

  // 5. Recommendations. Once results are shown, any change re-ranks in place (debounced).
  //    Only on an explicit request: Enter / arrow, "Show top 3 now", "Update results", or a blank
  //    answered in the Sharpen panel. Editing the text after a search does NOT re-run it: the UI
  //    says the search changed and offers "Update results" (or "New search" to start over).
  const requestKey = JSON.stringify({ answers, kept })
  const [searchId, setSearchId] = useState(0) // incremented by each explicit request
  const lastRun = useRef(0)
  const [searchedKey, setSearchedKey] = useState<string | null>(null) // input of the shown results

  // "Show the closest anyway" (B1 and B2): one search that ranks even when nothing was understood.
  // Any other search clears it, so a new sentence gets the check again.
  const anyway = useRef(false)
  function requestSearch(force = false) {
    anyway.current = force
    if (answers.description.trim().length < 3) return
    setShowResults(true)
    setSearchId((n) => n + 1)
  }

  // Run a requested search once the readings match the current text (the text may have just
  // changed, e.g. a Sharpen answer appended ", as a gift", and /interpret needs a moment).
  // If /interpret failed, don't wait for readings that may never come: the live engine re-reads
  // the text itself, so the search can run anyway (and shows the failure banner if it fails too).
  const canSearch = interp.ready || interp.failed
  useEffect(() => {
    if (searchId === lastRun.current || !canSearch) return
    lastRun.current = searchId
    const ctrl = new AbortController()
    const key = requestKey
    // A fresh search (no results on screen) keeps the skeletons at least 600 ms, so a fast
    // engine does not flash them. Re-ranks (Sharpen) skip the wait.
    const minWait = result == null ? 600 : 0
    const run = async () => {
      setLoading(true)
      setError(null)
      try {
        const [res] = await Promise.all([
          recommend({ answers, chips: { kept: interp.ready ? kept : [], removed }, anyway: anyway.current }, ctrl.signal),
          new Promise((r) => setTimeout(r, minWait)),
        ])
        if (!ctrl.signal.aborted) {
          setResult(res)
          setSearchedKey(key)
          // Keep it in "Recent". A re-rank of the results on screen updates the latest entry.
          if (res.results.length) setHistory(saveSearch(answers, removed, res, result != null))
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Unknown error')
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchId, canSearch])

  const outdated = showResults && result != null && !loading && searchedKey !== requestKey

  // Open details on the results screen: vague words from /interpret + missing fields from /recommend.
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

  // "Recent": put a saved search back (sentence, questionnaire, switched-off readings) and run it again.
  function openSaved(s: SavedSearch) {
    anyway.current = false
    setAnswers(s.answers)
    setRemoved(s.removed)
    setActive(null)
    setResult(null)
    setSearchedKey(null)
    setError(null)
    setShowResults(true)
    setSearchId((n) => n + 1) // runs once the readings of the restored sentence are in
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // "Import answers (JSON)", the pair of the export: fills the box and the questionnaire, no search yet.
  function importAnswers(imported: Answers) {
    setAnswers(imported)
    setRemoved([])
  }

  // Engine not answering: the user chooses the offline demo (never silently, its perfumes differ).
  function switchToOfflineDemo() {
    setOffline(true)
    setError(null)
    requestSearch()
  }
  function backToLive() {
    setOffline(false)
    if (showResults) requestSearch()
  }

  // Fewer than 3 results: loosen the limit the engine suggested, like a Refine change, then search again.
  function relax(r: Relaxation) {
    setSynced(r.field, r.value as BudgetValue | null)
    requestSearch()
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
    window.scrollTo({ top: 0, behavior: 'smooth' })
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
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Example sentence clicked: fill the box and put the cursor at the end, ready to search or edit.
  function pickExample(sentence: string) {
    update('description', sentence)
    window.setTimeout(() => {
      const ta = document.querySelector<HTMLTextAreaElement>('textarea[aria-label]')
      ta?.focus()
      ta?.setSelectionRange(sentence.length, sentence.length)
    }, 0)
  }

  // Hint box on the underlined words (Design screens 10 and 13), in place of the grey line: shown
  // while readings exist, until "Got it" or a card opened on purpose (click or keyboard), then the
  // grey line comes back. A hover does not count: the mouse often crosses a word by chance.
  // It comes back on the next visit (sessionStorage).
  const [hintDone, setHintDone] = useState(hintSeen)
  const dismissHint = () => {
    markHintSeen()
    setHintDone(true)
  }
  if (active?.pinned && !hintDone) dismissHint()
  const showHint = !hintDone && !showResults && interp.chips.some((c) => c.span)

  const hasText = answers.description.trim().length >= 12
  // A sentence with no reading at all: say how it will still be used (information, not an error).
  const unreadable = hasText && interp.ready && !interp.pending && interp.chips.length === 0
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
      onBudget={(v) => setSynced('budgetMax', v)}
      onDecide={decide}
      onImportance={setImportance}
      onSubmit={() => requestSearch()}
      loading={loading}
      refineOpen={refineOpen}
      onToggleRefine={() => setRefineOpen((o) => !o)}
      compact={showResults}
      linkedId={linkedId}
      onExpand={() => {
        backToStart()
        // Back in the full box: cursor at the end of the text, ready to type.
        window.setTimeout(() => {
          const ta = document.querySelector<HTMLTextAreaElement>('textarea[aria-label]')
          ta?.focus()
          ta?.setSelectionRange(ta.value.length, ta.value.length)
        }, 0)
      }}
    />
  )

  return (
    // reducedMotion="user": Motion follows the OS "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      <div className="min-h-svh bg-background text-foreground">
          <header className="flex items-center justify-between px-6 py-4 text-sm">
            <button type="button" onClick={reset} className="font-semibold">Perfume recommender</button>
            <span className="flex items-center gap-3 text-muted-foreground">
              {engine.offline && <OfflineTag onBack={USE_MOCK ? null : backToLive} />}
              <RecentMenu saved={history} onOpen={openSaved} onClear={() => setHistory(clearHistory())} />
              English only
            </span>
          </header>

          {/* Transition start <-> results (all with Motion):
              - the box group has `layout="position"`: when the page switches from "centred" to
                "top" layout, Motion animates it from its old position to the new one (FLIP).
              - leaving elements use AnimatePresence mode="popLayout": they are taken out of the
                flow at once (so the box can start moving) and fade out where they were.
              - the box keeps the same width in both states, so its text never stretches. */}
          <main
            className={cn(
              'relative mx-auto flex max-w-5xl flex-col px-6',
              // Start screen: centred in the whole viewport. Height = screen minus the header,
              // and the same bottom padding as the header height, so the middle is the screen's middle.
              showResults ? 'gap-6 pt-2 pb-24' : 'min-h-[calc(100svh-3.5rem)] justify-center gap-4 pb-14',
            )}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {!showResults && (
                <motion.h1 key={headline} initial={{ opacity: 0, y: 8, filter: 'blur(2px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.35, ease: EASE } }}
                  exit={FADE_OUT}
                  className="mb-2 text-center text-3xl font-semibold tracking-tight text-balance md:text-4xl">
                  {headline}
                </motion.h1>
              )}
            </AnimatePresence>

            <motion.div layout="position" transition={MOVE} className="mx-auto flex w-full max-w-3xl flex-col gap-3">
              <AnimatePresence mode="popLayout" initial={false}>
              {!showResults && (
                <motion.div key="line" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.15 } }} exit={FADE_OUT}>
                {/* Remote engine first: waking up (any request waiting > 3 s), then live reading paused. */}
                {engine.phase !== 'ok' ? (
                  <WakeLine phase={engine.phase} />
                ) : interp.failed ? (
                  <ReadingPausedLine />
                ) : (
                // Waiting > 1 s for a new reading: dim the lines, they may be out of date.
                <div className={cn('transition-opacity duration-150', interp.slow && !interp.ready && 'opacity-70')}>
                {/* Feedforward (Design screens 8 and 10): one line per kind of reading above the box,
                    in place of "Searching for...". */}
                {interp.chips.some((c) => c.span) ? (
                  <DecisionList chips={interp.chips} removed={removed} onOpen={(id) => setActive({ id, pinned: true })}
                    activeId={active?.id ?? null} onHover={setLinkedId} />
                ) : (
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
                </div>
                )}
                </motion.div>
              )}
              </AnimatePresence>
              {composer}
              {/* Empty box (Design screen 9): examples that show every feature in one click, and the
                  English-only line, said before the user types rather than after a miss. */}
              {!showResults && !answers.description.trim() && (
                <>
                  <ExampleSentences onPick={pickExample} />
                  <EnglishOnlyLine />
                </>
              )}
              {!showResults && unreadable && <UnreadableLine />}
              {showHint && !unreadable && (
                <ReadingsHint onDismiss={dismissHint} details={
                  <Button variant="link" size="xs" className="h-auto px-0 text-xs text-background/70 hover:text-background"
                    aria-expanded={detailsOpen} onClick={() => setDetailsOpen((o) => !o)}>
                    {detailsOpen ? 'Hide details' : 'Engine details'}
                  </Button>
                } />
              )}
              {!showResults && !unreadable && !showHint && interp.chips.length + interp.blanks.length > 0 && (
                <div className="flex flex-wrap items-baseline gap-x-2 px-2 text-xs text-muted-foreground">
                  <span>Underlined words are what the engine understood. Hover one to see how it was read and its similarity score.</span>
                  <Button variant="link" size="xs" className="h-auto px-0 text-xs" aria-expanded={detailsOpen}
                    onClick={() => setDetailsOpen((o) => !o)}>
                    {detailsOpen ? 'Hide engine details' : 'Engine details'}
                  </Button>
                </div>
              )}
              <Collapsible open={detailsOpen && !showResults} onOpenChange={setDetailsOpen}>
                <CollapsibleContent>
                  <EngineDetails
                    chips={interp.chips}
                    removed={removed}
                    blanks={interp.blanks}
                    onOpen={(id) => setActive({ id, pinned: true })}
                  />
                </CollapsibleContent>
              </Collapsible>
              {/* Inside the same group, so the closed panel adds no empty gap. */}
              <Collapsible open={refineOpen && !showResults} onOpenChange={setRefineOpen}>
                <CollapsibleContent>
                  <RefinePanel answers={answers} onChange={update} onExport={exportAnswers} onImport={importAnswers}
                    synced={{ values: syncedValues, set: setSynced }} />
                </CollapsibleContent>
              </Collapsible>
            </motion.div>

            <AnimatePresence mode="popLayout">
              {inBetween && !showResults && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={FADE_OUT}
                  className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-3 px-1">
                  {/* Never block the user: they can search with blanks still open. */}
                  <Button className="rounded-full" onClick={() => requestSearch()}>Show top 3 now</Button>
                  <span className="text-xs text-muted-foreground">Open details stay editable on the results screen.</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Search failed: calm banner with Try again / offline demo, above any older results. */}
            {error && showResults && !loading && <EngineDownBanner onRetry={() => requestSearch()} onOffline={switchToOfflineDemo} />}

            {/* After a search, Refine changes or removed words do not re-run it: say so, let the user choose.
                (Typing in the box goes back to the start instead, see backToStart.) */}
            <AnimatePresence>
              {outdated && (
                <motion.div role="status" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="-mt-2 flex flex-wrap items-center gap-3 px-2 text-sm text-muted-foreground">
                  <span>Your search changed. The results below are for the previous one.</span>
                  <Button size="sm" className="rounded-full" onClick={() => requestSearch()}>Update results</Button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Results rise in once the box has started moving up ("panel reveal": 24px, 2px blur). */}
            <AnimatePresence mode="popLayout">
              {showResults && !(error && result == null && !loading) && (
                <motion.div
                  key="results"
                  initial={{ opacity: 0, y: 24, filter: 'blur(2px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.4, ease: EASE, delay: 0.12 } }}
                  exit={{ opacity: 0, y: 16, filter: 'blur(2px)', transition: { duration: 0.2, ease: EASE } }}
                >
                  {/* Any request waiting > 3 s: the search may be waiting for /interpret, not only /recommend. */}
                  {engine.phase !== 'ok' && <WakeLine phase={engine.phase} className="mb-4" />}
                  <Results
                    data={result}
                    loading={loading}
                    onRelax={relax}
                    onAnyway={() => requestSearch(true)}
                    onExample={(s) => { pickExample(s); requestSearch() }}
                    budget={syncedValues.budgetMax?.max ?? null}
                    // "What I assumed" (Design screen 11): every choice in it is an explicit request,
                    // so it changes the sentence or the answers, then re-ranks in place.
                    assumed={
                      <AssumedRow
                        text={answers.description}
                        chips={interp.chips}
                        blanks={resultBlanks}
                        removed={removed}
                        disabled={loading}
                        onBudget={(v) => { setSynced('budgetMax', v); requestSearch() }}
                        onImportance={(c, v) => { setImportance(c, v); requestSearch() }}
                        onDecide={(k, v) => { decide(k, v); requestSearch() }}
                        onToggleRemoved={(c) => { toggleRemoved(c); requestSearch() }}
                        onPick={(b, o) => { pick(b, o); requestSearch() }}
                      />
                    }
                    onNewSearch={reset}
                    // "How we read this": the same readings, read-only, after the results (Design).
                    readingDetails={
                      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen} className="flex flex-col gap-2">
                        <CollapsibleTrigger asChild>
                          <Button variant="ghost" size="sm" className="self-start text-muted-foreground">
                            {detailsOpen ? 'Hide how we read this' : 'How we read this'}
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <EngineDetails chips={interp.chips} removed={removed} blanks={[]} onOpen={null} />
                        </CollapsibleContent>
                      </Collapsible>
                    }
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </main>
      </div>
    </MotionConfig>
  )
}
