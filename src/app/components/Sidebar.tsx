import React from 'react';
import { Monitor, Package, Bell, History, User, Settings, Shield, MessageSquare, LineChart, Thermometer, Activity, ChevronLeft, ChevronRight, LogOut, Users, UserCog, Search, Database, Clock, Menu } from 'lucide-react';
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { motion, AnimatePresence } from 'motion/react'
import { projectId } from '../../../utils/supabase/info'

interface SidebarProps {
  activeItem: string
  onNavigate: (item: string) => void
  onLogout: () => void
}

interface UserProfile {
  email: string
  username: string
  role: string
}

interface Role {
  id: string
  name: string
  description: string
  permissions: string[]
}

export function Sidebar({ activeItem, onNavigate, onLogout }: SidebarProps) {
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [allowedMenus, setAllowedMenus] = useState<string[]>([])
  const [shouldFilterMenus, setShouldFilterMenus] = useState<boolean>(false)
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false)

  useEffect(() => {
    const fetchUserProfileAndPermissions = async () => {
      try {
        const { data: { user, session } } = await supabase.auth.getUser()
        if (user) {
          const username = user.user_metadata?.username || user.email?.split('@')[0] || '使用者'
          const role = user.user_metadata?.role || '一般使用者'
          const permissions = user.user_metadata?.permissions || []
          
          console.log('[Sidebar] User logged in:', { 
            username, 
            role, 
            permissions,
            isSubAccount: user.user_metadata?.isSubAccount 
          })
          
          setUserProfile({
            email: user.email || '',
            username: username,
            role: role
          })
          
          // 檢查用戶是否有權限數組
          if (permissions && Array.isArray(permissions) && permissions.length > 0) {
            // 使用者有明確的權限設定 - 過濾菜單
            console.log('[Sidebar] User has explicit permissions:', permissions)
            setShouldFilterMenus(true)
            setAllowedMenus(permissions)
          } else if (user.user_metadata?.isSubAccount) {
            // Legacy 子帳號 - 使用舊的 allowedMenus
            console.log('[Sidebar] User is legacy sub account, using allowedMenus:', user.user_metadata?.allowedMenus)
            setShouldFilterMenus(true)
            setAllowedMenus(user.user_metadata?.allowedMenus || [])
          } else {
            // 沒有權限限制 - 顯示所有菜單（管理員或未設定權限的舊用戶）
            console.log('[Sidebar] User has no permission restrictions - showing all menus')
            setShouldFilterMenus(false)
            setAllowedMenus([])
          }
        }
      } catch (error) {
        console.error('[Sidebar] Error fetching user profile:', error)
      }
    }

    fetchUserProfileAndPermissions()
  }, [])

  const menuItems = [
    { name: '項目監控', icon: Monitor },
    { name: '設備管理', icon: Package },
    { name: '系統巡檢', icon: Thermometer },
    { name: '異常告警', icon: Bell },
    { name: '告警歷史', icon: History },
    { name: '設備狀態查詢', icon: Activity },
    { name: '歷史查詢', icon: Search },
    { name: '曲線圖製作', icon: LineChart },
    { name: '用戶管理', icon: UserCog },
    { name: '角色管理', icon: Settings },
    { name: '子帳號管理', icon: Users },
    { name: '通報設定', icon: MessageSquare },
    { name: '數據庫管理', icon: Database },
    { name: '數據保留', icon: Clock },
    { name: '登入時間管理', icon: Activity },
  ]

  // Filter menus based on user permissions
  const filteredMenuItems = shouldFilterMenus 
    ? menuItems.filter(item => allowedMenus.includes(item.name))
    : menuItems

  // Debug: Log the filtered result
  useEffect(() => {
    console.log('[Sidebar] Filter state:', { 
      shouldFilterMenus, 
      allowedMenus, 
      filteredCount: filteredMenuItems.length,
      totalCount: menuItems.length 
    })
    
    // 在頁面上顯示調試信息（臨時）
    if (typeof window !== 'undefined') {
      (window as any).__DEBUG_SIDEBAR_STATE__ = {
        shouldFilterMenus,
        allowedMenus,
        filteredCount: filteredMenuItems.length,
        totalCount: menuItems.length,
        userProfile
      }
    }
  }, [shouldFilterMenus, allowedMenus, filteredMenuItems.length])

  return (
    <motion.div 
      initial={{ x: -100, opacity: 0 }}
      animate={{ 
        x: 0, 
        opacity: 1,
        width: isCollapsed ? '80px' : '256px'
      }}
      transition={{ duration: 0.3 }}
      className="bg-[#00695c] text-white flex flex-col h-screen shrink-0 relative"
    >
      {/* Header / Logo */}
      <motion.div 
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1 }}
        className="p-5 flex items-center gap-3 border-b border-[#004d40] relative"
      >
        {!isCollapsed && (
          <>
            <motion.div 
              whileHover={{ scale: 1.1, rotate: 5 }}
              className="w-10 h-10 bg-teal-400/20 rounded-lg flex items-center justify-center flex-shrink-0"
            >
              <Monitor className="w-6 h-6 text-teal-100" />
            </motion.div>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 min-w-0"
            >
              <h1 className="font-bold text-base leading-tight text-white">PUYOUNG</h1>
              <p className="text-xs text-teal-200 mt-0.5">物聯網管理平台</p>
            </motion.div>
          </>
        )}
        
        {isCollapsed && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="w-10 h-10 bg-teal-400/20 rounded-lg flex items-center justify-center mx-auto"
          >
            <Monitor className="w-6 h-6 text-teal-100" />
          </motion.div>
        )}
      </motion.div>

      {/* Collapse Toggle Button */}
      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="absolute right-4 top-5 z-10 w-8 h-8 bg-[#004d40] hover:bg-[#003d33] rounded-full flex items-center justify-center shadow-lg transition-colors"
        title={isCollapsed ? '展開側邊欄' : '收起側邊欄'}
      >
        {isCollapsed ? (
          <ChevronRight className="w-4 h-4 text-white" />
        ) : (
          <ChevronLeft className="w-4 h-4 text-white" />
        )}
      </motion.button>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 space-y-1">
        <AnimatePresence>
          {filteredMenuItems.map((item, index) => (
            <motion.button
              key={item.name}
              initial={{ x: -50, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: index * 0.03 }}
              whileHover={{ x: isCollapsed ? 0 : 4, transition: { duration: 0.2 } }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate(item.name)}
              className={`w-full flex items-center gap-3 py-3 text-sm font-medium transition-all relative group
                ${isCollapsed ? 'px-4 justify-center' : 'px-6'}
                ${activeItem === item.name 
                  ? 'bg-[#004d40] text-white border-r-4 border-white' 
                  : 'text-teal-100 hover:bg-[#005c51] hover:text-white'
                }`}
              title={isCollapsed ? item.name : undefined}
            >
              <motion.div
                whileHover={{ rotate: [0, -10, 10, -10, 0], transition: { duration: 0.5 } }}
              >
                <item.icon className="w-5 h-5 flex-shrink-0" />
              </motion.div>
              {!isCollapsed && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  {item.name}
                </motion.span>
              )}
              {activeItem === item.name && (
                <motion.div
                  layoutId="activeIndicator"
                  className="absolute left-0 top-0 bottom-0 w-1 bg-teal-300"
                  initial={false}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                />
              )}
              
              {/* Tooltip for collapsed state */}
              {isCollapsed && (
                <div className="absolute left-full ml-2 px-3 py-2 bg-slate-800 text-white text-sm rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50 shadow-lg">
                  {item.name}
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1 w-2 h-2 bg-slate-800 rotate-45"></div>
                </div>
              )}
            </motion.button>
          ))}
        </AnimatePresence>
      </nav>

      {/* User Profile */}
      <motion.div 
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="p-4 border-t border-[#004d40]"
      >
        {!isCollapsed ? (
          <>
            <div className="flex items-center gap-3 mb-3 px-2">
              <div className="w-10 h-10 bg-teal-500 rounded-full flex items-center justify-center text-lg font-bold flex-shrink-0">
                {userProfile?.username?.charAt(0).toUpperCase() || 'U'}
              </div>
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-1 min-w-0"
              >
                <div className="font-medium text-sm truncate" title={userProfile?.username}>
                  {userProfile?.username || '載入中...'}
                </div>
                <div className="text-xs text-teal-200 truncate" title={userProfile?.role}>
                  {userProfile?.role || '一般使用者'}
                </div>
              </motion.div>
            </div>
            
            <motion.button 
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={onLogout}
              className="w-full flex items-center justify-center gap-2 bg-[#004d40] hover:bg-[#003d33] text-teal-100 py-2 rounded-lg transition-colors text-sm"
            >
              <LogOut className="w-4 h-4" />
              登出
            </motion.button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="w-10 h-10 bg-teal-500 rounded-full flex items-center justify-center text-lg font-bold"
              title={userProfile?.username || '載入中...'}
            >
              {userProfile?.username?.charAt(0).toUpperCase() || 'U'}
            </motion.div>
            
            <motion.button 
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
              onClick={onLogout}
              className="w-10 h-10 flex items-center justify-center bg-[#004d40] hover:bg-[#003d33] text-teal-100 rounded-lg transition-colors"
              title="登出"
            >
              <LogOut className="w-4 h-4" />
            </motion.button>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
