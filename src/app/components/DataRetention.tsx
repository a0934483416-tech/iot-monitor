import React, { useState, useEffect } from 'react'
import { motion } from 'motion/react'
import { Database, Trash2, RefreshCw, Info, Calendar, HardDrive, AlertTriangle, CheckCircle, Clock } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'
import { toast } from 'sonner'

interface RetentionSettings {
  retentionDays: number
  retentionYears: string
  cutoffDate: string
}

interface RetentionStatistics {
  totalRecords: number
  oldRecords: number
  remainingRecords: number
  oldestRecord: string | null
  newestRecord: string | null
  dataRangeYears: string
}

interface CleanupResult {
  retentionDays: number
  retentionYears: string
  cutoffDate: string
  checked: number
  deleted: number
  errors: number
  remaining: number
  dryRun: boolean
}

interface AutoCleanupInfo {
  enabled: boolean
  lastRunAt: string | null
  lastRunDate: string | null
  checkIntervalMinutes: number
}

export function DataRetention() {
  const [settings, setSettings] = useState<RetentionSettings | null>(null)
  const [statistics, setStatistics] = useState<RetentionStatistics | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isCleaning, setIsCleaning] = useState(false)
  const [customRetentionDays, setCustomRetentionDays] = useState('')
  const [lastCleanupResult, setLastCleanupResult] = useState<CleanupResult | null>(null)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [autoCleanup, setAutoCleanup] = useState<AutoCleanupInfo | null>(null)

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchRetentionInfo = async () => {
    try {
      setIsLoading(true)
      const authHeader = await getAuthHeader()
      if (!authHeader) {
        toast.error('請先登入')
        return
      }

      console.log('[DataRetention] Fetching retention info from:', `${API_URL}/retention-info`)

      const response = await fetch(`${API_URL}/retention-info`, {
        method: 'GET',
        headers: authHeader
      })

      console.log('[DataRetention] Response status:', response.status)

      if (!response.ok) {
        const errorText = await response.text()
        console.error('[DataRetention] Error response:', errorText)
        throw new Error(`HTTP ${response.status}: ${errorText}`)
      }

      const data = await response.json()
      console.log('[DataRetention] Received data:', data)
      
      if (data.success) {
        setSettings(data.settings)
        setStatistics(data.statistics)
        setCustomRetentionDays(data.settings.retentionDays.toString())
        setAutoCleanup(data.autoCleanup || null)
      } else {
        console.error('[DataRetention] API returned error:', data.error)
        toast.error(data.error || '無法獲取資料保留設定')
      }
    } catch (error: any) {
      console.error('[DataRetention] Error fetching retention info:', error)
      toast.error(`獲取資料保留設定失敗：${error.message || '未知錯誤'}`)
    } finally {
      setIsLoading(false)
    }
  }

  const updateRetentionSettings = async () => {
    const days = parseInt(customRetentionDays)
    
    if (isNaN(days) || days < 1) {
      toast.error('請輸入有效的天數（最少 1 天）')
      return
    }

    if (days < 365) {
      const confirmed = window.confirm('警告：保留期少於 1 年，這將刪除大量資料。確定要繼續嗎？')
      if (!confirmed) return
    }

    try {
      const authHeader = await getAuthHeader()
      if (!authHeader) {
        toast.error('請先登入')
        return
      }

      const response = await fetch(`${API_URL}/retention-settings`, {
        method: 'POST',
        headers: {
          ...authHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ retentionDays: days })
      })

      const data = await response.json()
      
      if (data.success) {
        toast.success(`資料保留期已更新為 ${data.settings.retentionYears} 年 (${days} 天)`)
        fetchRetentionInfo()
      } else {
        toast.error(data.error || '更新失敗')
      }
    } catch (error: any) {
      console.error('Error updating retention settings:', error)
      toast.error('更新資料保留設定失敗')
    }
  }

  const performCleanup = async (dryRun: boolean = false) => {
    if (!dryRun) {
      setShowConfirmDialog(false)
    }

    try {
      setIsCleaning(true)
      const authHeader = await getAuthHeader()
      if (!authHeader) {
        toast.error('請先登入')
        return
      }

      const toastId = toast.loading(dryRun ? '正在模擬清理...' : '正在清理舊資料...')

      const response = await fetch(`${API_URL}/cleanup-old-data`, {
        method: 'POST',
        headers: {
          ...authHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          retentionDays: settings?.retentionDays || 2190,
          dryRun
        })
      })

      const data = await response.json()
      
      if (data.success) {
        setLastCleanupResult(data.summary)
        toast.success(
          dryRun 
            ? `模擬完成：將清理 ${data.summary.deleted} 筆舊資料` 
            : `清理完成：已刪除 ${data.summary.deleted} 筆舊資料`,
          { id: toastId }
        )
        
        // Refresh statistics after cleanup
        if (!dryRun) {
          setTimeout(() => fetchRetentionInfo(), 1000)
        }
      } else {
        toast.error(data.error || '清理失敗', { id: toastId })
      }
    } catch (error: any) {
      console.error('Error performing cleanup:', error)
      toast.error('清理資料失敗')
    } finally {
      setIsCleaning(false)
    }
  }

  useEffect(() => {
    fetchRetentionInfo()
  }, [])

  const presetOptions = [
    { label: '1 年', days: 365 },
    { label: '2 年', days: 730 },
    { label: '3 年', days: 1095 },
    { label: '5 年', days: 1825 },
    { label: '6 年', days: 2190 },
    { label: '10 年', days: 3650 }
  ]

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Database className="w-7 h-7 text-blue-600" />
            資料保留政策
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            設定歷史資料保留期限，自動清理過期資料
          </p>
        </div>
        <button
          onClick={fetchRetentionInfo}
          disabled={isLoading}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          重新整理
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <RefreshCw className="w-8 h-8 text-blue-600 animate-spin" />
        </div>
      ) : (
        <>
          {/* Current Settings Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-xl shadow-sm border border-slate-200 p-6"
          >
            <div className="flex items-center gap-2 mb-4">
              <Clock className="w-5 h-5 text-blue-600" />
              <h2 className="text-lg font-semibold text-slate-800">當前設定</h2>
            </div>

            {settings && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-blue-50 rounded-lg p-4">
                  <div className="text-sm text-blue-600 font-medium mb-1">保留期限</div>
                  <div className="text-2xl font-bold text-blue-900">
                    {settings.retentionYears} 年
                  </div>
                  <div className="text-xs text-blue-600 mt-1">
                    {settings.retentionDays} 天
                  </div>
                </div>

                <div className="bg-purple-50 rounded-lg p-4">
                  <div className="text-sm text-purple-600 font-medium mb-1">刪除基準日</div>
                  <div className="text-lg font-bold text-purple-900">
                    {new Date(settings.cutoffDate).toLocaleDateString('zh-TW')}
                  </div>
                  <div className="text-xs text-purple-600 mt-1">
                    此日期前的資料將被清理
                  </div>
                </div>

                <div className="bg-green-50 rounded-lg p-4">
                  <div className="text-sm text-green-600 font-medium mb-1">下次清理</div>
                  <div className="text-lg font-bold text-green-900">
                    {autoCleanup?.enabled ? '自動執行' : '手動執行'}
                  </div>
                  <div className="text-xs text-green-600 mt-1">
                    {autoCleanup?.enabled
                      ? (autoCleanup.lastRunAt
                          ? `最近執行：${new Date(autoCleanup.lastRunAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
                          : `尚未執行（每 ${autoCleanup.checkIntervalMinutes} 分鐘檢查一次）`)
                      : '需手動觸發清理作業'}
                  </div>
                </div>
              </div>
            )}
          </motion.div>

          {/* Statistics Card */}
          {statistics && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="bg-white rounded-xl shadow-sm border border-slate-200 p-6"
            >
              <div className="flex items-center gap-2 mb-4">
                <HardDrive className="w-5 h-5 text-slate-600" />
                <h2 className="text-lg font-semibold text-slate-800">資料統計</h2>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center p-4 bg-slate-50 rounded-lg">
                  <div className="text-2xl font-bold text-slate-900">{statistics.totalRecords}</div>
                  <div className="text-sm text-slate-600 mt-1">總筆數</div>
                </div>

                <div className="text-center p-4 bg-red-50 rounded-lg">
                  <div className="text-2xl font-bold text-red-900">{statistics.oldRecords}</div>
                  <div className="text-sm text-red-600 mt-1">待清理</div>
                </div>

                <div className="text-center p-4 bg-green-50 rounded-lg">
                  <div className="text-2xl font-bold text-green-900">{statistics.remainingRecords}</div>
                  <div className="text-sm text-green-600 mt-1">將保留</div>
                </div>

                <div className="text-center p-4 bg-blue-50 rounded-lg">
                  <div className="text-2xl font-bold text-blue-900">{statistics.dataRangeYears}</div>
                  <div className="text-sm text-blue-600 mt-1">資料年限</div>
                </div>
              </div>

              {statistics.oldestRecord && statistics.newestRecord && (
                <div className="mt-4 pt-4 border-t border-slate-200 text-sm text-slate-600">
                  <div className="flex justify-between">
                    <span>最舊資料：{new Date(statistics.oldestRecord).toLocaleDateString('zh-TW')}</span>
                    <span>最新資料：{new Date(statistics.newestRecord).toLocaleDateString('zh-TW')}</span>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* Update Settings Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-white rounded-xl shadow-sm border border-slate-200 p-6"
          >
            <div className="flex items-center gap-2 mb-4">
              <Calendar className="w-5 h-5 text-indigo-600" />
              <h2 className="text-lg font-semibold text-slate-800">調整保留期限</h2>
            </div>

            <div className="space-y-4">
              {/* Preset Buttons */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  快速選擇
                </label>
                <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                  {presetOptions.map((option) => (
                    <button
                      key={option.days}
                      onClick={() => setCustomRetentionDays(option.days.toString())}
                      className={`px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                        customRetentionDays === option.days.toString()
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Input */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  自訂天數
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={customRetentionDays}
                    onChange={(e) => setCustomRetentionDays(e.target.value)}
                    min="1"
                    className="flex-1 px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="輸入天數"
                  />
                  <button
                    onClick={updateRetentionSettings}
                    className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                  >
                    更新設定
                  </button>
                </div>
                {customRetentionDays && !isNaN(parseInt(customRetentionDays)) && (
                  <div className="mt-2 text-sm text-slate-600">
                    約 {(parseInt(customRetentionDays) / 365).toFixed(1)} 年
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          {/* Cleanup Actions Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-white rounded-xl shadow-sm border border-slate-200 p-6"
          >
            <div className="flex items-center gap-2 mb-4">
              <Trash2 className="w-5 h-5 text-red-600" />
              <h2 className="text-lg font-semibold text-slate-800">清理作業</h2>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-amber-800">
                  <p className="font-medium mb-1">注意事項</p>
                  <ul className="list-disc list-inside space-y-1 text-xs">
                    <li>建議先執行「模擬清理」確認將刪除的資料</li>
                    <li>清理作業會刪除超過保留期限的歷史資料</li>
                    <li>刪除的資料無法復原，請謹慎操作</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => performCleanup(true)}
                disabled={isCleaning}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
              >
                <Info className="w-4 h-4" />
                {isCleaning ? '處理中...' : '模擬清理'}
              </button>

              <button
                onClick={() => setShowConfirmDialog(true)}
                disabled={isCleaning || statistics?.oldRecords === 0}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
              >
                <Trash2 className="w-4 h-4" />
                {isCleaning ? '清理中...' : '執行清理'}
              </button>
            </div>

            {statistics?.oldRecords === 0 && (
              <div className="mt-4 text-center text-sm text-green-600 font-medium">
                ✓ 目前沒有需要清理的資料
              </div>
            )}
          </motion.div>

          {/* Last Cleanup Result */}
          {lastCleanupResult && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-xl shadow-sm border border-slate-200 p-6"
            >
              <div className="flex items-center gap-2 mb-4">
                <CheckCircle className="w-5 h-5 text-green-600" />
                <h2 className="text-lg font-semibold text-slate-800">
                  {lastCleanupResult.dryRun ? '模擬結果' : '清理結果'}
                </h2>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center p-3 bg-slate-50 rounded-lg">
                  <div className="text-xl font-bold text-slate-900">{lastCleanupResult.checked}</div>
                  <div className="text-xs text-slate-600 mt-1">檢查筆數</div>
                </div>

                <div className="text-center p-3 bg-red-50 rounded-lg">
                  <div className="text-xl font-bold text-red-900">{lastCleanupResult.deleted}</div>
                  <div className="text-xs text-red-600 mt-1">
                    {lastCleanupResult.dryRun ? '將刪除' : '已刪除'}
                  </div>
                </div>

                <div className="text-center p-3 bg-green-50 rounded-lg">
                  <div className="text-xl font-bold text-green-900">{lastCleanupResult.remaining}</div>
                  <div className="text-xs text-green-600 mt-1">保留筆數</div>
                </div>

                <div className="text-center p-3 bg-amber-50 rounded-lg">
                  <div className="text-xl font-bold text-amber-900">{lastCleanupResult.errors}</div>
                  <div className="text-xs text-amber-600 mt-1">錯誤數</div>
                </div>
              </div>
            </motion.div>
          )}
        </>
      )}

      {/* Confirmation Dialog */}
      {showConfirmDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-xl shadow-xl max-w-md w-full p-6"
          >
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">確認清理資料</h3>
                <p className="text-sm text-slate-600 mt-1">
                  此操作將永久刪除 <span className="font-bold text-red-600">{statistics?.oldRecords}</span> 筆歷史資料，無法復原。
                </p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-3 mb-4 text-sm text-slate-700">
              <p>• 刪除日期：{settings && new Date(settings.cutoffDate).toLocaleDateString('zh-TW')} 之前</p>
              <p>• 保留期限：{settings?.retentionYears} 年</p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowConfirmDialog(false)}
                className="flex-1 px-4 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition-colors font-medium"
              >
                取消
              </button>
              <button
                onClick={() => performCleanup(false)}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium"
              >
                確認刪除
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}
