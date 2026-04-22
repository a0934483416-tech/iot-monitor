import { useState, useEffect } from 'react'
import { Clock, User, Loader2, Calendar, Activity } from 'lucide-react'
import { projectId } from '../../../utils/supabase/info'
import { supabase } from '../../lib/supabaseClient'
import { toast } from 'sonner'

interface LoginRecord {
  sessionId: string
  loginTime: string
  logoutTime: string | null
  duration: number | null
  userAgent: string
  ipAddress: string
  status: 'active' | 'completed'
}

interface UserLoginHistory {
  userId: string
  email: string
  username: string
  totalLogins: number
  activeLogins: number
  completedLogins: number
  totalMinutes: number
  totalHours: number
  lastLogin: string | null
  loginRecords: LoginRecord[]
}

export function LoginTimeManagement() {
  const [userHistory, setUserHistory] = useState<UserLoginHistory | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/user-login-histories`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchLoginHistories = async () => {
    setIsLoading(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) {
        console.error('[LoginTimeManagement] No auth headers available')
        toast.error('請先登入系統')
        setIsLoading(false)
        return
      }

      // Get current user info
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        console.error('[LoginTimeManagement] No user found')
        toast.error('無法獲取使用者資訊')
        setIsLoading(false)
        return
      }

      console.log('[LoginTimeManagement] Fetching from:', API_URL)
      
      const response = await fetch(API_URL, {
        method: 'GET',
        headers
      })

      console.log('[LoginTimeManagement] Response status:', response.status)

      if (response.status === 401) {
        console.error('[LoginTimeManagement] Unauthorized - signing out')
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!response.ok) {
        const errorText = await response.text()
        console.error('[LoginTimeManagement] Error response:', errorText)
        
        let errorData
        try {
          errorData = JSON.parse(errorText)
        } catch (e) {
          errorData = { error: errorText }
        }
        
        throw new Error(errorData.error || `HTTP ${response.status}: ${errorText}`)
      }

      const data = await response.json()
      console.log('[LoginTimeManagement] Received data:', data)
      
      // Filter to show only current user's history
      const currentUserHistory = data.users?.find((u: UserLoginHistory) => u.userId === user.id)
      
      if (currentUserHistory) {
        setUserHistory(currentUserHistory)
      } else {
        setUserHistory(null)
        toast.info('目前還沒有登入記錄')
      }
    } catch (error: any) {
      console.error('[LoginTimeManagement] Error fetching login histories:', error)
      toast.error(`無法載入登入記錄：${error.message || '未知錯誤'}`)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchLoginHistories()
  }, [])

  const formatDateTime = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleString('zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    })
  }

  const formatDuration = (minutes: number | null) => {
    if (minutes === null) return '使用中'
    
    const hours = Math.floor(minutes / 60)
    const mins = Math.floor(minutes % 60)
    
    if (hours > 0) {
      return `${hours} 小時 ${mins} 分鐘`
    }
    return `${mins} 分鐘`
  }

  return (
    <div className="p-6 lg:p-10 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
          <Clock className="w-8 h-8 text-teal-600" />
          登入時間管理
        </h1>
        <p className="text-slate-500 ml-11">查看您的登入歷史記錄</p>
      </div>

      <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/50 border border-slate-100 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-teal-500/50" />
            載入資料中...
          </div>
        ) : !userHistory ? (
          <div className="p-12 text-center">
            <div className="flex flex-col items-center justify-center text-slate-400">
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                <Clock className="w-8 h-8 opacity-20" />
              </div>
              <p className="font-medium">尚無登入記錄</p>
              <p className="text-sm mt-1 opacity-70">目前還沒有任何登入記錄</p>
            </div>
          </div>
        ) : (
          <>
            {/* User Summary Cards */}
            <div className="p-6 border-b border-slate-100 bg-gradient-to-br from-slate-50/50 to-white">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-teal-50 to-teal-100 text-teal-600 flex items-center justify-center border border-teal-200/50 shadow-sm">
                  <User className="w-8 h-8" />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-xl font-bold text-slate-800">{userHistory.username}</h3>
                    {userHistory.activeLogins > 0 && (
                      <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs font-bold rounded-full border border-green-200">
                        在線
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500">{userHistory.email}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-500">登入次數</span>
                    <Activity className="w-4 h-4 text-teal-600" />
                  </div>
                  <div className="text-3xl font-bold text-teal-600">{userHistory.totalLogins}</div>
                </div>
                <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-500">總使用時數</span>
                    <Clock className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="text-3xl font-bold text-indigo-600">{userHistory.totalHours}</div>
                </div>
                <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-500">最後登入</span>
                    <Calendar className="w-4 h-4 text-purple-600" />
                  </div>
                  <div className="text-sm font-semibold text-slate-700">
                    {userHistory.lastLogin ? formatDateTime(userHistory.lastLogin).split(' ')[0] : '-'}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {userHistory.lastLogin ? formatDateTime(userHistory.lastLogin).split(' ')[1] : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Login Records Table */}
            <div className="p-6">
              <div className="mb-4 flex items-center justify-between">
                <h4 className="text-lg font-bold text-slate-700 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-teal-600" />
                  登入歷史記錄
                </h4>
                <span className="text-sm text-slate-500">
                  共 {userHistory.loginRecords.length} 筆記錄
                </span>
              </div>
              
              {userHistory.loginRecords.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-sm bg-slate-50 rounded-xl">
                  尚無登入記錄
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="p-3 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">登入時間</th>
                        <th className="p-3 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">登出時間</th>
                        <th className="p-3 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">使用時長</th>
                        <th className="p-3 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">狀態</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {userHistory.loginRecords.map((record) => (
                        <tr key={record.sessionId} className="hover:bg-slate-50/50 transition-colors">
                          <td className="p-3 text-slate-700 font-medium whitespace-nowrap">
                            {formatDateTime(record.loginTime)}
                          </td>
                          <td className="p-3 text-slate-600 whitespace-nowrap">
                            {record.logoutTime ? formatDateTime(record.logoutTime) : '-'}
                          </td>
                          <td className="p-3 text-slate-600 font-medium">
                            {formatDuration(record.duration)}
                          </td>
                          <td className="p-3">
                            {record.status === 'active' ? (
                              <span className="px-2 py-1 bg-green-100 text-green-700 text-xs font-bold rounded-full border border-green-200">
                                使用中
                              </span>
                            ) : (
                              <span className="px-2 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-full border border-slate-200">
                                已登出
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}