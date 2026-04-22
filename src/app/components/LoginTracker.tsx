import { useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'

export function LoginTracker() {
  const sessionIdRef = useRef<string | null>(null)
  const heartbeatIntervalRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    const recordLogin = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return

        // Check if we already have a session ID for this browser session
        const existingSessionId = sessionStorage.getItem('login_session_id')
        if (existingSessionId) {
          console.log('[LoginTracker] Session already exists:', existingSessionId)
          sessionIdRef.current = existingSessionId
          // Still start heartbeat for existing session
          startHeartbeat()
          return
        }

        // Record login
        const response = await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/login-record`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${session.access_token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              userAgent: navigator.userAgent,
              ipAddress: 'Client IP' // Will be detected by server if needed
            })
          }
        )

        if (response.ok) {
          const data = await response.json()
          sessionIdRef.current = data.sessionId
          // Store session ID in sessionStorage (persists across page refreshes)
          sessionStorage.setItem('login_session_id', data.sessionId)
          console.log('[LoginTracker] Login recorded:', data.sessionId)

          // Start heartbeat
          startHeartbeat()
        }
      } catch (error) {
        console.error('[LoginTracker] Failed to record login:', error)
      }
    }

    const startHeartbeat = () => {
      // Clear any existing heartbeat
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current)
      }

      // Start heartbeat to update activity every 2 minutes
      heartbeatIntervalRef.current = setInterval(async () => {
        if (sessionIdRef.current) {
          try {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session?.access_token) return

            await fetch(
              `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/update-activity`,
              {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${session.access_token}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  sessionId: sessionIdRef.current
                })
              }
            )
          } catch (error) {
            console.error('[LoginTracker] Failed to update activity:', error)
          }
        }
      }, 2 * 60 * 1000) // Every 2 minutes
    }

    const recordLogout = async () => {
      const sessionId = sessionIdRef.current || sessionStorage.getItem('login_session_id')
      if (!sessionId) return

      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return

        await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/logout-record`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${session.access_token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              sessionId: sessionId
            })
          }
        )
        console.log('[LoginTracker] Logout recorded')
        // Clear session storage
        sessionStorage.removeItem('login_session_id')
      } catch (error) {
        console.error('[LoginTracker] Failed to record logout:', error)
      }
    }

    // Record login on mount
    recordLogin()

    // Record logout on beforeunload
    const handleBeforeUnload = () => {
      recordLogout()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)

    // Cleanup
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current)
      }
      // Don't record logout on cleanup (React StrictMode or component unmount)
      // Only record logout on actual page unload via beforeunload
    }
  }, [])

  return null // This component doesn't render anything
}