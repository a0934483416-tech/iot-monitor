import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { 
  Package, 
  Plus, 
  Edit, 
  Trash2, 
  X,
  Download,
  Upload,
  AlertCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { projectId } from '../../../utils/supabase/info'
import { motion, AnimatePresence } from 'motion/react'

interface Device {
  id: string
  name: string
  sn: string
  parentDeviceSn?: string
  cardIndex?: number
  cardTotal?: number
  unit: string
  uploadCycle: number
  isActive: boolean
  sortOrder: number
  username?: string
  group?: string
}

interface DeviceGroup {
  id: string
  name: string
  username: string
}

interface DeviceManagementProps {
  onDeviceChange?: () => void
}

interface DeviceGroupRow {
  parentSn: string
  cardCount: number
  cards: Device[]
  primaryCard: Device
  displayName: string
  displayUnit: string
  displayUploadCycle: string
  allActive: boolean
  sortOrder: number
}

const SN_SUFFIX_PATTERN = /^(.*)_(\d+)$/
const COMMA_SPLIT_PATTERN = /[,，]/
const QUICK_UNIT_OPTIONS = ['°C', '%'] as const

function parseCommaSeparatedValues(rawValue: string): string[] {
  return String(rawValue || '')
    .split(COMMA_SPLIT_PATTERN)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function DeviceManagement({ onDeviceChange }: DeviceManagementProps) {
  const [devices, setDevices] = useState<Device[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingDevice, setEditingDevice] = useState<Device | null>(null)
  const [activeTab, setActiveTab] = useState('全部設備')
  const [showImportModal, setShowImportModal] = useState(false)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [selectedDeviceForImport, setSelectedDeviceForImport] = useState('')
  const [groups, setGroups] = useState<DeviceGroup[]>([])
  
  // Form state
  const [formData, setFormData] = useState({
    name: '',
    sn: '',
    cardCount: '1',
    unit: '',
    uploadCycle: '60',
    isActive: true,
    sortOrder: 0,
    username: '',
    group: '',
    storageMode: 'realtime'
  })

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`
  const groupedDeviceRows = useMemo<DeviceGroupRow[]>(() => {
    const normalizedSnSet = new Set(
      devices
        .map((device) => String(device.sn || '').trim())
        .filter(Boolean)
    )
    const inferredBaseCount = new Map<string, number>()

    for (const device of devices) {
      const explicitParent = String(device.parentDeviceSn || '').trim()
      const sn = String(device.sn || '').trim()
      if (explicitParent || !sn) continue

      const suffixMatch = sn.match(SN_SUFFIX_PATTERN)
      if (!suffixMatch || !suffixMatch[1]) continue

      const inferredBase = suffixMatch[1]
      inferredBaseCount.set(inferredBase, (inferredBaseCount.get(inferredBase) || 0) + 1)
    }

    const resolveParentSn = (device: Device): string => {
      const explicitParent = String(device.parentDeviceSn || '').trim()
      if (explicitParent) return explicitParent

      const sn = String(device.sn || '').trim()
      if (!sn) return ''

      const suffixMatch = sn.match(SN_SUFFIX_PATTERN)
      if (!suffixMatch || !suffixMatch[1]) return sn

      const inferredBase = suffixMatch[1]
      const hasBaseSn = normalizedSnSet.has(inferredBase)
      const hasMultipleSiblingCards = (inferredBaseCount.get(inferredBase) || 0) > 1

      if (hasBaseSn || hasMultipleSiblingCards) return inferredBase
      return sn
    }

    const groupedMap = new Map<string, Device[]>()
    for (const device of devices) {
      const parentSn = resolveParentSn(device)
      if (!parentSn) continue
      if (!groupedMap.has(parentSn)) groupedMap.set(parentSn, [])
      groupedMap.get(parentSn)?.push(device)
    }

    const groupedRows = Array.from(groupedMap.entries()).map(([parentSn, cards]) => {
      const sortedCards = [...cards].sort((a, b) => {
        const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER
        const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER
        if (orderA !== orderB) return orderA - orderB

        const cardIndexA = typeof a.cardIndex === 'number' ? a.cardIndex : Number.MAX_SAFE_INTEGER
        const cardIndexB = typeof b.cardIndex === 'number' ? b.cardIndex : Number.MAX_SAFE_INTEGER
        if (cardIndexA !== cardIndexB) return cardIndexA - cardIndexB

        return String(a.sn || '').localeCompare(String(b.sn || ''))
      })

      const primaryCard =
        sortedCards.find((card) => String(card.sn || '').trim() === parentSn) ||
        sortedCards.find((card) => card.cardIndex === 1) ||
        sortedCards[0]

      const uniqueNames = Array.from(
        new Set(
          sortedCards
            .map((card) => String(card.name || '').trim())
            .filter(Boolean)
        )
      )
      const uniqueUnits = Array.from(
        new Set(
          sortedCards
            .map((card) => String(card.unit || '').trim())
            .filter(Boolean)
        )
      )
      const uniqueCycles = Array.from(
        new Set(
          sortedCards
            .map((card) => Number(card.uploadCycle))
            .filter((cycle) => Number.isFinite(cycle) && cycle > 0)
        )
      )

      const displayName =
        uniqueNames.length <= 1
          ? (uniqueNames[0] || primaryCard?.name || parentSn)
          : `${uniqueNames[0]} 等 ${uniqueNames.length} 種卡片`

      return {
        parentSn,
        cardCount: sortedCards.length,
        cards: sortedCards,
        primaryCard,
        displayName,
        displayUnit: uniqueUnits.length > 0 ? uniqueUnits.join(', ') : '-',
        displayUploadCycle: uniqueCycles.length === 1 ? String(uniqueCycles[0]) : uniqueCycles.join(', '),
        allActive: sortedCards.every((card) => card.isActive !== false),
        sortOrder:
          typeof primaryCard?.sortOrder === 'number'
            ? primaryCard.sortOrder
            : Number.MAX_SAFE_INTEGER
      }
    })

    groupedRows.sort((a, b) => a.sortOrder - b.sortOrder)
    return groupedRows
  }, [devices])

  const uniqueDeviceCount = groupedDeviceRows.length

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchDevices = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(API_URL, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to fetch devices')

      const data = await response.json()
      setDevices(Array.isArray(data) ? data : [])
    } catch (error: any) {
      console.error('Error fetching devices:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleQuickUnitInsert = (unitSymbol: string) => {
    setFormData((prev) => {
      const currentRawUnit = String(prev.unit || '')
      const normalizedCurrentUnit = currentRawUnit.trim()

      if (!normalizedCurrentUnit) {
        return { ...prev, unit: unitSymbol }
      }

      const existingUnits = parseCommaSeparatedValues(normalizedCurrentUnit)
      if (existingUnits.includes(unitSymbol)) {
        return prev
      }

      const hasTrailingSeparator = /[,，]\s*$/.test(currentRawUnit)
      const nextUnit = hasTrailingSeparator
        ? `${currentRawUnit}${unitSymbol}`
        : `${currentRawUnit},${unitSymbol}`

      return { ...prev, unit: nextUnit }
    })
  }

  const fetchGroups = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const GROUPS_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/groups`
      const response = await fetch(GROUPS_URL, {
        headers
      })

      if (!response.ok) throw new Error('Failed to fetch groups')

      const result = await response.json()
      setGroups(result.groups || [])
    } catch (error) {
      console.error('Error fetching groups:', error)
    }
  }

  useEffect(() => {
    fetchDevices()
    fetchGroups()
  }, [])

  const handleAddDevice = async () => {
    const normalizedName = formData.name.trim()
    const normalizedSn = formData.sn.trim()
    const normalizedUnit = formData.unit.trim()
    if (!normalizedName || !normalizedSn || !normalizedUnit) {
      toast.error('請填寫所有必填欄位')
      return
    }

    const normalizedCardCount = Number.parseInt(formData.cardCount, 10)
    if (Number.isNaN(normalizedCardCount) || normalizedCardCount < 1 || normalizedCardCount > 20) {
      toast.error('卡片數量需介於 1 到 20 之間')
      return
    }

    const nameList = parseCommaSeparatedValues(normalizedName)
    const unitList = parseCommaSeparatedValues(normalizedUnit)

    if (nameList.length !== 1 && nameList.length !== normalizedCardCount) {
      toast.error(`設備名稱請填 1 個，或剛好 ${normalizedCardCount} 個（以逗號分隔）`)
      return
    }
    if (unitList.length !== 1 && unitList.length !== normalizedCardCount) {
      toast.error(`單位請填 1 個，或剛好 ${normalizedCardCount} 個（以逗號分隔）`)
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: normalizedName,
          nameList,
          sn: normalizedSn,
          cardCount: normalizedCardCount,
          unit: normalizedUnit,
          unitList,
          uploadCycle: parseInt(formData.uploadCycle),
          isActive: formData.isActive,
          sortOrder: formData.sortOrder,
          username: formData.username,
          group: formData.group
        })
      })

      const result = await response.json()

      if (!response.ok) {
        // Show specific error message from server
        toast.error(result.error || '設備新增失敗')
        return
      }

      const createdCount = typeof result?.createdCount === 'number' ? result.createdCount : 1
      if (createdCount > 1) {
        toast.success(`設備新增成功，已建立 ${createdCount} 張卡片`)
      } else {
        toast.success('設備新增成功')
      }
      setShowAddModal(false)
      resetForm()
      fetchDevices()
      if (onDeviceChange) onDeviceChange()
    } catch (error: any) {
      console.error('Error creating device:', error)
      toast.error('設備新增失敗：' + (error.message || '未知錯誤'))
    }
  }

  const handleUpdateDevice = async () => {
    if (!editingDevice || !formData.name || !formData.sn || !formData.unit) {
      toast.error('請填寫所有必填欄位')
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_URL}/${editingDevice.id}`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: formData.name,
          sn: formData.sn,
          unit: formData.unit,
          uploadCycle: parseInt(formData.uploadCycle),
          isActive: formData.isActive,
          sortOrder: formData.sortOrder,
          username: formData.username,
          group: formData.group
        })
      })

      if (!response.ok) throw new Error('Failed to update device')

      toast.success('設備更新成功')
      setEditingDevice(null)
      resetForm()
      fetchDevices()
      if (onDeviceChange) onDeviceChange()
    } catch (error) {
      toast.error('設備更新失敗')
    }
  }

  const handleDeleteDevice = async (deviceGroup: DeviceGroupRow) => {
    const confirmMessage =
      deviceGroup.cardCount > 1
        ? `確定要刪除此設備嗎？將會一併刪除 ${deviceGroup.cardCount} 張關聯卡片。`
        : '確定要刪除此設備嗎？'
    if (!confirm(confirmMessage)) return

    const shouldPurgeSupabaseData = confirm(
      '是否要一併刪除該設備相關資料（歷史紀錄/告警紀錄）？\n按「確定」= 一併刪除，按「取消」= 只刪設備。'
    )

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const deleteUrl = new URL(`${API_URL}/${encodeURIComponent(deviceGroup.parentSn)}`)
      if (shouldPurgeSupabaseData) {
        deleteUrl.searchParams.set('purgeSupabaseData', 'true')
      }

      const response = await fetch(deleteUrl.toString(), {
        method: 'DELETE',
        headers: headers
      })

      const result = await response.json()
      if (!response.ok) throw new Error(result?.error || 'Failed to delete device')

      const deletedCount = typeof result?.deletedCount === 'number' ? result.deletedCount : deviceGroup.cardCount
      const supabaseCleanup = result?.supabaseCleanup
      if (deletedCount > 1) {
        toast.success(`設備刪除成功，已刪除 ${deletedCount} 張卡片`)
      } else {
        toast.success('設備刪除成功')
      }

      if (shouldPurgeSupabaseData) {
        if (supabaseCleanup?.success === false) {
          toast.error('設備已刪除，但相關資料清理部分失敗，請稍後重試')
        } else {
          const cleanedKeyCount = Number(supabaseCleanup?.deletedKeyCount || 0)
          toast.success(`該設備相關資料已一併清理（${cleanedKeyCount} 筆）`)
        }
      }

      fetchDevices()
      if (onDeviceChange) onDeviceChange()
    } catch (error: any) {
      toast.error('設備刪除失敗：' + (error?.message || '未知錯誤'))
    }
  }

  const resetForm = () => {
    setFormData({
      name: '',
      sn: '',
      cardCount: '1',
      unit: '',
      uploadCycle: '60',
      isActive: true,
      sortOrder: 0,
      username: '',
      group: '',
      storageMode: 'realtime'
    })
  }

  const openEditModal = (device: Device) => {
    setEditingDevice(device)
    setFormData({
      name: device.name,
      sn: device.sn,
      cardCount: '1',
      unit: device.unit,
      uploadCycle: device.uploadCycle.toString(),
      isActive: device.isActive,
      sortOrder: device.sortOrder,
      username: device.username || '',
      group: device.group || '',
      storageMode: 'realtime'
    })
  }

  const filteredDeviceGroups = groupedDeviceRows.filter(() => {
    if (activeTab === '全部設備') return true
    // Since we removed group from the data structure, show all devices for now
    return true
  })

  const tabs = [
    { name: '全部設備', count: uniqueDeviceCount }
  ]

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file && file.type === 'text/csv') {
      setImportFile(file)
    } else {
      toast.error('請選擇有效的CSV檔案')
      setImportFile(null)
    }
  }

  const downloadSampleCSV = () => {
    const csvContent = `timestamp,value
2026-03-10 14:30:00,25.5
2026-03-10 14:31:00,26.0
2026-03-10 14:32:00,25.8
2026-03-10 14:33:00,26.2
2026-03-10 14:34:00,25.9`
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', '範例.csv')
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    
    toast.success('範例CSV已下載')
  }

  const handleImportHistoryData = async () => {
    if (!importFile || !selectedDeviceForImport) {
      toast.error('請選擇設備和CSV檔案')
      return
    }

    setIsImporting(true)
    const formDataToSend = new FormData()
    formDataToSend.append('file', importFile)
    formDataToSend.append('sn', selectedDeviceForImport)

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const IMPORT_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/import-history`

      const response = await fetch(IMPORT_URL, {
        method: 'POST',
        headers: {
          ...headers
        },
        body: formDataToSend
      })

      const result = await response.json()

      if (!response.ok) {
        // Show specific error message from server
        toast.error(result.error || '歷史數據匯入失敗')
        return
      }

      toast.success(`成功匯入 ${result.recordsImported || 0} 筆歷史數據`)
      setShowImportModal(false)
      setImportFile(null)
      setSelectedDeviceForImport('')
      if (onDeviceChange) onDeviceChange()
    } catch (error: any) {
      console.error('Error importing history data:', error)
      toast.error('歷史數據匯入失敗：' + (error.message || '未知錯誤'))
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Page Header */}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
          <Package className="w-8 h-8 text-teal-600" />
          設備管理
        </h1>
        <p className="text-slate-500 ml-11">實體 MQTT 設備卡片監測項目</p>
      </div>

      {/* Tab Section */}
      <div className="bg-white p-6 rounded-2xl shadow-sm shadow-slate-200/50 border border-slate-100">
        <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Package className="w-5 h-5 text-teal-600" />
          項目與設備管理
        </h2>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          {tabs.map((tab) => (
            <button
              key={tab.name}
              onClick={() => setActiveTab(tab.name)}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                activeTab === tab.name
                  ? 'bg-teal-500 text-white shadow-md'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.name} ({tab.count})
            </button>
          ))}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3 mb-6">
          <button
            onClick={() => setShowImportModal(true)}
            className="bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 shadow-md shadow-purple-200 transition-all active:scale-95"
          >
            <Download className="w-4 h-4" />
            匯入歷史數據 (.CSV)
          </button>
          <button 
            onClick={() => setShowAddModal(true)}
            className="bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 shadow-md shadow-emerald-200 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            新增設備
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          主設備數：{uniqueDeviceCount}，卡片數：{devices.length}
        </p>

        {/* Device Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">設備名稱</th>
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">主設備SN</th>
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">卡片數</th>
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">單位</th>
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">上傳週期(秒)</th>
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">狀態</th>
                <th className="text-left px-6 py-4 text-sm font-bold text-slate-700">操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredDeviceGroups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-400">
                    <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">尚無設備數據</p>
                    <p className="text-sm mt-1">請點擊「新增設備」開始建立</p>
                  </td>
                </tr>
              ) : (
                filteredDeviceGroups.map((deviceGroup, index) => (
                  <tr 
                    key={deviceGroup.parentSn}
                    className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${
                      index % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'
                    }`}
                  >
                    <td className="px-6 py-4 text-slate-700 font-medium">{deviceGroup.displayName}</td>
                    <td className="px-6 py-4 text-slate-600 font-mono">{deviceGroup.parentSn}</td>
                    <td className="px-6 py-4 text-slate-600">{deviceGroup.cardCount}</td>
                    <td className="px-6 py-4 text-slate-600">{deviceGroup.displayUnit}</td>
                    <td className="px-6 py-4 text-slate-600">{deviceGroup.displayUploadCycle || '-'}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                        deviceGroup.allActive
                          ? 'bg-emerald-100 text-emerald-600'
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        {deviceGroup.allActive ? '啟用' : (deviceGroup.cardCount > 1 ? '部分停用' : '停用')}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={() => openEditModal(deviceGroup.primaryCard)}
                          className="p-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors"
                          title={deviceGroup.cardCount > 1 ? '編輯主卡片設定' : '編輯設備'}
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDeleteDevice(deviceGroup)}
                          className="p-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
                          title={deviceGroup.cardCount > 1 ? '刪除整台設備（含所有關聯卡片）' : '刪除設備'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Info Section */}
        <div className="mt-6 bg-gradient-to-r from-teal-50/50 to-emerald-50/50 border border-teal-100 rounded-xl p-4 flex gap-3 items-start">
          <AlertCircle className="w-5 h-5 text-teal-500 shrink-0 mt-0.5" />
          <div className="text-sm text-slate-600 space-y-1">
            <p className="font-bold text-teal-800">系統提示：</p>
            <ul className="space-y-1 list-disc list-inside marker:text-teal-400">
              <li>卡片顯示不會被即時顯示的數據</li>
              <li>更新：請至「溫度」與「清潔記錄」查看與回報設定的數據與回覆 {`- `}若想修改此頁資料的回傳週期 {`>`} 可自行編輯數據檔案或同步</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <AnimatePresence>
        {(showAddModal || editingDevice) && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
            >
              <div className="p-6">
                {/* Modal Header */}
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-2xl font-bold text-slate-800">
                    {editingDevice ? '編輯設備卡片' : '新增設備卡片'}
                  </h2>
                  <button 
                    onClick={() => {
                      setShowAddModal(false)
                      setEditingDevice(null)
                      resetForm()
                    }}
                    className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-sm text-slate-500 mb-6">填寫設備的基本資訊（標記格式）</p>

                {/* Form */}
                <div className="space-y-5">
                  {/* Device Name */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      設備名稱 <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder={editingDevice ? '例如：溫度感測器' : '例如：溫度,濕度'}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                    />
                    {!editingDevice && (
                      <p className="text-xs text-slate-500 mt-2">
                        建立多張卡片時，可用逗號分隔名稱（例如：溫度,濕度）。若填多個名稱，數量需與卡片數量相同。
                      </p>
                    )}
                  </div>

                  {/* Device SN */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      設備號(SN) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.sn}
                      onChange={(e) => setFormData({ ...formData, sn: e.target.value })}
                      placeholder="例如：SN-001"
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                    />
                    <p className="text-xs text-slate-500 mt-2">
                      設備號是數據的唯一標籤，若建立多張卡片會自動產生後綴（例如：111、111_2、111_3）
                    </p>
                  </div>

                  {!editingDevice && (
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        建立卡片數量 <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={formData.cardCount}
                        onChange={(e) => setFormData({ ...formData, cardCount: e.target.value })}
                        placeholder="1"
                        className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                      />
                      <p className="text-xs text-slate-500 mt-2">
                        例如輸入 3，會建立 3 張卡片，並歸屬同一主設備 SN。
                      </p>
                    </div>
                  )}

                  {/* Unit */}
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <label className="block text-sm font-bold text-slate-700">
                        單位 <span className="text-red-500">*</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {QUICK_UNIT_OPTIONS.map((unitSymbol) => (
                          <button
                            key={unitSymbol}
                            type="button"
                            onClick={() => handleQuickUnitInsert(unitSymbol)}
                            className="px-2.5 py-1 text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
                          >
                            {unitSymbol}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={formData.unit}
                      onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                      placeholder={editingDevice ? '例如：°C' : '例如：°C,%'}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                    />
                    {!editingDevice && (
                      <p className="text-xs text-slate-500 mt-2">
                        可用逗號分隔單位（例如：°C,%）。若填多個單位，數量需與卡片數量相同。
                      </p>
                    )}
                  </div>

                  {/* Upload Interval */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      上傳周期(秒) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={formData.uploadCycle}
                      onChange={(e) => setFormData({ ...formData, uploadCycle: e.target.value })}
                      placeholder="60"
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                    />
                    <p className="text-xs text-slate-500 mt-2">系統將根據此週期間隔自動儲存全筆數據</p>
                  </div>

                  {/* Group */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">所屬項目</label>
                    <select
                      value={formData.group}
                      onChange={(e) => setFormData({ ...formData, group: e.target.value })}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                    >
                      <option value="">未分組</option>
                      {groups.map((group) => (
                        <option key={group.id} value={group.name}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-500 mt-2">選擇設備所屬的分組，可在項目監控中篩選顯示</p>
                  </div>

                  {/* Storage Mode */}
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-6 h-6 bg-gradient-to-br from-blue-500 to-teal-500 rounded flex items-center justify-center">
                        <Package className="w-4 h-4 text-white" />
                      </div>
                      <h3 className="font-bold text-slate-800">歷史數據存儲設置</h3>
                    </div>

                    <div className="space-y-3">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="radio"
                          name="storageMode"
                          value="realtime"
                          checked={formData.storageMode === 'realtime'}
                          onChange={(e) => setFormData({ ...formData, storageMode: 'realtime' })}
                          className="mt-1"
                        />
                        <div>
                          <div className="font-medium text-slate-700">即時記錄（保存所有數據）</div>
                        </div>
                      </label>

                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="radio"
                          name="storageMode"
                          value="interval"
                          checked={formData.storageMode === 'interval'}
                          onChange={(e) => setFormData({ ...formData, storageMode: 'interval' })}
                          className="mt-1"
                        />
                        <div>
                          <div className="font-medium text-slate-700">間隔保存（節省存儲空間）</div>
                        </div>
                      </label>

                      <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                        <p className="text-xs text-yellow-800 font-medium flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            <strong>說明：</strong><br />
                            • 卡片顯示不會被即時顯示的數據<br />
                            • 間隔保存建議選擇是否存儲全記錄
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="flex gap-3 mt-6">
                  <button
                    onClick={() => {
                      setShowAddModal(false)
                      setEditingDevice(null)
                      resetForm()
                    }}
                    className="flex-1 px-4 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl transition-colors"
                  >
                    取消
                  </button>
                  <button
                    onClick={editingDevice ? handleUpdateDevice : handleAddDevice}
                    className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white font-bold rounded-xl shadow-md shadow-teal-200 transition-all"
                  >
                    {editingDevice ? '更新' : '儲存'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Modal */}
      <AnimatePresence>
        {showImportModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
            >
              <div className="p-6">
                {/* Modal Header */}
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-2xl font-bold text-slate-800">
                    匯入設備歷史數據
                  </h2>
                  <button 
                    onClick={() => {
                      setShowImportModal(false)
                      setImportFile(null)
                    }}
                    className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-sm text-slate-500 mb-6">上傳 CSV 檔案以批量匯入 A 設備的歷史數據（支持 10,000 筆以內）</p>

                {/* Form */}
                <div className="space-y-5">
                  {/* Device Selection */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      選擇設備
                    </label>
                    <select
                      value={selectedDeviceForImport}
                      onChange={(e) => setSelectedDeviceForImport(e.target.value)}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent bg-slate-50"
                    >
                      <option value="">請選擇設備</option>
                      {devices.map((device) => (
                        <option key={device.id} value={device.sn}>
                          {device.name} ({device.sn})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* CSV Format Info */}
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                    <h3 className="text-sm font-bold text-blue-900 mb-3 flex items-center gap-2">
                      <Package className="w-4 h-4" />
                      CSV 格式要求
                    </h3>
                    <div className="text-xs text-blue-800 space-y-2">
                      <ul className="list-disc list-inside space-y-1 ml-2">
                        <li>必須包含兩個欄位：<code className="bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-mono">timestamp</code> 和 <code className="bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-mono">value</code></li>
                        <li>時間格式支持：<code className="bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-mono">YYYY-MM-DD HH:mm:ss</code> 或 <code className="bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-mono">YYYY/MM/DD HH:mm:ss</code></li>
                        <li>數值欄位必須為數字</li>
                        <li>建議單次上傳不超過 10,000 筆</li>
                      </ul>
                      
                      <button
                        onClick={downloadSampleCSV}
                        className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-lg transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        下載範例 CSV
                      </button>
                    </div>
                  </div>

                  {/* File Upload */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      選擇 CSV 檔案
                    </label>
                    <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:border-purple-400 transition-colors">
                      <input
                        type="file"
                        accept=".csv"
                        onChange={handleImportFileChange}
                        className="hidden"
                        id="csv-upload"
                      />
                      <label htmlFor="csv-upload" className="cursor-pointer">
                        {importFile ? (
                          <div className="flex flex-col items-center gap-2">
                            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                              <Package className="w-6 h-6 text-green-600" />
                            </div>
                            <div>
                              <p className="text-sm font-bold text-slate-700">已選擇</p>
                              <p className="text-xs text-green-600 mt-1">{importFile.name}</p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault()
                                setImportFile(null)
                              }}
                              className="text-xs text-red-500 hover:text-red-600 underline mt-1"
                            >
                              移除檔案
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-2">
                            <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center">
                              <Upload className="w-6 h-6 text-slate-400" />
                            </div>
                            <div>
                              <p className="text-sm font-bold text-slate-700">選擇檔案</p>
                              <p className="text-xs text-slate-500 mt-1">未選擇任何檔案</p>
                            </div>
                          </div>
                        )}
                      </label>
                    </div>
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="flex gap-3 mt-6">
                  <button
                    onClick={() => {
                      setShowImportModal(false)
                      setImportFile(null)
                    }}
                    className="flex-1 px-4 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl transition-colors"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleImportHistoryData}
                    className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white font-bold rounded-xl shadow-md shadow-teal-200 transition-all"
                    disabled={!importFile || isImporting}
                  >
                    {isImporting ? '匯入中...' : '匯入'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
