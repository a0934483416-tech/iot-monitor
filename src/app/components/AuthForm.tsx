import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { supabase } from '../../lib/supabaseClient'
import { Loader2, User, Lock, ArrowRight, LayoutDashboard, Eye, EyeOff } from 'lucide-react'
import { projectId, publicAnonKey } from '../../../utils/supabase/info'
import { motion } from 'motion/react'

interface AuthFormProps {
  onSuccess: () => void
}

const DOMAIN = 'iot.admin'
const ADMIN_USER = 'admin'
const ADMIN_PASS = 'admin123'

export function AuthForm({ onSuccess }: AuthFormProps) {
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  
  const { register, handleSubmit, formState: { errors }, setValue } = useForm({
    defaultValues: {
      username: '',
      password: ''
    }
  })

  // Auto-create admin account on mount and load saved credentials
  useEffect(() => {
    const createAdmin = async () => {
      try {
        console.log('Attempting to create/verify admin account...')
        await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/signup`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`
          },
          body: JSON.stringify({
            email: `${ADMIN_USER}@${DOMAIN}`,
            password: ADMIN_PASS,
            name: 'Administrator'
          })
        })
        console.log('Admin account check complete')
      } catch (e) {
        console.error('Auto-creation failed:', e)
      }
    }
    
    // Load saved credentials from localStorage
    const loadSavedCredentials = () => {
      try {
        const savedUsername = localStorage.getItem('iot_saved_username')
        const savedPassword = localStorage.getItem('iot_saved_password')
        const savedRemember = localStorage.getItem('iot_remember_me')
        
        if (savedRemember === 'true' && savedUsername && savedPassword) {
          setValue('username', savedUsername)
          setValue('password', savedPassword)
          setRememberMe(true)
        }
      } catch (e) {
        console.error('Failed to load saved credentials:', e)
      }
    }
    
    createAdmin()
    loadSavedCredentials()
  }, [])

  const onSubmit = async (data: any) => {
    setIsLoading(true)
    try {
      const username = data.username.trim()
      
      // Try main account first (username@iot.admin)
      let email = `${username}@${DOMAIN}`
      let { data: authData, error } = await supabase.auth.signInWithPassword({
        email: email,
        password: data.password,
      })

      // If failed, try sub account format (username@puyoung.local)
      if (error) {
        email = `${username}@puyoung.local`
        const subAccountAttempt = await supabase.auth.signInWithPassword({
          email: email,
          password: data.password,
        })
        
        if (subAccountAttempt.error) {
          // Both attempts failed, throw the original error
          throw error
        }
        
        authData = subAccountAttempt.data
      }

      // Save credentials to localStorage if "Remember Me" is checked
      if (rememberMe) {
        localStorage.setItem('iot_saved_username', username)
        localStorage.setItem('iot_saved_password', data.password)
        localStorage.setItem('iot_remember_me', 'true')
      } else {
        // Clear saved credentials if "Remember Me" is not checked
        localStorage.removeItem('iot_saved_username')
        localStorage.removeItem('iot_saved_password')
        localStorage.removeItem('iot_remember_me')
      }

      // 🔥 Record login time to backend
      if (authData?.session?.access_token) {
        try {
          const API_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/login-record`
          console.log('[AuthForm] Recording login to:', API_URL)
          
          const loginResponse = await fetch(API_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${authData.session.access_token}`
            },
            body: JSON.stringify({
              userAgent: navigator.userAgent,
              ipAddress: 'N/A' // IP address would need server-side detection
            })
          })
          
          console.log('[AuthForm] Login record response status:', loginResponse.status)
          
          if (loginResponse.ok) {
            const loginData = await loginResponse.json()
            console.log('[AuthForm] Login recorded successfully:', loginData)
            
            // Store session ID returned from backend for logout tracking
            if (loginData.sessionId) {
              localStorage.setItem('iot_session_id', loginData.sessionId)
              console.log('[AuthForm] Session ID stored:', loginData.sessionId)
            }
          } else {
            const errorText = await loginResponse.text()
            console.error('[AuthForm] Failed to record login:', errorText)
          }
        } catch (loginRecordError: any) {
          console.error('[AuthForm] Failed to record login time:', loginRecordError)
          // Don't block login if recording fails
        }
      }

      toast.success('登入成功')
      onSuccess()
    } catch (error: any) {
      console.error(error)
      toast.error('登入失敗：請檢查帳號密碼')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 relative overflow-hidden">
      {/* Decorative Background Elements */}
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-teal-400/20 rounded-full blur-[100px] mix-blend-multiply animate-pulse" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-indigo-400/20 rounded-full blur-[100px] mix-blend-multiply animate-pulse delay-1000" />
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md bg-white/80 backdrop-blur-xl rounded-2xl shadow-xl shadow-slate-200/50 border border-white/50 overflow-hidden relative z-10 mx-4"
      >
        <div className="p-8 pb-6 text-center">
          <motion.div 
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
            className="w-16 h-16 bg-gradient-to-tr from-teal-500 to-teal-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-teal-500/30 text-white transform rotate-3"
          >
            <LayoutDashboard className="w-8 h-8" />
          </motion.div>
          
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              IoT 智能管理系統
            </h2>
            <p className="text-slate-500 text-sm mt-2">
              歡迎回來，請輸入管理員帳號登入
            </p>
          </motion.div>
        </div>

        <div className="p-8 pt-0">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <motion.div 
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="space-y-1.5"
            >
              <label className="text-sm font-semibold text-slate-700 ml-1">帳號</label>
              <div className="relative group">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-teal-500 transition-colors" />
                <input
                  {...register('username', { required: '請輸入帳號' })}
                  type="text"
                  className="w-full bg-slate-50/50 hover:bg-slate-50 border border-slate-200 rounded-xl py-3 pl-11 pr-4 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:bg-white transition-all duration-200"
                  placeholder="請輸入帳號"
                />
              </div>
              {errors.username && <span className="text-rose-500 text-xs font-medium ml-1">{errors.username.message as string}</span>}
            </motion.div>

            <motion.div 
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.6 }}
              className="space-y-1.5"
            >
              <label className="text-sm font-semibold text-slate-700 ml-1">密碼</label>
              <div className="relative group">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-teal-500 transition-colors" />
                <input
                  {...register('password', { required: '請輸入密碼' })}
                  type={showPassword ? 'text' : 'password'}
                  className="w-full bg-slate-50/50 hover:bg-slate-50 border border-slate-200 rounded-xl py-3 pl-11 pr-11 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:bg-white transition-all duration-200"
                  placeholder="請輸入密碼"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && <span className="text-rose-500 text-xs font-medium ml-1">{errors.password.message as string}</span>}
            </motion.div>

            {/* Remember Me Checkbox */}
            <motion.div
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.65 }}
              className="flex items-center gap-2 ml-1"
            >
              <input
                type="checkbox"
                id="rememberMe"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 text-teal-600 bg-slate-50 border-slate-300 rounded focus:ring-teal-500 focus:ring-2 cursor-pointer"
              />
              <label
                htmlFor="rememberMe"
                className="text-sm text-slate-600 cursor-pointer select-none hover:text-teal-600 transition-colors"
              >
                記住密碼
              </label>
            </motion.div>

            <motion.button
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.7 }}
              type="submit"
              disabled={isLoading}
              className="w-full bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white font-bold py-3.5 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-teal-500/30 hover:shadow-teal-500/40 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  登入系統
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </motion.button>
          </form>
        </div>
        
        <div className="bg-slate-50/50 p-4 text-center border-t border-slate-100 backdrop-blur-sm">
          <p className="text-xs text-slate-400">
            © 2026 IoT Management System. All rights reserved.
          </p>
        </div>
      </motion.div>
    </div>
  )
}
