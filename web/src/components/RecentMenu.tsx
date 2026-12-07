// "Recent" in the header (R13): the last 5 searches kept in this browser. Clicking one puts its sentence
// and questionnaire answers back and searches again (the engine re-reads it, so the top 3 can differ if
// the engine changed since). Shown only once there is something to reopen.

import { History } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ago, type SavedSearch } from '@/lib/history'

interface Props {
  saved: SavedSearch[]
  onOpen: (s: SavedSearch) => void
  onClear: () => void
}

export function RecentMenu({ saved, onOpen, onClear }: Props) {
  const [open, setOpen] = useState(false)
  if (saved.length === 0) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <History data-icon="inline-start" />
          Recent
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-1 p-1.5">
        <p className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">
          Your last {saved.length === 1 ? 'search' : `${saved.length} searches`}, kept in this browser only.
        </p>
        <ul className="flex flex-col">
          {saved.map((s) => (
            <li key={s.at}>
              <button
                type="button"
                onClick={() => { setOpen(false); onOpen(s) }}
                className="flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
              >
                <span className="flex items-baseline gap-3">
                  <span className="line-clamp-1 flex-1 text-sm">{s.answers.description}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{ago(s.at)}</span>
                </span>
                <span className="line-clamp-1 text-xs text-muted-foreground">{s.top.map((t) => t.name).join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="xs" className="self-end text-muted-foreground"
          onClick={() => { setOpen(false); onClear() }}>
          Clear
        </Button>
      </PopoverContent>
    </Popover>
  )
}
