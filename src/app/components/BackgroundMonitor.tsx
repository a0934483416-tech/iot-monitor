import { useEffect } from 'react'

/**
 * BackgroundMonitor (frontend)
 *
 * Frontend status/notification logic is intentionally disabled.
 * Backend Supabase edge function is the single source of truth for:
 * - online/offline transitions
 * - notification triggering
 */
export function BackgroundMonitor() {
  useEffect(() => {
    console.log('[BackgroundMonitor] Frontend notification module disabled. Backend is authoritative.')
  }, [])

  return null
}
