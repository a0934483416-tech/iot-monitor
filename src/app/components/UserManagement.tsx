import { useState, useEffect } from 'react'
import { Plus, Search, User, Edit2, Trash2, Loader2, Settings, Shield, MoreHorizontal, UserCog } from 'lucide-react'
import { AddUserModal } from './AddUserModal'
import { projectId } from '../../../utils/supabase/info'
import { supabase } from '../../lib/supabaseClient'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'motion/react'

interface UserData {
  id: string
  email: string
  created_at: string
  kv_password?: string
  user_metadata: {
    username: string
    role: string
    note: string
  }
}

export function UserManagement() {
  const [users, setUsers] = useState<UserData[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create')
  const [editingUser, setEditingUser] = useState<UserData | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/users`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchUsers = async () => {
    setIsLoading(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(API_URL, {
        method: 'GET',
        headers
      })

      if (response.status === 401) {
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to fetch users')
      }

      const data = await response.json()
      setUsers(data)
    } catch (error) {
      console.error('Error fetching users:', error)
      toast.error('無法載入使用者列表')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  const handleAddUser = async (data: any) => {
    setIsSubmitting(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const url = modalMode === 'create' 
        ? API_URL 
        : `${API_URL}/${editingUser?.id}`

      const method = modalMode === 'create' ? 'POST' : 'PUT'

      // Prepare body
      const body: any = {
        role: data.role,
        note: data.note,
        username: modalMode === 'create' ? data.username.trim() : editingUser?.user_metadata?.username,
        permissions: data.permissions || [] // 🔥 新增��包含權限數組
      }

      console.log('[UserManagement] Submitting to API with permissions:', body.permissions)

      if (modalMode === 'create') {
        body.email = `${data.username.trim()}@iot.admin`
        body.password = data.password
      } else {
         if (data.password) body.password = data.password
      }

      const response = await fetch(url, {
        method,
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      })

      if (response.status === 401) {
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || (modalMode === 'create' ? 'Failed to create user' : 'Failed to update user'))
      }

      toast.success(modalMode === 'create' ? '使用者已新增' : '使用者資料已更新')
      setIsModalOpen(false)
      fetchUsers()
    } catch (error: any) {
      let message = error.message
      if (message.includes('already been registered')) {
        message = '此帳號已存在，請更換帳號'
      }
      toast.error(`${modalMode === 'create' ? '新增' : '更新'}失敗: ${message}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  const openAddModal = () => {
    setModalMode('create')
    setEditingUser(null)
    setIsModalOpen(true)
  }

  const openEditModal = (user: UserData) => {
    setModalMode('edit')
    setEditingUser(user)
    setIsModalOpen(true)
  }

  const handleDeleteUser = async (id: string) => {
    if (!confirm('確定要刪除此使用者嗎？')) return

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_URL}/${id}`, {
        method: 'DELETE',
        headers
      })

      if (!response.ok) throw new Error('Failed to delete user')

      toast.success('使用者已刪除')
      setUsers(prev => prev.filter(u => u.id !== id))
    } catch (error) {
      toast.error('刪除失敗')
    }
  }

  const filteredUsers = users.filter(user => {
    const search = searchTerm.toLowerCase()
    const username = user.user_metadata?.username || user.email?.split('@')[0] || ''
    const role = user.user_metadata?.role || ''
    const note = user.user_metadata?.note || ''
    
    return username.toLowerCase().includes(search) || 
           role.toLowerCase().includes(search) || 
           note.toLowerCase().includes(search)
  })

  return (
    <div className="p-6 lg:p-10 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
          <UserCog className="w-8 h-8 text-teal-600" />
          使用者管理
        </h1>
        <p className="text-slate-500 ml-11">管理系統使用者帳號權限與存取控制</p>
      </div>

      <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/50 border border-slate-100 overflow-hidden">
        {/* Toolbar */}
        <div className="p-5 border-b border-slate-100 bg-slate-50/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md group">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-500 transition-colors" />
            <input 
              type="text"
              placeholder="搜尋帳號、角色或備註..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all shadow-sm"
            />
          </div>
          <button 
            onClick={openAddModal}
            className="bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-all flex items-center gap-2 shadow-lg shadow-teal-500/20 hover:shadow-teal-500/30 active:scale-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            新增使用者
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                <th className="p-5 pl-8 text-xs font-bold text-slate-400 uppercase tracking-wider">帳號資訊</th>
                <th className="p-5 text-xs font-bold text-slate-400 uppercase tracking-wider">角色權限</th>
                <th className="p-5 text-xs font-bold text-slate-400 uppercase tracking-wider">備註說明</th>
                <th className="p-5 text-xs font-bold text-slate-400 uppercase tracking-wider">建立時間</th>
                <th className="p-5 pr-8 text-right text-xs font-bold text-slate-400 uppercase tracking-wider">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="p-12 text-center text-slate-400">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-teal-500/50" />
                    載入資料中...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-12 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                        <Search className="w-8 h-8 opacity-20" />
                      </div>
                      <p className="font-medium">找不到符合的使用者</p>
                      <p className="text-sm mt-1 opacity-70">請嘗試更換搜尋關鍵字</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="p-5 pl-8">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-50 to-teal-100 text-teal-600 flex items-center justify-center border border-teal-200/50 shadow-sm">
                          <User className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="font-bold text-slate-700 block text-base">
                            {user.user_metadata?.username || user.email?.split('@')[0]}
                          </span>
                          <span className="text-xs text-slate-400 font-mono">ID: {user.id.slice(0, 8)}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-5">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-600 border border-indigo-100 shadow-sm shadow-indigo-100/50">
                        <Shield className="w-3 h-3" />
                        {user.user_metadata?.role || '未設定角色'}
                      </span>
                    </td>
                    <td className="p-5 text-sm text-slate-500 max-w-xs truncate">
                      {user.user_metadata?.note ? (
                        <span className="text-slate-600">{user.user_metadata.note}</span>
                      ) : (
                        <span className="text-slate-300 italic">無備註</span>
                      )}
                    </td>
                    <td className="p-5 text-sm text-slate-500 font-mono">
                      {new Date(user.created_at).toLocaleString('zh-TW', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false
                      })}
                    </td>
                    <td className="p-5 pr-8 text-right">
                      <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all duration-200 translate-x-2 group-hover:translate-x-0">
                        <button 
                          onClick={() => openEditModal(user)}
                          className="p-2 text-slate-400 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors" 
                          title="編輯"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDeleteUser(user.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" 
                          title="刪除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-500 flex justify-between items-center backdrop-blur-sm">
          <span>共 {filteredUsers.length} 位使用者</span>
          <div className="flex gap-2">
            {/* Pagination placeholder if needed later */}
          </div>
        </div>
      </div>

      <AddUserModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onConfirm={handleAddUser}
        isSubmitting={isSubmitting}
        mode={modalMode}
        initialData={editingUser}
      />
    </div>
  )
}