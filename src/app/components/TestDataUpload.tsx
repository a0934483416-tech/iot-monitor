import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { toast } from 'sonner'
import { UploadCloud, CheckCircle, AlertCircle, Info } from 'lucide-react'
import { projectId } from '../../../utils/supabase/info'

interface Device {
  id: string
  name: string
  sn: string
  unit: string
  uploadInterval: number
  uploadCycle?: number
  group: string
  storageMode: 'realtime' | 'interval'
  created_at: string
}

export function TestDataUpload() {
  const [devices, setDevices] = useState<Device[]>([])
  const [selectedDeviceSn, setSelectedDeviceSn] = useState('')
  const [testValue, setTestValue] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadHistory, setUploadHistory] = useState<Array<{
    deviceName: string
    value: string
    unit: string
    timestamp: string
    status: 'success' | 'error'
  }>>([])

  const DEVICES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`
  const IOT_DATA_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/iot-data`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  useEffect(() => {
    fetchDevices()
  }, [])

  const fetchDevices = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(DEVICES_URL, {
        method: 'GET',
        headers: headers
      })

      if (response.status === 401) {
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!response.ok) {
        throw new Error(`Failed to fetch devices: ${response.status}`)
      }

      const data = await response.json()
      setDevices(Array.isArray(data) ? data : [])
      
      if (data.length > 0 && !selectedDeviceSn) {
        setSelectedDeviceSn(data[0].sn)
      }
    } catch (error: any) {
      console.error('Error fetching devices:', error.message || error)
      toast.error('無法載入設備列表')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!selectedDeviceSn || !testValue) {
      toast.error('請輸入完整資料')
      return
    }

    setIsSubmitting(true)

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const selectedDevice = devices.find(d => d.sn === selectedDeviceSn)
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
      
      // Add to upload history
      setUploadHistory(prev => [{
        deviceName: selectedDevice.name,
        value: testValue,
        unit: selectedDevice.unit,
        timestamp: new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }),
        status: 'success'
      }, ...prev.slice(0, 9)]) // Keep last 10 records
      
      // Clear form
      setTestValue('')
    } catch (error) {
      console.error('Error uploading test data:', error)
      toast.error('上傳失敗，請重試')
      
      const selectedDevice = devices.find(d => d.sn === selectedDeviceSn)
      setUploadHistory(prev => [{
        deviceName: selectedDevice?.name || '未知設備',
        value: testValue,
        unit: selectedDevice?.unit || '',
        timestamp: new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }),
        status: 'error'
      }, ...prev.slice(0, 9)])
    } finally {
      setIsSubmitting(false)
    }
  }

  const selectedDevice = devices.find(d => d.sn === selectedDeviceSn)

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Page Header */}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
          <UploadCloud className="w-8 h-8 text-teal-600" />
          模擬數據上傳
        </h1>
        <p className="text-slate-500 ml-11">測試設備數據上傳功能，模擬 IoT 設備傳送數據</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Form */}
        <div className="bg-white rounded-2xl shadow-sm shadow-slate-200/50 border border-slate-100 p-6">
          <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-teal-600" />
            上傳測試數據
          </h2>

          {devices.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              <AlertCircle className="w-12 h-12 mb-3 text-slate-300" />
              <p className="font-medium">目前沒有可用設備</p>
              <p className="text-sm opacity-70">請前往設備管理新增設備</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Device Select */}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  選擇設備
                </label>
                <select
                  value={selectedDeviceSn}
                  onChange={(e) => setSelectedDeviceSn(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                >
                  {devices.map(device => (
                    <option key={device.sn} value={device.sn}>
                      {device.name} (SN: {device.sn})
                    </option>
                  ))}
                </select>
              </div>

              {/* Device Info Card */}
              {selectedDevice && (
                <div className="bg-gradient-to-br from-teal-50 to-emerald-50 border border-teal-100 rounded-xl p-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-slate-500 block mb-1">設備名稱</span>
                      <span className="font-bold text-slate-800">{selectedDevice.name}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-1">SN 號碼</span>
                      <span className="font-mono font-bold text-slate-800">{selectedDevice.sn}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-1">數值單位</span>
                      <span className="font-bold text-slate-800">{selectedDevice.unit}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-1">上傳週期</span>
                      <span className="font-bold text-slate-800">{selectedDevice.uploadCycle || 60} 秒</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Value Input */}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  數值 {selectedDevice && <span className="text-slate-400 font-normal">({selectedDevice.unit})</span>}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={testValue}
                  onChange={(e) => setTestValue(e.target.value)}
                  placeholder="請輸入數值"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all text-lg font-mono"
                  disabled={isSubmitting}
                />
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting || !testValue}
                className="w-full px-6 py-3 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 disabled:from-slate-300 disabled:to-slate-400 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <UploadCloud className="w-5 h-5" />
                {isSubmitting ? '上傳中...' : '上傳數據'}
              </button>
            </form>
          )}
        </div>

        {/* Upload History */}
        <div className="bg-white rounded-2xl shadow-sm shadow-slate-200/50 border border-slate-100 p-6">
          <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-teal-600" />
            上傳歷史記錄
          </h2>

          {uploadHistory.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400">
              <Info className="w-12 h-12 mb-3 text-slate-300" />
              <p className="font-medium">尚無上傳記錄</p>
              <p className="text-sm opacity-70">上傳數據後將顯示於此</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {uploadHistory.map((record, index) => (
                <div
                  key={index}
                  className={`p-4 rounded-xl border transition-all ${
                    record.status === 'success'
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-red-50/50 border-red-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {record.status === 'success' ? (
                          <CheckCircle className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-red-600" />
                        )}
                        <span className="font-bold text-slate-800">{record.deviceName}</span>
                      </div>
                      <div className="text-sm text-slate-600 space-y-0.5">
                        <div>
                          數值：<span className="font-mono font-bold">{record.value} {record.unit}</span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {record.timestamp}
                        </div>
                      </div>
                    </div>
                    <div className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                      record.status === 'success'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-red-100 text-red-700'
                    }`}>
                      {record.status === 'success' ? '成功' : '失敗'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Info Footer */}
      <div className="bg-gradient-to-r from-teal-50/50 to-emerald-50/50 border border-teal-100 rounded-2xl p-6 flex gap-5 items-start">
        <div className="shrink-0 mt-0.5 p-2 bg-white rounded-xl shadow-sm border border-teal-100">
          <Info className="w-5 h-5 text-teal-500" />
        </div>
        <div className="space-y-3 text-sm text-slate-600">
          <p className="font-bold text-teal-800 flex items-center gap-2">
            使用說明
          </p>
          <ul className="space-y-2 list-disc list-inside marker:text-teal-400 pl-1">
            <li>此功能用於測試 IoT 設備數據上傳流程，無需實際硬體即可模擬數據。</li>
            <li>選擇設備後，輸入數值並點擊「上傳數據」按鈕。</li>
            <li>上傳的數據將即時顯示在「項目監控」頁面，並記錄到歷史數據庫中。</li>
            <li>如果設置了異常告警規則，超過上下限的數值將觸發告警通知。</li>
            <li>右側顯示最近 10 筆上傳記錄，包含成功和失敗狀態。</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
