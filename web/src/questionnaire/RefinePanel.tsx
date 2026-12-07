// The questionnaire required by the brief, inside the collapsible "Refine" area.
// Every question type is covered: open text, multiple choice, single choice,
// Likert 1 to 5, guided yes/no with a follow-up, and a number (budget).
// The description itself is the big text box above, so it is not repeated here.

import { Download, Link2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { SYNCED_KEYS, type BudgetValue, type SyncedKey, type SyncedValues } from '@/lib/textFields'
import { BudgetSlider } from './BudgetSlider'
import { FamilyPrefs } from './FamilyPrefs'
import type { Answers } from '@/types'
import { STEPS, type Question } from './questions'
import { MAX_ANSWER, MAX_TEXT } from '@/lib/limits'
import { parseImported } from '@/lib/history'

interface Props {
  answers: Answers
  onChange: <K extends keyof Answers>(key: K, value: Answers[K]) => void
  onExport: () => void
  /** The pair of the export: answers read from a JSON file (R13). */
  onImport: (answers: Answers) => void
  /**
   * Season, occasion and budget live in the sentence: Refine shows what was read there and
   * writes changes back into the text (see lib/textFields.ts), so the two never duplicate.
   */
  synced: { values: SyncedValues; set: <K extends SyncedKey>(key: K, value: SyncedValues[K]) => void }
}

export function RefinePanel({ answers, onChange, onExport, onImport, synced }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [importError, setImportError] = useState(false)
  async function readFile(f: File | undefined) {
    if (!f) return
    const imported = parseImported(await f.text())
    setImportError(imported == null)
    if (imported) onImport(imported)
  }
  return (
    <div className="flex flex-col gap-6 rounded-3xl border bg-card p-5">
      {STEPS.map((step) => {
        const questions = step.questions.filter((q) => q.key !== 'description' && (!q.showIf || q.showIf(answers)))
        if (questions.length === 0) return null
        return (
          <FieldSet key={step.id}>
            <FieldLegend>{step.title}</FieldLegend>
            <FieldGroup>
              {questions.map((q) => (
                <QuestionField key={q.key} q={q} answers={answers} onChange={onChange} synced={synced} />
              ))}
            </FieldGroup>
          </FieldSet>
        )
      })}
      {/* Brief: "store the answers in a structured format". */}
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onExport}>
          <Download data-icon="inline-start" />
          Export answers (JSON)
        </Button>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => file.current?.click()}>
          <Upload data-icon="inline-start" />
          Import answers
        </Button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" aria-hidden tabIndex={-1}
          onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = '' }} />
        {importError && <span role="alert" className="text-xs text-muted-foreground">That file isn't an answers export.</span>}
      </div>
    </div>
  )
}

const isSynced = (k: keyof Answers): k is SyncedKey => (SYNCED_KEYS as string[]).includes(k)

/** Small note under a synced field. */
const SyncNote = () => (
  <FieldDescription className="flex items-center gap-1 text-xs">
    <Link2 className="size-3" aria-hidden /> Linked to your sentence
  </FieldDescription>
)

function QuestionField({ q, answers, onChange, synced }: { q: Question } & Omit<Props, 'onExport' | 'onImport'>) {
  const id = `q-${q.key}`
  const syncedKey = isSynced(q.key) ? q.key : null
  // Synced fields: value read from the sentence, changes written into it.
  const value = syncedKey ? synced.values[syncedKey] : answers[q.key]
  const set = (v: unknown) => (syncedKey ? synced.set(syncedKey, v as never) : onChange(q.key, v as never))

  switch (q.kind) {
    case 'text':
      return (
        <Field>
          <FieldLabel htmlFor={id}>{q.title}</FieldLabel>
          <Textarea id={id} placeholder={q.placeholder} value={value as string} maxLength={q.key === 'description' ? MAX_TEXT : MAX_ANSWER}
            onChange={(e) => set(e.target.value)} />
          {q.help && <FieldDescription>{q.help}</FieldDescription>}
        </Field>
      )

    case 'multi':
      return (
        <Field>
          <FieldLabel>{q.title}</FieldLabel>
          <ToggleGroup type="multiple" variant="outline" size="sm" className="flex-wrap" aria-label={q.title}
            value={value as string[]} onValueChange={set}>
            {q.options!.map((o) => <ToggleGroupItem key={o} value={o}>{o}</ToggleGroupItem>)}
          </ToggleGroup>
          {syncedKey && <SyncNote />}
        </Field>
      )

    case 'single':
      return (
        <Field>
          <FieldLabel>{q.title}</FieldLabel>
          {/* Radix gives "" when the user clicks the selected item again: map it to null. */}
          <ToggleGroup type="single" variant="outline" size="sm" className="flex-wrap" aria-label={q.title}
            value={(value as string | null) ?? ''} onValueChange={(v) => set(v || null)}>
            {q.options!.map((o) => <ToggleGroupItem key={o} value={o}>{o}</ToggleGroupItem>)}
          </ToggleGroup>
          {syncedKey && <SyncNote />}
        </Field>
      )

    case 'prefs':
      return (
        <Field>
          <FieldLabel>{q.title}</FieldLabel>
          <FamilyPrefs value={value as Record<string, 'must' | 'nice'>} onChange={set} />
        </Field>
      )

    case 'likert':
      // Likert scale 1 to 5, labelled at both ends.
      return (
        <Field>
          <FieldLabel>{q.title}</FieldLabel>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>{q.scale![0]}</span>
            <ToggleGroup type="single" variant="outline" size="sm" aria-label={`${q.title}, 1 to 5`}
              value={value == null ? '' : String(value)} onValueChange={(v) => set(v ? Number(v) : null)}>
              {[1, 2, 3, 4, 5].map((n) => <ToggleGroupItem key={n} value={String(n)}>{n}</ToggleGroupItem>)}
            </ToggleGroup>
            <span>{q.scale![1]}</span>
          </div>
        </Field>
      )

    case 'yesno':
      return (
        <Field>
          <FieldLabel>{q.title}</FieldLabel>
          <ToggleGroup type="single" variant="outline" size="sm" aria-label={q.title}
            value={value == null ? '' : value ? 'yes' : 'no'} onValueChange={(v) => set(v ? v === 'yes' : null)}>
            <ToggleGroupItem value="yes">Yes</ToggleGroupItem>
            <ToggleGroupItem value="no">No</ToggleGroupItem>
          </ToggleGroup>
        </Field>
      )

    case 'budget':
      // Fuzzy budget: slider over the real prices + Strict / Around (see BudgetSlider.tsx).
      return <BudgetSlider title={q.title} value={value as BudgetValue | null} onCommit={set} />
  }
}
