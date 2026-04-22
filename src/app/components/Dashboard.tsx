import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Sidebar } from './Sidebar'
import { TopHeader } from './TopHeader'
import { UserManagement } from './UserManagement'
import { DeviceManagement } from './DeviceManagement'
import { NotificationSettings } from './NotificationSettings'
import { RoleManagement } from './RoleManagement'
import { AlertSettings } from './AlertSettings'
import { AlertHistory } from './AlertHistory'
import { AlertSoundManager } from './AlertSoundManager'
import { TestDataUpload } from './TestDataUpload'
import { DeviceDebug } from './DeviceDebug'
import { HistoryQuery } from './HistoryQuery'
import { ChartBuilder } from './ChartBuilder'
import { TemperatureInspection } from './TemperatureInspection'
import { ProjectMonitoring } from './ProjectMonitoring'
import { BackgroundMonitor } from './BackgroundMonitor'
import { DeviceStatusHistory } from './DeviceStatusHistory'
import { DraggableDeviceCard } from './DraggableDeviceCard'
import { SubAccountManagement } from './SubAccountManagement'
import { DataManagement } from './DataManagement'
import { DataRetention } from './DataRetention'
import { LoginTimeManagement } from './LoginTimeManagement'
import { LoginTracker } from './LoginTracker'
import { AlertDiagnostics } from './AlertDiagnostics'
import { motion, AnimatePresence } from 'motion/react'
import { supabase } from '../../lib/supabaseClient'
import { toast } from 'sonner'
import { 
  Monitor, 
  Activity, 
  Wifi, 
  WifiOff, 
  Clock, 
  MoreVertical, 
  UploadCloud, 
  Cpu, 
  Info,
  X,
  TrendingUp,
  GripVertical
} from 'lucide-react'
import { projectId } from '../../../utils/supabase/info'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { DndProvider } from 'react-dnd'
import { HTML5Backend } from 'react-dnd-html5-backend'

interface IoTItem {
  id: string
  key: string
  value: string
  created_at: string
}

interface Device {
  id: string
  name: string
  sn: string
  unit: string
  uploadInterval: number
  uploadCycle?: number // Upload cycle in seconds
  group: string
  storageMode: 'realtime' | 'interval'
  created_at: string
  value?: string // Latest value from IoT data
  lastUpdate?: string // Last data update time
  isOnline?: boolean // Online/Offline status
}

