import { X } from 'lucide-react';
import { DeviceFormData } from './AddDeviceModal';

interface DeviceDetailPanelProps {
  isOpen: boolean;
  onClose: () => void;
  deviceName: string;
  deviceData?: DeviceFormData;
  value: string;
  unit?: string;
  timestamp: string;
  onViewHistory?: () => void;
}

export function DeviceDetailPanel({ 
  isOpen, 
  onClose, 
  deviceName, 
  deviceData, 
  value, 
  unit, 
  timestamp,
  onViewHistory
}: DeviceDetailPanelProps) {
  if (!isOpen) return null;

  const detailItems = [
    { label: '設備名稱', value: deviceName },
    { label: '當前數值', value: `${value}${unit || ''}` },
    { label: '更新時間', value: timestamp },
    { label: '設備號 (SN)', value: deviceData?.deviceSN || '未設定' },
    { label: '設備協議', value: deviceData?.protocol || '未設定' },
    { label: '模板', value: deviceData?.template || '未設定' },
    { label: '經緯度', value: deviceData?.latitude || '未設定' },
    { label: 'SIM卡號', value: deviceData?.simCard || '未設定' },
    { label: '上傳周期（秒）', value: deviceData?.uploadPeriod || '未設定' },
    { label: '排序', value: deviceData?.sequence || '未設定' },
    { label: '供應商信息', value: deviceData?.supplier || '未設定' },
    { label: '報表模板', value: deviceData?.reportTemplate || '未設定' },
    { label: '報警聯繫人', value: deviceData?.alarmContact || '未設定' },
  ];

  return (
    <div className="w-80 bg-white border-r border-gray-200 flex flex-col shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b bg-[#3498db] text-white">
        <h2 className="text-lg">設備詳細資訊</h2>
        <button
          onClick={onClose}
          className="p-1 hover:bg-blue-600 rounded transition-colors"
        >
          <X size={20} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          {/* Current Value Card */}
          <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4 border border-blue-200">
            <div className="text-sm text-gray-600 mb-1">即時數值</div>
            <div className="text-4xl mb-1">
              {value}
              {unit && <span className="text-2xl ml-1">{unit}</span>}
            </div>
            <div className="text-xs text-gray-500">{timestamp}</div>
          </div>

          {/* Basic Information */}
          <div>
            <h3 className="text-sm text-gray-500 mb-3 pb-2 border-b">基本資訊</h3>
            <div className="space-y-3">
              {detailItems.slice(0, 3).map((item, index) => (
                <div key={index}>
                  <div className="text-xs text-gray-500 mb-1">{item.label}</div>
                  <div className="text-sm">{item.value}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Device Configuration */}
          <div>
            <h3 className="text-sm text-gray-500 mb-3 pb-2 border-b">設備配置</h3>
            <div className="space-y-3">
              {detailItems.slice(3, 10).map((item, index) => (
                <div key={index}>
                  <div className="text-xs text-gray-500 mb-1">{item.label}</div>
                  <div className="text-sm break-all">{item.value}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Additional Settings */}
          <div>
            <h3 className="text-sm text-gray-500 mb-3 pb-2 border-b">其他設定</h3>
            <div className="space-y-3">
              {detailItems.slice(10).map((item, index) => (
                <div key={index}>
                  <div className="text-xs text-gray-500 mb-1">{item.label}</div>
                  <div className="text-sm">{item.value}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Status Indicators */}
          <div>
            <h3 className="text-sm text-gray-500 mb-3 pb-2 border-b">運行狀態</h3>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">連線狀態</span>
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                  <span className="text-sm text-green-600">在線</span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">數據上傳</span>
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                  <span className="text-sm text-green-600">正常</span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">設備狀態</span>
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                  <span className="text-sm text-green-600">運行中</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-4 border-t bg-gray-50">
        <button 
          onClick={onViewHistory}
          className="w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
        >
          查看歷史數據
        </button>
      </div>
    </div>
  );
}