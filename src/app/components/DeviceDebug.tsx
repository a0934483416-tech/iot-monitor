import React, { useState } from 'react';
import { projectId, publicAnonKey } from '/utils/supabase/info';

interface DebugData {
  deviceSn: string;
  devices: any[];
  alerts: any[];
  histories: any[];
  summary: {
    totalDevices: number;
    totalAlerts: number;
    totalHistories: number;
  };
}

export function DeviceDebug() {
  const [deviceSn, setDeviceSn] = useState('SN1234');
  const [debugData, setDebugData] = useState<DebugData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchDebugData = async () => {
    setLoading(true);
    setError('');
    
    try {
      const token = localStorage.getItem('access_token');
      
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/debug/device/${deviceSn}`,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setDebugData(data);
    } catch (err: any) {
      console.error('Error fetching debug data:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6">
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h1 className="text-2xl font-bold mb-6 text-gray-800">🔍 設備診斷工具</h1>
        
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            設備 SN 號碼
          </label>
          <div className="flex gap-3">
            <input
              type="text"
              value={deviceSn}
              onChange={(e) => setDeviceSn(e.target.value)}
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="輸入設備 SN 號碼"
            />
            <button
              onClick={fetchDebugData}
              disabled={loading || !deviceSn}
              className="px-6 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {loading ? '查詢中...' : '查詢'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-700">❌ 錯誤: {error}</p>
          </div>
        )}

        {debugData && (
          <div className="space-y-6">
            {/* Summary */}
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-lg border border-blue-200">
              <h2 className="text-lg font-semibold mb-3 text-gray-800">📊 摘要資訊</h2>
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center">
                  <div className="text-3xl font-bold text-blue-600">{debugData.summary.totalDevices}</div>
                  <div className="text-sm text-gray-600 mt-1">設備數量</div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-orange-600">{debugData.summary.totalAlerts}</div>
                  <div className="text-sm text-gray-600 mt-1">告警規則</div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-purple-600">{debugData.summary.totalHistories}</div>
                  <div className="text-sm text-gray-600 mt-1">歷史記錄</div>
                </div>
              </div>
            </div>

            {/* Devices */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h2 className="text-lg font-semibold mb-3 text-gray-800">📱 設備列表 ({debugData.devices.length})</h2>
              {debugData.devices.length === 0 ? (
                <p className="text-gray-500 italic">無相關設備</p>
              ) : (
                <div className="space-y-3">
                  {debugData.devices.map((device, idx) => (
                    <div key={idx} className="bg-gray-50 p-4 rounded border border-gray-200">
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div><span className="font-semibold">SN:</span> {device.sn}</div>
                        <div><span className="font-semibold">名稱:</span> {device.name}</div>
                        <div><span className="font-semibold">帳號:</span> <span className="text-red-600 font-bold">{device.username}</span></div>
                        <div><span className="font-semibold">單位:</span> {device.unit}</div>
                        <div><span className="font-semibold">上傳週期:</span> {device.uploadCycle}秒</div>
                        <div>
                          <span className="font-semibold">狀態:</span>{' '}
                          <span className={device.isOnline ? 'text-green-600' : 'text-red-600'}>
                            {device.isOnline ? '在線' : '離線'}
                          </span>
                        </div>
                        <div><span className="font-semibold">已啟用:</span> {device.isActive ? '是' : '否'}</div>
                        <div>
                          <span className="font-semibold">已通報:</span>{' '}
                          <span className={device.offlineNotificationSent ? 'text-orange-600 font-bold' : 'text-gray-600'}>
                            {device.offlineNotificationSent ? '是' : '否'}
                          </span>
                        </div>
                      </div>
                      {device.offlineDetectedAt && (
                        <div className="mt-2 pt-2 border-t border-gray-300">
                          <span className="text-xs text-gray-600">
                            離線時間: {new Date(device.offlineDetectedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Alert Rules */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h2 className="text-lg font-semibold mb-3 text-gray-800">⚠️ 告警規則 ({debugData.alerts.length})</h2>
              {debugData.alerts.length === 0 ? (
                <p className="text-gray-500 italic">無相關告警規則</p>
              ) : (
                <div className="space-y-3">
                  {debugData.alerts.map((alert, idx) => (
                    <div key={idx} className="bg-orange-50 p-4 rounded border border-orange-200">
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div><span className="font-semibold">ID:</span> {alert.id}</div>
                        <div><span className="font-semibold">設備 SN:</span> {alert.deviceSn}</div>
                        <div><span className="font-semibold">帳號:</span> <span className="text-red-600 font-bold">{alert.username}</span></div>
                        <div><span className="font-semibold">已啟用:</span> {alert.enabled ? '是' : '否'}</div>
                        <div>
                          <span className="font-semibold">離線告警:</span>{' '}
                          <span className={alert.offlineAlert ? 'text-red-600 font-bold' : 'text-gray-600'}>
                            {alert.offlineAlert ? '啟用' : '停用'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold">恢復告警:</span>{' '}
                          {alert.recoveryAlert ? '啟用' : '停用'}
                        </div>
                        <div><span className="font-semibold">通報模式:</span> {alert.notificationMode || '未設定'}</div>
                        <div><span className="font-semibold">延遲時間:</span> {alert.delayMinutes || 0}分鐘</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Alert Histories */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h2 className="text-lg font-semibold mb-3 text-gray-800">📜 告警歷史 (最近10筆)</h2>
              {debugData.histories.length === 0 ? (
                <p className="text-gray-500 italic">無相關告警歷史</p>
              ) : (
                <div className="space-y-2">
                  {debugData.histories.map((history, idx) => (
                    <div key={idx} className="bg-purple-50 p-3 rounded border border-purple-200 text-sm">
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="font-semibold">{history.alertType}</span>
                          <span className="mx-2 text-gray-400">|</span>
                          <span className="text-gray-600">{history.deviceName}</span>
                        </div>
                        <span className={`px-2 py-1 rounded text-xs ${
                          history.status === '處理中' ? 'bg-yellow-200 text-yellow-800' : 'bg-green-200 text-green-800'
                        }`}>
                          {history.status}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 mt-1">
                        發生時間: {new Date(history.occurredAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
