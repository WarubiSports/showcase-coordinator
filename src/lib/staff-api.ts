// Requests of the staff's Tests page: readable answers only, and one question when the player's shirt number moved.

const NO_ANSWER = 'Keine Verbindung. Bitte nochmal versuchen.'

export interface Answer { status: number; body: Record<string, unknown> }

// The answer as an object. One that broke off on the way is no answer: nothing counts as loaded or saved by it.
export const call = async (url: string, init?: RequestInit): Promise<Answer> => {
  try {
    const res = await fetch(url, { ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json' } })
    const body = await res.json()
    if (typeof body === 'object' && body !== null) return { status: res.status, body }
  } catch {}
  throw new Error(NO_ANSWER)
}

export const failure = ({ status, body }: Answer) => new Error(String(body.message || body.error || `Anfrage fehlgeschlagen (${status})`))

// The tester answered no when asked, so nothing was saved
export class Declined extends Error {
  constructor() {
    super('Nicht gespeichert.')
  }
}

const numberText = (n: number | null) => (n === null ? 'keine Nummer' : `die Nummer ${n}`)

// Sends a save with the shirt number the page showed. Testers find players by number: when the player wears another one
// by now, the tester is asked by name who is meant, and only a yes sends it again, with the number just confirmed.
export const sendForShirt = async (url: string, method: string, body: object, name: string, shown: number | null, onMoved: () => void): Promise<Answer & { shirt: number | null }> => {
  let shirt = shown
  for (;;) {
    const answer = await call(url, { method, body: JSON.stringify({ ...body, shirt }) })
    if (answer.body.error !== 'shirt_changed') return { ...answer, shirt }
    onMoved()
    const now = typeof answer.body.shirt === 'number' ? answer.body.shirt : null
    if (!window.confirm(`${name} hat inzwischen ${numberText(now)}, hier stand noch ${numberText(shirt)}. Ist wirklich ${name} gemeint?`)) throw new Declined()
    shirt = now
  }
}
