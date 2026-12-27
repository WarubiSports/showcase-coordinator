'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Download, Loader2, RefreshCw } from 'lucide-react'
import { PlayerCard } from '@/components/organizer/player-card'
import type { OrganizerPlayer, SavePlayer } from '@/components/organizer/types'
import { checkinSummary, doubleNumbers } from '@/lib/checkin'

interface OrganizerEvent {
  id: string
  slug: string
  name: string
  start_date: string
  location: string
  players: OrganizerPlayer[]
}

const CSV_FIELDS: (keyof OrganizerPlayer)[] = [
  'name', 'email', 'phone', 'birth_year', 'position', 'club', 'country',
  'parent_name', 'parent_email', 'parent_phone', 'jersey_number', 'payment_status', 'registered_at',
]

const toCsv = (players: OrganizerPlayer[]) =>
  [CSV_FIELDS.join(','), ...players.map((p) => CSV_FIELDS.map((f) => `"${String(p[f] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')

const shortDate = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

const byName = (a: OrganizerPlayer, b: OrganizerPlayer) => a.name.localeCompare(b.name, 'en')

// Private organizer view: registrations for the event (+ sibling days) with the check-in on the day (photo, shirt
// number, missing parent contact), paid toggle, CSV export
export default function OrganizerPage() {
  const { slug } = useParams<{ slug: string }>()
  const key = useSearchParams().get('key')
  const [events, setEvents] = useState<OrganizerEvent[]>([])
  const [payment, setPayment] = useState<{ label: string; url: string } | null>(null)
  const [activeSlug, setActiveSlug] = useState(slug)
  const [photosFailed, setPhotosFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const fetchData = useCallback(async () => {
    const res = await fetch(`/api/organizer/${slug}?key=${encodeURIComponent(key ?? '')}`, { cache: 'no-store' })
    return { ok: res.ok, body: await res.json().catch(() => ({})) }
  }, [slug, key])

  const apply = useCallback(({ ok, body }: { ok: boolean; body: { error?: string; events?: OrganizerEvent[]; payment?: { label: string; url: string } | null; photosFailed?: boolean } }) => {
    if (!ok) setError(body.error || 'Could not load registrations')
    else {
      setEvents(body.events ?? [])
      setPayment(body.payment ?? null)
      setPhotosFailed(!!body.photosFailed)
      setError(null)
    }
    setIsLoading(false)
  }, [])

  const load = () => {
    setIsLoading(true)
    fetchData().then(apply)
  }

  useEffect(() => {
    fetchData().then(apply)
  }, [fetchData, apply])

  const playerUrl = (id: string, path = '', params: Record<string, string> = {}) =>
    `/api/organizer/${slug}/players/${id}${path}?${new URLSearchParams({ key: key ?? '', ...params })}`

  // Sends one change and puts what the server stored into the list
  const send = async (id: string, url: string, init: RequestInit) => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch(() => null)
    if (!res) throw new Error('No connection. Please try again.')
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error || 'Not saved. Please try again.')
    setEvents((prev) => prev.map((e) => ({ ...e, players: e.players.map((p) => (p.id === id ? { ...p, ...body } : p)) })))
  }

  const savePlayer: SavePlayer = (id, change) =>
    send(id, playerUrl(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) })

  const savePhoto = (id: string, photo: Blob | null) =>
    send(id, playerUrl(id, '/photo'), photo ? { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: photo } : { method: 'DELETE' })

  const downloadCsv = (event: OrganizerEvent) => {
    const url = URL.createObjectURL(new Blob([toCsv(event.players)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${event.slug}-registrations.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const active = events.find((e) => e.slug === activeSlug) ?? events[0]
  const summary = checkinSummary(active?.players ?? [])
  const doubles = doubleNumbers(active?.players ?? [])

  return (
    <div className="min-h-screen bg-gray-50 text-gray-950">
      <meta name="robots" content="noindex, nofollow" />
      <header className="border-b border-gray-200 bg-white">
        <div className="max-w-3xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Organizer view</p>
            <h1 className="text-lg font-bold leading-tight">{active?.name.replace(/:.*$/, '') ?? 'Registrations'}</h1>
          </div>
          <button onClick={load} className="flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-gray-50">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-6">
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Private link. It shows players&apos; photos and contact details, so please don&apos;t forward it.
        </p>

        {error ? (
          <p className="mt-8 text-center text-gray-600">{error}</p>
        ) : isLoading && events.length === 0 ? (
          <div className="mt-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : (
          <>
            {/* Day summary doubles as tabs */}
            <div className={`mt-5 grid gap-2 ${events.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {events.map((e) => {
                const paid = e.players.filter((p) => p.payment_status === 'paid').length
                const isActive = e.slug === active?.slug
                return (
                  <button
                    key={e.slug}
                    onClick={() => setActiveSlug(e.slug)}
                    className={`rounded-md border px-4 py-3 text-left ${isActive ? 'border-gray-950 bg-white' : 'border-gray-200 bg-white/60 hover:bg-white'}`}
                  >
                    <p className="text-sm font-semibold">{e.name.split(':').pop()?.trim()} · {shortDate(e.start_date)}</p>
                    <p className="mt-1 text-2xl font-bold">{e.players.length}<span className="ml-1 text-sm font-medium text-gray-500">registered</span></p>
                    <p className="text-xs text-gray-500">{paid} paid · {e.players.length - paid} open</p>
                  </button>
                )
              })}
            </div>

            {active && (
              <section className="mt-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold">{active.players.length} {active.players.length === 1 ? 'player' : 'players'}</h2>
                  {active.players.length > 0 && (
                    <button onClick={() => downloadCsv(active)} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:text-gray-950">
                      <Download className="h-4 w-4" />
                      CSV
                    </button>
                  )}
                </div>

                {active.players.length === 0 ? (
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
                    {photosFailed && (
                      <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                        The photos could not be loaded, so some may be missing below. Please refresh before you take them again.
                      </p>
                    )}
                    {doubles.length > 0 && (
                      <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                        Given out twice: number {doubles.join(', ')}. Please change one of them.
                      </p>
                    )}
                    <ul className="mt-3 space-y-2">
                      {[...active.players].sort(byName).map((p) => (
                        <PlayerCard
                          key={p.id}
                          player={p}
                          photoSrc={p.photo ? playerUrl(p.id, '/photo', { v: p.photo }) : null}
                          onSave={savePlayer}
                          onPhoto={savePhoto}
                        />
                      ))}
                    </ul>
                  </>
                )}

                {payment && (
                  <p className="mt-6 text-xs text-gray-500">
                    Payments go to <a href={payment.url} target="_blank" rel="noopener noreferrer" className="underline">{payment.label}</a>; mark them paid here once they arrive.
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
