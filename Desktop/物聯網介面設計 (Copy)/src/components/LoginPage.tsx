import { useState, useEffect } from 'react';
import { User, Lock } from 'lucide-react';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import * as api from '../utils/api';

export function LoginPage({ onLogin }: { onLogin: (user: any) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [serverStatus, setServerStatus] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    // Initialize admin user and test server connection
    const initializeSystem = async () => {
      try {
        // Test connection first
        const isConnected = await api.testConnection();
        setServerStatus(isConnected ? 'online' : 'offline');
        
        if (isConnected) {
          // Initialize admin user
          await initializeAdmin();
        }
      } catch (error) {
        console.error('System initialization error:', error);
        setServerStatus('offline');
      }
    };

    initializeSystem();
  }, []);

  const initializeAdmin = async () => {
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/auth/init`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
        }
      );
      const data = await response.json();
      console.log('Admin initialization:', data.message);
    } catch (error) {
      console.error('Failed to initialize admin:', error);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/auth/login`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({ username, password }),
        }
      );

      const data = await response.json();

      if (data.success) {
        onLogin(data.user);
      } else {
        setError(data.error || '登入失敗');
      }
    } catch (error) {
      console.error('Login error:', error);
      setError('系統錯誤，請稍後再試');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-2xl w-full max-w-md p-8">
        {/* Logo/Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl mb-2">PUYOUNG 平台</h1>
          <p className="text-gray-600">物聯網監控系統</p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-6">
          {/* Username */}
          <div>
            <label className="block text-sm mb-2">用戶名</label>
            <div className="relative">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="請輸入用戶名"
                required
                className="w-full px-4 py-3 pl-11 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
              <User className="absolute left-3 top-3.5 text-gray-400" size={20} />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-sm mb-2">密碼</label>
            <div className="relative">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="請輸入密碼"
                required
                className="w-full px-4 py-3 pl-11 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
              <Lock className="absolute left-3 top-3.5 text-gray-400" size={20} />
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 text-red-600 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Login Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-blue-500 text-white py-3 rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? '登入中...' : '登入'}
          </button>
        </form>

        {/* Footer */}
        <div className="mt-6 text-center text-sm text-gray-600">
          <p>預設帳號: admin</p>
          <p>預設密碼: admin123</p>
          {serverStatus === 'checking' && (
            <p className="text-yellow-600 mt-2">正在檢查系統連線...</p>
          )}
          {serverStatus === 'offline' && (
            <p className="text-red-600 mt-2">系統連線失敗，請檢查網路連線</p>
          )}
        </div>

        {/* Debug Info */}
        <div className="mt-4 p-3 bg-gray-50 rounded text-xs text-gray-600">
          <p className="mb-2">💡 <strong>首次��用說明：</strong></p>
          <p>1. 系統會自動創建預設管理員帳號</p>
          <p>2. 請使用上方的帳號密碼登入</p>
          <p>3. 登入後，每個用戶的設備卡片都是獨立的</p>
          <p>4. 不同用戶之間無法看到彼此的設備</p>
          <p>5. 如有問題，請檢查瀏覽器控制台</p>
        </div>
      </div>
    </div>
  );
}