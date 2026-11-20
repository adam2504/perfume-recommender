// "What should it smell like?": one 3-position toggle per scent family (fuzzy UI demo, 18 s),
// and a summary line under the list: "Woody, citrus & fresh, ideally floral".

import { ImportanceRow } from '@/components/FuzzyToggle'
import { IMPORTANCE_LABEL, type Importance } from '@/lib/importance'
import { FAMILY_INFO } from '@/lib/vocab'

interface Props {
  value: Record<string, 'must' | 'nice'>
  onChange: (v: Record<string, 'must' | 'nice'>) => void
}

export function FamilyPrefs({ value, onChange }: Props) {
  const set = (family: string, v: Importance) => {
    const next = { ...value }
    if (v === 'off') delete next[family]
    else next[family] = v
    onChange(next)
  }
  const must = Object.keys(value).filter((f) => value[f] === 'must').map((f) => f.toLowerCase())
  const nice = Object.keys(value).filter((f) => value[f] === 'nice').map((f) => f.toLowerCase())
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2.5 rounded-xl border p-3">
        {Object.entries(FAMILY_INFO).map(([family, info]) => (
          <ImportanceRow key={family} name={info.label} hint={info.examples}
            value={value[family] ?? 'off'} onChange={(v) => set(family, v)} />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {must.length + nice.length === 0
          ? `All families are "${IMPORTANCE_LABEL.off}" for now.`
          : [must.join(', '), nice.length ? <span key="n" className="text-brand">{`${must.length ? ', ' : ''}ideally ${nice.join(', ')}`}</span> : null]}
      </p>
    </div>
  )
}
