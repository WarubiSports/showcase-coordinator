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

// Saves a change of one player through the organizer link; throws with a readable message when it did not work
export type SavePlayer = (id: string, change: Record<string, unknown>) => Promise<void>
