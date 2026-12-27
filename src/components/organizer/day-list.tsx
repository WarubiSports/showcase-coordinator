'use client'

import { Download } from 'lucide-react'
import { PlayerCard } from '@/components/organizer/player-card'
import type { OrganizerEvent, OrganizerPlayer, SavePhoto, SavePlayer } from '@/components/organizer/types'
import { checkinSummary, doubleNumbers } from '@/lib/checkin'

const CSV_FIELDS: (keyof OrganizerPlayer)[] = [
  'name', 'email', 'phone', 'birth_year', 'position', 'club', 'country',
  'parent_name', 'parent_email', 'parent_phone', 'jersey_number', 'payment_status', 'registered_at',
]

const toCsv = (players: OrganizerPlayer[]) =>
  [CSV_FIELDS.join(','), ...players.map((p) => CSV_FIELDS.map((f) => `"${String(p[f] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')

const downloadCsv = (event: OrganizerEvent) => {
  const url = URL.createObjectURL(new Blob([toCsv(event.players)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${event.slug}-registrations.csv`
  a.click()
  URL.revokeObjectURL(url)
}

const byName = (a: OrganizerPlayer, b: OrganizerPlayer) => a.name.localeCompare(b.name, 'en')

const Alert = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{children}</p>
)

interface DayListProps {
  event: OrganizerEvent
  // The other day's list stays on the page, only out of sight: photos, numbers and contacts not sent yet are kept
  hidden: boolean
  photosFailed: boolean
  photoSrc: (player: OrganizerPlayer) => string | null
  onSave: SavePlayer
  onPhoto: SavePhoto
}

// One day's sign-ups with the check-in counts above them
export const DayList = ({ event, hidden, photosFailed, photoSrc, onSave, onPhoto }: DayListProps) => {
  const { players } = event
  const summary = checkinSummary(players)
  const doubles = doubleNumbers(players)
  return (
    <section className="mt-6" hidden={hidden}>
      <div className="flex items-center justify-between">
        <h2 className="font-bold">{players.length} {players.length === 1 ? 'player' : 'players'}</h2>
        {players.length > 0 && (
          <button onClick={() => downloadCsv(event)} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:text-gray-950">
            <Download className="h-4 w-4" />
            CSV
          </button>
        )}
      </div>
      {players.length === 0 ? (
        <p className="mt-4 rounded-md border border-dashed border-gray-300 bg-white px-4 py-8 text-center text-sm text-gray-500">
          No registrations yet. New sign-ups show up here after a refresh.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-gray-600">
            Checked in: {summary.photos} with photo, {summary.numbers} with shirt number.
            {summary.parentsMissing > 0 && ` Parent email missing: ${summary.parentsMissing}.`}
          </p>
          <p className="mt-1 text-xs text-gray-500">Ask before you take a photo. Only this link and our staff can see it.</p>
          {photosFailed && <Alert>The photos could not be loaded, so some may be missing below. Please refresh before you take them again.</Alert>}
          {doubles.length > 0 && <Alert>Given out twice: number {doubles.join(', ')}. Please change one of them.</Alert>}
          <ul className="mt-3 space-y-2">
            {[...players].sort(byName).map((p) => <PlayerCard key={p.id} player={p} photoSrc={photoSrc(p)} onSave={onSave} onPhoto={onPhoto} />)}
          </ul>
        </>
      )}
    </section>
  )
}
