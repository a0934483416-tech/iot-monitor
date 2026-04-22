import React, { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { X } from 'lucide-react';

interface ChartDataPoint {
  time: string;
  value: number;
}

export function PDFReport() {
  const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
  const [isReady, setIsReady] = useState(false);

  // Get all parameters from URL
  const urlParams = new URLSearchParams(window.location.search);
  const deviceName = urlParams.get('deviceName') || '';
  const sn = urlParams.get('sn') || '';
  const unit = urlParams.get('unit') || '';
  const startDate = urlParams.get('startDate') || '';
  const endDate = urlParams.get('endDate') || '';
  const startTime = urlParams.get('startTime') || '';
  const endTime = urlParams.get('endTime') || '';
  const dataCount = urlParams.get('dataCount') || '0';
  const maxValue = urlParams.get('maxValue') || '0';
  const minValue = urlParams.get('minValue') || '0';
  const avgValue = urlParams.get('avgValue') || '0';
  const upperLimit = urlParams.get('upperLimit') || '';
  const lowerLimit = urlParams.get('lowerLimit') || '';
  const signature1 = urlParams.get('signature1') || '製表人';
  const signature2 = urlParams.get('signature2') || '審核人';
  const signature3 = urlParams.get('signature3') || '核准人';
  const showSignatures = urlParams.get('showSignatures') === 'true';
  const showLimits = urlParams.get('showLimits') === 'true';

  // Calculate Y-axis domain to include limits with padding
  const calculateYAxisDomain = () => {
    if (chartData.length === 0) return ['auto', 'auto'];
    
    const values = chartData.map(d => d.value);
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
    
    // Add 25% padding on both sides for better visibility
    const range = dataMax - dataMin;
    const padding = range * 0.25;
    
    return [
      Math.floor(dataMin - padding),
      Math.ceil(dataMax + padding)
    ];
  };

  useEffect(() => {
    console.log('[PDF Report] Component mounted');
    console.log('[PDF Report] URL:', window.location.search);
    
    // Load chart data from localStorage
    const storedData = localStorage.getItem('pdfChartData');
    console.log('[PDF Report] Stored data:', storedData ? 'Found' : 'Not found');
    
    if (storedData) {
      try {
        const data = JSON.parse(storedData);
        console.log('[PDF Report] Parsed data length:', data.length);
        console.log('[PDF Report] Sample data:', data.slice(0, 2));
        setChartData(data);
        setIsReady(true);
        
        // Auto-print after a longer delay to ensure chart rendering is complete
        // Increased delay for complex charts with lots of data
        setTimeout(() => {
          console.log('[PDF Report] Auto-printing...');
          window.print();
        }, 3000); // 增加到 3 秒，確保圖表完全渲染
      } catch (error) {
        console.error('[PDF Report] Error parsing chart data:', error);
      }
    } else {
      console.error('[PDF Report] No data found in localStorage');
    }
  }, []);

  console.log('[PDF Report] Render - isReady:', isReady, 'chartData length:', chartData.length);
  console.log('[PDF Report] Device:', deviceName, 'SN:', sn);

  const handleClose = () => {
    window.history.back();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      {/* Print Styles */}
      <style>{`
        @media print {
          .no-print {
            display: none !important;
          }
          
          body {
            margin: 0;
            padding: 0;
            background: white;
          }
          
          .print-container {
            width: 297mm;
            height: 210mm;
            padding: 12mm;
            margin: 0;
            background: white;
            color: #000;
            box-sizing: border-box;
          }
          
          .page-break {
            page-break-after: always;
          }
          
          h1, h2, h3 {
            color: #000;
          }
        }
        
        @media screen {
          .print-container {
            max-width: 297mm;
            height: 210mm;
            margin: 20px auto;
            padding: 12mm;
            background: white;
            box-shadow: 0 0 10px rgba(0,0,0,0.1);
            box-sizing: border-box;
          }
        }
        
        @page {
          size: A4 landscape;
          margin: 12mm;
        }
      `}</style>

      {/* Screen-only Controls */}
      <div className="no-print fixed top-0 left-0 right-0 bg-white border-b border-gray-200 shadow-sm z-50">
        <div className="max-w-screen-xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-gray-800">PDF 預覽</h2>
            <p className="text-sm text-gray-500">預覽報表內容，確認無誤後可列印或儲存為 PDF</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handlePrint}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              列印 / 儲存 PDF
            </button>
            <button
              onClick={handleClose}
              className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* PDF Content */}
      <div className="no-print" style={{ height: '80px' }}></div>
      
      {/* Debug Info - Only visible on screen */}
      <div className="no-print bg-yellow-50 border border-yellow-200 rounded-lg p-4 mx-auto max-w-4xl mb-4">
        <h3 className="font-bold text-yellow-800 mb-2">🔍 調試信息</h3>
        <div className="text-xs space-y-1 text-yellow-900">
          <div>✓ 設備名稱: {deviceName || '❌ 無'}</div>
          <div> SN: {sn || '❌ 無'}</div>
          <div>✓ 數據筆數: {dataCount}</div>
          <div>✓ localStorage 數據: {chartData.length > 0 ? `✅ ${chartData.length} 筆` : '❌ 無數據'}</div>
          <div>✓ 渲染狀態: {isReady ? '✅ 就緒' : '❌ 未就緒'}</div>
        </div>
      </div>
      
      <div className="print-container">
        {/* Header */}
        <div style={{ marginBottom: '12px' }}>
          <h1 style={{ 
            textAlign: 'center', 
            color: '#1f2937', 
            fontSize: '20px', 
            fontWeight: 'bold', 
            marginBottom: '6px',
            fontFamily: 'Arial, "Microsoft YaHei", sans-serif'
          }}>
            設備數據分析報表
          </h1>
          <div style={{ 
            textAlign: 'center', 
            color: '#6b7280', 
            fontSize: '12px', 
            marginBottom: '10px',
            fontFamily: 'Arial, "Microsoft YaHei", sans-serif'
          }}>
            {deviceName} (SN: {sn})
            <div style={{ fontSize: '10px', marginTop: '3px', color: '#9ca3af' }}>
              數據粒度：每30分鐘平均值
            </div>
          </div>
          <div style={{ 
            border: '1.5px solid #e5e7eb', 
            borderRadius: '6px', 
            padding: '10px', 
            backgroundColor: '#f9fafb',
            fontFamily: 'Arial, "Microsoft YaHei", sans-serif'
          }}>
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: '1fr 1fr', 
              gap: '6px', 
              fontSize: '11px',
              color: '#1f2937'
            }}>
              <div><strong>查詢期間：</strong>{startDate} ~ {endDate}</div>
              <div><strong>時間範圍：</strong>{startTime} ~ {endTime}</div>
              <div><strong>數據筆數：</strong>{dataCount} 筆</div>
              <div><strong>產生時間：</strong>{new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</div>
            </div>
          </div>
        </div>

        {/* Chart */}
        {isReady && chartData.length > 0 && (
          <div style={{ marginBottom: '12px', width: '100%', height: '290px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid key="grid" strokeDasharray="3 3" />
                <XAxis 
                  key="xaxis"
                  dataKey="time" 
                  angle={-45}
                  textAnchor="end"
                  height={65}
                  tick={{ fontSize: 8 }}
                />
                <YAxis 
                  key="yaxis"
                  label={{ value: unit, angle: -90, position: 'insideLeft', fontSize: 9 }}
                  tick={{ fontSize: 8 }}
                  domain={calculateYAxisDomain()}
                />
                <Tooltip 
                  key="tooltip"
                  contentStyle={{ 
                    backgroundColor: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: '8px',
                    color: '#1f2937'
                  }}
                  itemStyle={{ color: '#1f2937' }}
                  labelStyle={{ color: '#1f2937' }}
                />
                <Legend key="legend" wrapperStyle={{ fontSize: '9px' }} />
                
                {/* Upper Limit Line */}
                {showLimits && upperLimit && (
                  <ReferenceLine 
                    key="upper-limit"
                    y={parseFloat(upperLimit)} 
                    stroke="#ef4444" 
                    strokeWidth={2}
                    strokeDasharray="3 3"
                    label={{ 
                      value: `上限: ${upperLimit}`, 
                      position: 'right', 
                      fill: '#ef4444', 
                      fontSize: 8, 
                      fontWeight: 'bold' 
                    }}
                  />
                )}
                
                {/* Lower Limit Line */}
                {showLimits && lowerLimit && (
                  <ReferenceLine 
                    key="lower-limit"
                    y={parseFloat(lowerLimit)} 
                    stroke="#f97316" 
                    strokeWidth={2}
                    strokeDasharray="3 3"
                    label={{ 
                      value: `下限: ${lowerLimit}`, 
                      position: 'right', 
                      fill: '#f97316', 
                      fontSize: 8, 
                      fontWeight: 'bold' 
                    }}
                  />
                )}
                
                <Line 
                  key="value-line"
                  type="monotone" 
                  dataKey="value" 
                  stroke="#3b82f6" 
                  strokeWidth={1.5}
                  dot={{ r: 1.5 }}
                  activeDot={{ r: 3 }}
                  name="數值 (value)"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Signatures */}
        {showSignatures && (
          <div style={{ 
            marginTop: '12px', 
            pageBreakInside: 'avoid',
            fontFamily: 'Arial, "Microsoft YaHei", sans-serif'
          }}>
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: '1fr 1fr 1fr', 
              gap: '25px', 
              textAlign: 'center' 
            }}>
              <div>
                <div style={{ 
                  borderBottom: '1.5px solid #000000', 
                  paddingBottom: '30px', 
                  marginBottom: '6px' 
                }}></div>
                <div style={{ 
                  color: '#4b5563', 
                  fontSize: '11px', 
                  fontWeight: 'bold' 
                }}>
                  {signature1}
                </div>
              </div>
              <div>
                <div style={{ 
                  borderBottom: '1.5px solid #000000', 
                  paddingBottom: '30px', 
                  marginBottom: '6px' 
                }}></div>
                <div style={{ 
                  color: '#4b5563', 
                  fontSize: '11px', 
                  fontWeight: 'bold' 
                }}>
                  {signature2}
                </div>
              </div>
              <div>
                <div style={{ 
                  borderBottom: '1.5px solid #000000', 
                  paddingBottom: '30px', 
                  marginBottom: '6px' 
                }}></div>
                <div style={{ 
                  color: '#4b5563', 
                  fontSize: '11px', 
                  fontWeight: 'bold' 
                }}>
                  {signature3}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}