'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChangedElsewhere, type OrganizerEvent, type OrganizerPlayer, type SavePhoto, type SavePlayer } from '@/components/organizer/types'
import { CHECKIN_FIELDS } from '@/lib/checkin'
import { mergeFetched } from '@/lib/score-sync'
import { createTouchClock } from '@/lib/selection-evaluation'

type Field = keyof OrganizerPlayer
interface Payment { label: string; url: string }

const SAVED_HERE: Field[] = [...CHECKIN_FIELDS, 'photo']
const REFRESH_MS = 30_000
const NO_CONNECTION = 'No connection. Please try again.'

// A readable answer or null: a save whose answer broke off on the way counts as not confirmed
const call = async (url: string, init: RequestInit = {}): Promise<{ ok: boolean; body: Record<string, unknown> } | null> => {
  try {
    const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(REFRESH_MS) })
    const body = await res.json()
    return typeof body === 'object' && body !== null ? { ok: res.ok, body } : null
  } catch {
    return null
  }
}

// The organizer's list: loaded with the link's key, refreshed every 30 seconds while the page is open (several phones
// check in side by side), and changed field by field. A refresh never puts back a value saved here since it started.
export const useOrganizerList = (slug: string, key: string) => {
  const [events, setEvents] = useState<OrganizerEvent[]>([])
  const [payment, setPayment] = useState<Payment | null>(null)
  const [photosFailed, setPhotosFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [clock] = useState(createTouchClock)
  const lastLoad = useRef(0)
  const loading = useRef(false)

  const load = useCallback(async () => {
    const mine = ++lastLoad.current
    const since = clock.now()
    loading.current = true
    const answer = await call(`/api/organizer/${slug}?${new URLSearchParams({ key })}`)
    if (mine !== lastLoad.current) return
    loading.current = false
    setIsLoading(false)
    if (!answer?.ok || !Array.isArray(answer.body.events)) {
      setError(typeof answer?.body.error === 'string' ? answer.body.error : NO_CONNECTION)
      return
    }
    const fresh = answer.body.events as OrganizerEvent[]
    const noPhotos = answer.body.photosFailed === true
    setEvents((prev) => {
      const shown = prev.flatMap((e) => e.players)
      return fresh.map((e) => ({ ...e, players: mergeFetched(e.players, shown, SAVED_HERE, (id, f) => clock.touchedSince(`${id}:${f}`, since) || (noPhotos && f === 'photo')) }))
    })
    setPayment((answer.body.payment as Payment | null) ?? null)
    setPhotosFailed(noPhotos)
    setError(null)
  }, [slug, key, clock])

  useEffect(() => {
    const first = setTimeout(load, 0)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !loading.current) load()
    }, REFRESH_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [load])

  // Leaving or reloading with a photo, number or contact not sent yet asks first (where the browser supports it)
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (document.querySelector('[data-unsaved]')) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const refresh = () => {
    setIsLoading(true)
    load()
  }

  const playerUrl = (id: string, path = '', params: Record<string, string> = {}) =>
    `/api/organizer/${slug}/players/${id}${path}?${new URLSearchParams({ key, ...params })}`

  // Sends one change and puts what the server stored for these fields, and only these, into the list
  const send = async (id: string, fields: Field[], url: string, init: RequestInit) => {
    const touch = () => fields.forEach((f) => clock.touch(`${id}:${f}`))
    touch()
    const answer = await call(url, init)
    touch()
    const stored = (answer?.ok ? answer.body : answer?.body.current) as Partial<OrganizerPlayer> | undefined
    const confirmed = !!stored && fields.every((f) => f in stored)
    if (confirmed) {
      const change = Object.fromEntries(fields.map((f) => [f, stored[f]]))
      setEvents((prev) => prev.map((e) => ({ ...e, players: e.players.map((p) => (p.id === id ? { ...p, ...change } : p)) })))
    }
    if (answer?.ok && confirmed) return
    const message = typeof answer?.body.error === 'string' ? answer.body.error : NO_CONNECTION
    throw confirmed ? new ChangedElsewhere(message, stored) : new Error(message)
  }

  const savePlayer: SavePlayer = async (id, change, seen) => {
    await send(id, Object.keys(change) as Field[], playerUrl(id), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...change, seen }),
    })
    // Two phones can give out one number in the same moment: look again at once, the list then warns
    if ('jersey_number' in change) load()
  }

  const savePhoto: SavePhoto = (id, photo, seen) =>
    send(id, ['photo'], playerUrl(id, '/photo', { seen: seen ?? '' }), photo ? { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: photo } : { method: 'DELETE' })

  const photoSrc = (p: OrganizerPlayer) => (p.photo ? playerUrl(p.id, '/photo', { v: p.photo }) : null)

  return { events, payment, photosFailed, error, isLoading, refresh, savePlayer, savePhoto, photoSrc }
}