export function Dashboard() {
  const [items, setItems] = useState<IoTItem[]>([])
  const [devices, setDevices] = useState<Device[]>([])
  const [abnormalDeviceSns, setAbnormalDeviceSns] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const [activeView, setActiveView] = useState('項目監控')
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [showTestModal, setShowTestModal] = useState(false)
  const [testDeviceSn, setTestDeviceSn] = useState('')
  const [testValue, setTestValue] = useState('')
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null)
  const [editingDeviceName, setEditingDeviceName] = useState('')
  const [showChartModal, setShowChartModal] = useState(false)
  const [selectedChartDevice, setSelectedChartDevice] = useState<Device | null>(null)
  const [chartData, setChartData] = useState<any[]>([])
  const [isLoadingChart, setIsLoadingChart] = useState(false)
  const [chartTimeRange, setChartTimeRange] = useState<'1h' | '6h' | '24h' | 'all'>('6h')
  const inputRef = useRef<HTMLInputElement>(null)
  const deviceNameInputRef = useRef<HTMLInputElement>(null)

  // Load device order from localStorage
  const loadDeviceOrder = (): string[] => {
    try {
      const saved = localStorage.getItem('deviceOrder')
      return saved ? JSON.parse(saved) : []
    } catch (error) {
      console.error('Error loading device order:', error)
      return []
    }
  }

  // Save device order to localStorage
  const saveDeviceOrder = (deviceIds: string[]) => {
    try {
      localStorage.setItem('deviceOrder', JSON.stringify(deviceIds))
    } catch (error) {
      console.error('Error saving device order:', error)
    }
  }

  // Sort devices based on saved order
  const getSortedDevices = (devices: Device[]): Device[] => {
    const savedOrder = loadDeviceOrder()
    
    if (savedOrder.length === 0) {
      return devices
    }

    // Create a map for quick lookup
    const deviceMap = new Map(devices.map(d => [d.id, d]))
    
    // First add devices that are in the saved order
    const sorted: Device[] = []
    savedOrder.forEach(id => {
      const device = deviceMap.get(id)
      if (device) {
        sorted.push(device)
        deviceMap.delete(id)
      }
    })
    
    // Then add any new devices that aren't in the saved order
    deviceMap.forEach(device => {
      sorted.push(device)
    })
    
    return sorted
  }

  // Move card for drag and drop
  const moveCard = useCallback((dragIndex: number, hoverIndex: number) => {
    setDevices((prevDevices) => {
      const sortedDevices = getSortedDevices(prevDevices)
      const newDevices = [...sortedDevices]
      const [movedDevice] = newDevices.splice(dragIndex, 1)
      newDevices.splice(hoverIndex, 0, movedDevice)
      
      // Save new order to localStorage
      saveDeviceOrder(newDevices.map(d => d.id))
      
      return newDevices
    })
  }, [])

  // Server URLs
  const IOT_DATA_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/iot-data`
  const DEVICES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`
  const HISTORY_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/history`
  const ALERT_STATES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/alert-states`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  // Helper function for fetch with retry logic
  const fetchWithRetry = async (url: string, options: RequestInit, maxRetries = 2) => {
    let lastError: any = null
    
    for (let i = 0; i <= maxRetries; i++) {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000) // 5 second timeout
        
        const response = await fetch(url, {
          ...options,
          signal: controller.signal
        })
        
        clearTimeout(timeoutId)
        return response
      } catch (error: any) {
        lastError = error
        
        // Don't retry on abort/timeout for the last attempt
        if (i < maxRetries && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
          // Wait a bit before retry (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, i) * 100))
          continue
        }
        
        // For other errors, throw immediately
        if (error.name !== 'AbortError' && error.name !== 'TimeoutError') {
          throw error
        }
      }
    }
    
    // If all retries failed, throw the last error
    throw lastError
  }

  const fetchData = async () => {
    if (activeView !== '項目監控') return // Only fetch when in monitoring view
    
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      // Fetch devices from device management
      const devicesResponse = await fetchWithRetry(DEVICES_URL, {
        method: 'GET',
        headers: headers
      })

      if (devicesResponse.status === 401) {
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!devicesResponse.ok) {
        throw new Error(`Failed to fetch devices: ${devicesResponse.status}`)
      }

      const devicesData = await devicesResponse.json()
      
      // Fetch alert states to determine which devices are abnormal
      try {
        const alertStatesResponse = await fetchWithRetry(ALERT_STATES_URL, {
          method: 'GET',
          headers: headers
        }, 1)
        
        if (alertStatesResponse.ok) {
          const alertStatesData = await alertStatesResponse.json()
          
          // Ensure the response is an array
          if (Array.isArray(alertStatesData)) {
            const abnormalSns = new Set(alertStatesData.map((state: any) => state.deviceSn))
            setAbnormalDeviceSns(abnormalSns)
          } else {
            console.warn('Alert states data is not an array:', alertStatesData)
            setAbnormalDeviceSns(new Set())
          }
        } else {
          console.warn('Failed to fetch alert states:', alertStatesResponse.status)
          setAbnormalDeviceSns(new Set())
        }
      } catch (error: any) {
        // Only log non-abort errors
        if (error.name !== 'AbortError') {
          console.warn('Error fetching alert states:', error)
        }
        // Don't fail the entire dashboard load if alert states fail
        setAbnormalDeviceSns(new Set())
      }
      
      // Get today's date in UTC+8 (Taiwan timezone)
      const now = new Date()
      const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000))
      const today = utc8Time.toISOString().split('T')[0]
      
      // Fetch latest values from history for each device
      const devicesWithValues = await Promise.all(
        devicesData.map(async (device: any) => {
          try {
            // Get today's history for this device
            const historyUrl = `${HISTORY_URL}/${device.sn}/${today}`
            
            const historyResponse = await fetchWithRetry(historyUrl, {
              method: 'GET',
              headers: headers
            }, 1) // Only retry once for history requests
            
            if (historyResponse.ok) {
              const historyData = await historyResponse.json()
              
              // If we have data, get the latest value
              if (Array.isArray(historyData) && historyData.length > 0) {
                const latestRecord = historyData[historyData.length - 1]
                return {
                  ...device,
                  value: latestRecord.value,
                  lastUpdate: latestRecord.timestamp
                }
              }
            } else if (historyResponse.status !== 404) {
              // Log non-404 errors (404 just means no data yet)
              console.warn(`History API returned ${historyResponse.status} for device ${device.sn}`)
            }
          } catch (error: any) {
            // Only log unexpected errors (not timeouts/aborts)
            if (error.name !== 'TimeoutError' && error.name !== 'AbortError') {
              console.error(`Error fetching history for device ${device.sn}:`, error.message || error)
            }
            // Silently ignore timeout/abort errors to avoid console spam
          }
          
          // If no data found or error occurred, return device with waiting status
          return {
            ...device,
            value: '等待數據',
            lastUpdate: null
          }
        })
      )

      setDevices(devicesWithValues)
      setLastUpdated(new Date())
    } catch (error: any) {
      // Only log non-abort errors
      if (error.name !== 'AbortError') {
        console.error('Error fetching data:', error)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const fetchDevices = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetchWithRetry(DEVICES_URL, {
        method: 'GET',
        headers: headers
      })

      if (response.status === 401) {
        // Session invalid or user deleted
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!response.ok) {
        throw new Error(`Failed to fetch devices: ${response.status}`)
      }

      const data = await response.json()
      setDevices(Array.isArray(data) ? data : [])
    } catch (error: any) {
      // Only log non-abort errors
      if (error.name !== 'AbortError') {
        console.error('Error fetching devices:', error.message || error)
      }
    }
  }

  useEffect(() => {
    fetchData()
    fetchDevices()
    // Auto refresh every 3 seconds only if monitoring
    if (activeView === '項目監控') {
      const interval = setInterval(fetchData, 3000)
      return () => clearInterval(interval)
    }
  }, [activeView])

  const handleLogout = async () => {
    try {
      // 🔥 Record logout time to backend
      const sessionId = localStorage.getItem('iot_session_id')
      if (sessionId) {
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.access_token) {
          try {
            const LOGOUT_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/logout-record`
            await fetch(LOGOUT_URL, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${session.access_token}`
              },
              body: JSON.stringify({ sessionId })
            })
            localStorage.removeItem('iot_session_id')
          } catch (error) {
            console.error('[Dashboard] Failed to record logout time:', error)
          }
        }
      }
    } catch (error) {
      console.error('[Dashboard] Logout error:', error)
    }
    
    await supabase.auth.signOut()
    window.location.reload()
  }

  const handleOpenTestModal = () => {
    if (devices.length === 0) {
      toast.error('請先新增設備')
      return
    }
    setShowTestModal(true)
    setTestDeviceSn(devices[0]?.sn || '')
    setTestValue('')
  }

  const handleCloseTestModal = () => {
    setShowTestModal(false)
    setTestDeviceSn('')
    setTestValue('')
  }

  const handleSubmitTestData = async () => {
    if (!testDeviceSn || !testValue) {
      toast.error('請輸入完整資料')
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const selectedDevice = devices.find(d => d.sn === testDeviceSn)
      if (!selectedDevice) {
        toast.error('找不到該設備')
        return
      }

      const response = await fetch(IOT_DATA_URL, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          key: selectedDevice.name,
          value: testValue,
          sn: selectedDevice.sn
        })
      })

      if (!response.ok) throw new Error('Failed to upload data')

      toast.success(`已成功上傳數據到 ${selectedDevice.name}: ${testValue}${selectedDevice.unit}`)
      handleCloseTestModal()
      fetchData()
    } catch (error) {
      console.error('Error uploading test data:', error)
      toast.error('上傳失敗，請重試')
    }
  }

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('zh-TW', { hour12: false })
  }

  // Format timestamp to Taiwan time (UTC+8)
  const formatTimestamp = (timestamp: string | null): string => {
    if (!timestamp) return '尚無數據'
    
    // Parse UTC timestamp and convert to Taiwan time for display
    const date = new Date(timestamp)
    
    // Use toLocaleString to ensure consistent Taiwan timezone display
    return date.toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).replace(/\//g, '/').replace(',', '')
  }

  // Get time since last update in human readable format
  const getTimeSinceLastUpdate = (device: Device): string => {
    if (!device.lastUpdate) return '尚無數據'
    
    const lastUpdateTime = new Date(device.lastUpdate).getTime()
    const currentTime = Date.now()
    const diffSeconds = Math.floor((currentTime - lastUpdateTime) / 1000)

    if (diffSeconds < 60) return `${diffSeconds} 秒前`
    if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)} 分鐘前`
    if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)} 小時前`
    return `${Math.floor(diffSeconds / 86400)} 天前`
  }

  const handleDoubleClick = (item: IoTItem) => {
    setEditingItemId(item.id)
    setEditingValue(item.key)
    setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
  }

  const handleUpdateName = async (item: IoTItem) => {
    if (!editingValue.trim() || editingValue === item.key) {
      setEditingItemId(null)
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      // Delete old item
      const deleteResponse = await fetch(`${IOT_DATA_URL}/${encodeURIComponent(item.key)}`, {
        method: 'DELETE',
        headers: headers
      })

      if (!deleteResponse.ok) throw new Error('Failed to delete old item')

      // Create new item with updated name
      const createResponse = await fetch(IOT_DATA_URL, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          key: editingValue.trim(),
          value: item.value
        })
      })

      if (!createResponse.ok) throw new Error('Failed to create updated item')

      toast.success('設備名稱已更新')
      setEditingItemId(null)
      fetchData()
    } catch (error) {
      console.error('Error updating name:', error)
      toast.error('更新名稱失敗')
      setEditingItemId(null)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent, item: IoTItem) => {
    if (e.key === 'Enter') {
      handleUpdateName(item)
    } else if (e.key === 'Escape') {
      setEditingItemId(null)
      setEditingValue('')
    }
  }

  const handleDeviceDoubleClick = (device: Device) => {
    setEditingDeviceId(device.id)
    setEditingDeviceName(device.name)
    setTimeout(() => {
      deviceNameInputRef.current?.focus()
      deviceNameInputRef.current?.select()
    }, 0)
  }

  const handleUpdateDeviceName = async (device: Device) => {
    if (!editingDeviceName.trim() || editingDeviceName === device.name) {
      setEditingDeviceId(null)
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      // Update device name
      const updateResponse = await fetch(`${DEVICES_URL}/${device.id}`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: editingDeviceName.trim()
        })
      })

      if (!updateResponse.ok) throw new Error('Failed to update device name')

      toast.success('設備名稱已更新')
      setEditingDeviceId(null)
      fetchDevices()
    } catch (error) {
      console.error('Error updating device name:', error)
      toast.error('更新名稱失敗')
      setEditingDeviceId(null)
    }
  }

  const handleDeviceKeyDown = (e: React.KeyboardEvent, device: Device) => {
    if (e.key === 'Enter') {
      handleUpdateDeviceName(device)
    } else if (e.key === 'Escape') {
      setEditingDeviceId(null)
      setEditingDeviceName('')
    }
  }

  // Handle opening chart modal
  const handleOpenChart = async (device: Device, e: React.MouseEvent) => {
    e.stopPropagation() // Prevent card click
    
    setSelectedChartDevice(device)
    setShowChartModal(true)
    setChartTimeRange('6h') // Reset to default
    await loadChartData(device, '6h')
  }

  // Load chart data based on time range
  const loadChartData = async (device: Device, timeRange: '1h' | '6h' | '24h' | 'all') => {
    setIsLoadingChart(true)
    setChartData([])

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      // Get today's date in UTC+8
      const now = new Date()
      const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000))
      const today = utc8Time.toISOString().split('T')[0]

      // Fetch today's history data
      const historyUrl = `${HISTORY_URL}/${device.sn}/${today}`
      const response = await fetchWithRetry(historyUrl, {
        method: 'GET',
        headers: headers
      }, 1)

      if (response.ok) {
        const historyData = await response.json()
        
        if (Array.isArray(historyData) && historyData.length > 0) {
          // Filter data based on time range
          const currentTime = Date.now()
          let filteredData = historyData
          
          if (timeRange !== 'all') {
            const timeRangeMs = {
              '1h': 60 * 60 * 1000,
              '6h': 6 * 60 * 60 * 1000,
              '24h': 24 * 60 * 60 * 1000
            }[timeRange]
            
            const cutoffTime = currentTime - timeRangeMs
            filteredData = historyData.filter((record: any) => {
              const recordTime = new Date(record.timestamp).getTime()
              return recordTime >= cutoffTime
            })
          }
          
          if (filteredData.length === 0) {
            toast.info(`最近${timeRange === '1h' ? '1小時' : timeRange === '6h' ? '6小時' : '24小時'}內無數據記錄`)
            setIsLoadingChart(false)
            return
          }
          
          // Format data for chart
          const chartData = filteredData.map((record: any) => {
            const recordDate = new Date(record.timestamp)
            return {
              time: recordDate.toLocaleTimeString('zh-TW', { 
                hour: '2-digit', 
                minute: '2-digit',
                hour12: false 
              }),
              fullTime: recordDate.toLocaleString('zh-TW', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
              }),
              value: parseFloat(record.value) || 0,
              timestamp: record.timestamp
            }
          })
          
          setChartData(chartData)
        } else {
          toast.info('今日尚無數據記錄')
        }
      } else {
        toast.info('今日尚無數據記錄')
      }
    } catch (error) {
      console.error('Error loading chart data:', error)
      toast.error('載入圖表數據失敗')
    } finally {
      setIsLoadingChart(false)
    }
  }

  // Handle time range change
  const handleTimeRangeChange = async (newRange: '1h' | '6h' | '24h' | 'all') => {
    if (!selectedChartDevice) return
    setChartTimeRange(newRange)
    await loadChartData(selectedChartDevice, newRange)
  }

  const handleCloseChart = () => {
    setShowChartModal(false)
    setSelectedChartDevice(null)
    setChartData([])
  }

  const renderContent = () => {
    switch (activeView) {
      case '用戶管理':
        return <UserManagement />
      case '設備管理':
        return <DeviceManagement onDeviceChange={fetchData} />
      case '系統巡檢':
        return <TemperatureInspection />
      case '通報設定':
        return <NotificationSettings />
      case '角色管理':
        return <RoleManagement />
      case '子帳號管理':
        return <SubAccountManagement />
      case '異常告警':
        return <AlertSettings />
      case '告警歷史':
        return <AlertHistory />
      case '告警診斷':
        return <AlertDiagnostics />
      case '歷史查詢':
        return <HistoryQuery />
      case '曲線圖製作':
        return <ChartBuilder />
      case '設備狀態查詢':
        return <DeviceStatusHistory />
      case '項目監控':
        return <ProjectMonitoring />
      case '數據庫管理':
        return <DataManagement />
      case '數據保留':
        return <DataRetention />
      case '登入時間管理':
        return <LoginTimeManagement />
      default:
        return (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 animate-in fade-in zoom-in-95 duration-300">
            <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mb-6">
              <Monitor className="w-10 h-10 opacity-30" />
            </div>
            <p className="text-xl font-bold text-slate-600">功能開發中</p>
            <p className="text-sm mt-2 opacity-70">"{activeView}" 模組即將上線，敬請期待</p>
          </div>
        )
    }
  }

  return (
    <DndProvider backend={HTML5Backend}>
      <div className="flex h-screen bg-slate-50 overflow-hidden font-sans text-slate-600">
        <Sidebar 
          activeItem={activeView}
          onNavigate={setActiveView}
          onLogout={handleLogout} 
        />
        
        <div className="flex-1 flex flex-col min-w-0 transition-all duration-300">
          <TopHeader />
          
          <main className="flex-1 overflow-y-auto p-4 lg:p-8 scroll-smooth">
            <div className="w-full">
              {renderContent()}
            </div>
          </main>
        </div>

        {/* Test Data Upload Modal */}
        <AnimatePresence>
          {showTestModal && (
            <>
              {/* Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={handleCloseTestModal}
                className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50"
              />
              
              {/* Modal */}
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
              >
                <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full pointer-events-auto">
                  {/* Modal Header */}
                  <div className="flex items-center justify-between p-6 border-b border-slate-100">
                    <h2 className="text-xl font-bold text-slate-800">測試數據上傳</h2>
                    <button
                      onClick={handleCloseTestModal}
                      className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <X className="w-5 h-5 text-slate-400" />
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div className="p-6 space-y-5">
                    <p className="text-sm text-slate-500">
                      請輸入設備號和數值以測試數據上傳功能。
                    </p>

                    {/* Device Select */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        設備號
                      </label>
                      <select
                        value={testDeviceSn}
                        onChange={(e) => setTestDeviceSn(e.target.value)}
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                      >
                        {devices.map(device => (
                          <option key={device.sn} value={device.sn}>
                            {device.name} (SN: {device.sn})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Value Input */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        數值
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={testValue}
                        onChange={(e) => setTestValue(e.target.value)}
                        placeholder="請輸入數"
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                      />
                    </div>
                  </div>

                  {/* Modal Footer */}
                  <div className="flex items-center gap-3 p-6 border-t border-slate-100">
                    <button
                      onClick={handleCloseTestModal}
                      className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all"
                    >
                      取消
                    </button>
                    <button
                      onClick={handleSubmitTestData}
                      className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 transition-all active:scale-95"
                    >
                      上傳數據
                    </button>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
        
        {/* Chart Modal */}
        <AnimatePresence>
          {showChartModal && selectedChartDevice && (
            <>
              {/* Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={handleCloseChart}
                className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50"
              />
              
              {/* Modal */}
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
              >
                <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full pointer-events-auto max-h-[90vh] overflow-hidden flex flex-col">
                  {/* Modal Header */}
                  <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-gradient-to-r from-teal-50 to-emerald-50">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white rounded-xl shadow-sm">
                        <TrendingUp className="w-5 h-5 text-teal-600" />
                      </div>
                      <div>
                        <h2 className="text-xl font-bold text-slate-800">{selectedChartDevice.name} - 數據趨勢</h2>
                        <p className="text-sm text-slate-500 mt-0.5">SN: {selectedChartDevice.sn} | 今日數據</p>
                      </div>
                    </div>
                    <button
                      onClick={handleCloseChart}
                      className="p-2 hover:bg-white/50 rounded-lg transition-colors"
                    >
                      <X className="w-5 h-5 text-slate-400" />
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div className="flex-1 overflow-y-auto p-6">
                    {isLoadingChart ? (
                      <div className="flex items-center justify-center h-96">
                        <div className="text-center">
                          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-teal-600 border-r-transparent mb-4"></div>
                          <p className="text-slate-400">載入中...</p>
                        </div>
                      </div>
                    ) : chartData.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-96 text-slate-400">
                        <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                          <TrendingUp className="w-8 h-8 text-slate-300" />
                        </div>
                        <p className="font-medium text-lg">今日尚無數據記錄</p>
                        <p className="text-sm mt-1">請先上傳數據後再查看曲線圖</p>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {/* Time Range Selector */}
                        <div className="flex items-center gap-2 justify-center">
                          {[
                            { value: '1h' as const, label: '最近 1 小時' },
                            { value: '6h' as const, label: '最近 6 小時' },
                            { value: '24h' as const, label: '最近 24 小時' },
                            { value: 'all' as const, label: '全部' }
                          ].map((range) => (
                            <motion.button
                              key={range.value}
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => handleTimeRangeChange(range.value)}
                              className={`px-4 py-2 rounded-lg font-bold text-sm transition-all ${
                                chartTimeRange === range.value
                                  ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-white shadow-lg shadow-teal-500/30'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {range.label}
                            </motion.button>
                          ))}
                        </div>

                        {/* Stats Cards */}
                        <div className="grid grid-cols-3 gap-4">
                          <div className="bg-gradient-to-br from-teal-50 to-teal-100 rounded-xl p-4 border border-teal-200">
                            <p className="text-xs text-teal-600 font-bold mb-1">最新數值</p>
                            <p className="text-2xl font-bold text-teal-700">
                              {chartData[chartData.length - 1]?.value.toFixed(1)} {selectedChartDevice.unit}
                            </p>
                          </div>
                          <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-4 border border-blue-200">
                            <p className="text-xs text-blue-600 font-bold mb-1">平均值</p>
                            <p className="text-2xl font-bold text-blue-700">
                              {(chartData.reduce((sum, d) => sum + d.value, 0) / chartData.length).toFixed(1)} {selectedChartDevice.unit}
                            </p>
                          </div>
                          <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-xl p-4 border border-purple-200">
                            <p className="text-xs text-purple-600 font-bold mb-1">數據筆數</p>
                            <p className="text-2xl font-bold text-purple-700">{chartData.length} 筆</p>
                          </div>
                        </div>

                        {/* Chart */}
                        <div className="bg-slate-50 rounded-xl p-6 border border-slate-200">
                          <ResponsiveContainer width="100%" height={320}>
                            <LineChart data={chartData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis 
                                dataKey="time" 
                                stroke="#64748b"
                                style={{ fontSize: '12px' }}
                              />
                              <YAxis 
                                stroke="#64748b"
                                style={{ fontSize: '12px' }}
                                label={{ value: selectedChartDevice.unit, angle: -90, position: 'insideLeft', style: { fill: '#64748b', fontSize: '12px' } }}
                              />
                              <Tooltip 
                                contentStyle={{ 
                                  backgroundColor: 'white',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: '8px',
                                  boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'
                                }}
                                labelStyle={{ color: '#475569', fontWeight: 'bold' }}
                                formatter={(value: any) => [`${value.toFixed(2)} ${selectedChartDevice.unit}`, '數值']}
                              />
                              <Line 
                                type="monotone" 
                                dataKey="value" 
                                stroke="#14b8a6" 
                                strokeWidth={3}
                                dot={{ fill: '#14b8a6', r: 4 }}
                                activeDot={{ r: 6, fill: '#0d9488' }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>

                        {/* Info */}
                        <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 flex gap-3">
                          <Info className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                          <div className="text-sm text-teal-800">
                            <p className="font-bold mb-1">數據說明</p>
                            <p>
                              {chartTimeRange === '1h' && '此圖表顯示最近 1 小時的數據變化趨勢。'}
                              {chartTimeRange === '6h' && '此圖表顯示最近 6 小時的數據變化趨勢。'}
                              {chartTimeRange === '24h' && '此圖表顯示最近 24 小時的數據變化趨勢。'}
                              {chartTimeRange === 'all' && '此圖表顯示今所有數據的變化趨勢。'}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modal Footer */}
                  <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100 bg-slate-50">
                    <button
                      onClick={handleCloseChart}
                      className="px-6 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl transition-all"
                    >
                      關閉
                    </button>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
        
        {/* Alert Sound Manager - Global */}
        <AlertSoundManager />
        
        {/* Background Monitor - Global */}
        <BackgroundMonitor />
        
        {/* Login Tracker - Global */}
        <LoginTracker />
      </div>
    </DndProvider>
  )
}
