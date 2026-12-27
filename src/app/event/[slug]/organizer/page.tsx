'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Check, Download, Loader2, Mail, Phone, RefreshCw } from 'lucide-react'
import { CheckInPhoto } from '@/components/organizer/check-in-photo'
import { ParentContact } from '@/components/organizer/parent-contact'
import { ShirtNumber } from '@/components/organizer/shirt-number'
import type { CheckinValues } from '@/lib/checkin'

interface OrganizerPlayer {
  id: string
  name: string
  email: string | null
  phone: string | null
  birth_year: number | null
  position: string | null
  club: string | null
  country: string | null
  parent_name: string | null
  parent_email: string | null
  parent_phone: string | null
  jersey_number: number | null
  payment_status: string | null
  registered_at: string | null
  created_at: string
  // When the check-in photo was taken; null without one
  photo: string | null
}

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

const NO_CONNECTION = 'No connection. Please try again.'
// On a weak field connection a request ends after this time, so it can be tried again
const TIMEOUT_MS = 30_000

// Private organizer view: registrations for the event (+ sibling days), check-in on the day (photo, shirt number,
// missing parent contact), paid toggle, CSV export
export default function OrganizerPage() {
  const { slug } = useParams<{ slug: string }>()
  const key = useSearchParams().get('key')
  const [events, setEvents] = useState<OrganizerEvent[]>([])
  const [payment, setPayment] = useState<{ label: string; url: string } | null>(null)
  const [activeSlug, setActiveSlug] = useState(slug)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [photosFailed, setPhotosFailed] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [paidError, setPaidError] = useState<{ id: string; message: string } | null>(null)
  // Counts saves at their start and end, so a list loaded meanwhile is not mistaken for the newest
  const saves = useRef(0)

  const fetchData = useCallback(async () => {
    for (;;) {
      const before = saves.current
      const res = await fetch(`/api/organizer/${slug}?key=${encodeURIComponent(key ?? '')}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null)
      const body = await res?.json().catch(() => null)
      if (!res?.ok || !body) return { ok: false, body: { error: body?.error ?? NO_CONNECTION } }
      if (saves.current === before) return { ok: true, body }
    }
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

  const playerUrl = (id: string, path = '') => `/api/organizer/${slug}/players/${id}${path}?key=${encodeURIComponent(key ?? '')}`

  // Sends one change and puts what the server stored into the list; throws a readable message when it did not work
  const send = async (id: string, url: string, init: RequestInit) => {
    saves.current++
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null)
    const stored = await res?.json().catch(() => null)
    saves.current++
    if (!res?.ok || !stored) throw new Error(stored?.error ?? NO_CONNECTION)
    setEvents((prev) => prev.map((e) => ({ ...e, players: e.players.map((p) => (p.id === id ? { ...p, ...stored } : p)) })))
  }

  const save = (id: string, values: CheckinValues) =>
    send(id, playerUrl(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) })

  const savePhoto = (id: string, photo: Blob | null) =>
    send(id, playerUrl(id, '/photo'), photo ? { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: photo } : { method: 'DELETE' })

  const togglePaid = async (player: OrganizerPlayer) => {
    setSavingId(player.id)
    setPaidError(null)
    try {
      await save(player.id, { payment_status: player.payment_status === 'paid' ? 'pending' : 'paid' })
    } catch (err) {
      setPaidError({ id: player.id, message: err instanceof Error ? err.message : NO_CONNECTION })
    }
    setSavingId(null)
  }

  const downloadCsv = (event: OrganizerEvent) => {
    const url = URL.createObjectURL(new Blob([toCsv(event.players)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${event.slug}-registrations.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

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
          <button onClick={load} disabled={isLoading} className="flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-60">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-6">
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Private link. It shows players&apos; photos and contact details, so please don&apos;t forward it.
        </p>

        {error && events.length === 0 ? (
          <p className="mt-8 text-center text-gray-600">{error}</p>
        ) : isLoading && events.length === 0 ? (
          <div className="mt-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : (
          <>
            {error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">List not refreshed. {error}</p>}
            {photosFailed && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">The photos could not be loaded, so some may be missing below. Please refresh.</p>}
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

            {/* The other day's list stays on the page, only out of sight: nothing typed or not sent yet is lost */}
            {events.map((e) => (
              <section key={e.id} hidden={e !== active} className="mt-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold">{e.players.length} {e.players.length === 1 ? 'player' : 'players'}</h2>
                  {e.players.length > 0 && (
                    <button onClick={() => downloadCsv(e)} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:text-gray-950">
                      <Download className="h-4 w-4" />
                      CSV
                    </button>
                  )}
                </div>

                {e.players.length === 0 ? (
                  <p className="mt-4 rounded-md border border-dashed border-gray-300 bg-white px-4 py-8 text-center text-sm text-gray-500">
                    No registrations yet. New sign-ups show up here after a refresh.
                  </p>
                ) : (
                  <>
                  <p className="mt-1 text-sm text-gray-600">
                    Checked in: {e.players.filter((p) => p.photo).length} with photo, {e.players.filter((p) => p.jersey_number !== null).length} with shirt number.
                    {' '}Parent email missing: {e.players.filter((p) => !p.parent_email).length}.
                  </p>
                  <p className="mt-1 text-xs text-gray-500">Ask before you take a photo. Only people with this link can see it.</p>
                  <ul className="mt-3 space-y-2">
                    {e.players.map((p) => {
                      const isPaid = p.payment_status === 'paid'
                      return (
                        <li key={p.id} className="rounded-md border border-gray-200 bg-white p-4">
                          <div className="flex items-start gap-3">
                            <CheckInPhoto name={p.name} src={p.photo && `${playerUrl(p.id, '/photo')}&v=${encodeURIComponent(p.photo)}`} onSave={(photo) => savePhoto(p.id, photo)} />
                            <div className="min-w-0 flex-1">
                              <p className="break-words font-semibold">{p.name}</p>
                              <p className="text-sm text-gray-500">
                                {[p.birth_year, p.position, p.club, p.country].filter(Boolean).join(' · ') || 'No details'}
                              </p>
                              <div className="mt-2 flex flex-wrap items-start gap-x-3 gap-y-2">
                                <ShirtNumber name={p.name} value={p.jersey_number} onSave={(jersey_number) => save(p.id, { jersey_number })} />
                                <button
                                  onClick={() => togglePaid(p)}
                                  disabled={savingId !== null}
                                  className={`flex h-11 shrink-0 items-center gap-1 rounded-md px-3 text-sm font-semibold disabled:opacity-60 ${isPaid ? 'bg-green-700 text-white' : 'border border-gray-300 text-gray-700 hover:bg-gray-50'}`}
                                >
                                  {savingId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : isPaid && <Check className="h-4 w-4" />}
                                  {isPaid ? 'Paid' : 'Mark paid'}
                                </button>
                              </div>
                              {paidError?.id === p.id && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{paidError.message}</p>}
                            </div>
                          </div>
                          <div className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                            {p.email && <a href={`mailto:${p.email}`} className="flex items-center gap-1.5 text-gray-700 hover:underline"><Mail className="h-3.5 w-3.5" />{p.email}</a>}
                            {p.phone && <a href={`tel:${p.phone}`} className="flex items-center gap-1.5 text-gray-700 hover:underline"><Phone className="h-3.5 w-3.5" />{p.phone}</a>}
                          </div>
                          <ParentContact contact={p} onSave={(contact) => save(p.id, contact)} />
                        </li>
                      )
                    })}
                  </ul>
                  </>
                )}

                {payment && (
                  <p className="mt-6 text-xs text-gray-500">
                    Payments go to <a href={payment.url} target="_blank" rel="noopener noreferrer" className="underline">{payment.label}</a>; mark them paid here once they arrive.
                  </p>
                )}
              </section>
            ))}
          </>
        )}
      </main>
    </div>
  )
}
