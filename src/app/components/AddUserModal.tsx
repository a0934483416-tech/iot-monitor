import { X, Eye, EyeOff } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { supabase } from '../../lib/supabaseClient'
import { projectId } from '../../../utils/supabase/info'

interface AddUserModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: (data: any) => void
  isSubmitting: boolean
  initialData?: any
  mode?: 'create' | 'edit'
}

interface Role {
  id: string
  name: string
  description: string
  permissions: string[]
}

export function AddUserModal({ isOpen, onClose, onConfirm, isSubmitting, initialData, mode = 'create' }: AddUserModalProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [roles, setRoles] = useState<Role[]>([])
  const [isLoadingRoles, setIsLoadingRoles] = useState(false)
  const [selectedRolePermissions, setSelectedRolePermissions] = useState<string[]>([])
  const { register, handleSubmit, formState: { errors }, reset, setValue, watch } = useForm()

  const ROLES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/roles`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchRoles = async () => {
    setIsLoadingRoles(true)
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(ROLES_URL, {
        method: 'GET',
        headers: headers
      })

      if (response.ok) {
        const data = await response.json()
        console.log('[AddUserModal] Fetched global roles:', data)
        setRoles(data)
      } else {
        console.error('[AddUserModal] Failed to fetch roles:', response.status)
      }
    } catch (error) {
      console.error('[AddUserModal] Error fetching roles:', error)
    } finally {
      setIsLoadingRoles(false)
    }
  }

  useEffect(() => {
    if (isOpen) {
      fetchRoles()
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen && initialData) {
      setValue('username', initialData.user_metadata?.username || '')
      setValue('note', initialData.user_metadata?.note || '')
      
      // 🎯 Wait for roles to load before setting role value
      if (!isLoadingRoles && initialData.user_metadata?.role) {
        setValue('role', initialData.user_metadata.role)
      }
      
      // Set password from KV store if available
      if (initialData.kv_password && initialData.kv_password !== '******') {
        setValue('password', initialData.kv_password)
      }
      // Set permissions if available
      if (initialData.user_metadata?.permissions) {
        setSelectedRolePermissions(initialData.user_metadata.permissions)
      }
    } else if (isOpen) {
      reset({
        username: '',
        password: '',
        role: '',
        note: ''
      })
      setSelectedRolePermissions([])
    }
  }, [isOpen, initialData, setValue, reset, isLoadingRoles])

  // 監聽角色選擇變化，自動更新權限
  useEffect(() => {
    const subscription = watch((value, { name }) => {
      if (name === 'role') {
        const selectedRoleName = value.role
        console.log('[AddUserModal] Role selected:', selectedRoleName)
        
        const role = roles.find(r => r.name === selectedRoleName)
        if (role) {
          console.log('[AddUserModal] Found role with permissions:', role.permissions)
          setSelectedRolePermissions(role.permissions)
        } else {
          console.log('[AddUserModal] No role found or no role selected')
          setSelectedRolePermissions([])
        }
      }
    })
    return () => subscription.unsubscribe()
  }, [watch, roles])

  if (!isOpen) return null

  const onSubmit = (data: any) => {
    // 附加權限數組到提交數據中
    const submitData = {
      ...data,
      permissions: selectedRolePermissions
    }
    console.log('[AddUserModal] ========== 提交用戶 ==========')
    console.log('[AddUserModal] 表單數據:', data)
    console.log('[AddUserModal] 選中的角色:', data.role)
    console.log('[AddUserModal] 當前角色列表:', roles)
    console.log('[AddUserModal] 選中角色的權限:', selectedRolePermissions)
    console.log('[AddUserModal] 最終提交數據:', submitData)
    console.log('[AddUserModal] =====================================')
    
    onConfirm(submitData)
    if (mode === 'create') reset()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-xl font-bold text-gray-900">
            {mode === 'create' ? '新增使用者' : '編輯使用者'}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-5">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-gray-700">帳號 <span className="text-red-500">*</span></label>
            <input
              {...register('username', { required: '請輸入帳號' })}
              type="text"
              readOnly={mode === 'edit'}
              className={`w-full bg-white border border-gray-300 rounded-lg py-2.5 px-4 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all ${mode === 'edit' ? 'bg-gray-100 text-gray-500 focus:ring-0 focus:border-gray-300 cursor-not-allowed' : ''}`}
              placeholder="請輸入帳號"
            />
            {errors.username && <span className="text-red-500 text-xs">{errors.username.message as string}</span>}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-gray-700">
              {mode === 'edit' ? '新密碼 (若不修改請留空)' : '密碼'} {mode === 'create' && <span className="text-red-500">*</span>}
            </label>
            <div className="relative">
              <input
                {...register('password', { 
                  required: mode === 'create' ? '請輸入密碼' : false,
                  minLength: {
                    value: 6,
                    message: '密碼長度至少需 6 個字元'
                  }
                })}
                type={showPassword ? 'text' : 'password'}
                className="w-full bg-white border border-gray-300 rounded-lg py-2.5 px-4 pr-10 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
                placeholder={mode === 'edit' ? "輸入新密碼" : "請輸入密碼"}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.password && <span className="text-red-500 text-xs">{errors.password.message as string}</span>}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-gray-700">角色 <span className="text-red-500">*</span></label>
            <div className="relative">
              <select
                {...register('role', { required: '請選擇角色' })}
                disabled={isLoadingRoles}
                className="w-full bg-white border border-gray-300 rounded-lg py-2.5 px-4 text-gray-900 appearance-none focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all disabled:bg-gray-100 disabled:cursor-not-allowed"
              >
                <option value="">{isLoadingRoles ? '載入角色中...' : '請選擇角色'}</option>
                {roles.map(role => (
                  <option key={role.id} value={role.name}>{role.name}</option>
                ))}
              </select>
              <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
              </div>
            </div>
            {errors.role && <span className="text-red-500 text-xs">{errors.role.message as string}</span>}
            {!isLoadingRoles && roles.length === 0 && (
              <p className="text-xs text-amber-600 mt-1">
                ⚠️ 尚未建立任何角色，請先前往「角色管理」建立角色
              </p>
            )}
            {selectedRolePermissions.length > 0 && (
              <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-xs font-semibold text-blue-900 mb-1.5">
                  📋 此角色擁有的權限 ({selectedRolePermissions.length} 個)：
                </p>
                <div className="flex flex-wrap gap-1">
                  {selectedRolePermissions.map((permission) => (
                    <span key={permission} className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded border border-blue-300">
                      {permission}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-blue-600 mt-1.5">
                  💡 使用者登入後只能看到這些菜單項目
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-gray-700">備註</label>
            <textarea
              {...register('note')}
              rows={3}
              className="w-full bg-white border border-gray-300 rounded-lg py-2.5 px-4 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all resize-none"
              placeholder="輸入備註說明 ( 選填 )"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2.5 px-4 bg-[#009688] text-white font-medium rounded-lg hover:bg-[#00796b] transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isSubmitting ? '處理中...' : (mode === 'create' ? '新增使用者' : '儲存變更')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}