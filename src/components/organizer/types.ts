import type { CheckinSeen, CheckinValues } from '@/lib/checkin'

export interface OrganizerPlayer {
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

export interface OrganizerEvent {
  id: string
  slug: string
  name: string
  start_date: string
  location: string
  players: OrganizerPlayer[]
}

// Both save one player through the organizer link and say what the phone showed before. They throw with a readable
// message when it did not work, and ChangedElsewhere when another phone was faster (the list then shows its value).
export type SavePlayer = (id: string, change: CheckinValues, seen: CheckinSeen) => Promise<void>
export type SavePhoto = (id: string, photo: Blob | null, seen: string | null) => Promise<void>
export class ChangedElsewhere extends Error {
  current: Partial<OrganizerPlayer>
  constructor(message: string, current: Partial<OrganizerPlayer>) {
    super(message)
    this.current = current
  }
}
