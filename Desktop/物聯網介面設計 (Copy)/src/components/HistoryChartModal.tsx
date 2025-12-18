import { useState, useEffect, useRef } from 'react';
import { X, Download, Calendar } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import * as api from '../utils/api';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface HistoryChartModalProps {
  isOpen: boolean;
  onClose: () => void;
  deviceId: string;
  deviceName: string;
  unit?: string;
}

export function HistoryChartModal({ 
  isOpen, 
  onClose, 
  deviceId, 
  deviceName,
  unit 
}: HistoryChartModalProps) {
  const [historyData, setHistoryData] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      // Set default date range (last 7 days)
      const end = new Date();
      const start = new Date();
      start.setDate(start.getDate() - 7);
      
      setEndDate(end.toISOString().split('T')[0]);
      setStartDate(start.toISOString().split('T')[0]);
      
      loadHistory(start.toISOString().split('T')[0], end.toISOString().split('T')[0]);
    }
  }, [isOpen, deviceId]);

  const loadHistory = async (start?: string, end?: string) => {
    setIsLoading(true);
    try {
      const history = await api.fetchDeviceHistory(deviceId, start, end);
      
      // Format data for chart
      const formattedData = history.map(record => ({
        timestamp: new Date(record.timestamp).toLocaleString('zh-TW', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        fullTimestamp: record.timestamp,
        value: parseFloat(record.value) || 0,
      }));
      
      setHistoryData(formattedData);
    } catch (error) {
      console.error('Failed to load history:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDateChange = () => {
    if (startDate && endDate) {
      loadHistory(startDate, endDate);
    }
  };

  const exportToPDF = async () => {
    if (!chartRef.current) return;

    try {
      // Find the SVG chart element (Recharts renders to SVG)
      const svgElement = chartRef.current.querySelector('svg');
      
      if (!svgElement) {
        alert('找不到圖表元素');
        return;
      }

      // Create canvas from SVG
      const svgData = new XMLSerializer().serializeToString(svgElement);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();

      // Set canvas size
      const svgRect = svgElement.getBoundingClientRect();
      canvas.width = svgRect.width * 2;
      canvas.height = svgRect.height * 2;

      // Convert SVG to image
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      img.onload = () => {
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          
          const imgData = canvas.toDataURL('image/png');
          URL.revokeObjectURL(url);

          // Create PDF
          const pdf = new jsPDF({
            orientation: 'landscape',
            unit: 'mm',
            format: 'a4',
          });

          // Add title
          pdf.setFontSize(16);
          pdf.text(`${deviceName} - 歷史數據報表`, 15, 15);
          
          // Add date range
          pdf.setFontSize(10);
          pdf.text(`數據區間: ${startDate} 至 ${endDate}`, 15, 25);
          pdf.text(`生成時間: ${new Date().toLocaleString('zh-TW')}`, 15, 30);

          // Add chart image
          const imgWidth = 260;
          const imgHeight = 150;
          pdf.addImage(imgData, 'PNG', 20, 40, imgWidth, imgHeight);

          // Add statistics
          if (historyData.length > 0) {
            const values = historyData.map(d => d.value);
            const max = Math.max(...values);
            const min = Math.min(...values);
            const avg = values.reduce((a, b) => a + b, 0) / values.length;

            pdf.setFontSize(12);
            const statsY = 40 + imgHeight + 15;
            
            // Statistics header
            pdf.text('統計資訊', 20, statsY);
            pdf.setFontSize(10);
            
            // Create a simple table
            const lineHeight = 7;
            let currentY = statsY + 8;
            
            pdf.text(`最大值: ${max.toFixed(2)} ${unit || ''}`, 25, currentY);
            currentY += lineHeight;
            
            pdf.text(`最小值: ${min.toFixed(2)} ${unit || ''}`, 25, currentY);
            currentY += lineHeight;
            
            pdf.text(`平均值: ${avg.toFixed(2)} ${unit || ''}`, 25, currentY);
            currentY += lineHeight;
            
            pdf.text(`數據筆數: ${historyData.length}`, 25, currentY);
          }

          // Save PDF
          const fileName = `${deviceName}_歷史數據_${startDate}_${endDate}.pdf`;
          pdf.save(fileName);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        alert('圖表轉換失敗');
      };

      img.src = url;
    } catch (error) {
      console.error('Failed to export PDF:', error);
      alert(`PDF 匯出失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
    }
  };

  if (!isOpen) return null;

  const chartData = historyData.length > 100 
    ? historyData.filter((_, index) => index % Math.ceil(historyData.length / 100) === 0)
    : historyData;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg w-full max-w-6xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-xl">{deviceName} - 歷史數據</h2>
            <p className="text-sm text-gray-500 mt-1">數據趨勢分析與匯出</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded"
          >
            <X size={20} />
          </button>
        </div>

        {/* Date Range Selector */}
        <div className="p-6 border-b bg-gray-50">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <Calendar size={20} className="text-gray-500" />
              <label className="text-sm">開始日期：</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm">結束日期：</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              onClick={handleDateChange}
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              查詢
            </button>
            <button
              onClick={exportToPDF}
              disabled={historyData.length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600 disabled:bg-gray-300 disabled:cursor-not-allowed ml-auto"
            >
              <Download size={18} />
              匯出 PDF
            </button>
          </div>
        </div>

        {/* Chart Content */}
        <div className="p-6" ref={chartRef} data-chart-container>
          {isLoading ? (
            <div className="flex items-center justify-center h-96">
              <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
                <p className="text-gray-600">載入歷史數據中...</p>
              </div>
            </div>
          ) : historyData.length === 0 ? (
            <div className="flex items-center justify-center h-96">
              <div className="text-center">
                <p className="text-gray-600 text-lg mb-2">此時間區間內無歷史數據</p>
                <p className="text-gray-400 text-sm">請選擇其他時間區間或等待設備上傳數據</p>
              </div>
            </div>
          ) : (
            <>
              {/* Chart */}
              <div className="bg-white p-4 rounded-lg border">
                <ResponsiveContainer width="100%" height={400}>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="timestamp" 
                      angle={-45}
                      textAnchor="end"
                      height={80}
                      tick={{ fontSize: 12 }}
                    />
                    <YAxis 
                      label={{ value: unit || '數值', angle: -90, position: 'insideLeft' }}
                      tick={{ fontSize: 12 }}
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#fff', border: '1px solid #ccc' }}
                      labelFormatter={(label) => `時間: ${label}`}
                      formatter={(value: any) => [`${value} ${unit || ''}`, '數值']}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="value" 
                      stroke="#3498db" 
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                      name={deviceName}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Statistics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
                {(() => {
                  const values = historyData.map(d => d.value);
                  const max = Math.max(...values);
                  const min = Math.min(...values);
                  const avg = values.reduce((a, b) => a + b, 0) / values.length;
                  
                  return (
                    <>
                      <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                        <div className="text-sm text-gray-600">最大值</div>
                        <div className="text-2xl mt-1">{max.toFixed(2)} <span className="text-lg">{unit}</span></div>
                      </div>
                      <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                        <div className="text-sm text-gray-600">最小值</div>
                        <div className="text-2xl mt-1">{min.toFixed(2)} <span className="text-lg">{unit}</span></div>
                      </div>
                      <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
                        <div className="text-sm text-gray-600">平均值</div>
                        <div className="text-2xl mt-1">{avg.toFixed(2)} <span className="text-lg">{unit}</span></div>
                      </div>
                      <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
                        <div className="text-sm text-gray-600">數據筆數</div>
                        <div className="text-2xl mt-1">{historyData.length}</div>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Data Table */}
              <div className="mt-6">
                <h3 className="text-lg mb-3">詳細數據列表</h3>
                <div className="border rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full">
                    <thead className="bg-gray-100 sticky top-0">
                      <tr>
                        <th className="px-4 py-2 text-left text-sm">時間</th>
                        <th className="px-4 py-2 text-left text-sm">數值</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyData.map((record, index) => (
                        <tr key={index} className="border-t hover:bg-gray-50">
                          <td className="px-4 py-2 text-sm">{record.fullTimestamp}</td>
                          <td className="px-4 py-2 text-sm">{record.value} {unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}