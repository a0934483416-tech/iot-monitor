import { useEffect, useState, useRef } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Volume2, VolumeX, X } from 'lucide-react'
import { projectId } from '../../../utils/supabase/info'

interface AbnormalDevice {
  alertId: string
  deviceSn: string
  deviceName: string
  isAbnormal: boolean
  abnormalStartTime: string
}

export function AlertSoundManager() {
  const [abnormalDevices, setAbnormalDevices] = useState<AbnormalDevice[]>([])
  const [isDismissed, setIsDismissed] = useState(false)
  const [isMuted, setIsMuted] = useState(() => {
    // Load muted state from localStorage
    const saved = localStorage.getItem('alertSoundMuted')
    return saved === 'true'
  })
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  const ALERT_STATES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/alert-states`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchAlertStates = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(ALERT_STATES_URL, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) {
        // Silently fail - don't throw error for alert states
        console.warn('Failed to fetch alert states:', response.status)
        return
      }

      const data = await response.json()
      
      // Ensure data is an array
      if (Array.isArray(data)) {
        setAbnormalDevices(data)
      } else {
        console.warn('Alert states data is not an array:', data)
        setAbnormalDevices([])
      }
    } catch (error: any) {
      // Silently fail on abort errors, only log real errors
      if (error.name !== 'AbortError') {
        console.warn('Error fetching alert states:', error)
      }
      setAbnormalDevices([])
    }
  }

  useEffect(() => {
    // Create audio element for alarm sound
    // Using a simple beep sound from data URI
    const beepSound = 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSmFze/Ohj8IHGm98OylUhQMUrDm7a1dGAg+k9nxy3ktBCN1xu7akUEKFWC16OuqWhUJRp/g8r1sIwUnhM3uz4ZACBxqvfDtqFIVDFGv5uytXBgIPJLX8ct6LQQkdcbu25JCChVhtuvurFsVCUaf4PK+biQFJ4TN7s+HQQgcar3w7alTFQ1SsOburV0ZCT2T2fHMei4FI3TG7duSQwoVYbXr76tZFQlGnt/xvW4kBSiEzO7Ohz8IHGm88O2oUxUOUbDm7axbGAk9ktnxy3otBSN0xe3bkkIKFWG16++sWhUKRqDh8b5uJAUohMzuzoc/CBxqvPDtqVQUDlKw5u2tWxkJPZPZ8ct6LQQjdMXt25JBChVgtejvrFsVCkef4fG+byUFKITM7s6HQAgcar3w7qhSFQ5RseburVsZCT6T2vLMei4FJHTF7duSQwoVYbXo76xbFQpHn+Hxvm8lBSiFze7Oh0AHHGq+8O6pUxUOUrHm76xbGAk9k9nyzHktBSR1xe7bk0IKFWK06O+sWxQKR5/h8b5vJAQohc3uzoc/CB1qvvDuqVQVDlGx5u+rWxkJPpPa8sx5LwUkdcXu25NBChZitenvrFsVCkef4fK+byUFKIXN7s6IPwgcar7w76lUFQ5RseburVsZCT6T2vLNei0FJHbF7tyTQQoWYrXp76tcFQtHoOHyvnAlBSmFze/Oh0AIHWq+8O+pVRUOUrHm7q1cGAk+lNryzXouBSR2xe7djEELFmK26e+rXRQMSKDh8sBvJgUphc7vz4hBCB5qv/HvqVYWD1Ky5u+uXRgJPpTa8s16LgYkdsbv3Y1DChditunwrF4UDEig4fLAbykFKYXO79CIQggebL/x76lWFg9SseburV0YCj6U2vLOei4GI3bG792RRAoWYrbp8KxeFA1IoOLywXApBSmGzu/RiUMJHmy/8e+pVhYPU7Lm761dGQo+lNvzznovBiR2xu/dkUQLF2K26vCtYBUM'
    
    audioRef.current = new Audio(beepSound)
    audioRef.current.loop = true

    // Fetch alert states every 5 seconds
    fetchAlertStates()
    intervalRef.current = setInterval(fetchAlertStates, 5000)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    // Play or stop sound based on abnormal devices and mute state
    if (audioRef.current) {
      if (abnormalDevices.length > 0 && !isMuted) {
        audioRef.current.play().catch(err => {
          console.error('Error playing alert sound:', err)
        })
      } else {
        audioRef.current.pause()
        audioRef.current.currentTime = 0
      }
    }
  }, [abnormalDevices.length, isMuted])

  const toggleMute = () => {
    const newMutedState = !isMuted
    setIsMuted(newMutedState)
    localStorage.setItem('alertSoundMuted', String(newMutedState))
  }

  const dismissAlert = () => {
    setIsDismissed(true)
  }

  // Don't render anything if no abnormal devices or alert is dismissed
  if (abnormalDevices.length === 0 || isDismissed) {
    return null
  }

  return (
    <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-4 duration-300">
      <div className="bg-gradient-to-br from-red-500 via-red-600 to-red-700 text-white rounded-2xl shadow-2xl shadow-red-500/50 p-4 min-w-[300px] border-2 border-red-400/50">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-white rounded-full animate-pulse"></div>
            <h3 className="font-bold text-lg">設備異常警告</h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleMute}
              className="p-2 hover:bg-white/20 rounded-lg transition-colors"
              title={isMuted ? '取消靜音' : '靜音'}
            >
              {isMuted ? (
                <VolumeX className="w-5 h-5" />
              ) : (
                <Volume2 className="w-5 h-5 animate-pulse" />
              )}
            </button>
            <button
              onClick={dismissAlert}
              className="p-2 hover:bg-white/20 rounded-lg transition-colors"
              title="關閉警告"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        
        <div className="space-y-2 max-h-[200px] overflow-y-auto custom-scrollbar">
          {abnormalDevices.map((device) => (
            <div
              key={device.alertId}
              className="bg-white/10 backdrop-blur-sm rounded-lg p-3 border border-white/20"
            >
              <p className="font-semibold text-sm">{device.deviceName}</p>
              <p className="text-xs opacity-90">SN: {device.deviceSn}</p>
              <p className="text-xs opacity-75 mt-1">
                異常時間：{new Date(device.abnormalStartTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
              </p>
            </div>
          ))}
        </div>

        <p className="text-xs opacity-75 mt-3 text-center">
          {isMuted ? '聲音已靜音' : '異常持續中，請盡快處理'}
        </p>
      </div>
    </div>
  )
}