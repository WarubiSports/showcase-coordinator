'use client'

import { useEffect } from 'react'

// Whatever holds something typed, on its way or not accepted carries data-unsaved
const hasUnsaved = () => !!document.querySelector('[data-unsaved]')

// Asks before something unsaved would be lost; true: go on
export const mayLeave = () => !hasUnsaved() || window.confirm('Hier ist noch etwas nicht gespeichert. Trotzdem weiter?')

// While the page is open: closing or reloading it (where the browser supports it) and the app's own links ask first.
// Picking another event asks in the event context. The browser's back button cannot be held.
export const useUnsavedGuard = () => {
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsaved()) e.preventDefault()
    }
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a') : null
      if (!link || link.origin !== location.origin || link.href === location.href || link.target === '_blank' || link.hasAttribute('download')) return
      if (mayLeave()) return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [])
}
