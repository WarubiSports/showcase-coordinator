'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { OrganizerPlayer } from '@/components/organizer/types'

type Parent = Pick<OrganizerPlayer, 'parent_name' | 'parent_email' | 'parent_phone'>

interface ParentContactProps {
  player: OrganizerPlayer
  onSave: (parent: Parent) => Promise<void>
}

const INPUT = 'h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base'

// The parent or guardian: shown when known, asked for when the email is missing
export const ParentContact = ({ player, onSave }: ParentContactProps) => {
  const [form, setForm] = useState<{ name: string; email: string; phone: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const known = [player.parent_name, player.parent_email, player.parent_phone].filter(Boolean).join(' · ')

  const open = () => {
    setError(null)
    setForm({ name: player.parent_name ?? '', email: player.parent_email ?? '', phone: player.parent_phone ?? '' })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    setSaving(true)
    setError(null)
    try {
      await onSave({ parent_name: form.name, parent_email: form.email, parent_phone: form.phone })
      setForm(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Not saved. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (!form) {
    return (
      <div className="mt-3 border-t border-gray-100 pt-2 text-sm text-gray-600">
        {known && <p className="break-words"><span className="font-medium text-gray-800">Parent:</span> {known}</p>}
        {player.parent_email ? (
          <button type="button" onClick={open} className="min-h-8 text-xs text-gray-500 underline">Change</button>
        ) : (
          <button type="button" onClick={open} className="mt-1 min-h-11 w-full rounded-md border border-amber-400 bg-amber-50 px-3 text-sm font-semibold text-amber-900">
            {known ? 'Parent email missing: add it' : 'Parent contact missing: add it'}
          </button>
        )}
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 border-t border-gray-100 pt-3">
      <input className={INPUT} required maxLength={120} placeholder="Parent or guardian name" aria-label="Parent or guardian name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input className={INPUT} required type="email" maxLength={200} placeholder="Parent email" aria-label="Parent email" autoCapitalize="none" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <input className={INPUT} type="tel" maxLength={40} placeholder="Parent phone (optional)" aria-label="Parent phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-gray-950 text-sm font-semibold text-white disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save parent contact
        </button>
        <button type="button" disabled={saving} onClick={() => setForm(null)} className="h-11 rounded-md border border-gray-300 px-4 text-sm font-semibold">Cancel</button>
      </div>
    </form>
  )
}
