import React, { useState, useEffect } from 'react';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { Calendar, Search, Download, Loader2, Database, ChevronDown, ChevronLeft, ChevronRight, Package } from 'lucide-react';
import { motion } from 'motion/react';
import JSZip from 'jszip';

interface Device {
  sn: string;
  name: string;
  unit: string;
  username: string;
}

interface HistoryRecord {
  value: number;
  timestamp: string;
  deviceName?: string;
  sn?: string;
  username?: string;
}

export function HistoryQuery() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [historyData, setHistoryData] = useState<HistoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingDevices, setIsLoadingDevices] = useState(true);
  const [isExportingAll, setIsExportingAll] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 100;

  const DEVICES_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/devices`;
  const HISTORY_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/history`;

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null;
  };

  // Fetch devices on mount
  useEffect(() => {
    fetchDevices();
    
    // Set default date range (today only)
    const today = new Date();
    setEndDate(formatDate(today));
    setStartDate(formatDate(today));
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

  const fetchHistoryData = async () => {
    if (!selectedDevice || !startDate || !endDate) {
      toast.error('請選擇設備和日期範圍');
      return;
    }

    setIsLoading(true);
    setHistoryData([]);
    setLoadingProgress(0);
    setCurrentPage(1);

    try {
      const headers = await getAuthHeader();
      if (!headers) {
        toast.error('請先登入');
        setIsLoading(false);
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
        toast.error('日期範圍不能超過31天');
        setIsLoading(false);
        return;
      }

      console.log(`[History Query - Parallel] Fetching data for ${selectedDevice} from ${startDate} to ${endDate} (${dates.length} days)`);

      const startTime = performance.now();
      const tempData: HistoryRecord[] = [];

      // 🚀 並行查詢所有日期（使用 Promise.all）
      const promises = dates.map(async (date, index) => {
        try {
          const url = `${HISTORY_URL}/${selectedDevice}/${date}`;
          const response = await fetch(url, {
            method: 'GET',
            headers: headers
          });

          if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data) && data.length > 0) {
              // 漸進式加載：每查到一部分就更新
              tempData.push(...data);
              
              // 即時排序並更新顯示（降序：最新的在前面）
              const sortedData = [...tempData].sort((a, b) => 
                new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
              );
              setHistoryData(sortedData);
              
              // 更新進度
              setLoadingProgress(((index + 1) / dates.length) * 100);
            }
          }
        } catch (dateError) {
          console.error(`Error fetching data for ${date}:`, dateError);
        }
      });

      // 等待所有查詢完成
      await Promise.all(promises);

      // 最終排序（降序：最新的在前面）
      const finalData = tempData.sort((a, b) => 
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      
      setHistoryData(finalData);
      setLoadingProgress(100);

      const endTime = performance.now();
      const duration = ((endTime - startTime) / 1000).toFixed(2);

      if (finalData.length === 0) {
        toast.info('查詢期無');
      } else {
        toast.success(`成功載入 ${finalData.length} 筆數據 (耗時 ${duration} 秒)`);
      }
      
      console.log(`[History Query] Completed in ${duration}s, loaded ${finalData.length} records`);
    } catch (error) {
      console.error('Error fetching history:', error);
      toast.error('查詢歷史數據失敗');
    } finally {
      setIsLoading(false);
      setLoadingProgress(0);
    }
  };

  const exportToCSV = () => {
    if (historyData.length === 0) {
      toast.error('無數據可匯出');
      return;
    }

    const selectedDeviceInfo = devices.find(d => d.sn === selectedDevice);
    const deviceName = selectedDeviceInfo?.name || selectedDevice;
    const unit = selectedDeviceInfo?.unit || '';

    // Create CSV header
    const headers = ['序號', '設備名稱', '數值', '時間戳'];
    const csvContent = [
      headers.join(','),
      ...historyData.map((record, index) => {
        const recordDeviceName = record.deviceName || selectedDeviceInfo?.name || record.sn || selectedDevice;
        const formattedTime = new Date(record.timestamp).toLocaleString('zh-TW', { 
          timeZone: 'Asia/Taipei',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        });
        return `${index + 1},${recordDeviceName},${record.value},${formattedTime}`;
      })
    ].join('\n');

    // Add BOM for Excel UTF-8 support
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `${deviceName}_${startDate}_to_${endDate}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    toast.success('CSV 檔案已匯出');
  };

  const exportAllDevicesAsZip = async () => {
    if (!startDate || !endDate) {
      toast.error('請選擇日期範圍');
      return;
    }

    if (devices.length === 0) {
      toast.error('無設備可匯出');
      return;
    }

    setIsExportingAll(true);
    toast.loading('正在批量匯出所有設備數據...');

    try {
      const headers = await getAuthHeader();
      if (!headers) {
        toast.error('請先登入');
        setIsExportingAll(false);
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
        toast.error('日期範圍不能超過31天');
        setIsExportingAll(false);
        return;
      }

      console.log(`[Batch Export] Exporting ${devices.length} devices from ${startDate} to ${endDate}`);

      const zip = new JSZip();
      let successCount = 0;
      let emptyCount = 0;

      // Fetch data for each device
      for (const device of devices) {
        const deviceData: HistoryRecord[] = [];
        
        for (const date of dates) {
          try {
            const url = `${HISTORY_URL}/${device.sn}/${date}`;
            const response = await fetch(url, {
              method: 'GET',
              headers: headers
            });

            if (response.ok) {
              const data = await response.json();
              if (Array.isArray(data) && data.length > 0) {
                deviceData.push(...data);
              }
            }
          } catch (dateError) {
            console.error(`Error fetching data for ${device.sn} on ${date}:`, dateError);
          }
        }

        // Generate CSV for this device
        if (deviceData.length > 0) {
          deviceData.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

          const csvHeaders = ['序號', '設備名稱', '數值', '時間戳'];
          const csvContent = [
            csvHeaders.join(','),
            ...deviceData.map((record, index) => {
              const recordDeviceName = record.deviceName || device.name || record.sn || device.sn;
              const formattedTime = new Date(record.timestamp).toLocaleString('zh-TW', { 
                timeZone: 'Asia/Taipei',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
              });
              return `${index + 1},${recordDeviceName},${record.value},${formattedTime}`;
            })
          ].join('\n');

          // Add BOM for Excel UTF-8 support
          const BOM = '\uFEFF';
          const fileName = `${device.name}_${device.sn}_${startDate}_to_${endDate}.csv`;
          zip.file(fileName, BOM + csvContent);
          successCount++;
        } else {
          emptyCount++;
        }

        // Update loading progress
        setLoadingProgress((prevProgress) => prevProgress + 100 / devices.length);
      }

      if (successCount === 0) {
        toast.dismiss();
        toast.error('所有設備在該時間區間內都無數據');
        setIsExportingAll(false);
        return;
      }

      // Generate ZIP file
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(zipBlob);
      
      link.setAttribute('href', url);
      link.setAttribute('download', `所有設備_${startDate}_to_${endDate}.zip`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      toast.dismiss();
      toast.success(`成功匯出 ${successCount} 個設備的數據${emptyCount > 0 ? `，${emptyCount} 個設備無數據` : ''}`);
    } catch (error) {
      console.error('Error exporting all devices:', error);
      toast.dismiss();
      toast.error('批量匯出失敗');
    } finally {
      setIsExportingAll(false);
      setLoadingProgress(0);
    }
  };

  // Quick date range selection
  const setQuickDateRange = (days: number) => {
    const today = new Date();
    const startDay = new Date();
    startDay.setDate(today.getDate() - days + 1); // Include today
    
    setEndDate(formatDate(today));
    setStartDate(formatDate(startDay));
    toast.success(`已選擇最近 ${days} 天`);
  };

  const selectedDeviceInfo = devices.find(d => d.sn === selectedDevice);

  // Pagination
  const totalPages = Math.ceil(historyData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentData = historyData.slice(startIndex, endIndex);

  // Generate page numbers for pagination
  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    
    if (totalPages <= maxVisible + 2) {
      // Show all pages
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      // Show first page
      pages.push(1);
      
      // Show pages around current page
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      
      if (start > 2) pages.push('...');
      
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      
      if (end < totalPages - 1) pages.push('...');
      
      // Show last page
      pages.push(totalPages);
    }
    
    return pages;
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-teal-100 rounded-lg flex items-center justify-center">
            <Database className="w-6 h-6 text-teal-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">歷史資料查詢</h1>
            <p className="text-sm text-gray-500 mt-1">查詢讀取歷史數據並匯出成 CSV 文件或 ZIP 壓縮包</p>
          </div>
        </div>
        <button
          onClick={exportAllDevicesAsZip}
          disabled={isExportingAll || !startDate || !endDate}
          className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-xl hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2 shadow-lg hover:shadow-xl font-medium"
        >
          {isExportingAll ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              匯出中...
            </>
          ) : (
            <>
              <Package className="w-5 h-5" />
              匯出所有設備 ZIP
            </>
          )}
        </button>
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
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-blue-50 hover:text-blue-600 text-gray-700 rounded-lg border border-gray-300 hover:border-blue-400 transition-all"
              >
                最近1天
              </button>
              <button
                onClick={() => setQuickDateRange(7)}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-blue-50 hover:text-blue-600 text-gray-700 rounded-lg border border-gray-300 hover:border-blue-400 transition-all"
              >
                最近7天
              </button>
              <button
                onClick={() => setQuickDateRange(30)}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-blue-50 hover:text-blue-600 text-gray-700 rounded-lg border border-gray-300 hover:border-blue-400 transition-all"
              >
                最近30天
              </button>
              <button
                onClick={() => setQuickDateRange(90)}
                className="px-4 py-2 text-sm bg-gray-100 hover:bg-blue-50 hover:text-blue-600 text-gray-700 rounded-lg border border-gray-300 hover:border-blue-400 transition-all"
              >
                最近3個月
              </button>
            </div>
          </div>
        </div>

        {/* Loading Progress Bar */}
        {isLoading && loadingProgress > 0 && (
          <div className="pb-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-teal-600">查詢進度</span>
              <span className="text-sm font-medium text-teal-600">{Math.round(loadingProgress)}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
              <motion.div
                className="bg-gradient-to-r from-teal-500 to-teal-600 h-2.5 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${loadingProgress}%` }}
                transition={{ duration: 0.3 }}
              />
            </div>
          </div>
        )}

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
                className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none bg-white disabled:bg-gray-50 disabled:cursor-not-allowed"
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
              className="w-full px-4 py-2.5 bg-gradient-to-r from-teal-500 to-teal-600 text-white rounded-lg hover:from-teal-600 hover:to-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  查詢中...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  查詢
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Statistics and Export */}
      {historyData.length > 0 && (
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

      {/* Table View */}
      {historyData.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
            <h2 className="text-sm font-semibold text-gray-700">
              共 {historyData.length} 筆資料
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
                    設備名稱
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    數值
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    時間戳
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {currentData.map((record, index) => (
                  <tr key={startIndex + index} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {startIndex + index + 1}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {record.deviceName || selectedDeviceInfo?.name || record.sn || selectedDevice}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {record.value}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {new Date(record.timestamp).toLocaleString('zh-TW', { 
                        timeZone: 'Asia/Taipei',
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      })}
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
                第 <span className="font-medium">{currentPage}</span> ，共 <span className="font-medium">{totalPages}</span> 頁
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
                            ? 'bg-blue-500 text-white'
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
      {!isLoading && historyData.length === 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
          <Database className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-700 mb-2">尚無查詢結果</h3>
          <p className="text-gray-500">請選擇設備和日期範圍後點擊查詢按鈕</p>
        </div>
      )}
    </div>
  );
}
