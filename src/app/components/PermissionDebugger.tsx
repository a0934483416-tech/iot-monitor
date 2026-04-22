import { useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { projectId, publicAnonKey } from '../../../utils/supabase/info'
import { RefreshCw, CheckCircle, XCircle, AlertCircle } from 'lucide-react'

export function PermissionDebugger() {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<any>(null)

  const runDiagnostics = async () => {
    setLoading(true)
    const diagnostics: any = {
      timestamp: new Date().toISOString(),
      steps: []
    }

    try {
      // Step 1: Check current user
      diagnostics.steps.push({ step: 1, name: '檢查當前登入用戶', status: 'running' })
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      
      if (userError || !user) {
        diagnostics.steps[0].status = 'error'
        diagnostics.steps[0].error = userError?.message || '未登入'
        setResult(diagnostics)
        setLoading(false)
        return
      }

      diagnostics.steps[0].status = 'success'
      diagnostics.steps[0].data = {
        id: user.id,
        email: user.email,
        username: user.user_metadata?.username,
        role: user.user_metadata?.role,
        permissions: user.user_metadata?.permissions,
        hasPermissions: !!(user.user_metadata?.permissions && user.user_metadata.permissions.length > 0)
      }

      // Step 2: Fetch all roles
      diagnostics.steps.push({ step: 2, name: '獲取所有系統角色', status: 'running' })
      const { data: { session } } = await supabase.auth.getSession()
      
      const rolesResponse = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/roles`,
        {
          headers: {
            'Authorization': `Bearer ${session?.access_token}`
          }
        }
      )

      if (!rolesResponse.ok) {
        diagnostics.steps[1].status = 'error'
        diagnostics.steps[1].error = `HTTP ${rolesResponse.status}`
      } else {
        const roles = await rolesResponse.json()
        diagnostics.steps[1].status = 'success'
        diagnostics.steps[1].data = {
          count: roles.length,
          roles: roles.map((r: any) => ({
            name: r.name,
            permissionCount: r.permissions.length,
            permissions: r.permissions
          }))
        }
      }

      // Step 3: Check if user's role exists in system
      if (diagnostics.steps[1].status === 'success') {
        diagnostics.steps.push({ step: 3, name: '檢查用戶角色是否存在', status: 'running' })
        const roles = diagnostics.steps[1].data.roles
        const userRole = diagnostics.steps[0].data.role
        const matchingRole = roles.find((r: any) => r.name === userRole)

        if (matchingRole) {
          diagnostics.steps[2].status = 'success'
          diagnostics.steps[2].data = {
            matched: true,
            roleName: userRole,
            rolePermissions: matchingRole.permissions
          }
        } else {
          diagnostics.steps[2].status = 'warning'
          diagnostics.steps[2].data = {
            matched: false,
            userRole: userRole,
            availableRoles: roles.map((r: any) => r.name)
          }
        }
      }

      // Step 4: Determine what should happen
      diagnostics.steps.push({ step: 4, name: '判斷應該顯示的菜單', status: 'running' })
      const hasPermissions = diagnostics.steps[0].data.hasPermissions
      
      if (hasPermissions) {
        diagnostics.steps[3].status = 'success'
        diagnostics.steps[3].data = {
          shouldFilter: true,
          reason: '用戶有明確的權限設定',
          allowedMenus: diagnostics.steps[0].data.permissions,
          menuCount: diagnostics.steps[0].data.permissions.length
        }
      } else {
        diagnostics.steps[3].status = 'warning'
        diagnostics.steps[3].data = {
          shouldFilter: false,
          reason: '用戶沒有權限設定，顯示所有菜單',
          menuCount: 12
        }
      }

    } catch (error: any) {
      diagnostics.error = error.message
    }

    setResult(diagnostics)
    setLoading(false)
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'success': return <CheckCircle className="w-5 h-5 text-green-600" />
      case 'error': return <XCircle className="w-5 h-5 text-red-600" />
      case 'warning': return <AlertCircle className="w-5 h-5 text-amber-600" />
      default: return <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
    }
  }

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'success': return 'bg-green-50 border-green-200'
      case 'error': return 'bg-red-50 border-red-200'
      case 'warning': return 'bg-amber-50 border-amber-200'
      default: return 'bg-blue-50 border-blue-200'
    }
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">🔍 權限系統診斷工具</h2>
        <button
          onClick={runDiagnostics}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? '診斷中...' : '開始診斷'}
        </button>
      </div>

      {result && (
        <div className="space-y-4">
          <div className="bg-gray-100 rounded-lg p-4">
            <p className="text-sm text-gray-600">
              診斷時間: {new Date(result.timestamp).toLocaleString('zh-TW')}
            </p>
          </div>

          {result.steps.map((step: any, index: number) => (
            <div key={index} className={`rounded-lg border-2 p-4 ${getStatusBg(step.status)}`}>
              <div className="flex items-start gap-3">
                {getStatusIcon(step.status)}
                <div className="flex-1">
                  <h3 className="font-bold text-gray-900 mb-2">
                    步驟 {step.step}: {step.name}
                  </h3>
                  
                  {step.error && (
                    <div className="text-sm text-red-700 mb-2">
                      ❌ 錯誤: {step.error}
                    </div>
                  )}

                  {step.data && (
                    <div className="bg-white/50 rounded p-3 text-sm">
                      <pre className="whitespace-pre-wrap font-mono text-xs">
                        {JSON.stringify(step.data, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}

          {result.error && (
            <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4">
              <p className="text-red-700 font-semibold">❌ 診斷過程中發生錯誤:</p>
              <p className="text-red-600 text-sm mt-1">{result.error}</p>
            </div>
          )}

          {/* Summary */}
          {result.steps.length > 0 && result.steps[result.steps.length - 1].status === 'success' && (
            <div className="bg-gradient-to-r from-blue-50 to-teal-50 border-2 border-blue-200 rounded-lg p-4">
              <h3 className="font-bold text-gray-900 mb-2">📊 診斷總結</h3>
              <div className="space-y-2 text-sm">
                {result.steps[3]?.data?.shouldFilter ? (
                  <>
                    <p className="text-green-700">
                      ✅ 用戶有 <span className="font-bold">{result.steps[3].data.menuCount}</span> 個權限
                    </p>
                    <p className="text-gray-700">
                      側邊欄應該只顯示這些菜單: 
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {result.steps[3].data.allowedMenus.map((menu: string) => (
                        <span key={menu} className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs">
                          {menu}
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-amber-700">
                    ⚠️ 用戶沒有權限設定，會顯示所有 12 個菜單
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
