// The questionnaire required by the brief, inside the collapsible "Refine" area.
// Every question type is covered: open text, multiple choice, single choice,
// Likert 1 to 5, guided yes/no with a follow-up, and a number (budget).
// The description itself is the big text box above, so it is not repeated here.

import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Answers } from '@/types'
import { STEPS, type Question } from './questions'

interface Props {
  answers: Answers
  onChange: <K extends keyof Answers>(key: K, value: Answers[K]) => void
  onExport: () => void
}

export function RefinePanel({ answers, onChange, onExport }: Props) {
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
                <QuestionField key={q.key} q={q} answers={answers} onChange={onChange} />
              ))}
            </FieldGroup>
          </FieldSet>
        )
      })}
      {/* Brief: "store the answers in a structured format". */}
      <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={onExport}>
        <Download data-icon="inline-start" />
        Export answers (JSON)
      </Button>
    </div>
  )
}

function QuestionField({ q, answers, onChange }: { q: Question } & Omit<Props, 'onExport'>) {
  const id = `q-${q.key}`
  const value = answers[q.key]
  const set = (v: unknown) => onChange(q.key, v as never)

  switch (q.kind) {
    case 'text':
      return (
        <Field>
          <FieldLabel htmlFor={id}>{q.title}</FieldLabel>
          <Textarea id={id} placeholder={q.placeholder} value={value as string} onChange={(e) => set(e.target.value)} />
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
      return (
        <Field className="max-w-48">
          <FieldLabel htmlFor={id}>{q.title}</FieldLabel>
          <Input id={id} type="number" min={0} placeholder="No limit" value={(value as number | null) ?? ''}
            onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value))} />
        </Field>
      )
  }
}
