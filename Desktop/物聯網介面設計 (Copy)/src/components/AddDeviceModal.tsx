import { useState } from 'react';
import { X, Target } from 'lucide-react';

interface AddDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (deviceData: DeviceFormData) => void;
}

export interface DeviceFormData {
  deviceName: string;
  deviceSN: string;
  template: string;
  protocol: string;
  latitude: string;
  longitude: string;
  simCard: string;
  uploadPeriod: string;
  sequence: string;
  supplier: string;
  reportTemplate: string;
  alarmContact: string;
}

const protocolOptions = [
  'ModBus RTU',
  'ModBus TCP',
  'MLINK TCP',
  'Hj212-2017',
  'MLINK MQTT',
  'Aliyun MQTT',
  'ZLAN MQTT',
  'WTBL MQTT',
];

export function AddDeviceModal({ isOpen, onClose, onSave }: AddDeviceModalProps) {
  const [formData, setFormData] = useState<DeviceFormData>({
    deviceName: '',
    deviceSN: '',
    template: '',
    protocol: '',
    latitude: '',
    longitude: '',
    simCard: '',
    uploadPeriod: '30',
    sequence: '1',
    supplier: '',
    reportTemplate: '',
    alarmContact: '',
  });

  const handleChange = (field: keyof DeviceFormData, value: string) => {
    setFormData({ ...formData, [field]: value });
  };

  const handleSave = () => {
    if (!formData.deviceName || !formData.protocol) {
      alert('請填寫設備名稱和設備協議');
      return;
    }
    onSave(formData);
    // Reset form
    setFormData({
      deviceName: '',
      deviceSN: '',
      template: '',
      protocol: '',
      latitude: '',
      longitude: '',
      simCard: '',
      uploadPeriod: '30',
      sequence: '1',
      supplier: '',
      reportTemplate: '',
      alarmContact: '',
    });
  };

  const handleLocate = () => {
    // Simulate getting location
    alert('定位功能：在實際應用中會獲取當前位置');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-auto transform transition-all">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-purple-50">
          <h2 className="text-xl bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">新增 MQTT 設備</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/50 rounded-xl transition-all"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Content */}
        <div className="p-6 space-y-4">
          {/* 設備名稱 */}
          <div>
            <label className="block text-sm mb-2">
              <span className="text-red-500">*</span> 設備名稱：
            </label>
            <input
              type="text"
              placeholder="輸入設備名稱"
              value={formData.deviceName}
              onChange={(e) => handleChange('deviceName', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* 設備號 */}
          <div>
            <label className="block text-sm mb-2">
              <span className="text-red-500">*</span> 設備號：
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="輸入設備號SN"
                value={formData.deviceSN}
                onChange={(e) => handleChange('deviceSN', e.target.value)}
                className="flex-1 px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
              />
              <button className="px-4 py-3 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-xl hover:shadow-lg transition-all">
                HEX格式
              </button>
              <button 
                onClick={handleLocate}
                className="p-3 text-blue-500 hover:bg-blue-50 rounded-xl transition-all"
              >
                <Target size={20} />
              </button>
            </div>
          </div>

          {/* 模板 */}
          <div>
            <label className="block text-sm mb-2">模板：</label>
            <select
              value={formData.template}
              onChange={(e) => handleChange('template', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500 text-gray-500"
            >
              <option value="">請選擇模板</option>
              <option value="template1">模板1</option>
              <option value="template2">模板2</option>
              <option value="template3">模板3</option>
            </select>
          </div>

          {/* 設備協議 */}
          <div>
            <label className="block text-sm mb-2">
              <span className="text-red-500">*</span> 設備協議：
            </label>
            <select
              value={formData.protocol}
              onChange={(e) => handleChange('protocol', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            >
              <option value="">請選擇設備協議</option>
              {protocolOptions.map((protocol) => (
                <option key={protocol} value={protocol}>
                  {protocol}
                </option>
              ))}
            </select>
          </div>

          {/* 經緯度 and SIM卡號 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2">經緯度：</label>
              <input
                type="text"
                placeholder="設備默認經緯度,雙擊喚起地圖"
                value={formData.latitude}
                onChange={(e) => handleChange('latitude', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm mb-2">SIM卡號：</label>
              <input
                type="text"
                placeholder="請輸入sim卡號"
                value={formData.simCard}
                onChange={(e) => handleChange('simCard', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* 上傳周期 and 排序 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2">
                <span className="text-red-500">*</span> 上傳周期（秒）：
              </label>
              <input
                type="number"
                value={formData.uploadPeriod}
                onChange={(e) => handleChange('uploadPeriod', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm mb-2">
                <span className="text-red-500">*</span> 排序：
              </label>
              <input
                type="number"
                value={formData.sequence}
                onChange={(e) => handleChange('sequence', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* 供應商信息 and 報表模板 */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm mb-2">供應商信息：</label>
              <select
                value={formData.supplier}
                onChange={(e) => handleChange('supplier', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500 text-gray-500"
              >
                <option value="">請選擇</option>
                <option value="supplier1">供應商A</option>
                <option value="supplier2">供應商B</option>
                <option value="supplier3">供應商C</option>
              </select>
            </div>
            <div>
              <label className="block text-sm mb-2">報表模板：</label>
              <select
                value={formData.reportTemplate}
                onChange={(e) => handleChange('reportTemplate', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500 text-gray-500"
              >
                <option value="">請選擇</option>
                <option value="report1">報表模板1</option>
                <option value="report2">報表模板2</option>
                <option value="report3">報表模板3</option>
              </select>
            </div>
          </div>

          {/* 報警聯繫人 */}
          <div>
            <label className="block text-sm mb-2">報警聯繫人：</label>
            <select
              value={formData.alarmContact}
              onChange={(e) => handleChange('alarmContact', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500 text-gray-500"
            >
              <option value="">請選擇報警消息通知人</option>
              <option value="contact1">張三</option>
              <option value="contact2">李四</option>
              <option value="contact3">王五</option>
            </select>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-4 p-6 border-t bg-gray-50">
          <button
            onClick={onClose}
            className="px-6 py-2.5 border-2 border-gray-300 rounded-xl hover:bg-white transition-all"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-500 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}