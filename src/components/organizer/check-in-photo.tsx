'use client'

import { useRef, useState } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { ChangedElsewhere } from '@/components/organizer/types'
import { shrinkPhoto } from '@/lib/shrink-photo'

interface CheckInPhotoProps {
  name: string
  // Where the photo is served (null: none taken yet)
  src: string | null
  // Which photo that is (null: none)
  version: string | null
  // Takes (or with null removes) the photo; seen: the version on the screen when the organizer decided
  onChange: (photo: Blob | null, seen: string | null) => Promise<void>
}

// The player's photo: a tap opens the phone's camera, a second photo replaces the first
export const CheckInPhoto = ({ name, src, version, onChange }: CheckInPhotoProps) => {
  const input = useRef<HTMLInputElement>(null)
  // The photo on the screen when the camera was opened; the list may refresh behind the camera
  const seen = useRef(version)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A photo that did not get through is kept, so nobody has to pose twice. before: the photo it is to replace; after
  // another phone was faster that is the one now on the screen, so sending again replaces it on purpose.
  const [unsent, setUnsent] = useState<{ photo: Blob; before: string | null } | null>(null)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (err) {
      if (err instanceof ChangedElsewhere) setUnsent((mine) => mine && { ...mine, before: err.current.photo ?? null })
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const send = async (photo: Blob, before: string | null) => {
    setUnsent({ photo, before })
    await onChange(photo, before)
    setUnsent(null)
  }

  const pick = (file: File | undefined) => {
    if (file) run(async () => send(await shrinkPhoto(file), seen.current))
  }

  return (
    <div data-unsaved={unsent !== null || undefined} className="w-24 shrink-0 text-center">
      <button
        type="button"
        onClick={() => {
          seen.current = version
          input.current?.click()
        }}
        disabled={busy}
        aria-label={src ? `Retake photo of ${name}` : `Take photo of ${name}`}
        className={`relative flex size-24 items-center justify-center overflow-hidden rounded-md ${src ? 'bg-gray-100' : 'border border-dashed border-gray-400 bg-gray-50 text-gray-600'}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- behind the private link, not for the image optimizer */}
        {src && <img src={src} alt={`Photo of ${name}`} loading="lazy" className="h-full w-full object-cover" />}
        {!src && !busy && <span className="flex flex-col items-center gap-1 text-xs font-semibold"><Camera className="h-6 w-6" />Photo</span>}
        {busy && <span className="absolute inset-0 flex items-center justify-center bg-white/70"><Loader2 className="h-6 w-6 animate-spin text-gray-700" /></span>}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {unsent && !busy && (
        <div>
          <button type="button" onClick={() => run(() => send(unsent.photo, unsent.before))} className="mt-1 min-h-11 w-full rounded-md bg-gray-950 px-1 text-xs font-semibold text-white">
            {src ? 'Use my photo instead' : 'Send photo again'}
          </button>
          <button
            type="button"
            onClick={() => {
              setUnsent(null)
              setError(null)
            }}
            className="mt-1 min-h-8 px-2 text-xs text-gray-500 underline"
          >
            Discard mine
          </button>
        </div>
      )}
      {src && !busy && !unsent && (
        <button
          type="button"
          onClick={() => confirm(`Remove the photo of ${name}?`) && run(() => onChange(null, version))}
          className="mt-1 min-h-8 px-2 text-xs text-gray-500 underline"
        >
          Remove
        </button>
      )}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  )
}
