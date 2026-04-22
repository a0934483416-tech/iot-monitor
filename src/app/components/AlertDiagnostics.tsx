import { useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { AlertCircle, CheckCircle2, XCircle, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { projectId } from '../../../utils/supabase/info'

interface DiagnosticResult {
  category: string
  status: 'success' | 'error' | 'warning'
  message: string
  details?: any
}

export function AlertDiagnostics() {
  const [isChecking, setIsChecking] = useState(false)
  const [results, setResults] = useState<DiagnosticResult[]>([])

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const runDiagnostics = async () => {
    setIsChecking(true)
    const diagnosticResults: DiagnosticResult[] = []

    try {
      const authHeader = await getAuthHeader()
      if (!authHeader) {
        toast.error('請先登入')
        return
      }

      // 1. Check notification settings
      const notifResponse = await fetch(`${API_URL}/notification-settings`, {
        method: 'GET',
        headers: authHeader
      })

      if (notifResponse.ok) {
        const notifData = await notifResponse.json()
        
        // Check Email settings
        if (notifData.emailEnabled) {
          diagnosticResults.push({
            category: 'Email 通知',
            status: 'success',
            message: 'Email 通知已啟用',
            details: {
              smtpHost: notifData.smtpHost,
              smtpPort: notifData.smtpPort,
              smtpUser: notifData.smtpUser,
              senderEmail: notifData.senderEmail,
              senderName: notifData.senderName
            }
          })

          // Validate SMTP settings
          if (!notifData.smtpHost || !notifData.smtpUser || !notifData.smtpPassword || !notifData.senderEmail) {
            diagnosticResults.push({
              category: 'Email 設定',
              status: 'error',
              message: '❌ SMTP 設定不完整',
              details: {
                smtpHost: notifData.smtpHost ? '✓' : '✗ 缺少',
                smtpUser: notifData.smtpUser ? '✓' : '✗ 缺少',
                smtpPassword: notifData.smtpPassword ? '✓' : '✗ 缺少',
                senderEmail: notifData.senderEmail ? '✓' : '✗ 缺少'
              }
            })
          } else {
            diagnosticResults.push({
              category: 'Email 設定',
              status: 'success',
              message: '✓ SMTP 設定完整'
            })
          }
        } else {
          diagnosticResults.push({
            category: 'Email 通知',
            status: 'error',
            message: '❌ Email 通知未啟用',
            details: '請到「通報設定」頁面啟用 Email 通知'
          })
        }

        // Check Slack settings
        if (notifData.slackEnabled) {
          diagnosticResults.push({
            category: 'Slack 通知',
            status: 'success',
            message: 'Slack 通知已啟用',
            details: {
              webhookUrl: notifData.slackWebhookUrl ? '已設定' : '未設定'
            }
          })
        } else {
          diagnosticResults.push({
            category: 'Slack 通知',
            status: 'warning',
            message: 'Slack 通知未啟用'
          })
        }
      }

      // 2. Check alert rules
      const alertsResponse = await fetch(`${API_URL}/alert-rules`, {
        method: 'GET',
        headers: authHeader
      })

      if (alertsResponse.ok) {
        const alertsData = await alertsResponse.json()
        const totalRules = alertsData.length
        const enabledRules = alertsData.filter((r: any) => r.enabled).length
        const emailRules = alertsData.filter((r: any) => r.emailNotification && r.emailRecipients).length
        const slackRules = alertsData.filter((r: any) => r.slackNotification).length

        diagnosticResults.push({
          category: '告警規則',
          status: enabledRules > 0 ? 'success' : 'warning',
          message: `找到 ${totalRules} 條規則，其中 ${enabledRules} 條已啟用`,
          details: {
            總規則數: totalRules,
            已啟用規則: enabledRules,
            'Email 通知規則': emailRules,
            'Slack 通知規則': slackRules
          }
        })

        // Check each email-enabled rule
        const emailEnabledRules = alertsData.filter((r: any) => r.enabled && r.emailNotification)
        if (emailEnabledRules.length > 0) {
          emailEnabledRules.forEach((rule: any) => {
            const hasRecipients = rule.emailRecipients && rule.emailRecipients.trim() !== ''
            diagnosticResults.push({
              category: `告警規則：${rule.deviceName}`,
              status: hasRecipients ? 'success' : 'error',
              message: hasRecipients 
                ? `✓ Email 收件者：${rule.emailRecipients}`
                : '❌ 未設定 Email 收件者',
              details: {
                設備SN: rule.deviceSn,
                上限: rule.upperLimit !== null ? rule.upperLimit : '未設定',
                下限: rule.lowerLimit !== null ? rule.lowerLimit : '未設定',
                Email通知: rule.emailNotification ? '✓' : '✗',
                Slack通知: rule.slackNotification ? '✓' : '✗',
                Email收件者: rule.emailRecipients || '未設定'
              }
            })
          })
        } else {
          diagnosticResults.push({
            category: '告警規則檢查',
            status: 'warning',
            message: '⚠️ 沒有啟用 Email 通知的告警規則'
          })
        }
      }

      setResults(diagnosticResults)
      toast.success('診斷完成')
    } catch (error: any) {
      console.error('Diagnostics error:', error)
      toast.error('診斷失敗：' + error.message)
    } finally {
      setIsChecking(false)
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'success':
        return <CheckCircle2 className="w-5 h-5 text-green-600" />
      case 'error':
        return <XCircle className="w-5 h-5 text-red-600" />
      case 'warning':
        return <AlertCircle className="w-5 h-5 text-yellow-600" />
      default:
        return <AlertCircle className="w-5 h-5 text-gray-600" />
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'success':
        return 'bg-green-50 border-green-200'
      case 'error':
        return 'bg-red-50 border-red-200'
      case 'warning':
        return 'bg-yellow-50 border-yellow-200'
      default:
        return 'bg-gray-50 border-gray-200'
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
              <AlertCircle className="w-7 h-7 text-blue-600" />
              告警通知診斷工具
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              檢查 Email 和 Slack 通知設定是否正確
            </p>
          </div>
          <button
            onClick={runDiagnostics}
            disabled={isChecking}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
            {isChecking ? '檢查中...' : '開始診斷'}
          </button>
        </div>

        {results.length > 0 && (
          <div className="space-y-4">
            <div className="border-t border-slate-200 pt-4">
              <h3 className="font-semibold text-slate-700 mb-4">診斷結果</h3>
              <div className="space-y-3">
                {results.map((result, index) => (
                  <div
                    key={index}
                    className={`p-4 rounded-lg border ${getStatusColor(result.status)}`}
                  >
                    <div className="flex items-start gap-3">
                      {getStatusIcon(result.status)}
                      <div className="flex-1">
                        <div className="font-medium text-slate-800 mb-1">
                          {result.category}
                        </div>
                        <div className="text-sm text-slate-600 mb-2">
                          {result.message}
                        </div>
                        {result.details && (
                          <div className="bg-white bg-opacity-60 rounded p-3 text-xs font-mono">
                            <pre className="whitespace-pre-wrap text-slate-700">
                              {typeof result.details === 'string' 
                                ? result.details 
                                : JSON.stringify(result.details, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Summary */}
            <div className="border-t border-slate-200 pt-4 mt-6">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div className="bg-green-50 rounded-lg p-4">
                  <div className="text-2xl font-bold text-green-700">
                    {results.filter(r => r.status === 'success').length}
                  </div>
                  <div className="text-sm text-green-600 mt-1">正常</div>
                </div>
                <div className="bg-yellow-50 rounded-lg p-4">
                  <div className="text-2xl font-bold text-yellow-700">
                    {results.filter(r => r.status === 'warning').length}
                  </div>
                  <div className="text-sm text-yellow-600 mt-1">警告</div>
                </div>
                <div className="bg-red-50 rounded-lg p-4">
                  <div className="text-2xl font-bold text-red-700">
                    {results.filter(r => r.status === 'error').length}
                  </div>
                  <div className="text-sm text-red-600 mt-1">錯誤</div>
                </div>
              </div>
            </div>

            {/* Recommendations */}
            {results.some(r => r.status === 'error' || r.status === 'warning') && (
              <div className="border-t border-slate-200 pt-4 mt-6">
                <h3 className="font-semibold text-slate-700 mb-3">建議修正</h3>
                <ul className="space-y-2 text-sm text-slate-600">
                  {results.some(r => r.category === 'Email 通知' && r.status === 'error') && (
                    <li className="flex items-start gap-2">
                      <span className="text-red-600">•</span>
                      <span>請到「通報設定」頁面啟用 Email 通知功能</span>
                    </li>
                  )}
                  {results.some(r => r.category === 'Email 設定' && r.status === 'error') && (
                    <li className="flex items-start gap-2">
                      <span className="text-red-600">•</span>
                      <span>請完整填寫 SMTP 設定（主機、端口、用戶名、密碼、發件人）</span>
                    </li>
                  )}
                  {results.some(r => r.message.includes('未設定 Email 收件者')) && (
                    <li className="flex items-start gap-2">
                      <span className="text-red-600">•</span>
                      <span>請在「異常告警」頁面為告警規則設定 Email 收件者</span>
                    </li>
                  )}
                  {results.some(r => r.message.includes('沒有啟用 Email 通知的告警規則')) && (
                    <li className="flex items-start gap-2">
                      <span className="text-yellow-600">•</span>
                      <span>請在「異常告警」頁面勾選「Email 通知」並填寫收件者</span>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}

        {results.length === 0 && !isChecking && (
          <div className="text-center py-12 text-slate-500">
            <AlertCircle className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>點擊「開始診斷」檢查您的告警通知設定</p>
          </div>
        )}
      </div>
    </div>
  )
}
