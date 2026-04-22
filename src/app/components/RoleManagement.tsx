import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Shield, Plus, Edit2, Trash2, Search, X, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'motion/react'
import { projectId } from '../../../utils/supabase/info'

interface Role {
  id: string
  name: string
  description: string
  permissions: string[]
  createdAt: string
}

const AVAILABLE_PERMISSIONS = [
  { id: '項目監控', label: '項目監控' },
  { id: '設備管理', label: '設備管理' },
  { id: '系統巡檢', label: '系統巡檢' },
  { id: '異常告警', label: '異常告警' },
  { id: '告警歷史', label: '告警歷史' },
  { id: '設備狀態查詢', label: '設備狀態查詢' },
  { id: '歷史查詢', label: '歷史查詢' },
  { id: '曲線圖製作', label: '曲線圖製作' },
  { id: '用戶管理', label: '用戶管理' },
  { id: '角色管理', label: '角色管理' },
  { id: '子帳號管理', label: '子帳號管理' },
  { id: '通報設定', label: '通報設定' },
  { id: '登入時間管理', label: '登入時間管理' },
]

export function RoleManagement() {
  const [roles, setRoles] = useState<Role[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingRole, setEditingRole] = useState<Role | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  
  // Form state
  const [formName, setFormName] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formPermissions, setFormPermissions] = useState<string[]>([])
  const [isSaving, setIsSaving] = useState(false)

  const ROLES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/roles`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchRoles = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(ROLES_URL, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to fetch roles')

      const data = await response.json()
      setRoles(data)
    } catch (error) {
      console.error('Error fetching roles:', error)
      toast.error('載入角色失敗')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchRoles()
  }, [])

  const handleOpenModal = (role?: Role) => {
    if (role) {
      setEditingRole(role)
      setFormName(role.name)
      setFormDescription(role.description)
      setFormPermissions(role.permissions)
    } else {
      setEditingRole(null)
      setFormName('')
      setFormDescription('')
      setFormPermissions([])
    }
    setShowModal(true)
  }

  const handleCloseModal = () => {
    setShowModal(false)
    setEditingRole(null)
    setFormName('')
    setFormDescription('')
    setFormPermissions([])
  }

  const togglePermission = (permissionId: string) => {
    setFormPermissions(prev => 
      prev.includes(permissionId)
        ? prev.filter(p => p !== permissionId)
        : [...prev, permissionId]
    )
  }

  const handleSave = async () => {
    if (!formName.trim()) {
      toast.error('請輸入角色名稱')
      return
    }

    if (formPermissions.length === 0) {
      toast.error('請至少選擇一個菜單權限')
      return
    }

    setIsSaving(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const roleData = {
        name: formName.trim(),
        description: formDescription.trim(),
        permissions: formPermissions
      }

      let response
      if (editingRole) {
        // Update existing role
        response = await fetch(`${ROLES_URL}/${editingRole.id}`, {
          method: 'PUT',
          headers: {
            ...headers,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(roleData)
        })
      } else {
        // Create new role
        response = await fetch(ROLES_URL, {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(roleData)
        })
      }

      if (!response.ok) throw new Error('Failed to save role')

      toast.success(editingRole ? '角色已更新' : '角色已新增')
      handleCloseModal()
      fetchRoles()
    } catch (error) {
      console.error('Error saving role:', error)
      toast.error('儲存失敗，請重試')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (role: Role) => {
    if (!confirm(`確定要刪除角色「${role.name}」嗎？`)) return

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${ROLES_URL}/${role.id}`, {
        method: 'DELETE',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to delete role')

      toast.success('角色已刪除')
      fetchRoles()
    } catch (error) {
      console.error('Error deleting role:', error)
      toast.error('刪除失敗，請重試')
    }
  }

  const filteredRoles = roles.filter(role =>
    role.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    role.description.toLowerCase().includes(searchQuery.toLowerCase())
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
          <Shield className="w-8 h-8 text-teal-600" />
          角色管理
        </h1>
        <p className="text-slate-500 ml-11">管理各角色及其可見功能的定義</p>
      </div>

      {/* Search & Actions Bar */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        {/* Search Box */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="搜尋角色名稱或描述..."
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
          新增角色
        </button>
      </div>

      {/* Roles Grid */}
      {filteredRoles.length === 0 ? (
        <div className="col-span-full py-16 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm mb-4">
            <Shield className="w-8 h-8 text-slate-300" />
          </div>
          <p className="font-medium text-lg">
            {searchQuery ? '找不到符合的角色' : '目前沒有角色'}
          </p>
          <p className="text-sm opacity-70">
            {searchQuery ? '請嘗試其他搜尋條件' : '點擊「新增角色」開始建立'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          <AnimatePresence mode="popLayout">
            {filteredRoles.map((role, index) => (
              <motion.div
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2, delay: index * 0.03 }}
                key={role.id}
                className="bg-white rounded-2xl p-6 shadow-sm shadow-slate-200/50 border border-slate-100 hover:shadow-lg hover:shadow-slate-200/60 hover:-translate-y-1 transition-all duration-300 group"
              >
                {/* Header */}
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-gradient-to-br from-teal-500 via-teal-600 to-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-teal-500/30">
                      <Shield className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-800 text-lg group-hover:text-teal-600 transition-colors">
                        {role.name}
                      </h3>
                      <p className="text-xs text-slate-400">{role.permissions.length} 個權限</p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleOpenModal(role)}
                      className="p-2 hover:bg-teal-50 text-teal-600 rounded-lg transition-colors"
                      title="編輯"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(role)}
                      className="p-2 hover:bg-red-50 text-red-600 rounded-lg transition-colors"
                      title="刪除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Description */}
                {role.description && (
                  <p className="text-sm text-slate-500 mb-4 line-clamp-2">
                    {role.description}
                  </p>
                )}

                {/* Permissions Tags */}
                <div className="mb-4">
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                    已授權功能：
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {role.permissions.slice(0, 6).map(permission => (
                      <span
                        key={permission}
                        className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100"
                      >
                        {permission}
                      </span>
                    ))}
                    {role.permissions.length > 6 && (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-600">
                        +{role.permissions.length - 6}
                      </span>
                    )}
                  </div>
                </div>

                {/* Footer */}
                <div className="pt-4 border-t border-slate-50 text-xs text-slate-400">
                  建立於 {new Date(role.createdAt).toLocaleDateString('zh-TW')}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Add/Edit Role Modal */}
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
              <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto pointer-events-auto">
                {/* Modal Header */}
                <div className="sticky top-0 bg-white flex items-center justify-between p-6 border-b border-slate-100 z-10">
                  <h2 className="text-xl font-bold text-slate-800">
                    {editingRole ? '編輯角色' : '新增角色'}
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
                  {/* Role Name */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      角色名稱 <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="例如：管理員、操作員、觀察者"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">
                      描述
                    </label>
                    <textarea
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="輸入角色描述（選填）"
                      rows={3}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all resize-none"
                    />
                  </div>

                  {/* Permissions */}
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-3">
                      菜單權限 <span className="text-red-500">*</span>
                      <span className="text-slate-400 font-normal ml-2">（至少選擇一個）</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {AVAILABLE_PERMISSIONS.map(permission => (
                        <label
                          key={permission.id}
                          className={`flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                            formPermissions.includes(permission.id)
                              ? 'bg-teal-50 border-teal-500 shadow-sm shadow-teal-500/10'
                              : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={formPermissions.includes(permission.id)}
                            onChange={() => togglePermission(permission.id)}
                            className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                          />
                          <span className={`text-sm font-medium ${
                            formPermissions.includes(permission.id)
                              ? 'text-teal-700'
                              : 'text-slate-700'
                          }`}>
                            {permission.label}
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="mt-3 text-xs text-slate-500">
                      已選擇 {formPermissions.length} 個權限
                    </p>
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
                      editingRole ? '更新角色' : '新增角色'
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
