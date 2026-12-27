// Check-in on the organizer's private list (first used at the 808 showcase, 29 and 30.12.2026): what the link may
// change. Dependency-free, so the route, the page and node --test share one set of rules.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface ParentContactValues { parent_name: string; parent_email: string; parent_phone: string | null }
export type CheckinValues = Partial<ParentContactValues> & { payment_status?: 'paid' | 'pending'; jersey_number?: number | null }

const FIELDS = ['payment_status', 'jersey_number', 'parent_name', 'parent_email', 'parent_phone']

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null)

// Paid or not, the shirt number, the parent contact; nothing else. A parent contact is saved as a whole: name and email
// are needed, the phone is optional.
export const parseCheckinChange = (body: unknown): { values: CheckinValues } | { error: string } => {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const keys = Object.keys(b)
  if (keys.length === 0) return { error: 'Nothing to save' }
  if (!keys.every((k) => FIELDS.includes(k))) return { error: 'This field cannot be changed here' }

  const values: CheckinValues = {}
  if ('payment_status' in b) {
    if (b.payment_status !== 'paid' && b.payment_status !== 'pending') return { error: 'payment_status must be paid or pending' }
    values.payment_status = b.payment_status
  }
  if ('jersey_number' in b) {
    const n = b.jersey_number
    if (n !== null && !(typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99)) return { error: 'The shirt number must be 0 to 99' }
    values.jersey_number = n
  }
  if (keys.some((k) => k.startsWith('parent_'))) {
    const name = text(b.parent_name, 120)
    const email = text(b.parent_email, 200)
    const phone = text(b.parent_phone, 40)
    if (!name) return { error: 'Please enter the parent’s name' }
    if (!email || !EMAIL.test(email)) return { error: 'Please enter a valid parent email' }
    if (!phone && typeof b.parent_phone === 'string' && b.parent_phone.trim()) return { error: 'Please check the parent’s phone number' }
    Object.assign(values, { parent_name: name, parent_email: email, parent_phone: phone })
  }
  return { values }
}

// What was typed into the number field: empty clears, otherwise 0 to 99
export const parseShirtNumber = (typed: string): { value: number | null } | { error: string } => {
  const t = typed.trim().replace(/^#\s*/, '')
  if (!t) return { value: null }
  return /^\d{1,2}$/.test(t) ? { value: Number(t) } : { error: 'The shirt number must be 0 to 99' }
}
