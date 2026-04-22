import React, { useState, useEffect } from 'react';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { Calendar, Search, Download, Loader2, Activity, ChevronDown, ChevronLeft, ChevronRight, WifiOff, Wifi } from 'lucide-react';
import { motion } from 'motion/react';

interface Device {
  sn: string;
  name: string;
  unit: string;
  username: string;
}

interface StatusEvent {
  timestamp: string;
  status: 'online' | 'offline';
  duration?: number; // 持續時間（秒）
}

interface StatusStats {
  totalOnlineTime: number;
  totalOfflineTime: number;
  onlineRate: number;
  offlineCount: number;
  onlineCount: number;
}

export function DeviceStatusHistory() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [statusEvents, setStatusEvents] = useState<StatusEvent[]>([]);
  const [stats, setStats] = useState<StatusStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingDevices, setIsLoadingDevices] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  const DEVICES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`;
  const HISTORY_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/history`;
  const STATUS_EVENTS_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/device-status-events`;

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null;
  };

  useEffect(() => {
    fetchDevices();
    
    const today = new Date();
    const weekAgo = new Date();
    weekAgo.setDate(today.getDate() - 7);
    
    setEndDate(formatDate(today));
    setStartDate(formatDate(weekAgo));
  }, []);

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

  const analyzeStatusEvents = async () => {
    if (!selectedDevice || !startDate || !endDate) {
      toast.error('請選擇設備和日期範圍');
      return;
    }

    setIsLoading(true);
    setStatusEvents([]);
    setStats(null);
    setCurrentPage(1);

    try {
      const headers = await getAuthHeader();
      if (!headers) {
        toast.error('請先登入');
        setIsLoading(false);
        return;
      }

      const start = new Date(startDate);
      const end = new Date(endDate);
      const dates: string[] = [];
      
      const currentDate = new Date(start);
      while (currentDate <= end) {
        dates.push(formatDate(currentDate));
        currentDate.setDate(currentDate.getDate() + 1);
      }

      if (dates.length > 31) {
        toast.error('日期範圍不能超過31天');
        setIsLoading(false);
        return;
      }

      console.log(`[Status History] Analyzing ${selectedDevice} from ${startDate} to ${endDate}`);

      // First try: use persisted status transition events from backend
      let shouldFallbackToHistoryAnalysis = false;
      try {
        const statusEventsResponse = await fetch(
          `${STATUS_EVENTS_URL}/${selectedDevice}?startDate=${startDate}&endDate=${endDate}`,
          {
            method: 'GET',
            headers: headers
          }
        );

        if (statusEventsResponse.ok) {
          const statusEventsResult = await statusEventsResponse.json();
          const persistedEvents = Array.isArray(statusEventsResult?.events) ? statusEventsResult.events : [];

          if (persistedEvents.length > 0) {
            // Convert to frontend event model (chronological for duration calculation)
            const chronologicalEvents: StatusEvent[] = persistedEvents
              .map((e: any) => ({
                timestamp: e.changedAt,
                status: e.status === 'offline' ? 'offline' : 'online'
              }))
              .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

            const rangeEnd = Math.min(new Date().getTime(), new Date(endDate + ' 23:59:59').getTime());

            for (let i = 0; i < chronologicalEvents.length; i++) {
              const currentEvent = chronologicalEvents[i];
              const currentTime = new Date(currentEvent.timestamp).getTime();
              const nextTime = i < chronologicalEvents.length - 1
                ? new Date(chronologicalEvents[i + 1].timestamp).getTime()
                : rangeEnd;
              currentEvent.duration = Math.max(0, (nextTime - currentTime) / 1000);
            }

            // Show newest first in table
            setStatusEvents([...chronologicalEvents].reverse());

            let totalOnline = 0;
            let totalOffline = 0;
            let onlineCount = 0;
            let offlineCount = 0;

            chronologicalEvents.forEach(event => {
              if (event.status === 'online') {
                onlineCount++;
                totalOnline += event.duration || 0;
              } else {
                offlineCount++;
                totalOffline += event.duration || 0;
              }
            });

            const totalTime = totalOnline + totalOffline;
            const onlineRate = totalTime > 0 ? (totalOnline / totalTime) * 100 : 0;

            setStats({
              totalOnlineTime: totalOnline,
              totalOfflineTime: totalOffline,
              onlineRate,
              onlineCount,
              offlineCount
            });

            toast.success(`成功載入 ${chronologicalEvents.length} 個狀態事件`);
            setIsLoading(false);
            return;
          }

          // API 正常但沒有持久化事件，視為「目前沒有紀錄」而不是改用推算，
          // 避免混用兩種資料來源造成「有時有紀錄、有時沒紀錄」的體感。
          toast.info('此區間尚無上線/離線事件紀錄');
          setIsLoading(false);
          return;
        }

        // 僅在 API 失敗時才改用歷史資料推算
        shouldFallbackToHistoryAnalysis = true;
      } catch (statusEventError) {
        console.warn('[Status History] Failed to load persisted status events, fallback to history analysis:', statusEventError);
        shouldFallbackToHistoryAnalysis = true;
      }

      if (!shouldFallbackToHistoryAnalysis) {
        setIsLoading(false);
        return;
      }

      const allData: Array<{ value: number; timestamp: string }> = [];

      // 並行查詢所有日期
      const promises = dates.map(async (date) => {
        try {
          const url = `${HISTORY_URL}/${selectedDevice}/${date}`;
          const response = await fetch(url, {
            method: 'GET',
            headers: headers
          });

          if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data) && data.length > 0) {
              allData.push(...data);
            }
          }
        } catch (dateError) {
          console.error(`Error fetching data for ${date}:`, dateError);
        }
      });

      await Promise.all(promises);

      // 排序數據
      allData.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      if (allData.length === 0) {
        toast.info('查詢期間無數據記錄');
        setIsLoading(false);
        return;
      }

      // 分析上線/離線事件
      const events: StatusEvent[] = [];
      const OFFLINE_THRESHOLD = 5 * 60 * 1000; // 5分鐘無數據視為離線

      let lastTimestamp = new Date(allData[0].timestamp).getTime();
      let currentStatus: 'online' | 'offline' = 'online';
      let statusStartTime = lastTimestamp;

      // 第一筆記錄視為上線
      events.push({
        timestamp: allData[0].timestamp,
        status: 'online'
      });

      for (let i = 1; i < allData.length; i++) {
        const currentTime = new Date(allData[i].timestamp).getTime();
        const timeDiff = currentTime - lastTimestamp;

        if (timeDiff > OFFLINE_THRESHOLD) {
          // 檢測到離線
          if (currentStatus === 'online') {
            // 記錄離線事件
            const offlineTime = new Date(lastTimestamp + 60000).toISOString(); // 最後一筆數據後1分鐘
            events.push({
              timestamp: offlineTime,
              status: 'offline',
              duration: (lastTimestamp - statusStartTime) / 1000
            });
            currentStatus = 'offline';
            statusStartTime = new Date(offlineTime).getTime();
          }

          // 記錄重新上線
          events.push({
            timestamp: allData[i].timestamp,
            status: 'online',
            duration: (currentTime - statusStartTime) / 1000
          });
          currentStatus = 'online';
          statusStartTime = currentTime;
        }

        lastTimestamp = currentTime;
      }

      // 檢查最後一筆數據到現在是否已離線
      const now = Math.min(new Date().getTime(), new Date(endDate + ' 23:59:59').getTime());
      const timeSinceLastData = now - lastTimestamp;
      
      if (timeSinceLastData > OFFLINE_THRESHOLD && currentStatus === 'online') {
        // 最後一筆數據後設備已離線
        const offlineTime = new Date(lastTimestamp + 60000).toISOString(); // 最後一筆數據後1分鐘
        events.push({
          timestamp: offlineTime,
          status: 'offline',
          duration: (lastTimestamp - statusStartTime) / 1000
        });
        
        // 更新最後離線事件的持續時間
        const lastEvent = events[events.length - 1];
        const lastEventTime = new Date(lastEvent.timestamp).getTime();
        lastEvent.duration = (now - lastEventTime) / 1000;
      } else {
        // 計算最後一段的持續時間（無論是上線還是離線）
        if (events.length > 0) {
          const lastEvent = events[events.length - 1];
          const lastEventTime = new Date(lastEvent.timestamp).getTime();
          lastEvent.duration = (now - lastEventTime) / 1000;
        }
      }

      setStatusEvents([...events].reverse());

      // 計算統計資料
      let totalOnline = 0;
      let totalOffline = 0;
      let onlineCount = 0;
      let offlineCount = 0;

      events.forEach(event => {
        if (event.status === 'online') {
          onlineCount++;
          if (event.duration) totalOnline += event.duration;
        } else {
          offlineCount++;
          if (event.duration) totalOffline += event.duration;
        }
      });

      const totalTime = totalOnline + totalOffline;
      const onlineRate = totalTime > 0 ? (totalOnline / totalTime) * 100 : 0;

      setStats({
        totalOnlineTime: totalOnline,
        totalOfflineTime: totalOffline,
        onlineRate,
        onlineCount,
        offlineCount
      });

      toast.success(`成功分析 ${events.length} 個狀態事件`);
    } catch (error) {
      console.error('Error analyzing status:', error);
      toast.error('分析狀態失敗');
    } finally {
      setIsLoading(false);
    }
  };

  const formatDuration = (seconds: number): string => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    const parts: string[] = [];
    if (days > 0) parts.push(`${days}天`);
    if (hours > 0) parts.push(`${hours}小時`);
    if (minutes > 0) parts.push(`${minutes}分鐘`);
    if (secs > 0 || parts.length === 0) parts.push(`${secs}秒`);

    return parts.join(' ');
  };

  const exportToCSV = () => {
    if (statusEvents.length === 0) {
      toast.error('無數據可匯出');
      return;
    }

    const selectedDeviceInfo = devices.find(d => d.sn === selectedDevice);
    const deviceName = selectedDeviceInfo?.name || selectedDevice;

    const headers = ['序號', '時間戳', '狀態', '持續時間'];
    const csvContent = [
      headers.join(','),
      ...statusEvents.map((event, index) => {
        const formattedTime = new Date(event.timestamp).toLocaleString('zh-TW', { 
          timeZone: 'Asia/Taipei',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        const status = event.status === 'online' ? '上線' : '離線';
        const duration = event.duration ? formatDuration(event.duration) : '-';
        return `${index + 1},${formattedTime},${status},${duration}`;
      })
    ].join('\n');

    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `設備狀態歷史_${deviceName}_${startDate}_to_${endDate}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    toast.success('CSV 檔案已匯出');
  };

  const setQuickDateRange = (days: number) => {
    const today = new Date();
    const startDay = new Date();
    startDay.setDate(today.getDate() - days + 1);
    
    setEndDate(formatDate(today));
    setStartDate(formatDate(startDay));
    toast.success(`已選擇最近 ${days} 天`);
  };

  // Pagination
  const totalPages = Math.ceil(statusEvents.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentData = statusEvents.slice(startIndex, endIndex);

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    
    if (totalPages <= maxVisible + 2) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      
      if (start > 2) pages.push('...');
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      if (end < totalPages - 1) pages.push('...');
      pages.push(totalPages);
    }
    
    return pages;
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center">
          <Activity className="w-6 h-6 text-emerald-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-800">設備狀態查詢</h1>
          <p className="text-sm text-gray-500 mt-1">查詢設備上線與離線的詳細歷史記錄與統計資料</p>
        </div>
      </div>

      {/* Query Form */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4">
        {/* Quick Date Range Selection */}
        <div className="pb-4 border-b border-gray-200">
          <div className="flex items-center gap-4">
            <label className="text-sm font-medium text-gray-700">
              快速選擇：
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => setQuickDateRange(1)}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-emerald-50 hover:text-emerald-600 text-gray-700 rounded-lg border border-gray-300 hover:border-emerald-400 transition-all"
              >
                最近1天
              </button>
              <button
                onClick={() => setQuickDateRange(7)}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-emerald-50 hover:text-emerald-600 text-gray-700 rounded-lg border border-gray-300 hover:border-emerald-400 transition-all"
              >
                最近7天
              </button>
              <button
                onClick={() => setQuickDateRange(30)}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-emerald-50 hover:text-emerald-600 text-gray-700 rounded-lg border border-gray-300 hover:border-emerald-400 transition-all"
              >
                最近30天
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Device Selection */}
          <div className="md:col-span-3">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              選擇設備
            </label>
            <div className="relative">
              <select
                value={selectedDevice}
                onChange={(e) => setSelectedDevice(e.target.value)}
                disabled={isLoadingDevices}
                className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent appearance-none bg-white disabled:bg-gray-50 disabled:cursor-not-allowed"
              >
                {devices.map(device => (
                  <option key={device.sn} value={device.sn}>
                    {device.name} ({device.sn})
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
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
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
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
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
              <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Query Button */}
          <div className="flex items-end">
            <button
              onClick={analyzeStatusEvents}
              disabled={isLoading || !selectedDevice}
              className="w-full px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white rounded-lg hover:from-emerald-600 hover:to-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  分析中...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  分析
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Statistics */}
      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-6"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <Wifi className="w-6 h-6 text-green-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">上線次數</p>
                <p className="text-2xl font-bold text-gray-900">{stats.onlineCount}</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-6"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-red-100 rounded-lg flex items-center justify-center">
                <WifiOff className="w-6 h-6 text-red-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">離線次數</p>
                <p className="text-2xl font-bold text-gray-900">{stats.offlineCount}</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-6"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <Activity className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">上線率</p>
                <p className="text-2xl font-bold text-gray-900">{stats.onlineRate.toFixed(2)}%</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-white rounded-lg shadow-sm border border-gray-200 p-6"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                <Activity className="w-6 h-6 text-purple-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">總上線時間</p>
                <p className="text-lg font-bold text-gray-900">{formatDuration(stats.totalOnlineTime)}</p>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Export Button */}
      {statusEvents.length > 0 && (
        <div className="flex items-center justify-end">
          <button
            onClick={exportToCSV}
            className="px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-lg hover:from-green-600 hover:to-green-700 transition-all flex items-center gap-2"
          >
            <Download className="w-5 h-5" />
            匯出 CSV
          </button>
        </div>
      )}

      {/* Events Table */}
      {statusEvents.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
            <h2 className="text-sm font-semibold text-gray-700">
              共 {statusEvents.length} 個狀態事件
            </h2>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    序號
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    時間戳
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    狀態
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    持續時間
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {currentData.map((event, index) => (
                  <tr key={startIndex + index} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {startIndex + index + 1}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {new Date(event.timestamp).toLocaleString('zh-TW', { 
                        timeZone: 'Asia/Taipei',
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      })}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {event.status === 'online' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-green-100 text-green-700 rounded-full font-medium">
                          <Wifi className="w-4 h-4" />
                          上線
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-100 text-red-700 rounded-full font-medium">
                          <WifiOff className="w-4 h-4" />
                          離線
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {event.duration ? formatDuration(event.duration) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          {/* Pagination */}
          {totalPages > 1 && (
            <div className="bg-gray-50 px-6 py-4 border-t border-gray-200 flex items-center justify-between">
              <div className="text-sm text-gray-700">
                第 <span className="font-medium">{currentPage}</span> 頁，共 <span className="font-medium">{totalPages}</span> 頁
              </div>
              
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  首頁
                </button>
                
                <button
                  onClick={() => setCurrentPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                
                <div className="flex gap-1">
                  {getPageNumbers().map((page, index) => (
                    page === '...' ? (
                      <span key={`ellipsis-${index}`} className="px-3 py-1.5 text-gray-500">
                        ...
                      </span>
                    ) : (
                      <button
                        key={page}
                        onClick={() => setCurrentPage(page as number)}
                        className={`px-3 py-1.5 text-sm rounded-lg transition-all ${
                          currentPage === page
                            ? 'bg-emerald-500 text-white'
                            : 'bg-white border border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {page}
                      </button>
                    )
                  ))}
                </div>
                
                <button
                  onClick={() => setCurrentPage(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                
                <button
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  末頁
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* Empty State */}
      {!isLoading && statusEvents.length === 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
          <Activity className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-700 mb-2">尚無分析結果</h3>
          <p className="text-gray-500">請選擇設備和日期範圍後點擊分析按鈕</p>
        </div>
      )}
    </div>
  );
}
