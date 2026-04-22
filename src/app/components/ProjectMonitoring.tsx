import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'
import { DndProvider, useDrag, useDrop } from 'react-dnd'
import { HTML5Backend } from 'react-dnd-html5-backend'
import type { Identifier, XYCoord } from 'dnd-core'
import {
  ResponsiveContainer,
  LineChart as RechartsLineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts'
import {
  Monitor,
  Activity,
  Wifi,
  WifiOff,
  Clock,
  Thermometer,
  Info,
  FolderPlus,
  Edit3,
  Trash2,
  Plus,
  X,
  Check,
  Pencil,
  GripVertical,
  LineChart as LineChartIcon,
  Loader2
} from 'lucide-react'
import { toast } from 'sonner'

// FORCE UPDATE: 2026-03-11 10:06 - Added Group Management with Tabs
// FORCE UPDATE: 2026-03-15 - Added Card Drag and Drop Feature

interface DeviceCard {
  sn: string
  name: string
  uploadCycle: number
  unit: string
  username: string
  isOnline?: boolean
  group?: string
  lastValue?: number
  lastTimestamp?: string
}

interface MqttData {
  sn: string
  value: number
  timestamp: string
}

interface DeviceGroup {
  id: string
  name: string
  username: string
  deviceCount?: number
}

interface AlertRule {
  id: string
  deviceId: string
  deviceName: string
  deviceSn: string
  upperLimit: number | null
  lowerLimit: number | null
  enabled: boolean
}

interface RecentHistoryRecord {
  value: number | string | null
  timestamp: string
  source?: string
}

// 🎯 拖移項目類型定義
interface DragItem {
  index: number
  sn: string
  type: string
}

const DRAG_TYPE = 'DEVICE_CARD'

// 🎯 可拖動的設備卡片組件
interface DraggableCardProps {
  device: DeviceCard
  index: number
  isOnline: boolean
  hasData: boolean
  value: string
  timestamp: string
  isOutOfLimit: boolean
  editingDeviceSn: string | null
  editingDeviceName: string
  setEditingDeviceName: (name: string) => void
  startEditingDeviceName: (device: DeviceCard) => void
  saveDeviceName: (sn: string) => void
  cancelEditingDeviceName: () => void
  moveCard: (dragIndex: number, hoverIndex: number) => void
  openRecentHistory: (device: DeviceCard) => void
  historyLoading: boolean
}

function DraggableCard({
  device,
  index,
  isOnline,
  hasData,
  value,
  timestamp,
  isOutOfLimit,
  editingDeviceSn,
  editingDeviceName,
  setEditingDeviceName,
  startEditingDeviceName,
  saveDeviceName,
  cancelEditingDeviceName,
  moveCard,
  openRecentHistory,
  historyLoading
}: DraggableCardProps) {
  const ref = useRef<HTMLDivElement>(null)

  const [{ handlerId }, drop] = useDrop<DragItem, void, { handlerId: Identifier | null }>({
    accept: DRAG_TYPE,
    collect(monitor) {
      return {
        handlerId: monitor.getHandlerId(),
      }
    },
    hover(item: DragItem, monitor) {
      if (!ref.current) {
        return
      }
      const dragIndex = item.index
      const hoverIndex = index

      if (dragIndex === hoverIndex) {
        return
      }

      const hoverBoundingRect = ref.current?.getBoundingClientRect()
      const hoverMiddleY = (hoverBoundingRect.bottom - hoverBoundingRect.top) / 2
      const clientOffset = monitor.getClientOffset()
      const hoverClientY = (clientOffset as XYCoord).y - hoverBoundingRect.top

      if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) {
        return
      }

      if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) {
        return
      }

      moveCard(dragIndex, hoverIndex)
      item.index = hoverIndex
    },
  })

  const [{ isDragging }, drag, preview] = useDrag({
    type: DRAG_TYPE,
    item: () => {
      return { sn: device.sn, index }
    },
    collect: (monitor: any) => ({
      isDragging: monitor.isDragging(),
    }),
  })

  preview(drop(ref))

  return (
    <motion.div
      ref={ref}
      data-handler-id={handlerId}
      layout
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ 
        opacity: isDragging ? 0.5 : 1, 
        scale: isDragging ? 1.05 : 1, 
        y: 0 
      }}
      exit={{ opacity: 0, scale: 0.9, y: 20 }}
      transition={{
        duration: 0.3,
        delay: index * 0.05,
        type: 'spring',
        stiffness: 100
      }}
      whileHover={!isDragging ? {
        scale: 1.02,
        y: -8,
        transition: { duration: 0.2 }
      } : {}}
      key={device.sn}
      className={`rounded-2xl p-6 shadow-sm border relative group transition-all duration-300 ${
        !isOnline
          ? 'bg-gradient-to-br from-red-50 via-white to-red-50 border-red-300 shadow-red-200/50 hover:shadow-red-300/60 hover:shadow-xl'
          : isOutOfLimit
            ? 'bg-gradient-to-br from-orange-50 via-yellow-50/30 to-orange-50 border-orange-300 shadow-orange-200/50 hover:shadow-orange-300/60 hover:shadow-xl'
            : 'bg-white border-slate-100 shadow-slate-200/50 hover:shadow-slate-300/70 hover:shadow-xl'
      }`}
    >
      {/* 🎯 拖動手柄 */}
      <div 
        ref={drag}
        className="absolute top-3 left-3 opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing z-10"
        title="拖動排序"
      >
        <GripVertical className="w-5 h-5 text-slate-300 hover:text-teal-500" />
      </div>

      {/* Status Badge */}
      <motion.div
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: index * 0.05 + 0.2 }}
        className="absolute top-5 right-5"
      >
        <motion.span
          animate={isOnline && hasData ? {
            boxShadow: [
              '0 0 0 0 rgba(16, 185, 129, 0.4)',
              '0 0 0 8px rgba(16, 185, 129, 0)',
            ]
          } : {}}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            repeatType: 'loop'
          }}
          className={`flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border shadow-sm ${
            !hasData
              ? 'bg-slate-50 text-slate-400 border-slate-200'
              : isOnline
                ? 'bg-emerald-50 text-emerald-600 border-emerald-100 shadow-emerald-100/50'
                : 'bg-red-50 text-red-600 border-red-100 shadow-red-100/50'
          }`}
        >
          <motion.div
            animate={{ rotate: isOnline && hasData ? 360 : 0 }}
            transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
          >
            {!hasData ? (
              <WifiOff className="w-3 h-3" />
            ) : isOnline ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
          </motion.div>
          {!hasData ? '等待中' : isOnline ? 'ONLINE' : 'OFFLINE'}
        </motion.span>
      </motion.div>

      {/* Device Icon */}
      <div className="flex items-center gap-4 mb-6">
        <motion.div
          whileHover={{ rotate: [0, -10, 10, -10, 0] }}
          transition={{ duration: 0.5 }}
          className={`relative w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg transition-all duration-300 ${
            !hasData
              ? 'bg-gradient-to-br from-slate-400 via-slate-500 to-slate-600 shadow-slate-500/30 group-hover:shadow-slate-500/40'
              : isOnline
                ? 'bg-gradient-to-br from-teal-500 via-teal-600 to-emerald-600 shadow-teal-500/30 group-hover:shadow-xl group-hover:shadow-teal-500/40'
                : 'bg-gradient-to-br from-red-400 via-red-500 to-red-600 shadow-red-500/30 group-hover:shadow-red-500/40'
          }`}
        >
          <div className="absolute inset-0 bg-white/10 rounded-2xl"></div>
          <motion.div
            animate={isOnline && hasData ? {
              scale: [1, 1.1, 1],
            } : {}}
            transition={{
              duration: 2,
              repeat: Infinity,
              repeatType: 'loop'
            }}
          >
            <Thermometer className="w-7 h-7 text-white relative z-10" />
          </motion.div>
          <motion.div
            animate={isOnline && hasData ? {
              scale: [1, 1.2, 1],
              opacity: [1, 0.8, 1]
            } : {}}
            transition={{
              duration: 1.5,
              repeat: Infinity,
              repeatType: 'loop'
            }}
            className={`absolute -top-1 -right-1 w-3 h-3 rounded-full border-2 border-white shadow-sm ${
              !hasData ? 'bg-slate-400' : isOnline ? 'bg-emerald-400' : 'bg-red-400'
            }`}
          />
        </motion.div>
        <div className="flex-1">
          {editingDeviceSn === device.sn ? (
            // 🎯 編輯模式
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <input
                type="text"
                value={editingDeviceName}
                onChange={(e) => setEditingDeviceName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    saveDeviceName(device.sn)
                  } else if (e.key === 'Escape') {
                    cancelEditingDeviceName()
                  }
                }}
                className="flex-1 font-bold text-slate-800 text-lg px-2 py-1 border-2 border-teal-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-300 bg-white"
                autoFocus
              />
              <button
                onClick={() => saveDeviceName(device.sn)}
                className="p-1.5 bg-teal-500 hover:bg-teal-600 text-white rounded-md transition-colors"
                title="確認 (Enter)"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                onClick={cancelEditingDeviceName}
                className="p-1.5 bg-slate-300 hover:bg-slate-400 text-slate-700 rounded-md transition-colors"
                title="取消 (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            // 🎯 顯示模式 - 雙擊可編輯
            <div className="group/name relative">
              <motion.h3
                whileHover={{ x: 5 }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  startEditingDeviceName(device)
                }}
                className="font-bold text-slate-800 text-lg leading-tight group-hover/name:text-teal-600 transition-colors cursor-text pr-7"
                title="雙擊可編輯名稱"
              >
                {device.name}
              </motion.h3>
              <Pencil 
                className="w-3.5 h-3.5 text-slate-300 group-hover/name:text-teal-500 absolute right-0 top-1 opacity-0 group-hover/name:opacity-100 transition-all" 
                aria-hidden="true"
              />
            </div>
          )}
          <div className="text-xs text-slate-400 mt-1 font-mono">SN: {device.sn}</div>
        </div>
      </div>

      {/* Value Display */}
      <motion.div
        className="flex items-baseline gap-1 mb-6 pl-1"
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: index * 0.05 + 0.3 }}
      >
        <motion.span
          key={value}
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className={`text-5xl font-bold tracking-tighter ${
            !hasData ? 'text-slate-300' : isOnline ? 'text-slate-800' : 'text-red-400'
          }`}
        >
          {value}
        </motion.span>
        <span className="text-xl text-slate-400 font-medium">{device.unit}</span>
      </motion.div>

      {/* Footer with Timestamp */}
      <div className="flex items-center justify-between pt-4 border-t border-slate-50">
        <div className="flex items-center gap-2 text-xs text-slate-400 font-medium font-mono">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
          >
            <Clock className="w-3.5 h-3.5" />
          </motion.div>
          {timestamp}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            openRecentHistory(device)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-100 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-700 transition-colors hover:bg-teal-100"
          title="查看近 7 天歷史數據"
        >
          {historyLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <LineChartIcon className="w-3.5 h-3.5" />
          )}
          近7天
        </button>
      </div>
    </motion.div>
  )
}

