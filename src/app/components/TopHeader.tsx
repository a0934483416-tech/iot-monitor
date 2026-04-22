import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'

interface DeviceStats {
  total: number
  online: number
  offline: number
}

const getParentDeviceSn = (device: any): string =>
  String(device?.parentDeviceSn || device?.sn || '').trim()

export function TopHeader() {
  const [time, setTime] = useState(new Date())
  const [deviceStats, setDeviceStats] = useState<DeviceStats>({ total: 0, online: 0, offline: 0 })
  // const [soundEnabled, setSoundEnabled] = useState(false) // 已移除 - 音量按鈕不需要

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // 獲取設備統計數據
  useEffect(() => {
    const fetchDeviceStats = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return

        const { data: { session } } = await supabase.auth.getSession()
        const accessToken = session?.access_token

        if (!accessToken) return

        // Backend is authoritative for online/offline status.
        const devicesRes = await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`, {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        })

        if (!devicesRes.ok) {
          console.error('[TopHeader] Failed to fetch data')
          return
        }

        const devices = await devicesRes.json()
        const currentUsername = user.user_metadata?.username || user.email?.split('@')[0] || ''
        const accountDevices = Array.isArray(devices)
          ? devices.filter((device: any) => device?.username === currentUsername)
          : []
        
        const groupedByParent = accountDevices.reduce((acc, device: any) => {
          const key = getParentDeviceSn(device)
          if (!key) return acc
          if (!acc.has(key)) acc.set(key, [])
          acc.get(key)?.push(device)
          return acc
        }, new Map<string, any[]>())

        const total = groupedByParent.size
        // "等待中" (no data yet) should not be counted as online.
        const online = Array.from(groupedByParent.values()).filter((cards) =>
          cards.some((device: any) => device.isOnline === true && device.lastValue !== undefined && device.lastValue !== null)
        ).length
        const offline = total - online

        console.log('[TopHeader] 目前帳號卡片數量:', accountDevices.length, '主設備數量:', total, 'username:', currentUsername)
        console.log(`[TopHeader] 統計結果(主設備): 總數=${total}, 在線=${online}, 離線=${offline}`)
        setDeviceStats({ total, online, offline })
      } catch (error: any) {
        // Silently handle fetch errors (including network errors)
        if (error.name !== 'AbortError' && error.name !== 'TypeError') {
          console.warn('[TopHeader] Device stats fetch error:', error.message)
        }
      }
    }

    // 初次獲取
    fetchDeviceStats()

    // 每 10 秒更新一次統計數據
    const statsInterval = setInterval(fetchDeviceStats, 10000)

    return () => clearInterval(statsInterval)
  }, [])

  const formatDate = (date: Date) => {
    // 2026年2月8日 週日
    return date.toLocaleDateString('zh-TW', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'short'
    })
  }

  const formatTime = (date: Date) => {
    // 下午09:54:26
    return date.toLocaleTimeString('zh-TW', {
      hour12: true,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  return (
    <header className="h-20 bg-white border-b border-gray-100 px-6 flex items-center justify-between shrink-0 shadow-sm z-10">
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 bg-emerald-500 rounded-lg flex items-center justify-center text-white font-bold text-xl shadow-md shadow-emerald-200">
          P
        </div>
        <div>
          <h2 className="text-lg font-bold text-gray-800 tracking-wide">PUYOUNG 物聯網平台</h2>
          <p className="text-xs text-gray-500">PUYOUNG 物聯網管理平台</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* Stats Pill */}
        <div className="hidden lg:flex items-center gap-4 bg-gray-50 border border-gray-100 rounded-lg px-4 py-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-gray-500">總設備數:</span>
            <span className="font-bold text-gray-700">{deviceStats.total}</span>
          </div>
          <div className="w-px h-4 bg-gray-200"></div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 rounded-full border border-green-500 flex items-center justify-center">
              <span className="w-2 h-2 rounded-full bg-green-500"></span>
            </span>
            <span className="text-gray-500">在線:</span>
            <span className="font-bold text-green-600">{deviceStats.online}</span>
          </div>
          <div className="w-px h-4 bg-gray-200"></div>
          <div className="flex items-center gap-2">
             <span className="w-4 h-4 rounded-full border border-red-500 flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-sm bg-red-500"></span>
            </span>
            <span className="text-gray-500">離線:</span>
            <span className="font-bold text-red-600">{deviceStats.offline}</span>
          </div>
        </div>

        {/* Time Pill */}
        <div className="hidden xl:flex flex-col items-end justify-center bg-gray-50 border border-gray-100 rounded-lg px-4 py-1.5 min-w-[160px]">
          <div className="text-sm font-semibold text-gray-700 leading-tight">
            {formatTime(time)}
          </div>
          <div className="text-xs text-gray-400 leading-tight">
            {formatDate(time)}
          </div>
        </div>

        {/* Sound Toggle */}
        {/* <button 
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="p-2.5 bg-gray-50 hover:bg-gray-100 border border-gray-100 rounded-lg text-gray-500 transition-colors"
          title={soundEnabled ? "聲音開啟" : "聲音關閉"}
        >
          {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button> */}
      </div>
    </header>
  )
}
