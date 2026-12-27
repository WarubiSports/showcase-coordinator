'use client'

import { useState } from 'react'
import { Check, Loader2, Mail, Phone } from 'lucide-react'
import { CheckInPhoto } from '@/components/organizer/check-in-photo'
import { ParentContact } from '@/components/organizer/parent-contact'
import { ShirtNumber } from '@/components/organizer/shirt-number'
import type { OrganizerPlayer, SavePhoto, SavePlayer } from '@/components/organizer/types'

interface PlayerCardProps {
  player: OrganizerPlayer
  photoSrc: string | null
  onSave: SavePlayer
  onPhoto: SavePhoto
}

// One sign-up on the organizer's list: check-in (photo, shirt number, missing parent contact), payment, contacts
export const PlayerCard = ({ player: p, photoSrc, onSave, onPhoto }: PlayerCardProps) => {
  const [savingPaid, setSavingPaid] = useState(false)
  const [paidError, setPaidError] = useState<string | null>(null)
  const isPaid = p.payment_status === 'paid'

  const togglePaid = async () => {
    setSavingPaid(true)
    setPaidError(null)
    try {
      await onSave(p.id, { payment_status: isPaid ? 'pending' : 'paid' }, { payment_status: p.payment_status })
    } catch (err) {
      setPaidError(err instanceof Error ? err.message : 'Not saved. Please try again.')
    } finally {
      setSavingPaid(false)
    }
  }

  return (
    <li className="rounded-md border border-gray-200 bg-white p-4">
      <div className="flex gap-3">
        <CheckInPhoto name={p.name} src={photoSrc} version={p.photo} onChange={(photo, seen) => onPhoto(p.id, photo, seen)} />
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{p.name}</p>
          <p className="text-sm text-gray-500">{[p.birth_year, p.position, p.club, p.country].filter(Boolean).join(' · ') || 'No details'}</p>
          <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-2">
            <ShirtNumber name={p.name} value={p.jersey_number} onSave={(jersey_number, seen) => onSave(p.id, { jersey_number }, { jersey_number: seen })} />
            <button
              onClick={togglePaid}
              disabled={savingPaid}
              className={`flex h-11 shrink-0 items-center gap-1 rounded-md px-3 text-sm font-semibold ${isPaid ? 'bg-green-700 text-white' : 'border border-gray-300 text-gray-700 hover:bg-gray-50'}`}
            >
              {savingPaid ? <Loader2 className="h-4 w-4 animate-spin" /> : isPaid && <Check className="h-4 w-4" />}
              {isPaid ? 'Paid' : 'Mark paid'}
            </button>
          </div>
          {paidError && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{paidError}</p>}
        </div>
      </div>
      <div className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
        {p.email && <a href={`mailto:${p.email}`} className="flex min-w-0 items-center gap-1.5 text-gray-700 hover:underline"><Mail className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{p.email}</span></a>}
        {p.phone && <a href={`tel:${p.phone}`} className="flex items-center gap-1.5 text-gray-700 hover:underline"><Phone className="h-3.5 w-3.5 shrink-0" />{p.phone}</a>}
      </div>
      <ParentContact player={p} onSave={(parent, seen) => onSave(p.id, parent, seen)} />
    </li>
  )
}
