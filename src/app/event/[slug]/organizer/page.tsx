'use client'

import { useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Loader2, RefreshCw } from 'lucide-react'
import { DayList } from '@/components/organizer/day-list'
import { useOrganizerList } from '@/hooks/use-organizer-list'
import { useUnsavedGuard } from '@/hooks/use-unsaved-guard'

const shortDate = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

// Private organizer view: registrations for the event (+ sibling days) with the check-in on the day (photo, shirt
// number, missing parent contact), paid toggle, CSV export
export default function OrganizerPage() {
  const { slug } = useParams<{ slug: string }>()
  const key = useSearchParams().get('key') ?? ''
  const { events, payment, photosFailed, error, isLoading, refresh, savePlayer, savePhoto, photoSrc } = useOrganizerList(slug, key)
  const [activeSlug, setActiveSlug] = useState(slug)
  useUnsavedGuard()
  const active = events.find((e) => e.slug === activeSlug) ?? events[0]

  return (
    <div className="min-h-screen bg-gray-50 text-gray-950">
      <meta name="robots" content="noindex, nofollow" />
      <header className="border-b border-gray-200 bg-white">
        <div className="max-w-3xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Organizer view</p>
            <h1 className="text-lg font-bold leading-tight">{active?.name.replace(/:.*$/, '') ?? 'Registrations'}</h1>
          </div>
          <button onClick={refresh} className="flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-gray-50">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-6">
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Private link. It shows players&apos; photos and contact details, so please don&apos;t forward it.
        </p>
        {error && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
            {events.length > 0 ? `List not refreshed, it may be out of date. ${error}` : error}
          </p>
        )}
        {isLoading && events.length === 0 && <div className="mt-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>}

        {/* Day summary doubles as tabs */}
        <div className={`mt-5 grid gap-2 ${events.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {events.map((e) => {
            const paid = e.players.filter((p) => p.payment_status === 'paid').length
            return (
              <button
                key={e.slug}
                onClick={() => setActiveSlug(e.slug)}
                className={`rounded-md border px-4 py-3 text-left ${e === active ? 'border-gray-950 bg-white' : 'border-gray-200 bg-white/60 hover:bg-white'}`}
              >
                <p className="text-sm font-semibold">{e.name.split(':').pop()?.trim()} · {shortDate(e.start_date)}</p>
                <p className="mt-1 text-2xl font-bold">{e.players.length}<span className="ml-1 text-sm font-medium text-gray-500">registered</span></p>
                <p className="text-xs text-gray-500">{paid} paid · {e.players.length - paid} open</p>
              </button>
            )
          })}
        </div>

        {events.map((e) => (
          <DayList key={e.id} event={e} hidden={e !== active} photosFailed={photosFailed} photoSrc={photoSrc} onSave={savePlayer} onPhoto={savePhoto} />
        ))}

        {payment && (
          <p className="mt-6 text-xs text-gray-500">
            Payments go to <a href={payment.url} target="_blank" rel="noopener noreferrer" className="underline">{payment.label}</a>; mark them paid here once they arrive.
          </p>
        )}
      </main>
    </div>
  )
}
