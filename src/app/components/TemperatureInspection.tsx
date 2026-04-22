import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { 
  User, 
  CheckCircle2, 
  Clock, 
  Thermometer,
  AlertCircle,
  Loader2,
  ClipboardCheck,
  Download,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp
} from 'lucide-react'
import { toast } from 'sonner'
import { projectId, publicAnonKey } from '../../../utils/supabase/info'
import { supabase } from '../../lib/supabaseClient'

interface DeviceReading {
  deviceSn: string
  deviceName: string
  temperature: number
  humidity: number
  status: 'normal' | 'warning' | 'abnormal'
}

interface InspectionRecord {
  id: string
  timestamp: string
  staffId: string
  devices: DeviceReading[]
  totalDevices: number
  successCount: number
  status: 'completed' | 'partial' | 'failed'
}

interface Device {
  id: string
  name: string
  sn: string
  unit: string
  uploadCycle: number
}

interface CurrentDeviceData {
  sn: string
  name: string
  temperature?: number
  humidity?: number
  hasData: boolean
}

export function TemperatureInspection() {
  const [staffId, setStaffId] = useState('')
  const [isAuthorized, setIsAuthorized] = useState(false)
  const [devices, setDevices] = useState<Device[]>([])
  const [currentDeviceData, setCurrentDeviceData] = useState<CurrentDeviceData[]>([])
  const [inspectionRecords, setInspectionRecords] = useState<InspectionRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null)

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914`

  // Get authentication header
  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  // Fetch devices
  const fetchDevices = async () => {
    try {
      const authHeader = await getAuthHeader()
      
      if (!authHeader) {
        toast.error('請先登入系統')
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      const response = await fetch(`${API_URL}/devices`, {
        method: 'GET',
        headers: {
          ...authHeader,
          'Content-Type': 'application/json'
        }
      })

      if (response.status === 401) {
        toast.error('認證失效，請重新登入')
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (response.ok) {
        const data = await response.json()
        const deviceList = Array.isArray(data) ? data : []
        setDevices(deviceList)
        
        // Initialize current device data
        setCurrentDeviceData(deviceList.map((d: Device) => ({
          sn: d.sn,
          name: d.name,
          hasData: false
        })))
      } else {
        const errorData = await response.json()
        toast.error(errorData.error || '無法載入設備列表')
      }
    } catch (error) {
      console.error('Error fetching devices:', error)
      toast.error('載入設備失敗')
    }
  }

  // Fetch current device temperatures
  const fetchCurrentTemperatures = async () => {
    if (devices.length === 0) return
    
    setIsRefreshing(true)
    const authHeader = await getAuthHeader()
    if (!authHeader) return

    const updatedData: CurrentDeviceData[] = []

    for (const device of devices) {
      try {
        const response = await fetch(`${API_URL}/devices/${device.sn}/latest`, {
          method: 'GET',
          headers: {
            ...authHeader,
            'Content-Type': 'application/json'
          }
        })

        if (response.ok) {
          const data = await response.json()
          console.log(`[Temperature] Device ${device.sn} data:`, data)
          updatedData.push({
            sn: device.sn,
            name: device.name,
            temperature: data.temperature,
            humidity: data.humidity,
            hasData: data.temperature !== undefined && data.humidity !== undefined
          })
        } else {
          console.warn(`[Temperature] No data for device ${device.sn}`)
          updatedData.push({
            sn: device.sn,
            name: device.name,
            hasData: false
          })
        }
      } catch (error) {
        console.error(`[Temperature] Error fetching data for ${device.sn}:`, error)
        updatedData.push({
          sn: device.sn,
          name: device.name,
          hasData: false
        })
      }
    }

    console.log(`[Temperature] Updated ${updatedData.length} devices`)
    setCurrentDeviceData(updatedData)
    setIsRefreshing(false)
  }

  // Fetch devices when authorized
  useEffect(() => {
    if (isAuthorized) {
      fetchDevices()
      fetchInspectionRecords()
    }
  }, [isAuthorized])

  // Fetch current temperatures when devices are loaded
  useEffect(() => {
    if (devices.length > 0) {
      fetchCurrentTemperatures()
      // Auto-refresh every 30 seconds
      const interval = setInterval(fetchCurrentTemperatures, 30000)
      return () => clearInterval(interval)
    }
  }, [devices])

  // Fetch inspection records
  const fetchInspectionRecords = async () => {
    setIsLoading(true)
    try {
      const authHeader = await getAuthHeader()
      
      if (!authHeader) {
        return
      }

      const response = await fetch(`${API_URL}/inspection/batch-records`, {
        method: 'GET',
        headers: {
          ...authHeader,
          'Content-Type': 'application/json'
        }
      })

      if (response.ok) {
        const data = await response.json()
        setInspectionRecords(data.records || [])
      }
    } catch (error) {
      console.error('Error fetching inspection records:', error)
    } finally {
      setIsLoading(false)
    }
  }

  // Handle staff authorization
  const handleAuthorize = () => {
    if (!staffId.trim()) {
      toast.error('請輸入員工編號')
      return
    }
    
    setIsAuthorized(true)
    toast.success(`歡迎，員工編號：${staffId}`)
  }

  // Determine status based on temperature and humidity
  const determineStatus = (temp: number, humidity: number): 'normal' | 'warning' | 'abnormal' => {
    if (temp < 20 || temp > 30 || humidity < 40 || humidity > 70) {
      return 'abnormal'
    } else if (temp < 22 || temp > 28 || humidity < 45 || humidity > 65) {
      return 'warning'
    }
    return 'normal'
  }

  // Submit batch inspection record
  const handleSubmitInspection = async () => {
    if (devices.length === 0) {
      toast.error('無可用設備')
      return
    }

    setIsSubmitting(true)
    const timestamp = new Date().toISOString()
    const deviceReadings: DeviceReading[] = []
    let successCount = 0

    try {
      const authHeader = await getAuthHeader()
      
      if (!authHeader) {
        toast.error('認證失效，請重新登入')
        return
      }

      // Fetch latest data for each device
      for (const device of devices) {
        try {
          const dataResponse = await fetch(`${API_URL}/devices/${device.sn}/latest`, {
            method: 'GET',
            headers: {
              ...authHeader,
              'Content-Type': 'application/json'
            }
          })

          if (dataResponse.ok) {
            const deviceData = await dataResponse.json()
            
            if (deviceData.temperature !== undefined && deviceData.humidity !== undefined) {
              const status = determineStatus(deviceData.temperature, deviceData.humidity)
              
              deviceReadings.push({
                deviceSn: device.sn,
                deviceName: device.name,
                temperature: deviceData.temperature,
                humidity: deviceData.humidity,
                status: status
              })
              
              successCount++
            }
          }
        } catch (error) {
          console.error(`Error fetching data for device ${device.sn}:`, error)
        }
      }

      // Only create record if we have at least one successful reading
      if (deviceReadings.length === 0) {
        toast.error('所有設備均無有效數據，無法建立巡檢記錄')
        setIsSubmitting(false)
        return
      }

      const batchRecord: InspectionRecord = {
        id: `batch_inspection_${Date.now()}`,
        timestamp: timestamp,
        staffId: staffId,
        devices: deviceReadings,
        totalDevices: devices.length,
        successCount: successCount,
        status: successCount === devices.length ? 'completed' : successCount > 0 ? 'partial' : 'failed'
      }

      // Save to backend
      const submitResponse = await fetch(`${API_URL}/inspection/batch-submit`, {
        method: 'POST',
        headers: {
          ...authHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(batchRecord)
      })

      if (submitResponse.ok) {
        if (successCount === devices.length) {
          toast.success(`✅ 成功記錄 ${successCount} 台設備的巡檢數據`)
        } else {
          toast.warning(`⚠️ 已記錄 ${successCount} / ${devices.length} 台設備`)
        }
        await fetchInspectionRecords()
      } else {
        toast.error('提交失敗，請稍後再試')
      }
      
    } catch (error) {
      console.error('Error submitting inspection:', error)
      toast.error('提交失敗，請稍後再試')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Delete inspection record
  const handleDeleteRecord = async (recordId: string) => {
    try {
      const authHeader = await getAuthHeader()
      if (!authHeader) return

      const response = await fetch(`${API_URL}/inspection/batch-records/${recordId}`, {
        method: 'DELETE',
        headers: authHeader
      })

      if (response.ok) {
        toast.success('已刪除巡檢記錄')
        await fetchInspectionRecords()
      } else {
        toast.error('刪除失敗')
      }
    } catch (error) {
      console.error('Error deleting record:', error)
      toast.error('刪除失敗')
    }
  }

  // Export record to CSV
  const handleExportRecord = (record: InspectionRecord) => {
    const headers = ['設備名稱', '設備SN', '溫度(°C)', '濕度(%)', '狀態']
    const rows = record.devices.map(d => [
      d.deviceName,
      d.deviceSn,
      d.temperature.toFixed(1),
      d.humidity.toFixed(1),
      d.status === 'normal' ? '正常' : d.status === 'warning' ? '警示' : '異常'
    ])
    
    const csvContent = [
      `巡檢時間：${formatTimestamp(record.timestamp)}`,
      `巡檢人員：${record.staffId}`,
      `記錄設備：${record.successCount} / ${record.totalDevices} 台`,
      '',
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n')

    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `系統巡檢_${record.staffId}_${record.timestamp.replace(/[:.]/g, '-')}.csv`
    link.click()
    
    toast.success('已匯出巡檢記錄')
  }

  // Format timestamp to Taiwan time
  const formatTimestamp = (isoString: string) => {
    const date = new Date(isoString)
    return date.toLocaleString('zh-TW', { 
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    })
  }

  // Get status badge
  const getStatusBadge = (record: InspectionRecord) => {
    switch (record.status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="w-3 h-3" />
            已完成 {record.successCount} 台記錄
          </span>
        )
      case 'partial':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-yellow-100 text-yellow-700">
            <AlertCircle className="w-3 h-3" />
            部分完成 {record.successCount}/{record.totalDevices}
          </span>
        )
      default:
        return null
    }
  }

  // Authorization screen
  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-teal-50 via-white to-blue-50">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md"
        >
          <div className="bg-white rounded-3xl shadow-xl border border-slate-200 p-8">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring" }}
              className="w-20 h-20 bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg"
            >
              <ClipboardCheck className="w-10 h-10 text-white" />
            </motion.div>

            <h1 className="text-2xl font-bold text-slate-800 text-center mb-2">
              溫控系統巡檢
            </h1>
            <p className="text-slate-500 text-center mb-8">
              請輸入您的員工編號以開始巡檢
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  <User className="w-4 h-4 inline mr-1" />
                  員工編號
                </label>
                <input
                  type="text"
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleAuthorize()}
                  placeholder="請輸入員工編號"
                  className="w-full px-4 py-3 border-2 border-slate-200 rounded-xl focus:border-teal-500 focus:ring-4 focus:ring-teal-100 outline-none transition-all text-lg"
                  autoFocus
                />
              </div>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleAuthorize}
                className="w-full bg-gradient-to-r from-teal-600 to-blue-600 text-white py-3 rounded-xl font-bold shadow-lg hover:shadow-xl transition-all"
              >
                開始巡檢
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    )
  }

  // Main inspection interface
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Page Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-blue-600" />
            溫控系統巡檢
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            記錄所有溫控設備溫度，自動匯整為表格，■員工巡檢時人工確認溫度是否異常，■精準可靠
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setIsAuthorized(false)}
          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium transition-colors"
        >
          更換巡檢員
        </motion.button>
      </div>

      {/* Current Device Temperature Section */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Thermometer className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-800">當前設備溫度</h2>
            <span className="text-sm text-slate-500">({devices.length} 台設備)</span>
          </div>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={fetchCurrentTemperatures}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            重新整理
          </motion.button>
        </div>

        {currentDeviceData.length === 0 ? (
          <div className="text-center py-8 text-slate-400">
            <Thermometer className="w-12 h-12 mx-auto mb-2 opacity-30" />
            <p>尚無設備數據</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {currentDeviceData.map((device) => (
              <motion.div
                key={device.sn}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-slate-50 rounded-xl p-4 border border-slate-200"
              >
                <div className="text-sm text-slate-600 mb-1">{device.name}</div>
                <div className="text-xs text-slate-400 mb-3">SN: {device.sn}</div>
                {device.hasData && device.temperature !== undefined ? (
                  <div className="text-3xl font-bold text-blue-600">
                    {device.temperature.toFixed(1)}
                    <span className="text-lg text-slate-400 ml-1">°C</span>
                  </div>
                ) : (
                  <div className="text-sm text-slate-400 italic">無數據</div>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Inspector Info & Submit Button */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 rounded-xl border border-slate-200 text-sm">
          <User className="w-4 h-4 text-slate-600" />
          <span className="text-slate-500">巡檢員：</span>
          <span className="font-medium text-slate-700">{staffId}（包括 人工檢驗、現場人工檢驗等）</span>
        </div>
        
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleSubmitInspection}
          disabled={isSubmitting || devices.length === 0}
          className="ml-auto flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              記錄中...
            </>
          ) : (
            <>
              <ClipboardCheck className="w-5 h-5" />
              數位記錄
            </>
          )}
        </motion.button>
      </div>

      {/* Inspection Records Section - Compact Design */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-600" />
            <h2 className="text-base font-bold text-slate-800">數位記錄</h2>
            <span className="text-xs text-slate-400">({inspectionRecords.length})</span>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
            </div>
          ) : inspectionRecords.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <ClipboardCheck className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm font-medium">尚無巡檢記錄</p>
              <p className="text-xs mt-1">點擊「數位記錄」以建立巡檢資料</p>
            </div>
          ) : (
            <AnimatePresence>
              {inspectionRecords.map((record, index) => (
                <motion.div
                  key={record.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: index * 0.02 }}
                  className="group hover:bg-slate-50 transition-colors"
                >
                  {/* Compact Single Line */}
                  <div className="px-6 py-3 flex items-center gap-3 text-xs font-mono">
                    {/* Status Dot */}
                    <div className="flex-shrink-0">
                      {record.status === 'completed' ? (
                        <div className="w-2 h-2 rounded-full bg-emerald-500" title="完成" />
                      ) : record.status === 'partial' ? (
                        <div className="w-2 h-2 rounded-full bg-yellow-500" title="部分完成" />
                      ) : (
                        <div className="w-2 h-2 rounded-full bg-red-500" title="失敗" />
                      )}
                    </div>

                    {/* Staff ID */}
                    <div className="flex items-center gap-1 flex-shrink-0 w-20">
                      <User className="w-3 h-3 text-slate-400" />
                      <span className="text-slate-700 truncate">{record.staffId}</span>
                    </div>

                    {/* Timestamp */}
                    <div className="flex items-center gap-1 flex-shrink-0 w-36">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span className="text-slate-500">
                        {new Date(record.timestamp).toLocaleString('zh-TW', {
                          timeZone: 'Asia/Taipei',
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false
                        })}
                      </span>
                    </div>

                    {/* Device Count */}
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Thermometer className="w-3 h-3 text-slate-400" />
                      <span className="text-slate-600">{record.successCount}台</span>
                    </div>

                    {/* Temperature Summary (inline) */}
                    <div className="flex-1 flex items-center gap-2 overflow-x-auto scrollbar-thin">
                      {record.devices.slice(0, 6).map((device, idx) => (
                        <span
                          key={device.deviceSn}
                          className={`px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${
                            device.status === 'abnormal'
                              ? 'bg-red-100 text-red-700'
                              : device.status === 'warning'
                              ? 'bg-yellow-100 text-yellow-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                          title={`${device.deviceName}: ${device.temperature.toFixed(1)}°C`}
                        >
                          {device.deviceName.slice(0, 6)}: {device.temperature.toFixed(1)}°
                        </span>
                      ))}
                      {record.devices.length > 6 && (
                        <span className="text-slate-400 text-xs">+{record.devices.length - 6}</span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <motion.button
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => setExpandedRecordId(expandedRecordId === record.id ? null : record.id)}
                        className="p-1.5 hover:bg-slate-200 rounded transition-colors"
                        title="展開詳情"
                      >
                        {expandedRecordId === record.id ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-600" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-600" />
                        )}
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => handleExportRecord(record)}
                        className="p-1.5 hover:bg-blue-100 rounded transition-colors"
                        title="匯出"
                      >
                        <Download className="w-3.5 h-3.5 text-blue-600" />
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => handleDeleteRecord(record.id)}
                        className="p-1.5 hover:bg-red-100 rounded transition-colors"
                        title="刪除"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      </motion.button>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  <AnimatePresence>
                    {expandedRecordId === record.id && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden bg-slate-50"
                      >
                        <div className="px-6 py-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                          {record.devices.map((device) => (
                            <div
                              key={device.deviceSn}
                              className="bg-white rounded-lg p-2 border border-slate-200"
                            >
                              <div className="text-xs font-medium text-slate-700 truncate mb-1">
                                {device.deviceName}
                              </div>
                              <div className="text-xs text-slate-400 mb-1">SN: {device.deviceSn}</div>
                              <div className="text-lg font-bold text-blue-600">
                                {device.temperature.toFixed(1)}°
                              </div>
                              <div className="text-xs text-slate-500">{device.humidity.toFixed(0)}% RH</div>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
      </div>
    </div>
  )
}