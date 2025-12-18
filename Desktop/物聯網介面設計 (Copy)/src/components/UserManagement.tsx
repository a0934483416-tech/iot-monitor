import { useState, useEffect } from 'react';
import { Search, Plus, Edit, Trash2, Ban } from 'lucide-react';
import { UserEditModal } from './UserEditModal';
import { projectId, publicAnonKey } from '../utils/supabase/info';

interface User {
  id: string;
  username: string;
  phone: string;
  email: string;
  area: string;
  role: string;
  errorCount: number;
  lineCount: number;
  registeredAt: string;
  lastLoginAt: string;
  remarks: string;
  status: string;
}

export function UserManagement() {
  const [users, setUsers] = useState<User[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const itemsPerPage = 10;

  useEffect(() => {
    loadUsers();
    initializeAdmin();
  }, []);

  const initializeAdmin = async () => {
    try {
      await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/auth/init`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
        }
      );
    } catch (error) {
      console.error('Failed to initialize admin:', error);
    }
  };

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/users`,
        {
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json',
          },
        }
      );
      
      if (!response.ok) {
        console.error(`HTTP error! status: ${response.status}`);
        const errorText = await response.text();
        console.error('Error response:', errorText);
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('Response is not JSON:', text);
        throw new Error('Server returned non-JSON response');
      }

      const data = await response.json();
      
      if (data.success) {
        setUsers(data.users);
      } else {
        console.error('Failed to load users:', data.error);
        throw new Error(data.error || 'Failed to load users');
      }
    } catch (error) {
      console.error('Failed to load users:', error);
      // Show error to user but don't break the UI
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddUser = () => {
    setEditingUser(undefined);
    setIsEditModalOpen(true);
  };

  const handleEditUser = (user: User) => {
    setEditingUser(user);
    setIsEditModalOpen(true);
  };

  const handleSaveUser = async (userData: any) => {
    try {
      if (editingUser) {
        // Update existing user
        const updatePayload: any = {
          phone: userData.phone,
          email: userData.email,
          role: userData.role,
          area: userData.area,
          remarks: userData.remarks,
        };
        
        // Only update password if provided
        if (userData.password) {
          updatePayload.password = userData.password;
        }

        const response = await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/users/${editingUser.username}`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${publicAnonKey}`,
            },
            body: JSON.stringify(updatePayload),
          }
        );
        const data = await response.json();
        if (data.success) {
          alert('用戶更新成功');
          loadUsers();
          setIsEditModalOpen(false);
        } else {
          alert(data.error || '更新失敗');
        }
      } else {
        // Create new user
        const response = await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/users`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${publicAnonKey}`,
            },
            body: JSON.stringify(userData),
          }
        );
        const data = await response.json();
        if (data.success) {
          alert('用戶創建成功');
          loadUsers();
          setIsEditModalOpen(false);
        } else {
          alert(data.error || '創建失敗');
        }
      }
    } catch (error) {
      console.error('Failed to save user:', error);
      alert('系統錯誤');
    }
  };

  const handleDeleteUser = async (username: string) => {
    if (!confirm(`確定要刪除用戶 ${username} 嗎？`)) {
      return;
    }

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-4ead94cd/users/${username}`,
        {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${publicAnonKey}`,
          },
        }
      );
      const data = await response.json();
      if (data.success) {
        alert('用戶已刪除');
        loadUsers();
      } else {
        alert(data.error || '刪除失敗');
      }
    } catch (error) {
      console.error('Failed to delete user:', error);
      alert('系統錯誤');
    }
  };

  const filteredUsers = users.filter(user => 
    user.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.phone.includes(searchTerm) ||
    user.remarks.includes(searchTerm)
  );

  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
  const paginatedUsers = filteredUsers.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header Card */}
        <div className="bg-white rounded-2xl shadow-lg p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">用戶管理</h2>
            <button 
              className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
              onClick={handleAddUser}
            >
              <Plus size={18} />
              新增用戶
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-4 top-3.5 text-gray-400" size={20} />
            <input
              type="text"
              placeholder="搜尋用戶名、手機號或備註..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>
        </div>

        {/* Table Card */}
        <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
                <p className="text-gray-600">載入用戶資料中...</p>
              </div>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gradient-to-r from-gray-50 to-gray-100 border-b-2 border-gray-200">
                    <tr>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">用戶名</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">手機號</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">郵箱</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">地圖區域</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">用戶角色</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">錯誤帳密數量</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">Line數</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">註冊時間</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">最近登錄時間</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">備註</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-700">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {paginatedUsers.map((user) => (
                      <tr key={user.id} className="hover:bg-blue-50/50 transition-colors">
                        <td className="px-6 py-4 text-sm">{user.username}</td>
                        <td className="px-6 py-4 text-sm">{user.phone}</td>
                        <td className="px-6 py-4 text-sm">{user.email}</td>
                        <td className="px-6 py-4 text-sm">{user.area}</td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded-full text-xs ${
                            user.role === '管理員' 
                              ? 'bg-gradient-to-r from-purple-100 to-purple-200 text-purple-700'
                              : user.role === '開啟PDF報表'
                              ? 'bg-gradient-to-r from-blue-100 to-blue-200 text-blue-700'
                              : 'bg-gradient-to-r from-gray-100 to-gray-200 text-gray-700'
                          }`}>
                            {user.role}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm">{user.errorCount}</td>
                        <td className="px-6 py-4 text-sm">{user.lineCount}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{user.registeredAt}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{user.lastLoginAt || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-600 max-w-xs truncate">{user.remarks}</td>
                        <td className="px-6 py-4">
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleEditUser(user)}
                              className="p-2 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200 transition-colors"
                              title="編輯"
                            >
                              <Edit size={16} />
                            </button>
                            <button
                              onClick={() => handleDeleteUser(user.username)}
                              className="p-2 bg-red-100 text-red-600 rounded-lg hover:bg-red-200 transition-colors"
                              title="刪除"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="bg-gradient-to-r from-gray-50 to-gray-100 border-t border-gray-200 px-6 py-4 flex items-center justify-between">
                <div className="text-sm text-gray-600">
                  顯示 {((currentPage - 1) * itemsPerPage) + 1} 到 {Math.min(currentPage * itemsPerPage, filteredUsers.length)} 筆，共 {filteredUsers.length} 筆資料
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                    className="px-4 py-2 bg-white border-2 border-gray-200 rounded-xl hover:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  >
                    上一頁
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`px-4 py-2 rounded-xl transition-all ${
                        currentPage === page
                          ? 'bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-lg'
                          : 'bg-white border-2 border-gray-200 hover:border-blue-500'
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                  <button
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 bg-white border-2 border-gray-200 rounded-xl hover:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  >
                    下一頁
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Edit Modal */}
      <UserEditModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSave={handleSaveUser}
        user={editingUser}
      />
    </div>
  );
}