'use client'

import { useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { ChangedElsewhere } from '@/components/organizer/types'
import { parseShirtNumber } from '@/lib/checkin'

interface ShirtNumberProps {
  name: string
  value: number | null
  // seen: the number on the screen before
  onSave: (value: number | null, seen: number | null) => Promise<void>
}

const shown = (v: number | null) => (v === null ? '' : String(v))

// The shirt number, saved when the field is left or with the keyboard's done key. What was typed stays in the field
// until it is stored, with the reason below it when it was not.
export const ShirtNumber = ({ name, value, onSave }: ShirtNumberProps) => {
  const [typed, setTyped] = useState(shown(value))
  const [stored, setStored] = useState(value)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)
  // The number on the screen when the typing began; undefined while nothing is typed
  const before = useRef<number | null | undefined>(undefined)
  if (stored !== value) {
    // changed on the server (a save here, or a refresh): follow it unless something else is being typed
    if (typed === shown(stored)) setTyped(shown(value))
    setStored(value)
  }

  const save = async () => {
    const parsed = parseShirtNumber(typed)
    if ('error' in parsed) return setError(parsed.error)
    if (parsed.value === value) {
      before.current = undefined
      setTyped(shown(value))
      return setError(null)
    }
    setState('saving')
    setError(null)
    try {
      await onSave(parsed.value, before.current === undefined ? value : before.current)
      before.current = undefined
      setTyped(shown(parsed.value))
      setState('saved')
    } catch (err) {
      setState('idle')
      if (err instanceof ChangedElsewhere) {
        before.current = undefined
        setTyped(shown(err.current.jersey_number ?? null))
        return setError('Another phone changed this number. Please check.')
      }
      setError(err instanceof Error ? err.message : 'Not saved. Please try again.')
    }
  }

  return (
    <div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        Shirt #
        <span className="relative">
          <input
            type="text"
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            maxLength={3}
            aria-label={`Shirt number of ${name}`}
            aria-invalid={!!error}
            data-unsaved={typed.trim() !== shown(value) || undefined}
            value={typed}
            readOnly={state === 'saving'}
            onChange={(e) => {
              if (before.current === undefined) before.current = value
              setTyped(e.target.value)
              setState('idle')
            }}
            onBlur={save}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className={`h-11 w-16 rounded-md border bg-white text-center text-lg font-bold tabular-nums ${error ? 'border-red-600' : 'border-gray-300'}`}
          />
          {state === 'saving' && <Loader2 className="absolute right-1 top-1 h-3.5 w-3.5 animate-spin text-gray-500" aria-label="Saving" />}
          {state === 'saved' && <Check className="absolute right-1 top-1 h-3.5 w-3.5 text-green-700" aria-label="Saved" />}
        </span>
      </label>
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  )
}
