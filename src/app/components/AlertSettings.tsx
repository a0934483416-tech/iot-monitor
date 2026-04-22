import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Bell, Plus, Edit2, Trash2, Search, X, Loader2, Mail, AlertTriangle, CheckCircle2, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'motion/react'
import { projectId } from '../../../utils/supabase/info'

interface Device {
  id: string
  name: string
  sn: string
  unit: string
}

interface AlertRule {
  id: string
  deviceId: string
  deviceName: string
  deviceSn: string
  upperLimit: number | null
  lowerLimit: number | null
  emailNotification: boolean
  emailRecipients: string // 新增：Email 收件者
  slackNotification: boolean
  description: string
  enabled: boolean
  offlineAlert: boolean
  recoveryAlert: boolean
  delayMinutes: number
  notificationMode: 'immediate' | 'delayed' // 新增：立即通報或延遲通報
  continuousAlert: boolean // 新增：連續通報
  continuousIntervalMinutes: number // 新增：連續通報間隔（分鐘）
  createdAt: string
}

export function AlertSettings() {
  const [devices, setDevices] = useState<Device[]>([])
  const [alertRules, setAlertRules] = useState<AlertRule[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingRule, setEditingRule] = useState<AlertRule | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  
  // Form state
  const [formDeviceId, setFormDeviceId] = useState('')
  const [formUpperLimit, setFormUpperLimit] = useState('')
  const [formLowerLimit, setFormLowerLimit] = useState('')
  const [formEmailNotification, setFormEmailNotification] = useState(false)
  const [formEmailRecipients, setFormEmailRecipients] = useState('') // 新增：Email 收件者
  const [formSlackNotification, setFormSlackNotification] = useState(false)
  const [formDescription, setFormDescription] = useState('')
  const [formEnabled, setFormEnabled] = useState(true)
  const [formOfflineAlert, setFormOfflineAlert] = useState(false)
  const [formRecoveryAlert, setFormRecoveryAlert] = useState(false)
  const [formDelayMinutes, setFormDelayMinutes] = useState('5')
  const [formNotificationMode, setFormNotificationMode] = useState<'immediate' | 'delayed'>('immediate')
  const [formContinuousAlert, setFormContinuousAlert] = useState(false)
  const [formContinuousIntervalMinutes, setFormContinuousIntervalMinutes] = useState('5')
  const [isSaving, setIsSaving] = useState(false)

  const DEVICES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`
  const ALERTS_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/alert-rules`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchDevices = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(DEVICES_URL, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to fetch devices')

      const data = await response.json()
      setDevices(data)
    } catch (error) {
      console.error('Error fetching devices:', error)
      toast.error('載入設備失敗')
    }
  }

  const fetchAlertRules = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(ALERTS_URL, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to fetch alert rules')

      const data = await response.json()
      setAlertRules(data)
    } catch (error) {
      console.error('Error fetching alert rules:', error)
      toast.error('載入告警規則失敗')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchDevices()
    fetchAlertRules()
  }, [])

  const handleOpenModal = (rule?: AlertRule) => {
    if (rule) {
      setEditingRule(rule)
      setFormDeviceId(rule.deviceId)
      setFormUpperLimit(rule.upperLimit !== null ? String(rule.upperLimit) : '')
      setFormLowerLimit(rule.lowerLimit !== null ? String(rule.lowerLimit) : '')
      setFormEmailNotification(rule.emailNotification)
      setFormEmailRecipients(rule.emailRecipients) // 新增：Email 收件者
      setFormSlackNotification(rule.slackNotification)
      setFormDescription(rule.description)
      setFormEnabled(rule.enabled)
      setFormOfflineAlert(rule.offlineAlert)
      setFormRecoveryAlert(rule.recoveryAlert)
      setFormDelayMinutes(String(rule.delayMinutes))
      setFormNotificationMode(rule.notificationMode)
      setFormContinuousAlert(rule.continuousAlert)
      setFormContinuousIntervalMinutes(String(rule.continuousIntervalMinutes))
    } else {
      setEditingRule(null)
      setFormDeviceId(devices[0]?.id || '')
      setFormUpperLimit('')
      setFormLowerLimit('')
      setFormEmailNotification(false)
      setFormEmailRecipients('') // 新增：Email 收件者
      setFormSlackNotification(false)
      setFormDescription('')
      setFormEnabled(true)
      setFormOfflineAlert(false)
      setFormRecoveryAlert(false)
      setFormDelayMinutes('5')
      setFormNotificationMode('immediate')
      setFormContinuousAlert(false)
      setFormContinuousIntervalMinutes('5')
    }
    setShowModal(true)
  }

  const handleCloseModal = () => {
    setShowModal(false)
    setEditingRule(null)
  }

  const handleSave = async () => {
    if (!formDeviceId) {
      toast.error('請選擇設備')
      return
    }

    if (!formUpperLimit && !formLowerLimit) {
      toast.error('請至少設定溫度上限或下限')
      return
    }

    if (formUpperLimit && formLowerLimit && parseFloat(formUpperLimit) <= parseFloat(formLowerLimit)) {
      toast.error('溫度上限必須大於下限')
      return
    }

    if (!formEmailNotification && !formSlackNotification) {
      toast.error('請至少選擇一種通報方式')
      return
    }

    if (formEmailNotification && !formEmailRecipients.trim()) {
      toast.error('請輸入 Email 收件者')
      return
    }

    setIsSaving(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const selectedDevice = devices.find(d => d.id === formDeviceId)
      if (!selectedDevice) {
        toast.error('找不到選擇的設備')
        return
      }

      const ruleData = {
        deviceId: formDeviceId,
        deviceName: selectedDevice.name,
        deviceSn: selectedDevice.sn,
        upperLimit: formUpperLimit ? parseFloat(formUpperLimit) : null,
        lowerLimit: formLowerLimit ? parseFloat(formLowerLimit) : null,
        emailNotification: formEmailNotification,
        emailRecipients: formEmailRecipients, // 新增：Email 收件者
        slackNotification: formSlackNotification,
        description: formDescription.trim(),
        enabled: formEnabled,
        offlineAlert: formOfflineAlert,
        recoveryAlert: formRecoveryAlert,
        delayMinutes: formDelayMinutes ? parseInt(formDelayMinutes) : 5,
        notificationMode: formNotificationMode,
        continuousAlert: formContinuousAlert,
        continuousIntervalMinutes: formContinuousIntervalMinutes ? parseInt(formContinuousIntervalMinutes) : 5
      }

      let response
      if (editingRule) {
        // Update existing rule
        response = await fetch(`${ALERTS_URL}/${editingRule.id}`, {
          method: 'PUT',
          headers: {
            ...headers,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(ruleData)
        })
      } else {
        // Create new rule
        response = await fetch(ALERTS_URL, {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(ruleData)
        })
      }

      if (!response.ok) throw new Error('Failed to save alert rule')

      toast.success(editingRule ? '告警規則已更新' : '告警規則已新增')
      handleCloseModal()
      fetchAlertRules()
    } catch (error) {
      console.error('Error saving alert rule:', error)
      toast.error('儲存失敗，請重試')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (rule: AlertRule) => {
    if (!confirm(`確定要刪除「${rule.deviceName}」的告警規則嗎？`)) return

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${ALERTS_URL}/${rule.id}`, {
        method: 'DELETE',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to delete alert rule')

      toast.success('告警規則已刪除')
      fetchAlertRules()
    } catch (error) {
      console.error('Error deleting alert rule:', error)
      toast.error('刪除失敗，請重試')
    }
  }

  const handleToggleEnabled = async (rule: AlertRule) => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${ALERTS_URL}/${rule.id}`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...rule,
          enabled: !rule.enabled
        })
      })

      if (!response.ok) throw new Error('Failed to toggle alert rule')

      toast.success(rule.enabled ? '告警規則已停用' : '告警規則已啟用')
      fetchAlertRules()
    } catch (error) {
      console.error('Error toggling alert rule:', error)
      toast.error('操作失敗，請重試')
    }
  }

  const filteredRules = alertRules.filter(rule =>
    rule.deviceName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    rule.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-teal-500 animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Page Header */}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
          <Bell className="w-8 h-8 text-teal-600" />
          異常告警
        </h1>
        <p className="text-slate-500 ml-11">設定設備數值異常時的告警規則與通報方式</p>
      </div>

      {/* Search & Actions Bar */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        {/* Search Box */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="搜尋設備或規則描述..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all text-sm"
          />
        </div>

        {/* Add Button */}
        <button
          onClick={() => handleOpenModal()}
          className="px-5 py-3 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 transition-all flex items-center gap-2 active:scale-95 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          新增告警規則
        </button>
      </div>

      {/* Alert Rules List */}
      {filteredRules.length === 0 ? (
        <div className="col-span-full py-16 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm mb-4">
            <Bell className="w-8 h-8 text-slate-300" />
          </div>
          <p className="font-medium text-lg">
            {searchQuery ? '找不到符合的告警規則' : '目前沒有告警規則'}
          </p>
          <p className="text-sm opacity-70">
            {searchQuery ? '請嘗試其他搜尋條件' : '點擊「新增告警規則」開始設定'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <AnimatePresence mode="popLayout">
            {filteredRules.map((rule, index) => (
              <motion.div
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.2, delay: index * 0.03 }}
                key={rule.id}
                className="bg-white rounded-2xl p-6 shadow-sm shadow-slate-200/50 border border-slate-100 hover:shadow-lg hover:shadow-slate-200/60 transition-all duration-300 group"
              >
                <div className="flex items-start justify-between gap-4">
                  {/* Left Section */}
                  <div className="flex-1 space-y-4">
                    {/* Device Name & Status */}
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-lg ${
                        rule.enabled
                          ? 'bg-gradient-to-br from-teal-500 via-teal-600 to-emerald-600 shadow-teal-500/30'
                          : 'bg-gradient-to-br from-slate-400 via-slate-500 to-slate-600 shadow-slate-500/30'
                      }`}>
                        <AlertTriangle className="w-6 h-6 text-white" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-800 text-lg">
                            {rule.deviceName}
                          </h3>
                          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                            rule.enabled
                              ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}>
                            {rule.enabled ? '已啟用' : '已停用'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 font-mono">SN: {rule.deviceSn}</p>
                      </div>
                    </div>

                    {/* Limits */}
                    <div className="flex flex-wrap gap-3">
                      {rule.lowerLimit !== null && (
                        <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-100 rounded-lg">
                          <span className="text-xs font-bold text-blue-600">下限</span>
                          <span className="text-sm font-mono font-bold text-blue-700">{rule.lowerLimit}°C</span>
                        </div>
                      )}
                      {rule.upperLimit !== null && (
                        <div className="flex items-center gap-2 px-3 py-2 bg-red-50 border border-red-100 rounded-lg">
                          <span className="text-xs font-bold text-red-600">上限</span>
                          <span className="text-sm font-mono font-bold text-red-700">{rule.upperLimit}°C</span>
                        </div>
                      )}
                    </div>

                    {/* Notification Methods */}
                    <div className="flex flex-wrap gap-2">
                      {rule.emailNotification && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-purple-50 text-purple-700 border border-purple-100">
                          <Mail className="w-3 h-3" />
                          Email 通報
                        </span>
                      )}
                      {rule.slackNotification && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M6 15a2 2 0 0 1-2-2V7a2 2 0 1 1 4 0v6a2 2 0 0 1-2 2z"/>
                          </svg>
                          Slack 通報
                        </span>
                      )}
                      {rule.offlineAlert && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-50 text-amber-700 border border-amber-100">
                          <AlertCircle className="w-3 h-3" />
                          離線通報
                        </span>
                      )}
                      {rule.recoveryAlert && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <CheckCircle2 className="w-3 h-3" />
                          恢復通報
                        </span>
                      )}
                    </div>

                    {/* Description */}
                    {rule.description && (
                      <p className="text-sm text-slate-500 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                        {rule.description}
                      </p>
                    )}

                    {/* Delay */}
                    <p className="text-xs text-slate-400">
                      通報模式：{rule.notificationMode === 'immediate' ? '立即通報' : `延遲通報（${rule.delayMinutes} 分鐘）`}
                    </p>
                  </div>

                  {/* Right Section - Action Buttons */}
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => handleToggleEnabled(rule)}
                      className={`p-2 rounded-lg transition-colors ${
                        rule.enabled
                          ? 'hover:bg-slate-100 text-slate-600'
                          : 'hover:bg-emerald-50 text-emerald-600'
                      }`}
                      title={rule.enabled ? '停用' : '啟用'}
                    >
                      {rule.enabled ? (
                        <X className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      onClick={() => handleOpenModal(rule)}
                      className="p-2 hover:bg-teal-50 text-teal-600 rounded-lg transition-colors"
                      title="編輯"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(rule)}
                      className="p-2 hover:bg-red-50 text-red-600 rounded-lg transition-colors"
                      title="刪除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Add/Edit Alert Rule Modal */}
      <AnimatePresence>
        {showModal && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseModal}
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50"
            />

            {/* Modal */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
            >
              <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto pointer-events-auto">
                {/* Modal Header */}
                <div className="sticky top-0 bg-white flex items-center justify-between p-6 border-b border-slate-100 z-10">
                  <h2 className="text-xl font-bold text-slate-800">
                    {editingRule ? '編輯告警規則' : '新增告警規則'}
                  </h2>
                  <button
                    onClick={handleCloseModal}
                    className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <X className="w-5 h-5 text-slate-400" />
                  </button>
                </div>

                {/* Modal Body */}
                <div className="p-6 space-y-6">
                  {/* Device Selection */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      選擇設備 <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={formDeviceId}
                      onChange={(e) => setFormDeviceId(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                    >
                      <option value="">請選擇設備...</option>
                      {devices.map(device => (
                        <option key={device.id} value={device.id}>
                          {device.name} (SN: {device.sn})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Temperature Limits */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        溫度上限 (°C)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={formUpperLimit}
                        onChange={(e) => setFormUpperLimit(e.target.value)}
                        placeholder="例如：35.0"
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                      />
                      <p className="mt-1 text-xs text-slate-500">超過此溫度時觸發告警</p>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        溫度下限 (°C)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={formLowerLimit}
                        onChange={(e) => setFormLowerLimit(e.target.value)}
                        placeholder="例如：10.0"
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                      />
                      <p className="mt-1 text-xs text-slate-500">低於此溫度時觸發告警</p>
                    </div>
                  </div>

                  {/* Notification Methods */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-3">
                      通報方式 <span className="text-red-500">*</span>
                    </label>
                    <div className="space-y-3">
                      <label className="flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all hover:bg-slate-50"
                        style={{ borderColor: formEmailNotification ? '#14b8a6' : '#e2e8f0' }}
                      >
                        <input
                          type="checkbox"
                          checked={formEmailNotification}
                          onChange={(e) => setFormEmailNotification(e.target.checked)}
                          className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                        />
                        <Mail className="w-5 h-5 text-purple-600" />
                        <span className="text-sm font-medium text-slate-700">Email 通報</span>
                      </label>

                      <label className="flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all hover:bg-slate-50"
                        style={{ borderColor: formSlackNotification ? '#14b8a6' : '#e2e8f0' }}
                      >
                        <input
                          type="checkbox"
                          checked={formSlackNotification}
                          onChange={(e) => setFormSlackNotification(e.target.checked)}
                          className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                        />
                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
                          <path d="M6 15a2 2 0 0 1-2-2V7a2 2 0 1 1 4 0v6a2 2 0 0 1-2 2z" fill="#E01E5A"/>
                        </svg>
                        <span className="text-sm font-medium text-slate-700">Slack 通報</span>
                      </label>
                    </div>
                  </div>

                  {/* Email Recipients - Only show when Email notification is checked */}
                  {formEmailNotification && (
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        Email 收件者 <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={formEmailRecipients}
                        onChange={(e) => setFormEmailRecipients(e.target.value)}
                        placeholder="example@email.com, another@email.com"
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                      />
                      <p className="mt-1 text-xs text-slate-500">多個收件者請用逗號分隔</p>
                    </div>
                  )}

                  {/* Description */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      規則描述
                    </label>
                    <textarea
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="例如：機房溫度監控..."
                      rows={3}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all resize-none"
                    />
                  </div>

                  {/* Options */}
                  <div className="space-y-3">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formEnabled}
                        onChange={(e) => setFormEnabled(e.target.checked)}
                        className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                      />
                      <span className="text-sm font-medium text-slate-700">立即啟用此規則</span>
                    </label>

                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formOfflineAlert}
                        onChange={(e) => setFormOfflineAlert(e.target.checked)}
                        className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                      />
                      <span className="text-sm font-medium text-slate-700">啟用離線通報</span>
                    </label>

                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formRecoveryAlert}
                        onChange={(e) => setFormRecoveryAlert(e.target.checked)}
                        className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                      />
                      <span className="text-sm font-medium text-slate-700">啟用恢復通報（設備上線時通報）</span>
                    </label>
                  </div>

                  {/* Notification Mode */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      通報模式 <span className="text-red-500">*</span>
                    </label>
                    <div className="space-y-3">
                      <label className="flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all hover:bg-slate-50"
                        style={{ borderColor: formNotificationMode === 'immediate' ? '#14b8a6' : '#e2e8f0' }}
                      >
                        <input
                          type="radio"
                          name="notificationMode"
                          checked={formNotificationMode === 'immediate'}
                          onChange={() => setFormNotificationMode('immediate')}
                          className="w-5 h-5 text-teal-600 border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                        />
                        <div className="flex-1">
                          <span className="text-sm font-medium text-slate-700 block">立即通報</span>
                          <span className="text-xs text-slate-500">偵測到異常數值時立即發送通報</span>
                        </div>
                      </label>

                      <label className="flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all hover:bg-slate-50"
                        style={{ borderColor: formNotificationMode === 'delayed' ? '#14b8a6' : '#e2e8f0' }}
                      >
                        <input
                          type="radio"
                          name="notificationMode"
                          checked={formNotificationMode === 'delayed'}
                          onChange={() => setFormNotificationMode('delayed')}
                          className="w-5 h-5 text-teal-600 border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                        />
                        <div className="flex-1">
                          <span className="text-sm font-medium text-slate-700 block">延遲通報</span>
                          <span className="text-xs text-slate-500">異常持續一段時間後才發送通報</span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Delay Minutes - Only show when delayed mode is selected */}
                  {formNotificationMode === 'delayed' && (
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        延遲通報時間（分鐘） <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={formDelayMinutes}
                        onChange={(e) => setFormDelayMinutes(e.target.value)}
                        placeholder="例如：5"
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                      />
                      <p className="mt-1 text-xs text-slate-500">異常持續超過此時間後才發送通報</p>
                    </div>
                  )}

                  {/* Continuous Alert */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      繼續通報
                    </label>
                    <div className="space-y-3">
                      <label className="flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all hover:bg-slate-50"
                        style={{ borderColor: formContinuousAlert ? '#14b8a6' : '#e2e8f0' }}
                      >
                        <input
                          type="checkbox"
                          checked={formContinuousAlert}
                          onChange={(e) => setFormContinuousAlert(e.target.checked)}
                          className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                        />
                        <span className="text-sm font-medium text-slate-700">啟用連續通報</span>
                      </label>

                      {formContinuousAlert && (
                        <div>
                          <label className="block text-sm font-bold text-slate-700 mb-2">
                            繼續通報間隔（分鐘） <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={formContinuousIntervalMinutes}
                            onChange={(e) => setFormContinuousIntervalMinutes(e.target.value)}
                            placeholder="例如：5"
                            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                          />
                          <p className="mt-1 text-xs text-slate-500">連續通報間隔時間</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="sticky bottom-0 bg-white flex items-center gap-3 p-6 border-t border-slate-100">
                  <button
                    onClick={handleCloseModal}
                    disabled={isSaving}
                    className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 flex items-center justify-center gap-2"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        儲存中...
                      </>
                    ) : (
                      editingRule ? '更新規則' : '新增規則'
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}