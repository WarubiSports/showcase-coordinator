// Check-in at a showcase (808 Futbol Club, 29 and 30.12.2026), done on the organizer's private list: shirt number,
// parent contact and payment. Dependency-free, so the route, the page and node --test share one set of rules.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface CheckinValues {
  payment_status?: 'paid' | 'pending'
  jersey_number?: number | null
  parent_name?: string
  parent_email?: string
  parent_phone?: string | null
}

const PARENT_KEYS = ['parent_name', 'parent_email', 'parent_phone'] as const
export const CHECKIN_FIELDS = ['payment_status', 'jersey_number', ...PARENT_KEYS] as const
export type CheckinField = (typeof CHECKIN_FIELDS)[number]
// What the phone showed for the fields it changes
export type CheckinSeen = Partial<Record<CheckinField, string | number | null>>

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null)

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// The only changes the organizer link allows. A parent contact is saved as a whole and never emptied: name and email
// are needed, the phone is optional. Every change says what the phone showed before (seen), so two phones never
// overwrite each other unnoticed; only a page opened before this rule sends the paid toggle without it.
export const parseCheckinUpdate = (body: unknown): { values: CheckinValues; seen: CheckinSeen } | { error: string } => {
  if (!isRecord(body)) return { error: 'Nothing to save' }
  const { seen: before, ...b } = body
  const keys = Object.keys(b)
  if (keys.length === 0) return { error: 'Nothing to save' }
  if (!keys.every((k) => (CHECKIN_FIELDS as readonly string[]).includes(k))) return { error: 'This field cannot be changed here' }

  const values: CheckinValues = {}
  if ('payment_status' in b) {
    if (b.payment_status !== 'paid' && b.payment_status !== 'pending') return { error: 'payment_status must be paid or pending' }
    values.payment_status = b.payment_status
  }
  if ('jersey_number' in b) {
    const n = b.jersey_number
    if (n !== null && !(Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 99)) return { error: 'The shirt number must be 0 to 99' }
    values.jersey_number = n as number | null
  }
  if (PARENT_KEYS.some((k) => k in b)) {
    const name = text(b.parent_name, 120)
    const email = text(b.parent_email, 200)
    if (!name) return { error: 'Please enter the parent’s name' }
    if (!email || !EMAIL.test(email)) return { error: 'Please enter a valid parent email' }
    values.parent_name = name
    values.parent_email = email
    if ('parent_phone' in b) {
      const empty = b.parent_phone === null || (typeof b.parent_phone === 'string' && !b.parent_phone.trim())
      const phone = empty ? null : text(b.parent_phone, 40)
      if (!empty && !phone) return { error: 'Please check the parent’s phone number' }
      values.parent_phone = phone
    }
  }

  const seen: CheckinSeen = {}
  for (const key of Object.keys(values) as CheckinField[]) {
    const v = isRecord(before) ? before[key] : undefined
    if (v === null || typeof v === 'string' || typeof v === 'number') seen[key] = v
    else if (key !== 'payment_status') return { error: 'Please refresh the page and try again' }
  }
  return { values, seen }
}

// What was typed into the number field: empty clears, otherwise 0 to 99
export const parseShirtNumber = (typed: string): { value: number | null } | { error: string } => {
  const t = typed.trim().replace(/^#\s*/, '')
  if (!t) return { value: null }
  return /^\d{1,2}$/.test(t) ? { value: Number(t) } : { error: 'The shirt number must be 0 to 99' }
}

interface CheckinPlayer {
  id: string
  name: string
  jersey_number: number | null
  parent_email: string | null
  photo: string | null
}

// The three counts above the list
export const checkinSummary = (players: CheckinPlayer[]) => ({
  photos: players.filter((p) => p.photo).length,
  numbers: players.filter((p) => p.jersey_number !== null).length,
  parentsMissing: players.filter((p) => !p.parent_email).length,
})

// Numbers worn twice, e.g. given out on two phones in the same moment
export const doubleNumbers = (players: Pick<CheckinPlayer, 'jersey_number'>[]): number[] => {
  const seen = players.flatMap((p) => (p.jersey_number === null ? [] : [p.jersey_number]))
  return [...new Set(seen.filter((n, i) => seen.indexOf(n) !== i))].sort((a, b) => a - b)
}
