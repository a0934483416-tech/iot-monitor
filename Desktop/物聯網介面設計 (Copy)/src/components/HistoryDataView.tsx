import { useState, useEffect } from 'react';
import { Calendar, Download, Search, RefreshCw } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import * as api from '../utils/api';

interface Device {
  id: string;
  title: string;
  unit?: string;
}

interface HistoryRecord {
  deviceId: string;
  deviceSN: string;
  value: string;
  unit?: string;
  timestamp: string;
}

interface HistoryDataViewProps {
  devices: Device[];
}

export function HistoryDataView({ devices }: HistoryDataViewProps) {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [historyData, setHistoryData] = useState<HistoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Set default date range (last 7 days)
  useEffect(() => {
    const today = new Date();
    const lastWeek = new Date(today);
    lastWeek.setDate(today.getDate() - 7);
    
    setEndDate(today.toISOString().split('T')[0]);
    setStartDate(lastWeek.toISOString().split('T')[0]);
  }, []);

  const handleSearch = async () => {
    if (!selectedDeviceId) {
      alert('請選擇設備');
      return;
    }

    if (!startDate || !endDate) {
      alert('請選擇時間區間');
      return;
    }

    setIsLoading(true);
    setHasSearched(true);

    try {
      const history = await api.fetchDeviceHistory(selectedDeviceId, startDate, endDate);
      setHistoryData(history);
    } catch (error) {
      console.error('Failed to fetch history:', error);
      alert('查詢歷史數據失敗');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (historyData.length === 0) {
      alert('沒有數據可以匯出');
      return;
    }

    const selectedDevice = devices.find(d => d.id === selectedDeviceId);
    
    // Create CSV header
    const headers = ['時間', '設備名稱', '設備編號', '數值', '單位'];
    
    // Create CSV rows
    const rows = historyData.map(record => [
      record.timestamp,
      selectedDevice?.title || '-',
      record.deviceSN || '-',
      record.value,
      record.unit || selectedDevice?.unit || '-'
    ]);

    // Combine header and rows
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    // Add BOM for UTF-8 encoding (ensures proper Chinese character display in Excel)
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    
    // Create download link
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `歷史數據_${selectedDevice?.title || '設備'}_${startDate}_${endDate}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleReset = () => {
    setSelectedDeviceId('');
    setHistoryData([]);
    setHasSearched(false);
    
    // Reset to default date range
    const today = new Date();
    const lastWeek = new Date(today);
    lastWeek.setDate(today.getDate() - 7);
    
    setEndDate(today.toISOString().split('T')[0]);
    setStartDate(lastWeek.toISOString().split('T')[0]);
  };

  return (
    <div className="flex-1 overflow-auto bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm p-6 mb-6">
          <h1 className="text-2xl mb-2">歷史數據查詢</h1>
          <p className="text-gray-600">查詢設備的歷史數據記錄並匯出CSV文件</p>
        </div>

        {/* Search Form */}
        <div className="bg-white rounded-xl shadow-sm p-6 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Device Selection */}
            <div>
              <Label htmlFor="device" className="text-sm mb-2 block">
                選擇設備
              </Label>
              <select
                id="device"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">請選擇設備</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Start Date */}
            <div>
              <Label htmlFor="startDate" className="text-sm mb-2 block">
                開始日期
              </Label>
              <div className="relative">
                <Input
                  id="startDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-xl pl-10"
                />
                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
              </div>
            </div>

            {/* End Date */}
            <div>
              <Label htmlFor="endDate" className="text-sm mb-2 block">
                結束日期
              </Label>
              <div className="relative">
                <Input
                  id="endDate"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-xl pl-10"
                />
                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-end gap-2">
              <Button
                onClick={handleSearch}
                className="flex-1 flex items-center justify-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
              >
                <Search size={16} />
                查詢
              </Button>
              <Button
                onClick={handleReset}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 transition-colors"
                variant="ghost"
              >
                <RefreshCw size={16} />
              </Button>
            </div>
          </div>
        </div>

        {/* Results */}
        {isLoading ? (
          <div className="bg-white rounded-xl shadow-sm p-12">
            <div className="flex items-center justify-center">
              <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
                <p className="text-gray-600">載入歷史數據中...</p>
              </div>
            </div>
          </div>
        ) : hasSearched ? (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            {/* Results Header */}
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h2 className="text-lg">查詢結果</h2>
                <p className="text-sm text-gray-600">
                  共找到 {historyData.length} 筆記錄
                </p>
              </div>
              {historyData.length > 0 && (
                <Button
                  onClick={handleExportCSV}
                  className="flex items-center gap-2 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
                >
                  <Download size={16} />
                  匯出 CSV
                </Button>
              )}
            </div>

            {/* Results Table */}
            {historyData.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-gray-600 mb-2">查無數據</p>
                <p className="text-sm text-gray-500">請嘗試選擇不同的時間區間</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-6 py-4 text-left text-sm text-gray-600">序號</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-600">時間</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-600">設備編號</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-600">數值</th>
                      <th className="px-6 py-4 text-left text-sm text-gray-600">單位</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyData.map((record, index) => (
                      <tr key={index} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4">{index + 1}</td>
                        <td className="px-6 py-4">{record.timestamp}</td>
                        <td className="px-6 py-4 text-gray-600">{record.deviceSN || '-'}</td>
                        <td className="px-6 py-4">
                          <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm">
                            {record.value}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-gray-600">
                          {record.unit || devices.find(d => d.id === selectedDeviceId)?.unit || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm p-12 text-center">
            <Search size={48} className="mx-auto mb-4 text-gray-300" />
            <p className="text-gray-600 mb-2">請選擇設備和時間區間進行查詢</p>
            <p className="text-sm text-gray-500">您可以查詢設備的歷史數據並匯出為CSV文件</p>
          </div>
        )}
      </div>
    </div>
  );
}
