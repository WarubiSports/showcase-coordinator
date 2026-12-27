'use client'

import { useRef, useState } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { shrinkPhoto } from '@/lib/shrink-photo'

interface CheckInPhotoProps {
  name: string
  // Where the photo is served (null: none taken yet)
  src: string | null
  // Saves the photo, or removes it with null
  onSave: (photo: Blob | null) => Promise<void>
}

// The player's photo: a tap opens the phone's camera, a second photo replaces the first
export const CheckInPhoto = ({ name, src, onSave }: CheckInPhotoProps) => {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A photo that did not get through is kept, so nobody has to pose twice
  const [unsent, setUnsent] = useState<Blob | null>(null)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
      setUnsent(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const take = (file: File) =>
    run(async () => {
      const photo = await shrinkPhoto(file)
      setUnsent(photo)
      await onSave(photo)
    })

  return (
    <div className="w-24 shrink-0 text-center">
      <button
        type="button"
        onClick={() => input.current?.click()}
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
          const file = e.target.files?.[0]
          if (file) take(file)
          e.target.value = ''
        }}
      />
      {unsent && !busy && (
        <button type="button" onClick={() => run(() => onSave(unsent))} className="mt-1 min-h-11 w-full rounded-md bg-gray-950 px-1 text-xs font-semibold text-white">
          Send photo again
        </button>
      )}
      {src && !busy && !unsent && (
        <button
          type="button"
          onClick={() => confirm(`Remove the photo of ${name}?`) && run(() => onSave(null))}
          className="mt-1 min-h-8 px-2 text-xs text-gray-500 underline"
        >
          Remove
        </button>
      )}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  )
}