export function ProjectMonitoring() {
  const [deviceCards, setDeviceCards] = useState<DeviceCard[]>([])
  const [mqttData, setMqttData] = useState<MqttData[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const [activeGroup, setActiveGroup] = useState<string>('全部設備')
  const [groups, setGroups] = useState<DeviceGroup[]>([])
  const [showGroupModal, setShowGroupModal] = useState(false)
  const [editingGroup, setEditingGroup] = useState<DeviceGroup | null>(null)
  const [groupFormName, setGroupFormName] = useState('')
  const [selectedDeviceSns, setSelectedDeviceSns] = useState<string[]>([])
  const [alertRules, setAlertRules] = useState<AlertRule[]>([])
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [historyTargetDevice, setHistoryTargetDevice] = useState<DeviceCard | null>(null)
  const [recentHistoryRecords, setRecentHistoryRecords] = useState<RecentHistoryRecord[]>([])
  const [isHistoryLoading, setIsHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoadingDeviceSn, setHistoryLoadingDeviceSn] = useState<string | null>(null)
  
  // 🎯 雙擊編輯設備名稱
  const [editingDeviceSn, setEditingDeviceSn] = useState<string | null>(null)
  const [editingDeviceName, setEditingDeviceName] = useState('')

  const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914`

  const toMs = (ts?: string | null): number => {
    if (!ts) return Number.NaN
    const ms = new Date(ts).getTime()
    return Number.isNaN(ms) ? Number.NaN : ms
  }

  // 獲取授權標頭
  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) return null
    return { 'Authorization': `Bearer ${session.access_token}` }
  }

  // 批量更新設備排序
  const saveSortOrder = async (devices: DeviceCard[]) => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const sortData = devices.map((device, index) => ({
        sn: device.sn,
        sortOrder: index
      }))

      const response = await fetch(`${API_BASE}/devices/batch-update-sort-order`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ devices: sortData })
      })

      if (!response.ok) {
        console.error('Failed to save sort order:', response.status)
      } else {
        console.log('✅ Sort order saved successfully')
      }
    } catch (error) {
      console.error('Error saving sort order:', error)
    }
  }

  // 載入設備卡片
  const loadDeviceCards = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return
      const { data: { user } } = await supabase.auth.getUser()
      const currentUsername = user?.user_metadata?.isSubAccount
        ? (user?.user_metadata?.parentUsername || user?.user_metadata?.username || user?.email?.split('@')[0] || '')
        : (user?.user_metadata?.username || user?.email?.split('@')[0] || '')

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 8000) // 8 second timeout

      // 使用 /devices 端點獲取設備列表
      const response = await fetch(`${API_BASE}/devices?t=${Date.now()}`, {
        headers,
        signal: controller.signal,
        cache: 'no-store'
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        console.error('Failed to load devices:', response.status)
        return
      }

      const devices = await response.json()
      const accountDevices = Array.isArray(devices)
        ? devices.filter((device: any) => device?.username === currentUsername)
        : []
      
      // 🚀 優化：直接使用設備基本資訊，不逐個請求歷史數據
      // 最新數據將通過 loadMqttData() 統一獲取更新
      const devicesWithoutData = accountDevices.map((device: any) => ({
        sn: device.sn,
        name: device.name,
        uploadCycle: device.uploadCycle || 60,
        unit: device.unit || '',
        username: device.username || '',
        isOnline: device.isOnline === true,
        group: device.group || '',
        lastValue: device.lastValue ?? null,
        // Important: card time should represent data timestamp, not status-check timestamp.
        lastTimestamp: device.lastDataTime ?? null
      }))
      
      console.log('[ProjectMonitoring] Filtered devices for current account:', devicesWithoutData.length, 'username:', currentUsername)
      // Merge with existing cards to avoid timestamp flicker between different sources.
      setDeviceCards(prevCards => {
        const prevMap = new Map(prevCards.map(card => [card.sn, card]))
        return devicesWithoutData.map((nextCard) => {
          const prevCard = prevMap.get(nextCard.sn)
          if (!prevCard) return nextCard

          const nextTsMs = toMs(nextCard.lastTimestamp)
          const prevTsMs = toMs(prevCard.lastTimestamp)
          const usePrevTimestamp =
            Number.isNaN(nextTsMs) ||
            (!Number.isNaN(prevTsMs) && prevTsMs > nextTsMs)

          return {
            ...nextCard,
            lastValue: nextCard.lastValue ?? prevCard.lastValue,
            lastTimestamp: usePrevTimestamp ? prevCard.lastTimestamp : nextCard.lastTimestamp
          }
        })
      })
    } catch (error: any) {
      // Only log non-abort errors
      if (error.name !== 'AbortError') {
        console.error('Error loading device cards:', error)
      }
    }
  }

  // 載入 MQTT 數據
  const loadMqttData = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 8000) // 8 second timeout

      const response = await fetch(`${API_BASE}/mqtt/data?t=${Date.now()}`, {
        headers,
        signal: controller.signal,
        cache: 'no-store'
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        console.error('Failed to load MQTT data:', response.status)
        return
      }

      const result = await response.json()
      const newMqttData = result.data || []
      setMqttData(newMqttData)
      setLastUpdated(new Date())
      
      // 🔥 關鍵修復：同步更新 deviceCards 中的最新數據
      if (newMqttData.length > 0) {
        setDeviceCards(prevCards => 
          prevCards.map(card => {
            const mqttDevice = newMqttData.find((d: any) => d.sn === card.sn)
            if (mqttDevice) {
              return {
                ...card,
                lastValue: mqttDevice.value,
                lastTimestamp: mqttDevice.timestamp
              }
            }
            return card
          })
        )
      }
    } catch (error: any) {
      // Silently handle fetch errors (including AbortError and network errors)
      if (error.name !== 'AbortError' && error.name !== 'TypeError') {
        console.warn('[項目監控] MQTT data fetch error:', error.message)
      }
    } finally {
      setIsLoading(false)
    }
  }

  // 在線狀態由後端判斷，前端僅顯示
  const isDeviceOnline = (device: DeviceCard): boolean => {
    return device.isOnline === true
  }

  // 獲取設備的最新數據
  const getDeviceValue = (device: DeviceCard): string => {
    // 優先使用設備自己的最新值
    if (device.lastValue !== null && device.lastValue !== undefined) {
      return device.lastValue.toString()
    }

    // 備用方案：檢查 MQTT 數據
    const deviceData = mqttData.find(d => d.sn === device.sn)
    if (!deviceData || deviceData.value === null || deviceData.value === undefined) return '--'
    return deviceData.value.toString()
  }

  // 獲取設備的最新時間戳
  const getDeviceTimestamp = (device: DeviceCard): string => {
    // 優先使用設備自己的最後時間戳
    if (device.lastTimestamp) {
      return formatTimestamp(device.lastTimestamp)
    }

    // 備用方案：檢查 MQTT 數據
    const deviceData = mqttData.find(d => d.sn === device.sn)
    if (!deviceData || !deviceData.timestamp) return '尚無數據'
    return formatTimestamp(deviceData.timestamp)
  }

  // 格式化時間戳（UTC → 台灣時間顯示）
  const formatTimestamp = (timestamp: string): string => {
    if (!timestamp) return '尚無數據'

    // Parse UTC timestamp and convert to Taiwan time for display
    const date = new Date(timestamp)
    if (Number.isNaN(date.getTime())) return timestamp
    
    return date.toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).replace(/\//g, '/').replace(',', ' ')
  }

  const formatChartAxisTime = (timestamp: string): string => {
    if (!timestamp) return ''
    const date = new Date(timestamp)
    if (Number.isNaN(date.getTime())) return timestamp
    return date.toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).replace(',', ' ')
  }

  // 格式化時間
  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('zh-TW', { hour12: false })
  }

  const recentHistoryChartData = useMemo(() => {
    return recentHistoryRecords
      .map((record) => {
        const numericValue = typeof record.value === 'number'
          ? record.value
          : parseFloat(String(record.value))
        return {
          timestamp: record.timestamp,
          value: numericValue
        }
      })
      .filter((record) => record.timestamp && Number.isFinite(record.value))
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
  }, [recentHistoryRecords])

  const formatTaipeiDateForApi = (date: Date): string => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(date)
    const year = parts.find(part => part.type === 'year')?.value || ''
    const month = parts.find(part => part.type === 'month')?.value || ''
    const day = parts.find(part => part.type === 'day')?.value || ''
    return `${year}-${month}-${day}`
  }

  const getRecentTaipeiDates = (days: number): string[] => {
    return Array.from({ length: days }, (_, index) => {
      const offsetDate = new Date(Date.now() - index * 24 * 60 * 60 * 1000)
      return formatTaipeiDateForApi(offsetDate)
    })
  }

  const closeRecentHistoryModal = () => {
    setShowHistoryModal(false)
    setHistoryTargetDevice(null)
    setRecentHistoryRecords([])
    setHistoryError(null)
  }

  const openRecentHistory = async (device: DeviceCard) => {
    setHistoryTargetDevice(device)
    setShowHistoryModal(true)
    setRecentHistoryRecords([])
    setHistoryError(null)
    setIsHistoryLoading(true)
    setHistoryLoadingDeviceSn(device.sn)

    try {
      const headers = await getAuthHeader()
      if (!headers) {
        throw new Error('請先登入')
      }

      const last7Days = getRecentTaipeiDates(7)
      const allResults = await Promise.all(
        last7Days.map(async (date) => {
          try {
            const response = await fetch(`${API_BASE}/history/${device.sn}/${date}`, {
              method: 'GET',
              headers
            })

            if (!response.ok) {
              if (response.status !== 404) {
                console.warn(`[ProjectMonitoring] Failed to fetch history ${device.sn} ${date}: ${response.status}`)
              }
              return []
            }

            const data = await response.json()
            return Array.isArray(data) ? data : []
          } catch (error) {
            console.warn(`[ProjectMonitoring] Error fetching history ${device.sn} ${date}:`, error)
            return []
          }
        })
      )

      const mergedHistory: RecentHistoryRecord[] = allResults
        .flatMap((records) => records)
        .map((record: any) => ({
          timestamp: typeof record?.timestamp === 'string' ? record.timestamp : '',
          value: record?.value ?? null,
          source: typeof record?.source === 'string' ? record.source : undefined
        }))
        .filter((record) => record.timestamp)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

      setRecentHistoryRecords(mergedHistory)
    } catch (error: any) {
      const message = error?.message || '載入歷史數據失敗'
      setHistoryError(message)
      toast.error(`讀取近7天歷史失敗：${message}`)
    } finally {
      setIsHistoryLoading(false)
      setHistoryLoadingDeviceSn(null)
    }
  }

  // 載入分組列表
  const loadGroups = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_BASE}/groups`, {
        headers
      })

      if (!response.ok) {
        console.error('Failed to load groups:', response.status)
        // 不阻止頁面渲染，使用空陣列
        setGroups([])
        return
      }

      const result = await response.json()
      setGroups(result.groups || [])
    } catch (error) {
      console.error('Error loading groups:', error)
      // 不阻止頁面渲染，使用空陣列
      setGroups([])
    }
  }

  // 載入告警規則
  const loadAlertRules = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) {
        console.error('[ProjectMonitoring] No auth headers available')
        return
      }

      console.log('[ProjectMonitoring] Fetching alert rules from:', `${API_BASE}/alert-rules`)
      const response = await fetch(`${API_BASE}/alert-rules`, {
        headers
      })

      console.log('[ProjectMonitoring] Alert rules response status:', response.status)

      if (!response.ok) {
        const errorText = await response.text()
        console.error('[ProjectMonitoring] Failed to load alert rules:', response.status, errorText)
        setAlertRules([])
        return
      }

      const result = await response.json()
      console.log('[ProjectMonitoring] Alert rules response:', result)
      
      // Backend returns the alerts array directly, not wrapped in an object
      const alerts = Array.isArray(result) ? result : (result.alerts || [])
      console.log('[ProjectMonitoring] Loaded alert rules:', alerts)
      setAlertRules(alerts)
    } catch (error) {
      console.error('[ProjectMonitoring] Error loading alert rules:', error)
      setAlertRules([])
    }
  }

  // 檢查設備數值是否超限
  const isValueOutOfLimit = (device: DeviceCard, value: number): boolean => {
    // 如果數值無效，不判定為超限
    if (isNaN(value) || value === null || value === undefined) {
      return false
    }

    const alertRule = alertRules.find(rule => rule.deviceSn === device.sn && rule.enabled)
    if (!alertRule) return false

    const hasUpperLimit = alertRule.upperLimit !== null && alertRule.upperLimit !== undefined
    const hasLowerLimit = alertRule.lowerLimit !== null && alertRule.lowerLimit !== undefined

    if (hasUpperLimit && value > alertRule.upperLimit!) {
      console.log(`[Alert] Device ${device.sn} exceeded upper limit: ${value} > ${alertRule.upperLimit}`)
      return true
    }
    if (hasLowerLimit && value < alertRule.lowerLimit!) {
      console.log(`[Alert] Device ${device.sn} below lower limit: ${value} < ${alertRule.lowerLimit}`)
      return true
    }

    return false
  }

  // 新增分組
  const handleCreateGroup = async () => {
    if (!groupFormName.trim()) {
      toast.error('請輸入分組名稱')
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_BASE}/groups`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ 
          name: groupFormName,
          deviceSns: selectedDeviceSns
        })
      })

      if (!response.ok) {
        const result = await response.json()
        toast.error(result.error || '分組建立失敗')
        return
      }

      toast.success('分組建立成功')
      setShowGroupModal(false)
      setGroupFormName('')
      setSelectedDeviceSns([])
      loadGroups()
      loadDeviceCards() // Reload to update device group assignments
    } catch (error: any) {
      console.error('Error creating group:', error)
      toast.error('分組建立失敗：' + (error.message || '未知錯誤'))
    }
  }

  // 更新分組
  const handleUpdateGroup = async () => {
    if (!editingGroup || !groupFormName.trim()) {
      toast.error('請輸入分組名稱')
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_BASE}/groups/${editingGroup.id}`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ 
          name: groupFormName,
          deviceSns: selectedDeviceSns
        })
      })

      if (!response.ok) throw new Error('Failed to update group')

      toast.success('分組更新成功')
      setShowGroupModal(false)
      setEditingGroup(null)
      setGroupFormName('')
      setSelectedDeviceSns([])
      loadGroups()
      loadDeviceCards() // Reload to update device group assignments
    } catch (error) {
      toast.error('分組更新失敗')
    }
  }

  // 刪除分組
  const handleDeleteGroup = async (groupId: string) => {
    if (!confirm('確定要刪除此分組嗎？（設備不會被刪除）')) return

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_BASE}/groups/${groupId}`, {
        method: 'DELETE',
        headers
      })

      if (!response.ok) throw new Error('Failed to delete group')

      toast.success('分組刪除成功')
      loadGroups()
      loadDeviceCards() // Reload devices to update group info
      if (activeGroup === groupId) {
        setActiveGroup('全部設備')
      }
    } catch (error) {
      toast.error('分組刪除失敗')
    }
  }

  // 打開新增組 modal
  const openCreateGroupModal = () => {
    setEditingGroup(null)
    setGroupFormName('')
    setSelectedDeviceSns([])
    setShowGroupModal(true)
  }

  // 打開編輯分組 modal
  const openEditGroupModal = (group: DeviceGroup) => {
    setEditingGroup(group)
    setGroupFormName(group.name)
    // 載入該分組的設備
    const devicesInGroup = deviceCards
      .filter(device => device.group === group.name)
      .map(device => device.sn)
    setSelectedDeviceSns(devicesInGroup)
    setShowGroupModal(true)
  }

  // 切換設備選擇
  const toggleDeviceSelection = (sn: string) => {
    setSelectedDeviceSns(prev => {
      if (prev.includes(sn)) {
        return prev.filter(s => s !== sn)
      } else {
        return [...prev, sn]
      }
    })
  }

  // 🎯 開始編輯設備名稱（雙擊觸發）
  const startEditingDeviceName = (device: DeviceCard) => {
    setEditingDeviceSn(device.sn)
    setEditingDeviceName(device.name)
  }

  // 🎯 保存設備名稱
  const saveDeviceName = async (sn: string) => {
    if (!editingDeviceName.trim()) {
      toast.error('設備名稱不能為空')
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      console.log('[Device Name Update] Starting update for device:', sn)
      console.log('[Device Name Update] New name:', editingDeviceName)
      console.log('[Device Name Update] API URL:', `${API_BASE}/devices/${sn}`)

      const response = await fetch(`${API_BASE}/devices/${sn}`, {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ name: editingDeviceName.trim() })
      })

      console.log('[Device Name Update] Response status:', response.status)
      console.log('[Device Name Update] Response ok:', response.ok)

      if (!response.ok) {
        const result = await response.json()
        console.error('[Device Name Update] Error response:', result)
        toast.error(result.error || '名稱更新失敗')
        return
      }

      const result = await response.json()
      console.log('[Device Name Update] Success response:', result)

      // 更新本地狀態
      setDeviceCards(prev => 
        prev.map(card => 
          card.sn === sn ? { ...card, name: editingDeviceName.trim() } : card
        )
      )

      toast.success('設備名稱已更新')
      setEditingDeviceSn(null)
      setEditingDeviceName('')
    } catch (error: any) {
      console.error('[Device Name Update] Error updating device name:', error)
      console.error('[Device Name Update] Error stack:', error.stack)
      toast.error('名稱更新失敗：' + (error.message || '未知錯誤'))
    }
  }

  // 🎯 取消編輯
  const cancelEditingDeviceName = () => {
    setEditingDeviceSn(null)
    setEditingDeviceName('')
  }

  // 篩選設備（根據選中的分組）
  const filteredDevices = activeGroup === '全部設備'
    ? deviceCards
    : deviceCards.filter(device => device.group === activeGroup)

  // 計算每個分組的設備數量
  const groupsWithCount = groups.map(group => ({
    ...group,
    deviceCount: deviceCards.filter(device => device.group === group.name).length
  }))

  useEffect(() => {
    // 初始載入
    loadDeviceCards()
    loadMqttData()
    loadGroups()
    loadAlertRules()

    // 每 3 秒刷新一次數據值
    const dataInterval = setInterval(() => {
      loadMqttData()
    }, 3000)

    // 每 3 秒同步一次後端設備狀態（isOnline）
    // 確保卡片能依後端判斷即時變更顏色與 ONLINE/OFFLINE 標籤
    const statusInterval = setInterval(() => {
      loadDeviceCards()
    }, 3000)

    // ⚠️ 離線檢查已禁用 - 完全由後端定時檢查負責
    // 避免前端和後端同時檢查導致重複通報

    return () => {
      clearInterval(dataInterval)
      clearInterval(statusInterval)
    }
  }, [])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-slate-400">載入中...</div>
      </div>
    )
  }

  return (
    <DndProvider backend={HTML5Backend}>
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {/* Page Header with New Group Button */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
              <Activity className="w-8 h-8 text-teal-600" />
              項目監控
            </h1>
            <p className="text-slate-500 ml-11">即時監控所有 IoT 設備狀態與數值變化</p>
          </div>
          
          {/* New Group Button - Top Right */}
          <button
            onClick={openCreateGroupModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white text-sm font-bold rounded-xl shadow-md shadow-teal-200 transition-all active:scale-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            新增組
          </button>
        </div>

        {/* Group Tabs Section */}
        <div className="bg-white p-5 rounded-2xl shadow-sm shadow-slate-200/50 border border-slate-100">
          <h2 className="text-xs font-bold text-slate-500 flex items-center gap-2 mb-3 uppercase tracking-wider">
            <FolderPlus className="w-3.5 h-3.5" />
            項目歸檔
          </h2>
          
          {/* Group Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {/* 部設備 Tab */}
            <button
              onClick={() => setActiveGroup('全部設備')}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                activeGroup === '全部設備'
                  ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-md shadow-teal-200'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              全部設備 ({deviceCards.length})
            </button>

            {/* Dynamic Group Tabs */}
            {groupsWithCount.map((group) => (
              <div key={group.id} className="relative group/tab">
                <button
                  onClick={() => setActiveGroup(group.name)}
                  className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                    activeGroup === group.name
                      ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-md shadow-teal-200'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {group.name} ({group.deviceCount})
                </button>

                {/* Edit/Delete Buttons (shown on hover) */}
                <div className="absolute -top-2 -right-2 opacity-0 group-hover/tab:opacity-100 transition-opacity flex gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      openEditGroupModal(group)
                    }}
                    className="p-1 bg-blue-500 hover:bg-blue-600 text-white rounded-md shadow-sm transition-colors"
                    title="編輯分組"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteGroup(group.id)
                    }}
                    className="p-1 bg-red-500 hover:bg-red-600 text-white rounded-md shadow-sm transition-colors"
                    title="刪除分組"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Device Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          <AnimatePresence mode="popLayout">
            {deviceCards.length === 0 ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="col-span-full py-16 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50"
              >
                <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm mb-4">
                  <Monitor className="w-8 h-8 text-slate-300" />
                </div>
                <p className="font-medium text-lg">目前沒有監控設備</p>
                <p className="text-sm opacity-70 mb-4">請前往設備管理新增設備</p>
              </motion.div>
            ) : (
              filteredDevices.map((device, index) => {
                const isOnline = isDeviceOnline(device)
                const value = getDeviceValue(device)
                const timestamp = getDeviceTimestamp(device)
                const hasData = value !== '--'
                const isOutOfLimit = isValueOutOfLimit(device, parseFloat(value))

                return (
                  <DraggableCard
                    key={device.sn}
                    device={device}
                    index={index}
                    isOnline={isOnline}
                    hasData={hasData}
                    value={value}
                    timestamp={timestamp}
                    isOutOfLimit={isOutOfLimit}
                    editingDeviceSn={editingDeviceSn}
                    editingDeviceName={editingDeviceName}
                    setEditingDeviceName={setEditingDeviceName}
                    startEditingDeviceName={startEditingDeviceName}
                    saveDeviceName={saveDeviceName}
                    cancelEditingDeviceName={cancelEditingDeviceName}
                    openRecentHistory={openRecentHistory}
                    historyLoading={isHistoryLoading && historyLoadingDeviceSn === device.sn}
                    moveCard={(dragIndex, hoverIndex) => {
                      const newDeviceCards = [...deviceCards]
                      const [draggedCard] = newDeviceCards.splice(dragIndex, 1)
                      newDeviceCards.splice(hoverIndex, 0, draggedCard)
                      setDeviceCards(newDeviceCards)
                      saveSortOrder(newDeviceCards) // Save the new sort order
                    }}
                  />
                )
              })
            )}
          </AnimatePresence>
        </div>

        {/* Info Footer */}
        <div className="bg-gradient-to-r from-teal-50/50 to-emerald-50/50 border border-teal-100 rounded-2xl p-6 flex gap-5 items-start">
          <div className="shrink-0 mt-0.5 p-2 bg-white rounded-xl shadow-sm border border-teal-100">
            <Info className="w-5 h-5 text-teal-500" />
          </div>
          <div className="space-y-3 text-sm text-slate-600">
            <p className="font-bold text-teal-800 flex items-center gap-2">
              系統操作指南
            </p>
            <ul className="space-y-2 list-disc list-inside marker:text-teal-400 pl-1">
              <li>此頁顯示所有設備的即時監控數據，系統會自動每 3 秒更新一次。</li>
              <li><strong>雙擊設備名稱</strong>可快速編輯， Enter 確認或 Esc 取消。</li>
              <li><strong>滑鼠懸停卡片左上角</strong>顯示拖動手柄，可拖動卡片重新排序。</li>
              <li><strong>點擊卡片右下角「近7天」</strong>可快速查看該設備最近 7 天趨勢曲線。</li>
            </ul>
          </div>
        </div>

        {/* Recent 7-Day History Modal */}
        <AnimatePresence>
          {showHistoryModal && (
            <div
              className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
              onClick={closeRecentHistoryModal}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 12 }}
                transition={{ duration: 0.2 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden border border-slate-100"
              >
                <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-800">近 7 天趨勢曲線</h2>
                    <p className="text-sm text-slate-500 mt-1">
                      {historyTargetDevice?.name || '設備'} | SN: {historyTargetDevice?.sn || '-'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeRecentHistoryModal}
                    className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                    title="關閉"
                  >
                    <X className="w-5 h-5 text-slate-500" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto max-h-[68vh]">
                  {isHistoryLoading ? (
                    <div className="py-16 flex flex-col items-center justify-center text-slate-500">
                      <Loader2 className="w-6 h-6 animate-spin mb-3 text-teal-600" />
                      載入最近 7 天資料中...
                    </div>
                  ) : historyError ? (
                    <div className="py-10 text-center">
                      <p className="text-red-500 font-medium">載入失敗：{historyError}</p>
                      {historyTargetDevice && (
                        <button
                          type="button"
                          onClick={() => openRecentHistory(historyTargetDevice)}
                          className="mt-4 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold transition-colors"
                        >
                          重新載入
                        </button>
                      )}
                    </div>
                  ) : recentHistoryChartData.length === 0 ? (
                    <div className="py-16 text-center text-slate-400">
                      最近 7 天沒有可繪製的數值資料
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-500">
                        共 {recentHistoryChartData.length} 個資料點（依時間舊到新）
                      </p>
                      <div className="h-[52vh] min-h-[340px] border border-slate-200 rounded-xl bg-slate-50/40 p-3">
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsLineChart
                            data={recentHistoryChartData}
                            margin={{ top: 12, right: 16, left: 8, bottom: 28 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis
                              dataKey="timestamp"
                              tickFormatter={(value) => formatChartAxisTime(String(value))}
                              minTickGap={40}
                              tick={{ fontSize: 11, fill: '#64748b' }}
                            />
                            <YAxis
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              tickFormatter={(value) => `${value}${historyTargetDevice?.unit || ''}`}
                              width={80}
                              domain={['auto', 'auto']}
                            />
                            <Tooltip
                              content={({ active, payload, label }) => {
                                if (!active || !payload || payload.length === 0) return null
                                return (
                                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
                                    <div className="text-xs text-slate-500 font-mono mb-1">
                                      {formatTimestamp(String(label))}
                                    </div>
                                    <div className="text-sm font-bold text-slate-800">
                                      {payload[0].value} {historyTargetDevice?.unit || ''}
                                    </div>
                                  </div>
                                )
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="value"
                              stroke="#0f766e"
                              strokeWidth={2.5}
                              dot={false}
                              activeDot={{ r: 4, strokeWidth: 2, stroke: '#0f766e' }}
                            />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Group Management Modal */}
        <AnimatePresence>
          {showGroupModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white rounded-2xl shadow-2xl max-w-md w-full"
              >
                <div className="p-6">
                  {/* Modal Header */}
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-bold text-slate-800">
                      {editingGroup ? '編輯分組' : '新增分組'}
                    </h2>
                    <button 
                      onClick={() => {
                        setShowGroupModal(false)
                        setEditingGroup(null)
                        setGroupFormName('')
                      }}
                      className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <p className="text-sm text-slate-500 mb-6">
                    直接在此選擇要加入分組的設備，更加直觀方便。
                  </p>

                  {/* Form */}
                  <div className="space-y-5">
                    {/* Group Name */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        分組名稱 <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={groupFormName}
                        onChange={(e) => setGroupFormName(e.target.value)}
                        placeholder="例如：A組、B組、工廠一區"
                        className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                        autoFocus
                        onKeyPress={(e) => {
                          if (e.key === 'Enter') {
                            editingGroup ? handleUpdateGroup() : handleCreateGroup()
                          }
                        }}
                      />
                    </div>

                    {/* Device Selection */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        選擇設備 <span className="text-slate-400 font-normal">（可多選）</span>
                      </label>
                      <div className="border border-slate-300 rounded-xl max-h-60 overflow-y-auto">
                        {deviceCards.length === 0 ? (
                          <div className="p-4 text-center text-slate-400 text-sm">
                            目前沒有可用的設備
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {deviceCards.map((device) => (
                              <label
                                key={device.sn}
                                className="flex items-center gap-3 p-3 hover:bg-slate-50 cursor-pointer transition-colors"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedDeviceSns.includes(device.sn)}
                                  onChange={() => toggleDeviceSelection(device.sn)}
                                  className="w-4 h-4 text-teal-600 border-slate-300 rounded focus:ring-2 focus:ring-teal-500"
                                />
                                <div className="flex-1">
                                  <div className="font-medium text-slate-800 text-sm">{device.name}</div>
                                  <div className="text-xs text-slate-400 font-mono">SN: {device.sn}</div>
                                </div>
                                {device.group && device.group !== groupFormName && (
                                  <div className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded">
                                    {device.group}
                                  </div>
                                )}
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-2">
                        已選擇 {selectedDeviceSns.length} 個設備
                      </p>
                    </div>
                  </div>

                  {/* Modal Actions */}
                  <div className="flex gap-3 mt-6">
                    <button
                      onClick={() => {
                        setShowGroupModal(false)
                        setEditingGroup(null)
                        setGroupFormName('')
                      }}
                      className="flex-1 px-4 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl transition-colors"
                    >
                      取消
                    </button>
                    <button
                      onClick={editingGroup ? handleUpdateGroup : handleCreateGroup}
                      className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white font-bold rounded-xl shadow-md shadow-teal-200 transition-all"
                    >
                      {editingGroup ? '更新' : '建立'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </DndProvider>
  )
}
