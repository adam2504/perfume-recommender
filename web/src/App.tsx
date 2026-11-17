// App shell. Three states, all on one page:
// 1. typing       : headline + feedforward line + text box + chips
// 2. in between   : same, but vague words / missing details are flagged and asked inline
// 3. results      : text box moves to the top, top 3 + "Sharpen" blanks + radar below
// Nothing is a separate "turn": filling a blank or removing a chip updates the results in place.

import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { recommend, USE_MOCK } from '@/api/client'
import { Composer } from '@/components/Composer'
import { FeedforwardLine } from '@/components/FeedforwardLine'
import { StatusChips } from '@/components/StatusChips'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useInterpret } from '@/hooks/useInterpret'
import { EMPTY_ANSWERS } from '@/questionnaire/questions'
import { RefinePanel } from '@/questionnaire/RefinePanel'
import { Results } from '@/results/Results'
import type { Answers, Blank, BlankOption, RecommendResponse } from '@/types'

const STORAGE_KEY = 'perfume.answers.v2'

export default function App() {
  // 1. Answers (restored from localStorage so a refresh does not lose them).
  const [answers, setAnswers] = useState<Answers>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? { ...EMPTY_ANSWERS, ...JSON.parse(saved) } : EMPTY_ANSWERS
  })
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(answers)), [answers])

  const [removed, setRemoved] = useState<string[]>([]) // chip ids the user dismissed
  const [openBlankId, setOpenBlankId] = useState<string | null>(null)
  const [refineOpen, setRefineOpen] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const [result, setResult] = useState<RecommendResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 2. Feedforward: what the engine understood so far (debounced while typing).
  const interp = useInterpret(answers)
  const chips = interp.chips.filter((c) => !removed.includes(c.id))

  const update = <K extends keyof Answers>(key: K, value: Answers[K]) =>
    setAnswers((prev) => ({ ...prev, [key]: value }))

  // 3. Fill a blank (from a popover, a chip or the Sharpen panel).
  function pick(blank: Blank, option: BlankOption | null) {
    setOpenBlankId(null)
    setAnswers((prev) => {
      if (blank.key === 'clarify') {
        return { ...prev, clarifications: { ...prev.clarifications, [blank.word!]: (option?.value as string) ?? null } }
      }
      if (blank.key === 'budgetMax') {
        // "No limit" and "skip" are both null. We remember the question was answered
        // in clarifications, so the engine stops asking.
        return { ...prev, budgetMax: (option?.value as number) ?? null, clarifications: { ...prev.clarifications, budgetMax: null } }
      }
      if (blank.key === 'seasons') return { ...prev, seasons: option ? [String(option.value)] : prev.seasons }
      return option ? { ...prev, [blank.key]: option.value } : prev
    })
  }

  // 4. Recommendations. Once results are shown, any change re-ranks in place (debounced).
  const requestKey = JSON.stringify({ answers, chips })
  useEffect(() => {
    if (!showResults) return
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await recommend({ answers, chips: { kept: chips, removed } }, ctrl.signal)
        if (!ctrl.signal.aborted) setResult(res)
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Unknown error')
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showResults, requestKey])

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

  function reset() {
    setAnswers(EMPTY_ANSWERS)
    setRemoved([])
    setShowResults(false)
    setResult(null)
  }

  const hasText = answers.description.trim().length >= 12
  const inBetween = hasText && interp.blanks.length > 0
  const headline = inBetween ? 'Almost. A couple of details would sharpen this.' : 'Describe the perfume you want.'

  const composer = (
    <Composer
      value={answers.description}
      onChange={(t) => update('description', t)}
      chips={chips}
      blanks={interp.blanks}
      openBlankId={openBlankId}
      setOpenBlankId={setOpenBlankId}
      onPick={pick}
      onSubmit={() => answers.description.trim().length >= 3 && setShowResults(true)}
      loading={loading}
      refineOpen={refineOpen}
      onToggleRefine={() => setRefineOpen((o) => !o)}
      compact={showResults}
    />
  )

  return (
    // reducedMotion="user": Motion follows the OS "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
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
                  intent={interp.intent}
                  pending={interp.pending}
                  onAlternative={(patch) => setAnswers((prev) => ({ ...prev, ...patch }))}
                  onOpenQuestion={() => setOpenBlankId(interp.blanks.find((b) => b.key === 'clarify')?.id ?? null)}
                />
              )}
              {composer}
              <StatusChips
                chips={chips}
                // In results mode, open blanks live in the Sharpen panel instead.
                blanks={showResults ? [] : interp.blanks}
                removedCount={removed.length}
                onRemove={(id) => setRemoved((r) => [...r, id])}
                onRestore={() => setRemoved([])}
                openBlankId={openBlankId}
                setOpenBlankId={setOpenBlankId}
                onPick={pick}
              />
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
                  <Button className="rounded-full" onClick={() => setShowResults(true)}>Show top 3 now</Button>
                  <span className="text-xs text-muted-foreground">Open blanks stay editable under the results.</span>
                </motion.div>
              )}
            </AnimatePresence>

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            {showResults && <Results data={result} loading={loading} blanks={resultBlanks} onPick={pick} />}
          </main>
        </div>
      </TooltipProvider>
    </MotionConfig>
  )
}
