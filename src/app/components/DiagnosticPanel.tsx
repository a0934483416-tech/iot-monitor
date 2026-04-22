import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'
import { X, RefreshCw } from 'lucide-react'

interface DiagnosticPanelProps {
  isOpen: boolean
  onClose: () => void
}

export function DiagnosticPanel({ isOpen, onClose }: DiagnosticPanelProps) {
  const [userInfo, setUserInfo] = useState<any>(null)
  const [roles, setRoles] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  const fetchDiagnosticData = async () => {
    setLoading(true)
    try {
      // Get current user
      const { data: { user, session } } = await supabase.auth.getUser()
      
      if (user) {
        setUserInfo({
          id: user.id,
          email: user.email,
          metadata: user.user_metadata,
          username: user.user_metadata?.username,
          role: user.user_metadata?.role,
          permissions: user.user_metadata?.permissions,
          isSubAccount: user.user_metadata?.isSubAccount
        })

        // Fetch all roles (for reference only)
        const ROLES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/roles`
        const response = await fetch(ROLES_URL, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${session?.access_token}`
          }
        })

        if (response.ok) {
          const rolesData = await response.json()
          setRoles(rolesData)
        }
      }
    } catch (error) {
      console.error('[Diagnostic] Error:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isOpen) {
      fetchDiagnosticData()
    }
  }, [isOpen])

  if (!isOpen) return null

  const userRole = roles.find(r => r.name === userInfo?.role)

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl max-h-[80vh] overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b bg-blue-50">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-gray-900">🔍 權限診斷面板</h2>
            <button
              onClick={fetchDiagnosticData}
              disabled={loading}
              className="p-1 hover:bg-blue-100 rounded transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto max-h-[calc(80vh-60px)]">
          {/* Current User Info */}
          <div className="space-y-2">
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              👤 當前使用者資訊
            </h3>
            <div className="bg-gray-50 rounded-lg p-4 font-mono text-sm">
              <pre className="whitespace-pre-wrap">
                {JSON.stringify(userInfo, null, 2)}
              </pre>
            </div>
          </div>

          {/* Permission Status - NEW ARCHITECTURE */}
          <div className="space-y-2">
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              🎯 權限狀態（新架構：權限直接存在用戶中）
            </h3>
            <div className={`rounded-lg p-4 ${
              userInfo?.permissions && userInfo.permissions.length > 0
                ? 'bg-green-50 border border-green-200' 
                : 'bg-yellow-50 border border-yellow-200'
            }`}>
              {userInfo?.permissions && userInfo.permissions.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-green-700 font-semibold">✅ 用戶有明確的權限設定</p>
                  <p className="text-sm text-gray-700">
                    角色名稱：<span className="font-bold">{userInfo.role}</span>
                  </p>
                  <p className="text-sm text-gray-700">
                    權限數量：<span className="font-bold">{userInfo.permissions.length}</span>
                  </p>
                  <div className="mt-2">
                    <p className="text-sm font-semibold text-gray-700 mb-1">允許的菜單：</p>
                    <div className="flex flex-wrap gap-1">
                      {userInfo.permissions.map((p: string) => (
                        <span key={p} className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-green-600 mt-2">
                    ✅ 側邊欄應該只顯示這 {userInfo.permissions.length} 個菜單項目
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-amber-700 font-semibold">⚠️ 用戶沒有權限設定</p>
                  <p className="text-sm text-gray-700">
                    用戶角色：<span className="font-bold">{userInfo?.role || '未設置'}</span>
                  </p>
                  <p className="text-sm text-amber-600">
                    💡 因為沒有權限設定，所以會顯示所有 12 個菜單（預設行為）
                  </p>
                  <p className="text-xs text-amber-700 mt-2">
                    建議：編輯此用戶，重新選擇角色以自動套用權限
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* All Roles in System */}
          <div className="space-y-2">
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              📋 系統中所有角色（共 {roles.length} 個）
            </h3>
            <div className="space-y-2">
              {roles.length === 0 ? (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-sm text-yellow-700">
                  ⚠️ 系統中沒有任何角色！請先前往「角色管理」創建角色。
                </div>
              ) : (
                roles.map((role) => (
                  <div 
                    key={role.id} 
                    className={`rounded-lg p-3 border ${
                      role.name === userInfo?.role 
                        ? 'bg-blue-50 border-blue-300 ring-2 ring-blue-200' 
                        : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-gray-900">
                        {role.name}
                        {role.name === userInfo?.role && (
                          <span className="ml-2 text-xs bg-blue-500 text-white px-2 py-0.5 rounded">當前角色</span>
                        )}
                      </span>
                      <span className="text-xs text-gray-500">
                        {role.permissions.length} 個權限
                      </span>
                    </div>
                    {role.description && (
                      <p className="text-sm text-gray-600 mb-2">{role.description}</p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {role.permissions.map((p: string) => (
                        <span key={p} className="px-2 py-0.5 bg-white text-gray-700 text-xs rounded border border-gray-300">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recommendations */}
          <div className="space-y-2">
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              💡 診斷建議
            </h3>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm space-y-2">
              {userInfo?.permissions && userInfo.permissions.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-green-700 font-semibold">✅ 權限配置正確！</p>
                  <p className="text-blue-700">
                    如果側邊欄仍顯示所有菜單，請嘗試以下步驟：
                  </p>
                  <ol className="list-decimal list-inside text-blue-700 space-y-1 ml-2">
                    <li>按 Ctrl + Shift + R 強制刷新頁面</li>
                    <li>重新登出並登入</li>
                    <li>查看瀏覽器 Console 的 [Sidebar] 日誌</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-amber-700 font-semibold">⚠️ 此用戶尚未設定權限</p>
                  <p className="text-blue-700">建議操作步驟：</p>
                  <ol className="list-decimal list-inside text-blue-700 space-y-1 ml-2">
                    {roles.length === 0 && (
                      <li>先前往「角色管理」創建至少一個角色（例如「監控員」）</li>
                    )}
                    <li>前往「用戶管理」點擊此用戶的編輯按鈕</li>
                    <li>重新選擇角色（會自動套用該角色的權限）</li>
                    <li>儲存後重新登入測試</li>
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}