import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Search, Eye, Trash2, Pause, Play, RefreshCw, Database, AlertCircle, CheckCircle } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'
import { toast } from 'sonner'

interface Device {
  id: string
  name: string
  sn: string
  unit: string
  uploadInterval: number
  group: string
  owner: string
  storageMode: 'realtime' | 'interval'
  created_at: string
  isActive?: boolean
  isOnline?: boolean
  lastDataTime?: string
}

export function DataManagement() {
  const [devices, setDevices] = useState<Device[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [accountFilter, setAccountFilter] = useState('')
  const [uniqueAccounts, setUniqueAccounts] = useState<string[]>([])
  const [selectedDevice, setSelectedDevice] = useState<Device | null>(null)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [dataCountMap, setDataCountMap] = useState<Record<string, number | null>>({})

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  // 取得過去 5 天的日期字串 (UTC+8)
  const getLast5Days = (): string[] => {
    const days: string[] = []
    for (let i = 0; i < 5; i++) {
      const d = new Date(Date.now() + 8 * 60 * 60 * 1000 - i * 86400000)
      days.push(d.toISOString().split('T')[0])
    }
    return days
  }

  const fetchDataCounts = async (deviceList: Device[], headers: Record<string, string>) => {
    const dates = getLast5Days()
    const results: Record<string, number | null> = {}

    await Promise.all(
      deviceList.map(async (device) => {
        try {
          const counts = await Promise.all(
            dates.map(async (date) => {
              // 資料管理統一彙總所有帳號，避免因帳號維度導致筆數顯示為 0
              const res = await fetch(`${API_URL}/history/${device.sn}/${date}?ownerUsername=all`, { headers })
              if (!res.ok) return 0
              const data = await res.json()
              return Array.isArray(data) ? data.length : 0
            })
          )
          results[device.sn] = counts.reduce((a, b) => a + b, 0)
        } catch {
          results[device.sn] = null
        }
      })
    )

    setDataCountMap(results)
  }

  const fetchAllDevices = async () => {
    try {
      setIsLoading(true)
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_URL}/data-management/devices`, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) {
        throw new Error('Failed to fetch devices')
      }

      const data = await response.json()
      const deviceList: Device[] = data.devices || []
      setDevices(deviceList)

      // Extract unique accounts
      const accounts = Array.from(new Set(deviceList.map((d: Device) => d.owner))).filter(Boolean) as string[]
      setUniqueAccounts(accounts.sort())

      // 非同步查詢 5 天數據筆數
      fetchDataCounts(deviceList, headers)

    } catch (error: any) {
      console.error('Error fetching devices:', error)
      toast.error('載入設備失敗')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchAllDevices()
  }, [])

  const handleToggleDeviceStatus = async (device: Device) => {
    try {
      const newStatus = !device.isActive
      const headers = await getAuthHeader()
      if (!headers) return

      // Use SN as the device identifier
      const response = await fetch(`${API_URL}/data-management/devices/${device.sn}/toggle`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ isActive: newStatus })
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Toggle device failed:', errorData)
        throw new Error(errorData.error || 'Failed to toggle device status')
      }

      toast.success(newStatus ? '設備已恢復數據收集' : '設備已暫停數據收集')
      fetchAllDevices()
    } catch (error: any) {
      console.error('Error toggling device status:', error)
      toast.error('操作失敗: ' + (error.message || '未知錯誤'))
    }
  }

  const handleDeleteDevice = async (device: Device) => {
    if (!confirm(`確定要刪除設備「${device.name}」（SN: ${device.sn}）嗎？\n\n此操作將永久刪除該設備及其所有數據，無法恢復！`)) {
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      // Use SN as the device identifier
      const response = await fetch(`${API_URL}/data-management/devices/${device.sn}`, {
        method: 'DELETE',
        headers: headers
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Delete device failed:', errorData)
        throw new Error(errorData.error || 'Failed to delete device')
      }

      toast.success('設備已刪除')
      fetchAllDevices()
    } catch (error: any) {
      console.error('Error deleting device:', error)
      toast.error('刪除失敗: ' + (error.message || '未知錯誤'))
    }
  }

  const handleViewDetails = (device: Device) => {
    setSelectedDevice(device)
    setShowDetailModal(true)
  }

  // Filter devices
  const filteredDevices = devices.filter(device => {
    const matchesSearch = 
      device.sn.toLowerCase().includes(searchQuery.toLowerCase()) ||
      device.name.toLowerCase().includes(searchQuery.toLowerCase())
    
    const matchesAccount = !accountFilter || device.owner === accountFilter

    return matchesSearch && matchesAccount
  })

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gradient-to-r from-blue-600 to-cyan-600 rounded-xl p-6 text-white shadow-lg"
      >
        <div className="flex items-center gap-3 mb-2">
          <Database className="w-8 h-8" />
          <h1 className="text-2xl font-bold">資料管理</h1>
        </div>
        <p className="text-blue-100">管理所有帳號的設備數據，包括暫停收集、刪除設備等操作</p>
      </motion.div>

      {/* Filters */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-white rounded-xl shadow-md p-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Search */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              搜尋設備
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="輸入設備 SN 或名稱..."
                className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>

          {/* Account Filter */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              篩選帳號
            </label>
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="">所有帳號</option>
              {uniqueAccounts.map(account => (
                <option key={account} value={account}>{account}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-slate-600">
            共 <span className="font-semibold text-blue-600">{filteredDevices.length}</span> 個設備
            {accountFilter && ` (帳號: ${accountFilter})`}
          </div>
          <button
            onClick={fetchAllDevices}
            className="flex items-center gap-2 px-4 py-2 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            重新整理
          </button>
        </div>
      </motion.div>

      {/* Device List */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-white rounded-xl shadow-md overflow-hidden"
      >
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
          </div>
        ) : filteredDevices.length === 0 ? (
          <div className="text-center py-12">
            <Database className="w-16 h-16 text-slate-300 mx-auto mb-4" />
            <p className="text-slate-500">沒有找到設備</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    設備 SN
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    設備名稱
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    所屬帳號
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    專案/群組
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    單位
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    上傳間隔
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    運行狀態
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    連線狀態
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    近5天數據筆數
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                <AnimatePresence mode="popLayout">
                  {filteredDevices.map((device, index) => (
                    <motion.tr
                      key={device.sn}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      transition={{ delay: index * 0.03 }}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-mono font-medium text-slate-900">
                          {device.sn}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-slate-900">{device.name}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-slate-600">{device.owner}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-slate-600">{device.group}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-slate-600">{device.unit}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-slate-600">{device.uploadInterval}秒</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {device.isActive === true ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                            <CheckCircle className="w-3.5 h-3.5" />
                            運行中
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                            <AlertCircle className="w-3.5 h-3.5" />
                            已暫停
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {device.isOnline === true ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            <CheckCircle className="w-3.5 h-3.5" />
                            在線
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
                            <AlertCircle className="w-3.5 h-3.5" />
                            離線
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {dataCountMap[device.sn] === undefined ? (
                          <div className="w-5 h-5 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                        ) : dataCountMap[device.sn] === null ? (
                          <span className="text-sm text-slate-400">—</span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">
                            {dataCountMap[device.sn]?.toLocaleString()} 筆
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleViewDetails(device)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                            title="���看詳情"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleDeviceStatus(device)}
                            className={`p-1.5 rounded transition-colors ${
                              device.isActive === true
                                ? 'text-orange-600 hover:bg-orange-50'
                                : 'text-green-600 hover:bg-green-50'
                            }`}
                            title={device.isActive === true ? '暫停數據收集' : '恢復數據收集'}
                          >
                            {device.isActive === true ? (
                              <Pause className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            onClick={() => handleDeleteDevice(device)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded transition-colors"
                            title="刪除設備"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}
      </motion.div>

      {/* Device Detail Modal */}
      <AnimatePresence>
        {showDetailModal && selectedDevice && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
            onClick={() => setShowDetailModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sticky top-0 bg-gradient-to-r from-blue-600 to-cyan-600 text-white p-6 rounded-t-xl">
                <h2 className="text-xl font-bold">設備詳細資訊</h2>
              </div>

              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div key="sn">
                    <label className="block text-sm font-medium text-slate-500 mb-1">設備 SN</label>
                    <div className="text-base font-mono font-semibold text-slate-900">{selectedDevice.sn}</div>
                  </div>
                  <div key="name">
                    <label className="block text-sm font-medium text-slate-500 mb-1">設備名稱</label>
                    <div className="text-base text-slate-900">{selectedDevice.name}</div>
                  </div>
                  <div key="owner">
                    <label className="block text-sm font-medium text-slate-500 mb-1">所屬帳號</label>
                    <div className="text-base text-slate-900">{selectedDevice.owner}</div>
                  </div>
                  <div key="group">
                    <label className="block text-sm font-medium text-slate-500 mb-1">專案/群組</label>
                    <div className="text-base text-slate-900">{selectedDevice.group}</div>
                  </div>
                  <div key="unit">
                    <label className="block text-sm font-medium text-slate-500 mb-1">單位</label>
                    <div className="text-base text-slate-900">{selectedDevice.unit}</div>
                  </div>
                  <div key="interval">
                    <label className="block text-sm font-medium text-slate-500 mb-1">上傳間隔</label>
                    <div className="text-base text-slate-900">{selectedDevice.uploadInterval} 秒</div>
                  </div>
                  <div key="storage">
                    <label className="block text-sm font-medium text-slate-500 mb-1">存儲模式</label>
                    <div className="text-base text-slate-900">
                      {selectedDevice.storageMode === 'realtime' ? '即時存儲' : '間隔存儲'}
                    </div>
                  </div>
                  <div key="status">
                    <label className="block text-sm font-medium text-slate-500 mb-1">運行狀態</label>
                    <div className="text-base text-slate-900">
                      {selectedDevice.isActive === true ? (
                        <span className="text-green-600 font-medium">運行中</span>
                      ) : (
                        <span className="text-gray-600 font-medium">已暫停</span>
                      )}
                    </div>
                  </div>
                  <div key="online">
                    <label className="block text-sm font-medium text-slate-500 mb-1">連線狀態</label>
                    <div className="text-base text-slate-900">
                      {selectedDevice.isOnline === true ? (
                        <span className="text-blue-600 font-medium">在線</span>
                      ) : (
                        <span className="text-red-600 font-medium">離線</span>
                      )}
                    </div>
                  </div>
                  <div key="created" className="col-span-2">
                    <label className="block text-sm font-medium text-slate-500 mb-1">創建時間</label>
                    <div className="text-base text-slate-900">
                      {new Date(selectedDevice.created_at).toLocaleString('zh-TW')}
                    </div>
                  </div>
                  {selectedDevice.lastDataTime && (
                    <div key="lastdata" className="col-span-2">
                      <label className="block text-sm font-medium text-slate-500 mb-1">最後數據時間</label>
                      <div className="text-base text-slate-900">
                        {new Date(selectedDevice.lastDataTime).toLocaleString('zh-TW')}
                      </div>
                    </div>
                  )}
                  <div key="id" className="col-span-2">
                    <label className="block text-sm font-medium text-slate-500 mb-1">設備 ID</label>
                    <div className="text-sm font-mono text-slate-600 break-all">{selectedDevice.id}</div>
                  </div>
                </div>
              </div>

              <div className="sticky bottom-0 bg-slate-50 px-6 py-4 rounded-b-xl flex justify-end gap-3">
                <button
                  onClick={() => setShowDetailModal(false)}
                  className="px-4 py-2 text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  關閉
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
