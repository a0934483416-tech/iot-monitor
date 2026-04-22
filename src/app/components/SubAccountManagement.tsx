import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Users, Plus, Edit2, Trash2, Search, X, Loader2, Shield, Eye, EyeOff, CheckSquare, Square } from 'lucide-react'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'motion/react'
import { projectId } from '../../../utils/supabase/info'

interface SubAccount {
  id: string
  username: string
  email: string
  password?: string
  allowedMenus: string[]
  enabled: boolean
  createdAt: string
  parentUsername: string
}

// 所有可用的菜單項目
const ALL_MENUS = [
  '項目監控',
  '異常告警',
  '告警歷史',
  '歷史查詢',
  '曲線圖製作',
]
const MAX_SUB_ACCOUNTS = 3

export function SubAccountManagement() {
  const [subAccounts, setSubAccounts] = useState<SubAccount[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingAccount, setEditingAccount] = useState<SubAccount | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  
  // Form state
  const [formUsername, setFormUsername] = useState('')
  const [formPassword, setFormPassword] = useState('')
  const [formEnabled, setFormEnabled] = useState(true)
  const [formAllowedMenus, setFormAllowedMenus] = useState<string[]>([])
  const [showPassword, setShowPassword] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [currentUserIsSubAccount, setCurrentUserIsSubAccount] = useState(false)

  const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const checkIfSubAccount = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user?.user_metadata?.isSubAccount) {
        setCurrentUserIsSubAccount(true)
      }
    } catch (error) {
      console.error('Error checking user type:', error)
    }
  }

  const fetchSubAccounts = async () => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_URL}/subaccounts`, {
        method: 'GET',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to fetch sub accounts')

      const data = await response.json()
      setSubAccounts(data)
    } catch (error) {
      console.error('Error fetching sub accounts:', error)
      toast.error('載入子帳號失敗')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    checkIfSubAccount()
    fetchSubAccounts()
  }, [])

  const handleOpenModal = (account?: SubAccount) => {
    if (account) {
      setEditingAccount(account)
      setFormUsername(account.username)
      setFormPassword('')
      setFormEnabled(account.enabled)
      setFormAllowedMenus(account.allowedMenus.filter(menu => ALL_MENUS.includes(menu)))
    } else {
      if (subAccounts.length >= MAX_SUB_ACCOUNTS) {
        toast.error(`最多只能建立 ${MAX_SUB_ACCOUNTS} 位子帳號`)
        return
      }

      setEditingAccount(null)
      setFormUsername('')
      setFormPassword('')
      setFormEnabled(true)
      setFormAllowedMenus([])
    }
    setShowPassword(false)
    setShowModal(true)
  }

  const handleCloseModal = () => {
    setShowModal(false)
    setEditingAccount(null)
    setFormUsername('')
    setFormPassword('')
    setFormEnabled(true)
    setFormAllowedMenus([])
    setShowPassword(false)
  }

  const toggleMenu = (menu: string) => {
    setFormAllowedMenus(prev => {
      if (prev.includes(menu)) {
        return prev.filter(m => m !== menu)
      } else {
        return [...prev, menu]
      }
    })
  }

  const selectAllMenus = () => {
    setFormAllowedMenus([...ALL_MENUS])
  }

  const deselectAllMenus = () => {
    setFormAllowedMenus([])
  }

  const handleSubmit = async () => {
    if (!editingAccount && subAccounts.length >= MAX_SUB_ACCOUNTS) {
      toast.error(`最多只能建立 ${MAX_SUB_ACCOUNTS} 位子帳號`)
      return
    }

    if (!formUsername.trim()) {
      toast.error('請填寫必填欄位')
      return
    }

    if (!editingAccount && !formPassword.trim()) {
      toast.error('請設定密碼')
      return
    }

    if (!editingAccount && formPassword.length < 6) {
      toast.error('密碼至少需要 6 個字元')
      return
    }

    if (editingAccount && formPassword && formPassword.length < 6) {
      toast.error('密碼至少需要 6 個字元')
      return
    }

    if (formAllowedMenus.length === 0) {
      toast.error('請至少選擇一個允許的菜單')
      return
    }

    setIsSaving(true)

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const payload: any = {
        username: formUsername.trim(),
        enabled: formEnabled,
        allowedMenus: formAllowedMenus
      }

      // Only include password if it's provided
      if (formPassword && formPassword.trim()) {
        payload.password = formPassword.trim()
      }

      console.log('Submitting payload:', { ...payload, password: payload.password ? '***' : undefined })

      const url = editingAccount 
        ? `${API_URL}/subaccounts/${editingAccount.id}`
        : `${API_URL}/subaccounts`

      const method = editingAccount ? 'PUT' : 'POST'

      const response = await fetch(url, {
        method: method,
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to save sub account')
      }

      toast.success(editingAccount ? '子帳號已更新' : '子帳號已新增')
      handleCloseModal()
      fetchSubAccounts()
    } catch (error: any) {
      console.error('Error saving sub account:', error)
      toast.error(error.message || '儲存失敗')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (account: SubAccount) => {
    if (!confirm(`確定要刪除子帳號「${account.username}」嗎？`)) {
      return
    }

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${API_URL}/subaccounts/${account.id}`, {
        method: 'DELETE',
        headers: headers
      })

      if (!response.ok) throw new Error('Failed to delete sub account')

      toast.success('子帳號已刪除')
      fetchSubAccounts()
    } catch (error) {
      console.error('Error deleting sub account:', error)
      toast.error('刪除失敗')
    }
  }

  const filteredAccounts = subAccounts.filter(account => 
    account.username.toLowerCase().includes(searchQuery.toLowerCase())
  )
  const subAccountLimitReached = subAccounts.length >= MAX_SUB_ACCOUNTS

  if (currentUserIsSubAccount) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Shield className="w-16 h-16 text-slate-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-slate-700 mb-2">權限不足</h3>
          <p className="text-slate-500">子帳號無法管理其他子帳號</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
          <Users className="w-8 h-8 text-teal-600" />
          子帳號管理
        </h1>
        <p className="text-slate-500 ml-11">管理子帳號及其菜單權限設定</p>
      </div>

      {/* Search and Add */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
          <input
            type="text"
            placeholder="搜尋子帳號..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
          />
        </div>
        <button
          onClick={() => handleOpenModal()}
          disabled={subAccountLimitReached}
          className="px-6 py-3 bg-gradient-to-r from-teal-600 to-teal-700 text-white rounded-xl hover:from-teal-700 hover:to-teal-800 transition-all flex items-center justify-center gap-2 font-medium shadow-lg shadow-teal-600/30 hover:shadow-xl hover:shadow-teal-600/40 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
        >
          <Plus className="w-5 h-5" />
          新增子帳號
        </button>
      </div>
      <p className={`text-sm ${subAccountLimitReached ? 'text-red-500' : 'text-slate-500'}`}>
        已建立 {subAccounts.length} / {MAX_SUB_ACCOUNTS} 位子帳號
      </p>

      {/* Sub Accounts List */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 text-teal-600 animate-spin" />
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400">
            <Users className="w-16 h-16 mb-4 opacity-50" />
            <p className="font-medium text-lg">
              {searchQuery ? '找不到符合的子帳號' : '尚未建立子帳號'}
            </p>
            {!searchQuery && (
              <p className="text-sm mt-2">點擊「新增子帳號」開始建立</p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-4 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">
                    子帳號
                  </th>
                  <th className="px-6 py-4 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Email
                  </th>
                  <th className="px-6 py-4 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">
                    允許的菜單
                  </th>
                  <th className="px-6 py-4 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">
                    狀態
                  </th>
                  <th className="px-6 py-4 text-left text-xs font-bold text-slate-600 uppercase tracking-wider">
                    建立時間
                  </th>
                  <th className="px-6 py-4 text-right text-xs font-bold text-slate-600 uppercase tracking-wider">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAccounts.map((account) => (
                  <motion.tr
                    key={account.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900">{account.username}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-slate-600">{account.email}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1">
                        {account.allowedMenus.slice(0, 3).map(menu => (
                          <span
                            key={menu}
                            className="px-2 py-1 bg-teal-50 text-teal-700 text-xs rounded-md font-medium"
                          >
                            {menu}
                          </span>
                        ))}
                        {account.allowedMenus.length > 3 && (
                          <span className="px-2 py-1 bg-slate-100 text-slate-600 text-xs rounded-md font-medium">
                            +{account.allowedMenus.length - 3}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                        account.enabled 
                          ? 'bg-green-100 text-green-700' 
                          : 'bg-red-100 text-red-700'
                      }`}>
                        {account.enabled ? '啟用' : '停用'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-slate-600">
                        {new Date(account.createdAt).toLocaleDateString('zh-TW')}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleOpenModal(account)}
                          className="p-2 text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                          title="編輯"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(account)}
                          className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="刪除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between p-6 border-b border-slate-200">
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  <Users className="w-6 h-6 text-teal-600" />
                  {editingAccount ? '編輯子帳號' : '新增子帳號'}
                </h2>
                <button
                  onClick={handleCloseModal}
                  className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {/* Username */}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    使用者名稱 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    placeholder="輸入使用者名稱"
                    disabled={!!editingAccount}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all disabled:bg-slate-100 disabled:cursor-not-allowed"
                  />
                  {editingAccount && (
                    <p className="mt-1 text-xs text-slate-500">使用者名稱法修改</p>
                  )}
                </div>

                {/* Password */}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    密碼 {!editingAccount && <span className="text-red-500">*</span>}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder={editingAccount ? '留空表示不修改密碼' : '輸入密碼（至少 6 個字元）'}
                      className="w-full px-4 py-3 pr-12 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {!editingAccount && (
                    <p className="mt-1 text-xs text-slate-500">密碼長度至少需要 6 個字元</p>
                  )}
                  {editingAccount && (
                    <p className="mt-1 text-xs text-slate-500">若要修改密碼，長度至少需要 6 個字元</p>
                  )}
                </div>

                {/* Allowed Menus */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-bold text-slate-700">
                      允許的菜單 <span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={selectAllMenus}
                        className="text-xs text-teal-600 hover:text-teal-700 font-medium"
                      >
                        全選
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={deselectAllMenus}
                        className="text-xs text-slate-600 hover:text-slate-700 font-medium"
                      >
                        取消全選
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-4 bg-slate-50 rounded-xl border border-slate-200">
                    {ALL_MENUS.map(menu => (
                      <label
                        key={menu}
                        className="flex items-center gap-2 p-3 bg-white rounded-lg border border-slate-200 hover:border-teal-300 cursor-pointer transition-all"
                      >
                        <input
                          type="checkbox"
                          checked={formAllowedMenus.includes(menu)}
                          onChange={() => toggleMenu(menu)}
                          className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500"
                        />
                        <span className="text-sm text-slate-700">{menu}</span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    已選擇 {formAllowedMenus.length} / {ALL_MENUS.length} 個菜單
                  </p>
                </div>

                {/* Enabled */}
                <div>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formEnabled}
                      onChange={(e) => setFormEnabled(e.target.checked)}
                      className="w-5 h-5 text-teal-600 rounded border-slate-300 focus:ring-2 focus:ring-teal-500 cursor-pointer"
                    />
                    <span className="text-sm font-medium text-slate-700">啟用此子帳號</span>
                  </label>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center gap-3 p-6 border-t border-slate-100">
                <button
                  onClick={handleCloseModal}
                  className="flex-1 px-6 py-3 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 transition-all font-medium"
                >
                  取消
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={isSaving}
                  className="flex-1 px-6 py-3 bg-gradient-to-r from-teal-600 to-teal-700 text-white rounded-xl hover:from-teal-700 hover:to-teal-800 transition-all font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      儲存中...
                    </>
                  ) : (
                    editingAccount ? '更新' : '新增'
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
