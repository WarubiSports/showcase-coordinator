'use client'

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { defaultEvent } from '@/lib/default-event'
import type { ShowcaseEvent } from '@/types'

const STORAGE_KEY = 'showcase_selected_event'
const SLUG_KEY = 'showcase_event_slug'

// The date where the phone is: in Hawaii the UTC date is already tomorrow from 14:00, and the day's notes are written later
const localToday = () => new Date().toLocaleDateString('en-CA')

interface EventContextValue {
  events: ShowcaseEvent[]
  currentEvent: ShowcaseEvent | null
  pastEvents: ShowcaseEvent[]
  setCurrentEvent: (event: ShowcaseEvent, slug?: string) => void
  unlockEvents: () => void
  // A page with unsaved work gives the question to ask before the event with this id is picked (null: just go).
  // Returns the way to take it back.
  askBeforeLeaving: (question: (nextEventId: string) => string | null) => () => void
  isLoading: boolean
  isSlugLocked: boolean
  refetchEvents: () => Promise<void>
}

const EventContext = createContext<EventContextValue | null>(null)

export function EventProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<ShowcaseEvent[]>([])
  const [currentEvent, setCurrentEventState] = useState<ShowcaseEvent | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSlugLocked, setIsSlugLocked] = useState(false)

  const fetchEvents = useCallback(async () => {
    const { data, error } = await supabase
      .from('showcase_events')
      .select('*')
      .order('start_date', { ascending: false })

    if (error) {
      console.error('Failed to fetch events:', error)
      return
    }

    const fetched = data as ShowcaseEvent[]
    setEvents(fetched)

    // Check if slug-locked from a previous /event/[slug] visit
    const savedSlug = localStorage.getItem(SLUG_KEY)
    if (savedSlug) {
      const slugEvent = fetched.find(e => e.slug === savedSlug)
      if (slugEvent) {
        setCurrentEventState(slugEvent)
        setIsSlugLocked(true)
        setIsLoading(false)
        return
      }
      // Slug no longer valid, clear it
      localStorage.removeItem(SLUG_KEY)
    }

    // Normal mode: restore from localStorage, else the nearest upcoming real event (never a template)
    const savedId = localStorage.getItem(STORAGE_KEY)
    const saved = savedId ? fetched.find(e => e.id === savedId) : null
    setCurrentEventState(saved || defaultEvent(fetched, localToday()))
    setIsLoading(false)
  }, [])

  useEffect(() => {
    fetchEvents()
  }, [fetchEvents])

  const leaveQuestion = useRef<((nextEventId: string) => string | null) | null>(null)
  const askBeforeLeaving = useCallback((question: (nextEventId: string) => string | null) => {
    leaveQuestion.current = question
    return () => { leaveQuestion.current = null }
  }, [])

  const setCurrentEvent = useCallback((event: ShowcaseEvent, slug?: string) => {
    const question = leaveQuestion.current?.(event.id)
    if (question && !window.confirm(question)) return
    setCurrentEventState(event)
    localStorage.setItem(STORAGE_KEY, event.id)
    if (slug) {
      localStorage.setItem(SLUG_KEY, slug)
      setIsSlugLocked(true)
    }
  }, [])

  const unlockEvents = useCallback(() => {
    localStorage.removeItem(SLUG_KEY)
    setIsSlugLocked(false)
  }, [])

  // Past events: events that ended before today, excluding current and templates
  const now = localToday()
  const pastEvents = events.filter(e =>
    e.id !== currentEvent?.id && e.end_date < now && !e.slug.startsWith('template-')
  )

  return (
    <EventContext.Provider value={{
      events,
      currentEvent,
      pastEvents,
      setCurrentEvent,
      unlockEvents,
      askBeforeLeaving,
      isLoading,
      isSlugLocked,
      refetchEvents: fetchEvents,
    }}>
      {children}
    </EventContext.Provider>
  )
}

export function useEvent() {
  const ctx = useContext(EventContext)
  if (!ctx) throw new Error('useEvent must be used within EventProvider')
  return ctx
}
