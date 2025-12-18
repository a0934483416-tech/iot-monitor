import { useState } from 'react';
import { AlertCircle, CheckCircle, XCircle } from 'lucide-react';
import { projectId, publicAnonKey } from '../utils/supabase/info';

export function LoginDebug() {
  const [testResults, setTestResults] = useState<any>({});
  const [isTesting, setIsTesting] = useState(false);

  const runTests = async () => {
    setIsTesting(true);
    const results: any = {};

    // Test 1: Check if API is reachable
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/health`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
          },
        }
      );
      const data = await response.json();
      results.apiHealth = response.ok ? 'success' : 'error';
      results.apiHealthMessage = data.status || 'Unknown';
    } catch (error) {
      results.apiHealth = 'error';
      results.apiHealthMessage = String(error);
    }

    // Test 2: Initialize admin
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
      results.adminInit = response.ok ? 'success' : 'error';
      results.adminInitMessage = data.message || data.error || 'Unknown';
    } catch (error) {
      results.adminInit = 'error';
      results.adminInitMessage = String(error);
    }

    // Test 3: Get all users
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/users`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
          },
        }
      );
      const data = await response.json();
      results.usersList = response.ok ? 'success' : 'error';
      results.usersListMessage = data.success 
        ? `找到 ${data.users?.length || 0} 個用戶` 
        : (data.error || 'Unknown');
      results.users = data.users || [];
    } catch (error) {
      results.usersList = 'error';
      results.usersListMessage = String(error);
    }

    // Test 4: Try to login with admin
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/auth/login`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({ username: 'admin', password: 'admin123' }),
        }
      );
      const data = await response.json();
      results.adminLogin = response.ok && data.success ? 'success' : 'error';
      results.adminLoginMessage = data.message || data.error || 'Unknown';
    } catch (error) {
      results.adminLogin = 'error';
      results.adminLoginMessage = String(error);
    }

    setTestResults(results);
    setIsTesting(false);
  };

  const getIcon = (status: string) => {
    if (status === 'success') return <CheckCircle className="text-green-500" size={20} />;
    if (status === 'error') return <XCircle className="text-red-500" size={20} />;
    return <AlertCircle className="text-yellow-500" size={20} />;
  };

  return (
    <div className="mt-4 p-4 bg-white border border-gray-300 rounded-lg">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-medium">系統診斷工具</h3>
        <button
          onClick={runTests}
          disabled={isTesting}
          className="px-3 py-1 bg-blue-500 text-white rounded text-sm hover:bg-blue-600 disabled:opacity-50"
        >
          {isTesting ? '檢測中...' : '執行檢測'}
        </button>
      </div>

      {Object.keys(testResults).length > 0 && (
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2">
            {getIcon(testResults.apiHealth)}
            <span>API 健康檢查: {testResults.apiHealthMessage}</span>
          </div>
          
          <div className="flex items-center gap-2">
            {getIcon(testResults.adminInit)}
            <span>管理員初始化: {testResults.adminInitMessage}</span>
          </div>
          
          <div className="flex items-center gap-2">
            {getIcon(testResults.usersList)}
            <span>用戶列表查詢: {testResults.usersListMessage}</span>
          </div>

          {testResults.users && testResults.users.length > 0 && (
            <div className="ml-7 text-xs text-gray-600">
              <p>已存在的用戶：</p>
              {testResults.users.map((user: any) => (
                <p key={user.username}>- {user.username} ({user.role})</p>
              ))}
            </div>
          )}
          
          <div className="flex items-center gap-2">
            {getIcon(testResults.adminLogin)}
            <span>管理員登入測試: {testResults.adminLoginMessage}</span>
          </div>
        </div>
      )}
    </div>
  );
}
