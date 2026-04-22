import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Bell, Send, CheckCircle2, Loader2, AlertCircle, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { motion } from 'motion/react'
import { projectId } from '../../../utils/supabase/info'

export function NotificationSettings() {
  // Slack settings
  const [slackEnabled, setSlackEnabled] = useState(false)
  const [slackWebhookUrl, setSlackWebhookUrl] = useState('')
  
  // Email settings
  const [emailEnabled, setEmailEnabled] = useState(false)
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPort, setSmtpPort] = useState('587')
  const [smtpUser, setSmtpUser] = useState('')
  const [smtpPassword, setSmtpPassword] = useState('')
  const [senderEmail, setSenderEmail] = useState('')
  const [senderName, setSenderName] = useState('PUYOUNG IoT 系統')
  
  const [isSaving, setIsSaving] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [isTestingEmail, setIsTestingEmail] = useState(false)
  const [testEmailAddress, setTestEmailAddress] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  const NOTIFICATION_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/notification-settings`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  // Load notification settings
  useEffect(() => {
    loadSettings()
  }, [])

  const loadSettings = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(NOTIFICATION_URL, {
        method: 'GET',
        headers: headers
      })

      if (response.ok) {
        const data = await response.json()
        setSlackEnabled(data.slackEnabled || false)
        setSlackWebhookUrl(data.slackWebhookUrl || '')
        
        setEmailEnabled(data.emailEnabled || false)
        setSmtpHost(data.smtpHost || '')
        setSmtpPort(data.smtpPort || '587')
        setSmtpUser(data.smtpUser || '')
        setSmtpPassword(data.smtpPassword || '')
        setSenderEmail(data.senderEmail || '')
        setSenderName(data.senderName || 'PUYOUNG IoT 系統')
      }
    } catch (error) {
      console.error('Error loading notification settings:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleSave = async () => {
    if (slackEnabled && !slackWebhookUrl.trim()) {
      toast.error('請輸入 Slack Webhook URL')
      return
    }

    if (slackEnabled && !slackWebhookUrl.startsWith('https://hooks.slack.com/')) {
      toast.error('請入有效的 Slack Webhook URL')
      return
    }

    if (emailEnabled && !smtpHost.trim()) {
      toast.error('請輸入 SMTP 主機')
      return
    }

    if (emailEnabled && !smtpPort.trim()) {
      toast.error('請輸入 SMTP 埠號')
      return
    }

    if (emailEnabled && !smtpUser.trim()) {
      toast.error('請輸入 SMTP 使用者名稱')
      return
    }

    if (emailEnabled && !smtpPassword.trim()) {
      toast.error('請輸入 SMTP 密碼')
      return
    }

    if (emailEnabled && !senderEmail.trim()) {
      toast.error('請輸入寄件者電子郵件')
      return
    }

    setIsSaving(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(NOTIFICATION_URL, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          slackEnabled,
          slackWebhookUrl: slackWebhookUrl.trim(),
          
          emailEnabled,
          smtpHost: smtpHost.trim(),
          smtpPort: smtpPort.trim(),
          smtpUser: smtpUser.trim(),
          smtpPassword: smtpPassword.trim(),
          senderEmail: senderEmail.trim(),
          senderName: senderName.trim()
        })
      })

      if (!response.ok) throw new Error('Failed to save settings')

      toast.success('通報設定已儲存')
    } catch (error) {
      console.error('Error saving notification settings:', error)
      toast.error('儲存失敗，請重試')
    } finally {
      setIsSaving(false)
    }
  }

  const handleTestNotification = async () => {
    if (!slackWebhookUrl.trim()) {
      toast.error('請先輸入 Slack Webhook URL')
      return
    }

    if (!slackWebhookUrl.startsWith('https://hooks.slack.com/')) {
      toast.error('請輸入有效的 Slack Webhook URL')
      return
    }

    setIsTesting(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${NOTIFICATION_URL}/test`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          slackWebhookUrl: slackWebhookUrl.trim()
        })
      })

      if (!response.ok) throw new Error('Failed to send test notification')

      toast.success('測試訊息已發送！請檢查您的 Slack 頻道')
    } catch (error) {
      console.error('Error sending test notification:', error)
      toast.error('發送失敗，請檢查 Webhook URL 是否正確')
    } finally {
      setIsTesting(false)
    }
  }

  const handleTestEmailNotification = async () => {
    if (!testEmailAddress.trim()) {
      toast.error('���輸入測試電子郵件地址')
      return
    }

    if (!emailEnabled) {
      toast.error('請先啟用電子郵件通報')
      return
    }

    setIsTestingEmail(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${NOTIFICATION_URL}/test-email`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          smtpHost: smtpHost.trim(),
          smtpPort: smtpPort.trim(),
          smtpUser: smtpUser.trim(),
          smtpPassword: smtpPassword.trim(),
          senderEmail: senderEmail.trim(),
          senderName: senderName.trim(),
          testEmailAddress: testEmailAddress.trim()
        })
      })

      if (!response.ok) throw new Error('Failed to send test email notification')

      toast.success('測試電子郵件已發送！請檢查您的收件匣')
    } catch (error) {
      console.error('Error sending test email notification:', error)
      toast.error('發送失敗，請檢查電子郵件設定是否正確')
    } finally {
      setIsTestingEmail(false)
    }
  }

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
          通報設定
        </h1>
        <p className="text-slate-500 ml-11">設定設備離線時的自動通報方式</p>
      </div>

      {/* Slack Notification Card */}
      <div className="bg-white rounded-2xl shadow-sm shadow-slate-200/50 border border-slate-100 overflow-hidden">
        {/* Card Header */}
        <div className="bg-gradient-to-r from-slate-50 to-slate-100/50 px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white rounded-xl shadow-sm flex items-center justify-center">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none">
                <path d="M6 15a2 2 0 0 1-2-2V7a2 2 0 1 1 4 0v6a2 2 0 0 1-2 2zm8 0a2 2 0 0 1-2-2V7a2 2 0 1 1 4 0v6a2 2 0 0 1-2 2z" fill="#E01E5A"/>
                <path d="M16 6a2 2 0 0 1 2-2h4a2 2 0 1 1 0 4h-4a2 2 0 0 1-2-2zm0 8a2 2 0 0 1 2-2h4a2 2 0 1 1 0 4h-4a2 2 0 0 1-2-2z" fill="#36C5F0"/>
                <path d="M8 18a2 2 0 0 1-2 2H2a2 2 0 1 1 0-4h4a2 2 0 0 1 2 2zm0-8a2 2 0 0 1-2 2H2a2 2 0 1 1 0-4h4a2 2 0 0 1 2 2z" fill="#2EB67D"/>
                <path d="M18 9a2 2 0 1 1-4 0V5a2 2 0 1 1 4 0v4zm-8 0a2 2 0 1 1-4 0V5a2 2 0 1 1 4 0v4z" fill="#ECB22E"/>
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">Slack 通報</h2>
              <p className="text-xs text-slate-500">當設備離線時自動發送 Slack 通知</p>
            </div>
          </div>

          {/* Enable/Disable Toggle */}
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={slackEnabled}
              onChange={(e) => setSlackEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-teal-300 rounded-full peer peer-checked:after:translate-x-7 peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[4px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-teal-500"></div>
            <span className="ml-3 text-sm font-bold text-slate-700">
              {slackEnabled ? '啟用' : '關閉'}
            </span>
          </label>
        </div>

        {/* Card Body */}
        <div className="p-6 space-y-5">
          {/* Warning Banner */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-800">
              <p className="font-bold mb-1">⚠️ 請先配置 Slack Webhook URL</p>
              <p className="text-amber-700">
                使用者需要至 Slack Webhook URL 取得專屬通報網址。若設定錯誤將無法傳送通報。
                請前往 <a href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noopener noreferrer" className="underline font-bold hover:text-amber-900">Slack API</a> 取得 Webhook URL
              </p>
            </div>
          </div>

          {/* Webhook URL Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Slack Webhook URL <span className="text-red-500">*</span>
            </label>
            <input
              type="url"
              value={slackWebhookUrl}
              onChange={(e) => setSlackWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXX"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!slackEnabled}
            />
            <p className="mt-2 text-xs text-slate-500 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />
              此 Webhook URL 僅供您的設備離線通報使用，不會儲存於公開伺服器
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-4">
            <button
              onClick={handleTestNotification}
              disabled={!slackEnabled || isTesting}
              className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {isTesting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  發送中...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  發送測試訊息
                </>
              )}
            </button>

            <button
              onClick={handleSave}
              disabled={isSaving}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  儲存中...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  儲存設定
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Email Notification Card */}
      <div className="bg-white rounded-2xl shadow-sm shadow-slate-200/50 border border-slate-100 overflow-hidden">
        {/* Card Header */}
        <div className="bg-gradient-to-r from-slate-50 to-slate-100/50 px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white rounded-xl shadow-sm flex items-center justify-center">
              <Mail className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">電子郵件通報</h2>
              <p className="text-xs text-slate-500">當設備離線時自動發送電子郵件通知</p>
            </div>
          </div>

          {/* Enable/Disable Toggle */}
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={emailEnabled}
              onChange={(e) => setEmailEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-teal-300 rounded-full peer peer-checked:after:translate-x-7 peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[4px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-teal-500"></div>
            <span className="ml-3 text-sm font-bold text-slate-700">
              {emailEnabled ? '啟用' : '關閉'}
            </span>
          </label>
        </div>

        {/* Card Body */}
        <div className="p-6 space-y-5">
          {/* Warning Banner */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-800">
              <p className="font-bold mb-1">⚠️ 請先配置電子郵件設定</p>
              <p className="text-amber-700">
                使用者需要輸入 SMTP 伺服器設定。若設定錯誤將無法傳送通報。
                請確認 SMTP 伺服器設定正確
              </p>
            </div>
          </div>

          {/* SMTP Host Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              SMTP 主機 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder="smtp.example.com"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* SMTP Port Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              SMTP 埠號 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={smtpPort}
              onChange={(e) => setSmtpPort(e.target.value)}
              placeholder="587"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* SMTP User Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              SMTP 使用者名稱 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="user@example.com"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* SMTP Password Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              SMTP 密碼 <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              value={smtpPassword}
              onChange={(e) => setSmtpPassword(e.target.value)}
              placeholder="password"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* Sender Email Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              寄件者電子郵件 <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              placeholder="sender@example.com"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* Sender Name Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              寄件者名稱
            </label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="PUYOUNG IoT 系統"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* Test Email Address Input */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              測試電子郵件地址 <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={testEmailAddress}
              onChange={(e) => setTestEmailAddress(e.target.value)}
              placeholder="test@example.com"
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all font-mono text-sm"
              disabled={!emailEnabled}
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-4">
            <button
              onClick={handleTestEmailNotification}
              disabled={!emailEnabled || isTestingEmail}
              className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {isTestingEmail ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  發送中...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  發送測試電子郵件
                </>
              )}
            </button>

            <button
              onClick={handleSave}
              disabled={isSaving}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  儲存中...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  儲存設定
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Info Card */}
      <div className="bg-gradient-to-r from-teal-50/50 to-emerald-50/50 border border-teal-100 rounded-2xl p-6 flex gap-5 items-start">
        <div className="shrink-0 mt-0.5 p-2 bg-white rounded-xl shadow-sm border border-teal-100">
          <Bell className="w-5 h-5 text-teal-500" />
        </div>
        <div className="space-y-3 text-sm text-slate-600">
          <p className="font-bold text-teal-800 flex items-center gap-2">
            通報功能說明
          </p>
          <ul className="space-y-2 list-disc list-inside marker:text-teal-400 pl-1">
            <li>系統會在後台持續監控所有設備的在線狀態（每 10 秒檢查一次）</li>
            <li>當設備從「在線」變為「離線」時，會自動發送 Slack 通知</li>
            <li>通知訊息包含：設備名稱、SN 號碼、離線時間、最後數值等資訊</li>
            <li>建議先點擊「發送測試訊息」確認 Webhook URL 設定正確</li>
          </ul>
        </div>
      </div>
    </div>
  )
}