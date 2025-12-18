import { useState, useEffect } from 'react';
import { Plus, Trash2, Edit, X, Check } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import * as api from '../utils/api';

interface Role {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  createdAt: string;
}

// 可用的菜單權限列表
const availablePermissions = [
  { id: '不動顯監', label: '不動顯監' },
  { id: '會議廳監', label: '會議廳監' },
  { id: '環顧監控', label: '環顧監控' },
  { id: '數據監控', label: '數據監控' },
  { id: '歷史數據', label: '歷史數據' },
  { id: '統計監視', label: '統計監視' },
  { id: '用戶管理', label: '用戶管理' },
  { id: '角色管理', label: '角色管理' },
  { id: '平台設備', label: '平台設備' },
  { id: '圖標管理', label: '圖標管理' },
  { id: '平台設置', label: '平台設置' },
  { id: '總管理員', label: '總管理員' },
  { id: '工作中心', label: '工作中心' },
  { id: '定時任務', label: '定時任務' },
  { id: '規則管理', label: '規則管理' },
  { id: '設備管理', label: '設備管理' },
  { id: '聯表管理', label: '聯表管理' },
  { id: '時數包裝', label: '時數包裝' },
  { id: '組織管理', label: '組織管理' },
  { id: '大屏展示', label: '大屏展示' },
  { id: '平台管理', label: '平台管理' },
];

