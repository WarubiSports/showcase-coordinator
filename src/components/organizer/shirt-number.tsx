'use client'

import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { parseShirtNumber } from '@/lib/checkin'

interface ShirtNumberProps {
  name: string
  value: number | null
  onSave: (value: number | null) => Promise<void>
}

// The shirt number, saved when the field is left or with the keyboard's done key
export const ShirtNumber = ({ name, value, onSave }: ShirtNumberProps) => {
  // Typed and not confirmed as stored; null: the field shows the stored number
  const [typed, setTyped] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (typed === null || saving) return
    const parsed = parseShirtNumber(typed)
    if ('error' in parsed) return setError(parsed.error)
    setSaving(true)
    setError(null)
    try {
      await onSave(parsed.value)
      setTyped(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Not saved. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        Shirt #
        <input
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          maxLength={3}
          aria-label={`Shirt number of ${name}`}
          aria-invalid={!!error}
          value={typed ?? String(value ?? '')}
          readOnly={saving}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className={`h-11 w-14 rounded-md border bg-white text-center text-lg font-bold tabular-nums ${error ? 'border-red-600' : 'border-gray-300'}`}
        />
        {saving && <Loader2 className="h-4 w-4 animate-spin text-gray-500" aria-label="Saving" />}
        {typed === null && value !== null && <Check className="h-4 w-4 text-green-700" aria-label="Saved" />}
      </label>
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  )
}
