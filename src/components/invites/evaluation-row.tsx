'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EvaluationPanel } from '@/components/invites/evaluation-panel'
import { PlayerName } from '@/components/invites/station-rows'
import type { SelectionTestPlayer } from '@/lib/selection-tests'
import type { EvaluationEntry, EvaluationInput } from '@/lib/selection-evaluation'

interface EvaluationRowProps {
  player: SelectionTestPlayer
  // The check-in photo, so the evaluator is sure who this is
  photoUrl: string | null
  scout: string | null
  entries: EvaluationEntry[]
  open: boolean
  onToggle: () => void
  onSave: (player: SelectionTestPlayer, note: EvaluationInput, expectedVersion: number, shirt: number | null) => Promise<number>
  // Tells the page which players hold an unsaved evaluation, so the bar can warn from every station
  onUnsavedChange: (playerId: string, unsaved: boolean) => void
}

// Bewertung station: one line per player with its state; tapping opens the evaluation below it. The panel stays
// mounted while closed, so a typed but unsaved evaluation is kept, and the line then says "Nicht gespeichert".
export const EvaluationRow = ({ player, photoUrl, scout, entries, open, onToggle, onSave, onUnsavedChange }: EvaluationRowProps) => {
  const [dirty, setDirtyState] = useState(false)
  const setDirty = useCallback((d: boolean) => {
    setDirtyState(d)
    onUnsavedChange(player.id, d)
  }, [player.id, onUnsavedChange])
  useEffect(() => () => onUnsavedChange(player.id, false), [player.id, onUnsavedChange])
  const ref = useRef<HTMLDivElement>(null)
  const own = !!scout && entries.some((e) => e.scout === scout)
  const others = entries.filter((e) => e.scout !== scout).length

  const toggle = () => {
    onToggle()
    // The row closing above shifts this one; bring its start back under the sticky bar
    if (!open) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }))
  }

  return (
    <div ref={ref} data-unsaved={dirty || undefined} className="scroll-mt-60 rounded-lg border bg-card">
      <button type="button" aria-expanded={open} onClick={toggle} className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left">
        {/* eslint-disable-next-line @next/next/no-img-element -- behind the staff login, not for the image optimizer */}
        {photoUrl && <img src={photoUrl} alt="" loading="lazy" className="size-11 shrink-0 rounded-md object-cover" />}
        <PlayerName player={player} />
        <span className="ml-auto shrink-0 text-xs">
          {dirty ? (
            <span className="font-medium text-amber-700">Nicht gespeichert</span>
          ) : own ? (
            <span className="font-medium text-green-700">✓ Bewertet</span>
          ) : (
            <span className="text-muted-foreground">Offen</span>
          )}
          {others > 0 && <span className="text-muted-foreground"> · +{others}</span>}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      <div hidden={!open} className="border-t px-3 py-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        {photoUrl && <img src={photoUrl} alt={`Foto von ${player.name}`} loading="lazy" className="mb-3 size-40 rounded-lg object-cover" />}
        <EvaluationPanel shirt={player.jersey_number} scout={scout} entries={entries} onSave={(note, version, shirt) => onSave(player, note, version, shirt)} onDirtyChange={setDirty} />
      </div>
    </div>
  )
}
