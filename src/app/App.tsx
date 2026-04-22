import { useEffect, useState } from 'react'
import { Toaster } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { AuthForm } from './components/AuthForm'
import { Dashboard } from './components/Dashboard'
import { PDFReport } from './components/PDFReport'
import { Loader2 } from 'lucide-react'

export default function App() {
  const [session, setSession] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isPDFMode, setIsPDFMode] = useState(false)

  useEffect(() => {
    // Check if we're in PDF mode
    const urlParams = new URLSearchParams(window.location.search)
    if (urlParams.has('pdf')) {
      setIsPDFMode(true)
      setIsLoading(false)
      return
    }

    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setIsLoading(false)
    })

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-teal-600 animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {isPDFMode ? (
        <PDFReport />
      ) : (
        <div className="min-h-screen flex flex-col">
          {session ? (
            <Dashboard />
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <AuthForm onSuccess={() => {}} />
            </div>
          )}
        </div>
      )}
      
      <Toaster position="top-right" theme="light" />
    </div>
  )
}