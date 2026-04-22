import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { Calendar, Search, Download, TrendingUp, Loader2, ChevronDown, FileText, Settings } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface Device {
  sn: string;
  name: string;
  unit: string;
  username: string;
}

interface HistoryRecord {
  value: number;
  timestamp: string;
  sn?: string;
  username?: string;
}

export function ChartBuilder() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [startTime, setStartTime] = useState<string>('00:00');
  const [endTime, setEndTime] = useState<string>('23:59');
  const [historyData, setHistoryData] = useState<HistoryRecord[]>([]);
  const [filteredData, setFilteredData] = useState<HistoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingDevices, setIsLoadingDevices] = useState(true);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  
  // Calculate Y-axis domain to include limits with padding
  const calculateYAxisDomain = (): [number, number] => {
    if (chartData.length === 0) return [0, 100]; // Default range when no data
    
    const values = chartData.map((d: any) => d.value);
    let dataMin = Math.min(...values);
    let dataMax = Math.max(...values);
    
    // Consider upper and lower limits if they exist
    if (showLimits) {
      if (upperLimit) {
        const upper = parseFloat(upperLimit);
        if (!isNaN(upper)) dataMax = Math.max(dataMax, upper);
      }
      if (lowerLimit) {
        const lower = parseFloat(lowerLimit);
        if (!isNaN(lower)) dataMin = Math.min(dataMin, lower);
      }
    }
    
    // Add fixed padding of 10 units on both sides
    const padding = 10;
    
    return [
      Math.floor(dataMin - padding),
      Math.ceil(dataMax + padding)
    ];
  };
  
  // Chart settings
  const [upperLimit, setUpperLimit] = useState<string>('');
  const [lowerLimit, setLowerLimit] = useState<string>('');
  const [showLimits, setShowLimits] = useState(false);
  
  // Signature settings
  const [signature1, setSignature1] = useState<string>('製表人');
  const [signature2, setSignature2] = useState<string>('審核人');
  const [signature3, setSignature3] = useState<string>('核准人');
  const [showSignatures, setShowSignatures] = useState(true);
  
  const chartRef = useRef<HTMLDivElement>(null);

  const DEVICES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`;
  const HISTORY_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/history`;

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null;
  };

  // Fetch devices on mount
  useEffect(() => {
    fetchDevices();
    
    // Set default date range (last 7 days)
    const today = new Date();
    const lastWeek = new Date(today);
    lastWeek.setDate(lastWeek.getDate() - 7);
    
    setEndDate(formatDate(today));
    setStartDate(formatDate(lastWeek));
  }, []);

  // Filter data by time range when historyData or time range changes
  useEffect(() => {
    filterDataByTimeRange();
  }, [historyData, startTime, endTime]);

  const formatDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const fetchDevices = async () => {
    try {
      const headers = await getAuthHeader();
      if (!headers) return;

      const response = await fetch(DEVICES_URL, {
        method: 'GET',
        headers: headers
      });

      if (response.ok) {
        const data = await response.json();
        setDevices(Array.isArray(data) ? data : []);
        if (data.length > 0) {
          setSelectedDevice(data[0].sn);
        }
      }
    } catch (error) {
      console.error('Error fetching devices:', error);
      toast.error('載入設備列表失敗');
    } finally {
      setIsLoadingDevices(false);
    }
  };

  const applyQuickDateRange = (days: number) => {
    const today = new Date();
    const start = new Date(today);
    start.setDate(start.getDate() - days);
    setEndDate(formatDate(today));
    setStartDate(formatDate(start));
  };

  const fetchHistoryData = async () => {
    if (!selectedDevice || !startDate || !endDate) {
      toast.error('請選擇設備和日期範圍');
      return;
    }

    setIsLoading(true);
    setHistoryData([]);

    try {
      const headers = await getAuthHeader();
      if (!headers) {
        toast.error('請登入');
        return;
      }

      // Generate array of dates between start and end
      const start = new Date(startDate);
      const end = new Date(endDate);
      const dates: string[] = [];
      
      const currentDate = new Date(start);
      while (currentDate <= end) {
        dates.push(formatDate(currentDate));
        currentDate.setDate(currentDate.getDate() + 1);
      }

      if (dates.length > 31) {
        toast.error('日期範圍不��超過31天');
        setIsLoading(false);
        return;
      }

      console.log(`[Chart Builder] Fetching data for ${selectedDevice} from ${startDate} to ${endDate} (${dates.length} days)`);

      // 🚀 性能優化：並行請求所有日期的數據
      console.log(`[Chart Builder] Starting parallel fetch for ${dates.length} dates...`);
      const fetchPromises = dates.map(date => 
        fetch(`${HISTORY_URL}/${selectedDevice}/${date}`, {
          method: 'GET',
          headers: headers
        })
        .then(response => {
          if (response.ok) {
            return response.json();
          }
          return null;
        })
        .catch(error => {
          console.error(`Error fetching data for ${date}:`, error);
          return null;
        })
      );

      // 等待所有請求完成
      const results = await Promise.all(fetchPromises);
      
      // 合併所有成功的結果
      const allData: HistoryRecord[] = [];
      results.forEach(data => {
        if (data && Array.isArray(data) && data.length > 0) {
          allData.push(...data);
        }
      });

      console.log(`[Chart Builder] Parallel fetch complete. Total records: ${allData.length}`);

      // Sort by timestamp
      allData.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      setHistoryData(allData);
      
      if (allData.length === 0) {
        toast.info('查詢期間無數據');
      } else {
        toast.success(`成功載入 ${allData.length} 筆數據`);
      }
    } catch (error) {
      console.error('Error fetching history:', error);
      toast.error('查詢歷史數據失敗');
    } finally {
      setIsLoading(false);
    }
  };

  const filterDataByTimeRange = () => {
    if (historyData.length === 0) {
      setFilteredData([]);
      return;
    }

    const filtered = historyData.filter(record => {
      const recordDate = new Date(record.timestamp);
      const timeStr = `${String(recordDate.getHours()).padStart(2, '0')}:${String(recordDate.getMinutes()).padStart(2, '0')}`;
      return timeStr >= startTime && timeStr <= endTime;
    });

    setFilteredData(filtered);
  };

  const generatePDF = async () => {
    if (filteredData.length === 0) {
      toast.error('無數據可匯出');
      return;
    }

    setIsGeneratingPDF(true);

    try {
      const selectedDeviceInfo = devices.find(d => d.sn === selectedDevice);
      const deviceName = selectedDeviceInfo?.name || selectedDevice;

      console.log('[Chart Builder] Generating PDF...');
      console.log('[Chart Builder] chartData length:', chartData.length);
      console.log('[Chart Builder] Sample chartData:', chartData.slice(0, 2));

      // Store chart data in localStorage
      localStorage.setItem('pdfChartData', JSON.stringify(chartData));
      console.log('[Chart Builder] Stored to localStorage');

      // Calculate statistics
      const stats = {
        max: Math.max(...filteredData.map(r => r.value)),
        min: Math.min(...filteredData.map(r => r.value)),
        avg: filteredData.reduce((sum, r) => sum + r.value, 0) / filteredData.length
      };

      // Build URL with all parameters
      const params = new URLSearchParams({
        deviceName: deviceName,
        sn: selectedDevice,
        unit: selectedDeviceInfo?.unit || '',
        startDate: startDate,
        endDate: endDate,
        startTime: startTime,
        endTime: endTime,
        dataCount: filteredData.length.toString(),
        maxValue: stats.max.toString(),
        minValue: stats.min.toString(),
        avgValue: stats.avg.toString(),
        upperLimit: upperLimit,
        lowerLimit: lowerLimit,
        signature1: signature1,
        signature2: signature2,
        signature3: signature3,
        showSignatures: showSignatures.toString(),
        showLimits: showLimits.toString()
      });

      // Open PDF preview in new window
      const url = `/?pdf&${params.toString()}`;
      console.log('[Chart Builder] Opening URL:', url);
      window.open(url, '_blank');

      toast.success('PDF 預覽頁面已開啟');
    } catch (error) {
      console.error('Error generating PDF:', error);
      toast.error(`開啟 PDF 預覽失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const selectedDeviceInfo = devices.find(d => d.sn === selectedDevice);

  // Prepare chart data - 30分鐘平均值
  const chartData = (() => {
    if (filteredData.length === 0) return [];
    
    // 將數據按30分鐘區間分組
    const groupedData = new Map<string, number[]>();
    
    filteredData.forEach((record) => {
      const date = new Date(record.timestamp);
      const year = date.getFullYear();
      const month = date.getMonth();
      const day = date.getDate();
      const hour = date.getHours();
      const minute = date.getMinutes();
      
      // 將分鐘數向下取整到最近的30分鐘
      const roundedMinute = minute < 30 ? 0 : 30;
      
      // 創建30分鐘區間的鍵
      const intervalKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')} ${String(hour).padStart(2, '0')}:${String(roundedMinute).padStart(2, '0')}`;
      
      if (!groupedData.has(intervalKey)) {
        groupedData.set(intervalKey, []);
      }
      groupedData.get(intervalKey)!.push(record.value);
    });
    
    // 計算每個區間的平均值
    const result = Array.from(groupedData.entries()).map(([timeKey, values]) => {
      const avg = values.reduce((sum, val) => sum + val, 0) / values.length;
      return {
        id: timeKey,
        time: timeKey,
        value: Math.round(avg * 100) / 100, // 保留兩位小數
        timestamp: timeKey,
        dataCount: values.length // 記錄該區間的原始數據點數量
      };
    });
    
    // 按時間排序
    result.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    
    return result;
  })();

  // Calculate statistics based on 30-min averaged data
  const stats = chartData.length > 0 ? {
    count: chartData.length,
    max: Math.max(...chartData.map(r => r.value)),
    min: Math.min(...chartData.map(r => r.value)),
    avg: chartData.reduce((sum, r) => sum + r.value, 0) / chartData.length,
    originalCount: filteredData.length // 保留原始數據點數量
  } : null;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
            <TrendingUp className="w-6 h-6 text-purple-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">曲線圖製作</h1>
            <p className="text-sm text-gray-500 mt-1">建立專業的數據分析報表，支援間區間篩選與 PDF 匯出</p>
          </div>
        </div>
      </div>

      {/* Query Form */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4">
        <h2 className="text-lg font-semibold text-gray-800 mb-4">📋 查詢設定</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Device Selection */}
          <div className="lg:col-span-3">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              選擇設備
            </label>
            <div className="relative">
              <select
                value={selectedDevice}
                onChange={(e) => setSelectedDevice(e.target.value)}
                disabled={isLoadingDevices}
                className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none bg-white disabled:bg-gray-50 disabled:cursor-not-allowed"
              >
                {devices.map(device => (
                  <option key={device.sn} value={device.sn}>
                    {device.name} ({device.sn}) - {device.unit}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Quick Date Range */}
          <div className="lg:col-span-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-gray-700 font-medium mr-2">快速選擇：</span>
              <button
                type="button"
                onClick={() => applyQuickDateRange(1)}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-800 transition-colors"
              >
                最近1天
              </button>
              <button
                type="button"
                onClick={() => applyQuickDateRange(7)}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-800 transition-colors"
              >
                最近7天
              </button>
              <button
                type="button"
                onClick={() => applyQuickDateRange(30)}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-800 transition-colors"
              >
                最近30天
              </button>
            </div>
          </div>

          {/* Start Date */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              開始日期
            </label>
            <div className="relative">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* End Date */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              結束日期
            </label>
            <div className="relative">
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Query Button */}
          <div className="flex items-end">
            <button
              onClick={fetchHistoryData}
              disabled={isLoading || !selectedDevice}
              className="w-full px-4 py-2.5 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-lg hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  查詢中...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  查詢數據
                </>
              )}
            </button>
          </div>
        </div>

        {/* Time Range Filter */}
        {historyData.length > 0 && (
          <div className="pt-4 border-t border-gray-200">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">⏰ 時間區間篩選</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  開始時間
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  結束時間
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              篩選後數據筆數：<span className="font-bold text-blue-600">{filteredData.length}</span> / {historyData.length} 筆
            </p>
          </div>
        )}
      </div>

      {/* Chart Settings */}
      {filteredData.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">⚙️ 圖表設定</h2>
            <button
              onClick={() => setShowLimits(!showLimits)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                showLimits 
                  ? 'bg-blue-100 text-blue-700' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {showLimits ? '已啟用上下限' : '啟用上下限'}
            </button>
          </div>

          {showLimits && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  上限值 (紅線)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={upperLimit}
                  onChange={(e) => setUpperLimit(e.target.value)}
                  placeholder="輸入上限值"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  下限值 (橙線)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={lowerLimit}
                  onChange={(e) => setLowerLimit(e.target.value)}
                  placeholder="輸入下限值"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Signature Settings */}
      {filteredData.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">✍️ 簽核設定</h2>
            <button
              onClick={() => setShowSignatures(!showSignatures)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                showSignatures 
                  ? 'bg-green-100 text-green-700' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {showSignatures ? '已啟用簽核欄' : '啟用簽核欄'}
            </button>
          </div>

          {showSignatures && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  第一簽核人
                </label>
                <input
                  type="text"
                  value={signature1}
                  onChange={(e) => setSignature1(e.target.value)}
                  placeholder="例如：製表人"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  第二簽核人
                </label>
                <input
                  type="text"
                  value={signature2}
                  onChange={(e) => setSignature2(e.target.value)}
                  placeholder="例如：審核人"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  第三簽核人
                </label>
                <input
                  type="text"
                  value={signature3}
                  onChange={(e) => setSignature3(e.target.value)}
                  placeholder="例如：核准人"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Statistics */}
      {stats && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-700">
              統計資訊（基於30分鐘平均值）
            </h3>
            <span className="text-xs text-gray-500">
              原始數據點：{stats.originalCount} 筆
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 border border-blue-200 rounded-lg p-4">
              <div className="text-sm text-blue-600 font-medium mb-1">數據點數</div>
              <div className="text-2xl font-bold text-blue-700">{stats.count}</div>
            </div>
            <div className="bg-gradient-to-br from-green-50 to-green-100 border border-green-200 rounded-lg p-4">
              <div className="text-sm text-green-600 font-medium mb-1">平均值</div>
              <div className="text-2xl font-bold text-green-700">{stats.avg.toFixed(2)} {selectedDeviceInfo?.unit}</div>
            </div>
            <div className="bg-gradient-to-br from-red-50 to-red-100 border border-red-200 rounded-lg p-4">
              <div className="text-sm text-red-600 font-medium mb-1">最大值</div>
              <div className="text-2xl font-bold text-red-700">{stats.max.toFixed(2)} {selectedDeviceInfo?.unit}</div>
            </div>
            <div className="bg-gradient-to-br from-purple-50 to-purple-100 border border-purple-200 rounded-lg p-4">
              <div className="text-sm text-purple-600 font-medium mb-1">最小值</div>
              <div className="text-2xl font-bold text-purple-700">{stats.min.toFixed(2)} {selectedDeviceInfo?.unit}</div>
            </div>
          </div>
        </div>
      )}

      {/* Chart */}
      {filteredData.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-lg shadow-sm border border-gray-200 p-6"
        >
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">
                📊 {selectedDeviceInfo?.name || '設備數據曲線圖'}
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                數據粒度：每30分鐘平均值 | 共 {chartData.length} 個數據點
              </p>
            </div>
            <button
              onClick={generatePDF}
              disabled={isGeneratingPDF}
              className="px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-lg hover:from-green-600 hover:to-green-700 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isGeneratingPDF ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  生成中...
                </>
              ) : (
                <>
                  <FileText className="w-5 h-5" />
                  匯出 PDF
                </>
              )}
            </button>
          </div>
          
          <div ref={chartRef}>
            <ResponsiveContainer width="100%" height={450}>
              <LineChart data={chartData}>
                <CartesianGrid key="grid" strokeDasharray="3 3" />
                <XAxis 
                  key="xaxis"
                  dataKey="time" 
                  angle={-45}
                  textAnchor="end"
                  height={100}
                  tick={{ fontSize: 12 }}
                />
                <YAxis 
                  key="yaxis"
                  label={{ value: selectedDeviceInfo?.unit || '', angle: -90, position: 'insideLeft' }}
                  domain={[
                    (dataMin: number) => {
                      let min = dataMin;
                      // Consider lower limit if it exists
                      if (showLimits && lowerLimit) {
                        const lower = parseFloat(lowerLimit);
                        if (!isNaN(lower)) min = Math.min(min, lower);
                      }
                      return Math.floor(min - 10);
                    },
                    (dataMax: number) => {
                      let max = dataMax;
                      // Consider upper limit if it exists
                      if (showLimits && upperLimit) {
                        const upper = parseFloat(upperLimit);
                        if (!isNaN(upper)) max = Math.max(max, upper);
                      }
                      return Math.ceil(max + 10);
                    }
                  ]}
                />
                <Tooltip 
                  key="tooltip"
                  contentStyle={{ 
                    backgroundColor: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: '8px',
                    color: '#1f2937'
                  }}
                  itemStyle={{
                    color: '#1f2937'
                  }}
                  labelStyle={{
                    color: '#1f2937'
                  }}
                />
                <Legend key="legend" />
                
                {/* Upper Limit Line */}
                {showLimits && upperLimit && (
                  <ReferenceLine 
                    key="upper-limit"
                    y={parseFloat(upperLimit)} 
                    stroke="#ef4444" 
                    strokeWidth={3}
                    strokeDasharray="3 3"
                    label={{ value: `上限: ${upperLimit}`, position: 'right', fill: '#ef4444', fontSize: 12, fontWeight: 'bold' }}
                  />
                )}
                
                {/* Lower Limit Line */}
                {showLimits && lowerLimit && (
                  <ReferenceLine 
                    key="lower-limit"
                    y={parseFloat(lowerLimit)} 
                    stroke="#f97316" 
                    strokeWidth={3}
                    strokeDasharray="3 3"
                    label={{ value: `下限: ${lowerLimit}`, position: 'right', fill: '#f97316', fontSize: 12, fontWeight: 'bold' }}
                  />
                )}
                
                <Line 
                  key="value-line"
                  type="monotone" 
                  dataKey="value" 
                  stroke="#3b82f6" 
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 5 }}
                  name="數值 (value)"
                  connectNulls={true}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      )}

      {/* Signature Preview */}
      {filteredData.length > 0 && showSignatures && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <h3 className="text-sm font-medium text-gray-500 mb-6">簽核欄預覽</h3>
          <div className="grid grid-cols-3 gap-8">
            <div className="text-center">
              <div className="border-b-2 border-gray-800 pb-12 mb-3"></div>
              <div className="text-gray-700 font-semibold">{signature1}</div>
            </div>
            <div className="text-center">
              <div className="border-b-2 border-gray-800 pb-12 mb-3"></div>
              <div className="text-gray-700 font-semibold">{signature2}</div>
            </div>
            <div className="text-center">
              <div className="border-b-2 border-gray-800 pb-12 mb-3"></div>
              <div className="text-gray-700 font-semibold">{signature3}</div>
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredData.length === 0 && historyData.length === 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
          <TrendingUp className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-700 mb-2">開始建立您的專業報表</h3>
          <p className="text-gray-500">請選擇設備和日期範圍，然後點擊「查詢數據」開始分析</p>
        </div>
      )}
    </div>
  );
}
