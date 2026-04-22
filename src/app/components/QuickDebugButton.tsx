import { useState } from 'react'
import { Bug, X } from 'lucide-react'

export function QuickDebugButton() {
  const [showDebug, setShowDebug] = useState(false)
  const [debugInfo, setDebugInfo] = useState<any>(null)

  const runQuickDebug = () => {
    const sidebarState = (window as any).__DEBUG_SIDEBAR_STATE__
    setDebugInfo(sidebarState)
    setShowDebug(true)
  }

  if (!showDebug) {
    return (
      <button
        onClick={runQuickDebug}
        className="fixed bottom-4 right-4 z-[9999] w-14 h-14 bg-orange-500 hover:bg-orange-600 text-white rounded-full shadow-lg flex items-center justify-center transition-all hover:scale-110"
        title="快速調試"
      >
        <Bug className="w-6 h-6" />
      </button>
    )
  }

  return (
    <div className="fixed bottom-4 right-4 z-[9999] w-96 bg-white rounded-lg shadow-2xl border-2 border-orange-200 overflow-hidden">
      <div className="bg-orange-500 text-white p-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bug className="w-5 h-5" />
          <h3 className="font-bold">快速調試信息</h3>
        </div>
        <button onClick={() => setShowDebug(false)} className="hover:bg-orange-600 rounded p-1">
          <X className="w-4 h-4" />
        </button>
      </div>
      
      <div className="p-4 max-h-96 overflow-y-auto">
        {debugInfo ? (
          <div className="space-y-3">
            <div className="bg-gray-50 rounded p-3">
              <p className="text-xs font-semibold text-gray-600 mb-1">當前用戶</p>
              <p className="text-sm font-bold">{debugInfo.userProfile?.username || 'N/A'}</p>
              <p className="text-xs text-gray-600">{debugInfo.userProfile?.role || 'N/A'}</p>
            </div>

            <div className={`rounded p-3 ${
              debugInfo.shouldFilterMenus 
                ? 'bg-green-50 border border-green-200' 
                : 'bg-amber-50 border border-amber-200'
            }`}>
              <p className="text-xs font-semibold mb-2">
                {debugInfo.shouldFilterMenus ? '✅ 權限過濾已啟用' : '⚠️ 權限過濾未啟用'}
              </p>
              <p className="text-sm">
                顯示菜單數量: <span className="font-bold text-lg">{debugInfo.filteredCount}</span> / {debugInfo.totalCount}
              </p>
            </div>

            <div className="bg-blue-50 rounded p-3 border border-blue-200">
              <p className="text-xs font-semibold text-gray-700 mb-2">
                允許的菜單 ({debugInfo.allowedMenus?.length || 0} 個)
              </p>
              {debugInfo.allowedMenus && debugInfo.allowedMenus.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {debugInfo.allowedMenus.map((menu: string) => (
                    <span key={menu} className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded">
                      {menu}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-500">無限制（顯示所有菜單）</p>
              )}
            </div>

            <div className="text-xs text-gray-500">
              點擊左下角用戶頭像可打開完整診斷面板
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500">無調試信息</p>
        )}
      </div>
      
      <div className="border-t p-2 bg-gray-50">
        <button
          onClick={runQuickDebug}
          className="w-full text-xs bg-orange-500 hover:bg-orange-600 text-white py-2 rounded transition-colors"
        >
          刷新信息
        </button>
      </div>
    </div>
  )
}
