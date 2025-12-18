import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import * as api from '../utils/api';

interface UserEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (userData: any) => void;
  user?: any;
}

export function UserEditModal({ isOpen, onClose, onSave, user }: UserEditModalProps) {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    phone: '',
    email: '',
    role: '正常',
    area: '',
    remarks: '',
  });
  const [roles, setRoles] = useState<any[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);

  // Load roles from role management
  useEffect(() => {
    const loadRoles = async () => {
      setLoadingRoles(true);
      try {
        const loadedRoles = await api.fetchRoles();
        setRoles(loadedRoles);
      } catch (error) {
        console.error('Failed to load roles:', error);
      } finally {
        setLoadingRoles(false);
      }
    };

    if (isOpen) {
      loadRoles();
    }
  }, [isOpen]);

  useEffect(() => {
    if (user) {
      setFormData({
        username: user.username || '',
        password: '', // Don't pre-fill password for security
        phone: user.phone || '',
        email: user.email || '',
        role: user.role || '正常',
        area: user.area || '',
        remarks: user.remarks || '',
      });
    } else {
      setFormData({
        username: '',
        password: '',
        phone: '',
        email: '',
        role: '正常',
        area: '',
        remarks: '',
      });
    }
  }, [user, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-auto transform transition-all">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-purple-50">
          <h2 className="text-xl bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">{user ? '編輯用戶信息' : '新增用戶'}</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/50 rounded-xl transition-all"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Username */}
          <div>
            <label className="block text-sm mb-2">
              用戶名<span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="username"
              value={formData.username}
              onChange={handleChange}
              required
              disabled={!!user}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed transition-colors"
              placeholder="0920655969"
            />
          </div>

          {/* Password */}
          <div>
            <label className="block text-sm mb-2">
              密碼<span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              required={!user}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
              placeholder={user ? '留空則不修改密碼' : 'kmu1234'}
            />
            {user && (
              <p className="text-xs text-gray-500 mt-1">留空���不修改密碼</p>
            )}
          </div>

          {/* Phone */}
          <div>
            <label className="block text-sm mb-2">手機號</label>
            <input
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={handleChange}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="0920655969"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-sm mb-2">郵箱</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="郵箱"
            />
          </div>

          {/* Role */}
          <div>
            <label className="block text-sm mb-2">用戶角色</label>
            <select
              name="role"
              value={formData.role}
              onChange={handleChange}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
            >
              {loadingRoles ? (
                <option value="正常">載入中...</option>
              ) : roles.length > 0 ? (
                <>
                  {roles.map(role => (
                    <option key={role.id} value={role.name}>{role.name}</option>
                  ))}
                </>
              ) : (
                <>
                  <option value="正常">正常</option>
                  <option value="管理員">管理員</option>
                  <option value="訪客">訪客</option>
                </>
              )}
            </select>
            {!loadingRoles && roles.length === 0 && (
              <p className="text-xs text-gray-500 mt-1">
                尚未建立角色，顯示預設選項。前往「角色管理」建立自定義角色。
              </p>
            )}
            {!loadingRoles && roles.length > 0 && (
              <p className="text-xs text-blue-600 mt-1">
                從角色管理載入 {roles.length} 個角色
              </p>
            )}
          </div>

          {/* Area */}
          <div>
            <label className="block text-sm mb-2">地圖區域</label>
            <input
              type="text"
              name="area"
              value={formData.area}
              onChange={handleChange}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="高雄"
            />
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-sm mb-2">備註</label>
            <textarea
              name="remarks"
              value={formData.remarks}
              onChange={handleChange}
              rows={3}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 resize-none transition-colors"
              placeholder="高醫病理部"
            />
          </div>

          {/* Buttons */}
          <div className="flex gap-3 pt-4">
            <button
              type="submit"
              className="flex-1 bg-gradient-to-r from-blue-500 to-blue-600 text-white py-3 rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
            >
              保存
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-200 text-gray-700 py-3 rounded-xl hover:bg-gray-300 transition-colors"
            >
              取消
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}