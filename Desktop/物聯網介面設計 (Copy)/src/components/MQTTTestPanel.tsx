import { useState } from 'react';
import { Send, Zap, CheckCircle, XCircle, X } from 'lucide-react';
import * as api from '../utils/api';

interface MQTTTestPanelProps {
  devices: Array<{ id: string; title: string; deviceData?: any; unit?: string }>;
  isOpen: boolean;
  onClose: () => void;
  onDataSent?: () => void; // Callback to refresh data after successful send
}

export function MQTTTestPanel({ devices, isOpen, onClose, onDataSent }: MQTTTestPanelProps) {
  const [deviceSN, setDeviceSN] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('°C');
  const [timestamp, setTimestamp] = useState('');
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSendData = async () => {
    if (!deviceSN || !value) {
      setResult({ success: false, message: '請填寫設備 SN 和數值' });
      return;
    }

    setIsLoading(true);
    setResult(null);

    try {
      const success = await api.sendMQTTData(
        deviceSN,
        parseFloat(value),
        unit || undefined,
        timestamp || undefined
      );

      if (success) {
        setResult({ success: true, message: '數據上傳成功！設備數值已更新' });
        // Clear form
        setValue('');
        setTimestamp('');
        // Call the callback if provided
        if (onDataSent) {
          onDataSent();
        }
      } else {
        setResult({ success: false, message: '數據上傳失敗，請檢查設備 SN 是否存在' });
      }
    } catch (error) {
      setResult({ success: false, message: `錯誤: ${error}` });
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickFill = (device: any) => {
    setDeviceSN(device.deviceData?.deviceSN || '');
    setUnit(device.unit || '°C');
  };

  const handleGenerateTimestamp = () => {
    const now = new Date();
    setTimestamp(now.toISOString().slice(0, 19).replace('T', ' '));
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Zap className="text-yellow-500" size={24} />
            <h2 className="text-2xl">MQTT 數據測試工具</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded"
          >
            <X size={20} />
          </button>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <p className="text-sm text-blue-800">
            此工具模擬 MQTT 設備上傳數據到系統。請選擇或輸入設備 SN，然後填寫數值進行測試。
          </p>
        </div>

        {/* Quick Select Devices */}
        {devices.length > 0 && (
          <div className="mb-6">
            <label className="block text-sm mb-2">快速選擇已建立的設備：</label>
            <div className="flex flex-wrap gap-2">
              {devices.map((device) => (
                <button
                  key={device.id}
                  onClick={() => handleQuickFill(device)}
                  className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded text-sm border border-gray-300"
                >
                  {device.title} ({device.deviceData?.deviceSN || 'No SN'})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Form */}
        <div className="space-y-4">
          {/* Device SN */}
          <div>
            <label className="block text-sm mb-2">
              設備號 (SN) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={deviceSN}
              onChange={(e) => setDeviceSN(e.target.value)}
              placeholder="例如: SN001234567"
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              此 SN 必須與系統中已建立的設備相符
            </p>
          </div>

          {/* Value */}
          <div>
            <label className="block text-sm mb-2">
              數值 <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="例如: 25.5"
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Unit */}
          <div>
            <label className="block text-sm mb-2">單位</label>
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="例如: °C, %, hPa"
              className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Timestamp */}
          <div>
            <label className="block text-sm mb-2">時間戳記（選填）</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={timestamp}
                onChange={(e) => setTimestamp(e.target.value)}
                placeholder="格式: YYYY-MM-DD HH:MM:SS"
                className="flex-1 px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
              <button
                onClick={handleGenerateTimestamp}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded"
              >
                現在
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              如未填寫，將使用當前時間
            </p>
          </div>
        </div>

        {/* Result */}
        {result && (
          <div
            className={`mt-6 p-4 rounded-lg flex items-start gap-3 ${
              result.success
                ? 'bg-green-50 border border-green-200'
                : 'bg-red-50 border border-red-200'
            }`}
          >
            {result.success ? (
              <CheckCircle className="text-green-600 mt-0.5" size={20} />
            ) : (
              <XCircle className="text-red-600 mt-0.5" size={20} />
            )}
            <div className="flex-1">
              <p
                className={`${
                  result.success ? 'text-green-800' : 'text-red-800'
                }`}
              >
                {result.message}
              </p>
            </div>
          </div>
        )}

        {/* Send Button */}
        <button
          onClick={handleSendData}
          disabled={isLoading || !deviceSN || !value}
          className="w-full mt-6 px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
        >
          {isLoading ? (
            <>
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
              發送中...
            </>
          ) : (
            <>
              <Send size={20} />
              發送 MQTT 數據
            </>
          )}
        </button>

        {/* API Info */}
        <div className="mt-6 p-4 bg-gray-50 rounded-lg">
          <h3 className="text-sm mb-2">API 資訊</h3>
          <div className="space-y-1 text-xs font-mono text-gray-600">
            <div>端點: /make-server-4ead94cd/mqtt/ingest</div>
            <div>方法: POST</div>
            <div>格式: JSON</div>
          </div>
        </div>

        {/* JSON Preview */}
        {deviceSN && value && (
          <div className="mt-4 p-4 bg-gray-900 text-green-400 rounded-lg">
            <h3 className="text-sm mb-2 text-gray-400">將發送的 JSON：</h3>
            <pre className="text-xs overflow-x-auto">
              {JSON.stringify(
                {
                  deviceSN,
                  value: parseFloat(value),
                  unit: unit || undefined,
                  timestamp: timestamp || undefined,
                },
                null,
                2
              )}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}