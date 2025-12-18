import { useState, useEffect } from 'react';
import { 
  Bell, 
  Plus, 
  Trash2, 
  Edit2, 
  AlertTriangle,
  Mail,
  Phone,
  MessageCircle,
  Power,
  Save,
  X,
  CheckCircle,
  AlertCircle
} from 'lucide-react';
import * as api from '../utils/api';
import { toast } from 'sonner@2.0.3';

interface AlertRule {
  id: string;
  deviceId: string;
  deviceName: string;
  field: string;
  condition: 'greater' | 'less' | 'equal' | 'not_equal';
  threshold: number;
  enabled: boolean;
  notificationMethods: {
    line: boolean;
    email: boolean;
    voice: boolean;
  };
  recipients: {
    line?: string[];
    email?: string[];
    phone?: string[];
  };
  createdAt: string;
  lastTriggered?: string;
}

interface AddRuleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (rule: Partial<AlertRule>) => void;
  devices: any[];
  editingRule?: AlertRule | null;
}

function AddRuleModal({ isOpen, onClose, onSave, devices, editingRule }: AddRuleModalProps) {
  const [formData, setFormData] = useState<Partial<AlertRule>>({
    deviceId: '',
    field: '',
    condition: 'greater',
    threshold: 0,
    enabled: true,
    notificationMethods: {
      line: false,
      email: false,
      voice: false
    },
    recipients: {
      line: [],
      email: [],
      phone: []
    }
  });

  const [lineInput, setLineInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');

  useEffect(() => {
    if (editingRule) {
      setFormData(editingRule);
      // Populate input fields
      if (editingRule.recipients.line) setLineInput(editingRule.recipients.line.join(', '));
      if (editingRule.recipients.email) setEmailInput(editingRule.recipients.email.join(', '));
      if (editingRule.recipients.phone) setPhoneInput(editingRule.recipients.phone.join(', '));
    } else {
      // Reset form
      setFormData({
        deviceId: '',
        field: '',
        condition: 'greater',
        threshold: 0,
        enabled: true,
        notificationMethods: {
          line: false,
          email: false,
          voice: false
        },
        recipients: {
          line: [],
          email: [],
          phone: []
        }
      });
      setLineInput('');
      setEmailInput('');
      setPhoneInput('');
    }
  }, [editingRule, isOpen]);

  const handleSave = () => {
    // Validation
    if (!formData.deviceId || !formData.field || formData.threshold === undefined) {
      toast.error('請填寫所有必填欄位');
      return;
    }

    if (!formData.notificationMethods?.line && !formData.notificationMethods?.email && !formData.notificationMethods?.voice) {
      toast.error('請至少選擇一種通報方式');
      return;
    }

    // Parse recipients
    const recipients: any = {};
    if (formData.notificationMethods?.line && lineInput) {
      recipients.line = lineInput.split(',').map(s => s.trim()).filter(Boolean);
    }
    if (formData.notificationMethods?.email && emailInput) {
      recipients.email = emailInput.split(',').map(s => s.trim()).filter(Boolean);
    }
    if (formData.notificationMethods?.voice && phoneInput) {
      recipients.phone = phoneInput.split(',').map(s => s.trim()).filter(Boolean);
    }

    onSave({
      ...formData,
      recipients
    });

    onClose();
  };

  if (!isOpen) return null;

  const selectedDevice = devices.find(d => d.id === formData.deviceId);
  const availableFields = selectedDevice?.fields || [];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-gradient-to-r from-orange-500 to-red-500 text-white p-6 rounded-t-2xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>
            <div>
              <h2 className="text-xl">{editingRule ? '編輯告警規則' : '新增告警規則'}</h2>
              <p className="text-sm text-orange-100">設定設備異常通報條件</p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/20 p-2 rounded-lg transition-colors">
            <X size={24} />
          </button>
        </div>

        {/* Form */}
        <div className="p-6 space-y-6">
          {/* Device Selection */}
          <div>
            <label className="block text-sm mb-2 text-gray-700">選擇設備 *</label>
            <select
              value={formData.deviceId || ''}
              onChange={(e) => setFormData({ ...formData, deviceId: e.target.value, field: '' })}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
            >
              <option value="">請選擇設備</option>
              {devices.map(device => (
                <option key={device.id} value={device.id}>
                  {device.title || device.deviceName || device.name || device.id}
                </option>
              ))}
            </select>
            {devices.length === 0 && (
              <p className="text-xs text-amber-600 mt-2">
                ⚠️ 尚無可用設備，請先在「數據監控」頁面新增設備
              </p>
            )}
          </div>

          {/* Field Selection */}
          <div>
            <label className="block text-sm mb-2 text-gray-700">監控欄位 *</label>
            <select
              value={formData.field || ''}
              onChange={(e) => setFormData({ ...formData, field: e.target.value })}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              disabled={!formData.deviceId}
            >
              <option value="">請選擇欄位</option>
              {availableFields.map((field: any) => (
                <option key={field.name} value={field.name}>{field.label || field.name}</option>
              ))}
            </select>
          </div>

          {/* Condition and Threshold */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2 text-gray-700">條件 *</label>
              <select
                value={formData.condition || 'greater'}
                onChange={(e) => setFormData({ ...formData, condition: e.target.value as any })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              >
                <option value="greater">大於 (&gt;)</option>
                <option value="less">小於 (&lt;)</option>
                <option value="equal">等於 (=)</option>
                <option value="not_equal">不等於 (≠)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm mb-2 text-gray-700">閾值 *</label>
              <input
                type="number"
                value={formData.threshold || ''}
                onChange={(e) => setFormData({ ...formData, threshold: parseFloat(e.target.value) })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                placeholder="輸入閾值"
                step="0.1"
              />
            </div>
          </div>

          {/* Notification Methods */}
          <div>
            <label className="block text-sm mb-3 text-gray-700">通報方式 *</label>
            <div className="space-y-3">
              {/* LINE */}
              <div className="border border-gray-200 rounded-xl p-4">
                <label className="flex items-center gap-3 cursor-pointer mb-3">
                  <input
                    type="checkbox"
                    checked={formData.notificationMethods?.line || false}
                    onChange={(e) => setFormData({
                      ...formData,
                      notificationMethods: {
                        ...formData.notificationMethods!,
                        line: e.target.checked
                      }
                    })}
                    className="w-5 h-5 text-green-500 rounded focus:ring-2 focus:ring-green-500"
                  />
                  <MessageCircle className="text-green-500" size={20} />
                  <span className="flex-1">LINE 通知</span>
                </label>
                {formData.notificationMethods?.line && (
                  <input
                    type="text"
                    value={lineInput}
                    onChange={(e) => setLineInput(e.target.value)}
                    placeholder="輸入 LINE User ID，多個用逗號分隔"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                )}
              </div>

              {/* Email */}
              <div className="border border-gray-200 rounded-xl p-4">
                <label className="flex items-center gap-3 cursor-pointer mb-3">
                  <input
                    type="checkbox"
                    checked={formData.notificationMethods?.email || false}
                    onChange={(e) => setFormData({
                      ...formData,
                      notificationMethods: {
                        ...formData.notificationMethods!,
                        email: e.target.checked
                      }
                    })}
                    className="w-5 h-5 text-blue-500 rounded focus:ring-2 focus:ring-blue-500"
                  />
                  <Mail className="text-blue-500" size={20} />
                  <span className="flex-1">Email 通知</span>
                </label>
                {formData.notificationMethods?.email && (
                  <input
                    type="text"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="輸入電子郵件，多個用逗號分隔"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                )}
              </div>

              {/* Voice */}
              <div className="border border-gray-200 rounded-xl p-4">
                <label className="flex items-center gap-3 cursor-pointer mb-3">
                  <input
                    type="checkbox"
                    checked={formData.notificationMethods?.voice || false}
                    onChange={(e) => setFormData({
                      ...formData,
                      notificationMethods: {
                        ...formData.notificationMethods!,
                        voice: e.target.checked
                      }
                    })}
                    className="w-5 h-5 text-purple-500 rounded focus:ring-2 focus:ring-purple-500"
                  />
                  <Phone className="text-purple-500" size={20} />
                  <span className="flex-1">語音通知</span>
                </label>
                {formData.notificationMethods?.voice && (
                  <input
                    type="text"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="輸入電話號碼，多個用逗號分隔"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Enable/Disable */}
          <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl">
            <input
              type="checkbox"
              checked={formData.enabled ?? true}
              onChange={(e) => setFormData({ ...formData, enabled: e.target.checked })}
              className="w-5 h-5 text-orange-500 rounded focus:ring-2 focus:ring-orange-500"
            />
            <Power className={formData.enabled ? 'text-green-500' : 'text-gray-400'} size={20} />
            <span className="text-sm text-gray-700">啟用此告警規則</span>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-50 px-6 py-4 rounded-b-2xl flex gap-3 justify-end border-t">
          <button
            onClick={onClose}
            className="px-6 py-2.5 border border-gray-300 rounded-xl hover:bg-gray-100 transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2.5 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl hover:from-orange-600 hover:to-red-600 transition-all flex items-center gap-2"
          >
            <Save size={18} />
            保存規則
          </button>
        </div>
      </div>
    </div>
  );
}

export function AlertManagement() {
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AlertRule | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      
      // Fetch devices and rules in parallel
      const [devicesData, rulesData] = await Promise.all([
        api.fetchDevices(),
        api.fetchAlertRules()
      ]);
      
      console.log('Loaded devices:', devicesData);
      console.log('Loaded alert rules:', rulesData);
      
      // Transform devices to include field information
      const devicesWithFields = devicesData.map((device: any) => {
        // Extract available fields from device data
        const fields = [];
        
        // Add default value field
        fields.push({ name: 'value', label: '數值' });
        
        // Add any custom fields from deviceData if they exist
        if (device.deviceData) {
          // Common IoT sensor fields
          const commonFields = [
            { name: 'temperature', label: '溫度' },
            { name: 'humidity', label: '濕度' },
            { name: 'pressure', label: '壓力' },
            { name: 'voltage', label: '電壓' },
            { name: 'current', label: '電流' },
            { name: 'power', label: '功率' },
            { name: 'flow', label: '流量' },
            { name: 'level', label: '液位' },
            { name: 'speed', label: '速度' },
            { name: 'status', label: '狀態' },
          ];
          
          // Add common fields to the list
          fields.push(...commonFields);
        }
        
        return {
          ...device,
          fields
        };
      });
      
      setDevices(devicesWithFields);
      setRules(rulesData);
    } catch (error) {
      console.error('Failed to load data:', error);
      toast.error('載入數據失敗');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRule = async (ruleData: Partial<AlertRule>) => {
    try {
      if (editingRule) {
        // Update existing rule
        await api.updateAlertRule(editingRule.id, ruleData);
        toast.success('告警規則已更新');
      } else {
        // Create new rule
        await api.createAlertRule(ruleData);
        toast.success('告警規則已創建');
      }
      
      loadData();
      setEditingRule(null);
    } catch (error) {
      console.error('Failed to save rule:', error);
      toast.error('保存失敗');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!confirm('確定要刪除此告警規則嗎？')) return;

    try {
      await api.deleteAlertRule(ruleId);
      toast.success('告警規則已刪除');
      loadData();
    } catch (error) {
      console.error('Failed to delete rule:', error);
      toast.error('刪除失敗');
    }
  };

  const handleToggleRule = async (rule: AlertRule) => {
    try {
      await api.updateAlertRule(rule.id, { enabled: !rule.enabled });
      toast.success(rule.enabled ? '告警規則已停用' : '告警規則已啟用');
      loadData();
    } catch (error) {
      console.error('Failed to toggle rule:', error);
      toast.error('操作失敗');
    }
  };

  const getConditionText = (condition: string) => {
    const map: any = {
      'greater': '大於',
      'less': '小於',
      'equal': '等於',
      'not_equal': '不等於'
    };
    return map[condition] || condition;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-orange-500 to-red-500 rounded-2xl flex items-center justify-center shadow-lg">
              <Bell className="text-white" size={24} />
            </div>
            異常通報管理
          </h1>
          <p className="text-gray-500 mt-2">設定設備異常告警規則和通知方式</p>
        </div>
        <button
          onClick={() => {
            setEditingRule(null);
            setIsModalOpen(true);
          }}
          className="px-6 py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl hover:from-orange-600 hover:to-red-600 transition-all flex items-center gap-2 shadow-lg hover:shadow-xl"
        >
          <Plus size={20} />
          新增規則
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 text-white p-6 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-blue-100">總規則數</p>
              <p className="text-3xl mt-1">{rules.length}</p>
            </div>
            <Bell size={32} className="text-blue-200" />
          </div>
        </div>
        <div className="bg-gradient-to-br from-green-500 to-green-600 text-white p-6 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-green-100">已啟用</p>
              <p className="text-3xl mt-1">{rules.filter(r => r.enabled).length}</p>
            </div>
            <CheckCircle size={32} className="text-green-200" />
          </div>
        </div>
        <div className="bg-gradient-to-br from-orange-500 to-orange-600 text-white p-6 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-orange-100">已停用</p>
              <p className="text-3xl mt-1">{rules.filter(r => !r.enabled).length}</p>
            </div>
            <AlertCircle size={32} className="text-orange-200" />
          </div>
        </div>
        <div className="bg-gradient-to-br from-purple-500 to-purple-600 text-white p-6 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-purple-100">監控設備</p>
              <p className="text-3xl mt-1">{new Set(rules.map(r => r.deviceId)).size}</p>
            </div>
            <AlertTriangle size={32} className="text-purple-200" />
          </div>
        </div>
      </div>

      {/* Rules List */}
      <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gradient-to-r from-gray-50 to-gray-100">
              <tr>
                <th className="px-6 py-4 text-left text-sm text-gray-600">狀態</th>
                <th className="px-6 py-4 text-left text-sm text-gray-600">設備</th>
                <th className="px-6 py-4 text-left text-sm text-gray-600">監控欄位</th>
                <th className="px-6 py-4 text-left text-sm text-gray-600">條件</th>
                <th className="px-6 py-4 text-left text-sm text-gray-600">通報方式</th>
                <th className="px-6 py-4 text-left text-sm text-gray-600">最後觸發</th>
                <th className="px-6 py-4 text-left text-sm text-gray-600">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                    <AlertTriangle size={48} className="mx-auto mb-3 text-gray-300" />
                    <p>尚未設定告警規則</p>
                    <p className="text-sm mt-1">點擊「新增規則」開始設定</p>
                  </td>
                </tr>
              ) : (
                rules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4">
                      <button
                        onClick={() => handleToggleRule(rule)}
                        className={`px-3 py-1 rounded-full text-xs flex items-center gap-1 transition-all ${
                          rule.enabled
                            ? 'bg-green-100 text-green-700 hover:bg-green-200'
                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        <Power size={12} />
                        {rule.enabled ? '已啟用' : '已停用'}
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <div>
                        <p className="text-sm">{rule.deviceName}</p>
                        <p className="text-xs text-gray-400">{rule.deviceId}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm">{rule.field}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm">
                        {getConditionText(rule.condition)} {rule.threshold}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex gap-2">
                        {rule.notificationMethods.line && (
                          <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center" title="LINE">
                            <MessageCircle size={16} className="text-green-600" />
                          </div>
                        )}
                        {rule.notificationMethods.email && (
                          <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center" title="Email">
                            <Mail size={16} className="text-blue-600" />
                          </div>
                        )}
                        {rule.notificationMethods.voice && (
                          <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center" title="語音">
                            <Phone size={16} className="text-purple-600" />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-xs text-gray-500">
                        {rule.lastTriggered || '從未觸發'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            setEditingRule(rule);
                            setIsModalOpen(true);
                          }}
                          className="p-2 hover:bg-blue-100 rounded-lg transition-colors text-blue-600"
                          title="編輯"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteRule(rule.id)}
                          className="p-2 hover:bg-red-100 rounded-lg transition-colors text-red-600"
                          title="刪除"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <AddRuleModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingRule(null);
        }}
        onSave={handleSaveRule}
        devices={devices}
        editingRule={editingRule}
      />
    </div>
  );
}