export function RoleManagement() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    permissions: [] as string[],
  });

  useEffect(() => {
    loadRoles();
  }, []);

  const loadRoles = async () => {
    setIsLoading(true);
    try {
      const loadedRoles = await api.fetchRoles();
      setRoles(loadedRoles);
    } catch (error) {
      console.error('Failed to load roles:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddRole = () => {
    setFormData({ name: '', description: '', permissions: [] });
    setEditingRole(null);
    setShowAddModal(true);
  };

  const handleEditRole = (role: Role) => {
    setFormData({
      name: role.name,
      description: role.description,
      permissions: role.permissions,
    });
    setEditingRole(role);
    setShowAddModal(true);
  };

  const handleDeleteRole = async (roleId: string) => {
    if (!confirm('確定要刪除此角色嗎？')) return;

    const success = await api.deleteRole(roleId);
    if (success) {
      setRoles(roles.filter(r => r.id !== roleId));
    } else {
      alert('刪除角色失敗');
    }
  };

  const handleSaveRole = async () => {
    if (!formData.name.trim()) {
      alert('請輸入角色名稱');
      return;
    }

    try {
      if (editingRole) {
        // 更新現有角色
        const updated = await api.updateRole(editingRole.id, formData);
        if (updated) {
          setRoles(roles.map(r => r.id === editingRole.id ? updated : r));
          setShowAddModal(false);
        } else {
          alert('更新角色失敗');
        }
      } else {
        // 新增角色
        const newRole: Role = {
          id: Date.now().toString(),
          name: formData.name,
          description: formData.description,
          permissions: formData.permissions,
          createdAt: new Date().toISOString(),
        };

        const saved = await api.createRole(newRole);
        if (saved) {
          setRoles([...roles, saved]);
          setShowAddModal(false);
        } else {
          alert('新增角色失敗');
        }
      }
    } catch (error) {
      console.error('Failed to save role:', error);
      alert('儲存角色失敗');
    }
  };

  const handlePermissionToggle = (permissionId: string) => {
    // 如果不是管理员角色，且尝试勾选用户管理权限，则阻止
    const isAdminRole = formData.name === '管理員' || formData.name === '管理员' || formData.name === '系統管理員' || formData.name === '系统管理员';
    
    if (permissionId === '用戶管理' && !isAdminRole) {
      alert('只有管理員角色才能擁有「用戶管理」權限');
      return;
    }

    setFormData(prev => ({
      ...prev,
      permissions: prev.permissions.includes(permissionId)
        ? prev.permissions.filter(p => p !== permissionId)
        : [...prev.permissions, permissionId]
    }));
  };

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl mb-2">角色管理</h1>
              <p className="text-gray-600">管理系統角色和權限設定</p>
            </div>
            <Button
              onClick={handleAddRole}
              className="flex items-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
            >
              <Plus size={18} />
              新增角色
            </Button>
          </div>
        </div>

        {/* Roles Table */}
        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
              <p className="text-gray-600">載入角色資料中...</p>
            </div>
          </div>
        ) : roles.length === 0 ? (
          <div className="bg-white rounded-xl shadow-sm p-12 text-center">
            <p className="text-gray-600 mb-4">尚未建立任何角色</p>
            <Button
              onClick={handleAddRole}
              className="bg-blue-500 text-white hover:bg-blue-600"
            >
              建立第一個角色
            </Button>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm text-gray-600">序號</th>
                  <th className="px-6 py-4 text-left text-sm text-gray-600">角色名稱</th>
                  <th className="px-6 py-4 text-left text-sm text-gray-600">角色描述</th>
                  <th className="px-6 py-4 text-left text-sm text-gray-600">權限數量</th>
                  <th className="px-6 py-4 text-left text-sm text-gray-600">建立時間</th>
                  <th className="px-6 py-4 text-center text-sm text-gray-600">操作</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((role, index) => (
                  <tr key={role.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4">{index + 1}</td>
                    <td className="px-6 py-4">{role.name}</td>
                    <td className="px-6 py-4 text-gray-600">{role.description || '-'}</td>
                    <td className="px-6 py-4">
                      <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm">
                        {role.permissions.length} 個權限
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-600">
                      {new Date(role.createdAt).toLocaleDateString('zh-TW')}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          onClick={() => handleEditRole(role)}
                          className="p-2 hover:bg-blue-50 text-blue-600 rounded-lg transition-colors"
                          variant="ghost"
                        >
                          <Edit size={16} />
                        </Button>
                        <Button
                          onClick={() => handleDeleteRole(role.id)}
                          className="p-2 hover:bg-red-50 text-red-600 rounded-lg transition-colors"
                          variant="ghost"
                        >
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Add/Edit Role Modal */}
        {showAddModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                <h2 className="text-xl">{editingRole ? '編輯角色' : '新增角色'}</h2>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* Role Name */}
                <div>
                  <Label htmlFor="roleName" className="text-sm mb-2 block">
                    * 名稱
                  </Label>
                  <Input
                    id="roleName"
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="請輸入角色名稱"
                    className="rounded-xl"
                  />
                </div>

                {/* Role Description */}
                <div>
                  <Label htmlFor="roleDescription" className="text-sm mb-2 block">
                    角色描述
                  </Label>
                  <Input
                    id="roleDescription"
                    type="text"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="描述"
                    className="rounded-xl"
                  />
                </div>

                {/* Permissions */}
                <div>
                  <Label className="text-sm mb-3 block">菜單</Label>
                  <div className="border border-gray-200 rounded-xl p-4 max-h-96 overflow-y-auto">
                    <div className="space-y-3">
                      {availablePermissions.map((permission) => {
                        const isAdminRole = formData.name === '管理員' || formData.name === '管理员' || formData.name === '系統管理員' || formData.name === '系统管理员';
                        const isUserManagement = permission.id === '用戶管理';
                        const isDisabled = isUserManagement && !isAdminRole;
                        
                        return (
                          <div key={permission.id} className={`flex items-center space-x-3 ${isDisabled ? 'opacity-50' : ''}`}>
                            <Checkbox
                              id={`perm-${permission.id}`}
                              checked={formData.permissions.includes(permission.id)}
                              onCheckedChange={() => handlePermissionToggle(permission.id)}
                              disabled={isDisabled}
                            />
                            <label
                              htmlFor={`perm-${permission.id}`}
                              className={`text-sm flex-1 py-1 ${isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              {permission.label}
                              {isUserManagement && !isAdminRole && (
                                <span className="ml-2 text-xs text-red-500">(僅管理員可用)</span>
                              )}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    已選擇 {formData.permissions.length} 個權限
                  </p>
                  {formData.name && !(formData.name === '管理員' || formData.name === '管理员' || formData.name === '系統管理員' || formData.name === '系统管理员') && (
                    <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                      ⚠️ 注意：「用戶管理」權限僅限管理員角色使用
                    </p>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-end gap-3">
                <Button
                  onClick={() => setShowAddModal(false)}
                  className="px-6 py-2 bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 transition-colors"
                  variant="ghost"
                >
                  取消
                </Button>
                <Button
                  onClick={handleSaveRole}
                  className="px-6 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
                >
                  <Check size={16} className="mr-2" />
                  儲存
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}