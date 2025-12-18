import { useState, useEffect } from 'react';
import { Brain, TrendingUp, AlertTriangle, Activity, Zap, Target, LineChart, Cpu, RefreshCw, Download, Settings } from 'lucide-react';
import { LineChart as RechartsLineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ScatterChart, Scatter, Area, AreaChart } from 'recharts';

interface AIPredictionProps {
  devices?: any[];
}

export function AIPrediction({ devices = [] }: AIPredictionProps) {
  const [selectedTab, setSelectedTab] = useState<'correlation' | 'learning' | 'anomaly'>('correlation');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedDevices, setSelectedDevices] = useState<string[]>([]);
  const [analysisResult, setAnalysisResult] = useState<any>(null);

  // Mock correlation data (多參數關聯分析)
  const correlationData = [
    { time: '00:00', temperature: 25, humidity: 60, pressure: 1013 },
    { time: '04:00', temperature: 23, humidity: 65, pressure: 1012 },
    { time: '08:00', temperature: 28, humidity: 55, pressure: 1014 },
    { time: '12:00', temperature: 32, humidity: 45, pressure: 1015 },
    { time: '16:00', temperature: 30, humidity: 50, pressure: 1013 },
    { time: '20:00', temperature: 26, humidity: 58, pressure: 1012 },
  ];

  // Mock learning progress data (學習能力)
  const learningData = [
    { epoch: 1, accuracy: 65, loss: 0.8 },
    { epoch: 10, accuracy: 72, loss: 0.6 },
    { epoch: 20, accuracy: 81, loss: 0.4 },
    { epoch: 30, accuracy: 87, loss: 0.25 },
    { epoch: 40, accuracy: 91, loss: 0.15 },
    { epoch: 50, accuracy: 94, loss: 0.08 },
  ];

  // Mock anomaly detection data (異常偵測)
  const anomalyData = [
    { time: '00:00', value: 25, predicted: 25, anomaly: false },
    { time: '02:00', value: 26, predicted: 25.5, anomaly: false },
    { time: '04:00', value: 24, predicted: 24.8, anomaly: false },
    { time: '06:00', value: 45, predicted: 25.2, anomaly: true },
    { time: '08:00', value: 27, predicted: 26.8, anomaly: false },
    { time: '10:00', value: 28, predicted: 27.5, anomaly: false },
    { time: '12:00', value: 52, predicted: 28.2, anomaly: true },
    { time: '14:00', value: 29, predicted: 28.9, anomaly: false },
  ];

  const handleAnalyze = () => {
    setIsAnalyzing(true);
    setTimeout(() => {
      setAnalysisResult({
        correlationStrength: 0.87,
        predictedTrend: 'upward',
        anomalyCount: 2,
        confidence: 94
      });
      setIsAnalyzing(false);
    }, 2000);
  };

  const handleDeviceToggle = (deviceId: string) => {
    if (selectedDevices.includes(deviceId)) {
      setSelectedDevices(selectedDevices.filter(id => id !== deviceId));
    } else {
      setSelectedDevices([...selectedDevices, deviceId]);
    }
  };

  return (
    <div className="h-full flex flex-col bg-gradient-to-br from-gray-50 to-blue-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 shadow-sm">
        <div className="px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg">
                <Brain className="text-white" size={24} />
              </div>
              <div>
                <h1 className="text-2xl bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">
                  AI 智能預測系統
                </h1>
                <p className="text-sm text-gray-500">深度學習驅動的智能分析平台</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button 
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-500 to-blue-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200 disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    分析中...
                  </>
                ) : (
                  <>
                    <Zap size={16} />
                    開始分析
                  </>
                )}
              </button>
              <button className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
                <Settings size={20} />
              </button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 flex gap-1">
          <button
            onClick={() => setSelectedTab('correlation')}
            className={`px-6 py-3 rounded-t-xl transition-all ${
              selectedTab === 'correlation'
                ? 'bg-gradient-to-r from-purple-500 to-blue-600 text-white shadow-lg'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <div className="flex items-center gap-2">
              <Activity size={18} />
              <span>多參數關聯分析</span>
            </div>
          </button>
          <button
            onClick={() => setSelectedTab('learning')}
            className={`px-6 py-3 rounded-t-xl transition-all ${
              selectedTab === 'learning'
                ? 'bg-gradient-to-r from-purple-500 to-blue-600 text-white shadow-lg'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <div className="flex items-center gap-2">
              <Brain size={18} />
              <span>學習能力展示</span>
            </div>
          </button>
          <button
            onClick={() => setSelectedTab('anomaly')}
            className={`px-6 py-3 rounded-t-xl transition-all ${
              selectedTab === 'anomaly'
                ? 'bg-gradient-to-r from-purple-500 to-blue-600 text-white shadow-lg'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} />
              <span>AI 異常偵測</span>
            </div>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-6">
        {/* Correlation Analysis Tab */}
        {selectedTab === 'correlation' && (
          <div className="space-y-6">
            {/* Stats Cards */}
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-purple-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">相關係數</p>
                    <p className="text-2xl mt-1">0.87</p>
                  </div>
                  <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
                    <TrendingUp className="text-purple-600" size={24} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-blue-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">預測準確度</p>
                    <p className="text-2xl mt-1">94%</p>
                  </div>
                  <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
                    <Target className="text-blue-600" size={24} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-green-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">分析參數</p>
                    <p className="text-2xl mt-1">3</p>
                  </div>
                  <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
                    <Activity className="text-green-600" size={24} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-orange-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">處理速度</p>
                    <p className="text-2xl mt-1">1.2s</p>
                  </div>
                  <div className="w-12 h-12 bg-orange-100 rounded-xl flex items-center justify-center">
                    <Zap className="text-orange-600" size={24} />
                  </div>
                </div>
              </div>
            </div>

            {/* Multi-parameter Chart */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <Activity className="text-purple-600" />
                多參數時序關聯分析
              </h3>
              <ResponsiveContainer width="100%" height={400}>
                <RechartsLineChart data={correlationData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="temperature" stroke="#8b5cf6" strokeWidth={2} name="溫度 (°C)" />
                  <Line type="monotone" dataKey="humidity" stroke="#3b82f6" strokeWidth={2} name="濕度 (%)" />
                  <Line type="monotone" dataKey="pressure" stroke="#10b981" strokeWidth={2} name="壓力 (hPa)" />
                </RechartsLineChart>
              </ResponsiveContainer>
            </div>

            {/* Correlation Matrix */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <Target className="text-blue-600" />
                參數相關性矩陣
              </h3>
              <div className="grid grid-cols-4 gap-4">
                <div className="text-center font-bold text-gray-700"></div>
                <div className="text-center font-bold text-gray-700">溫度</div>
                <div className="text-center font-bold text-gray-700">濕度</div>
                <div className="text-center font-bold text-gray-700">壓力</div>

                <div className="text-center font-bold text-gray-700">溫度</div>
                <div className="bg-green-500 text-white rounded-lg py-3">1.00</div>
                <div className="bg-red-400 text-white rounded-lg py-3">-0.87</div>
                <div className="bg-yellow-400 text-white rounded-lg py-3">0.65</div>

                <div className="text-center font-bold text-gray-700">濕度</div>
                <div className="bg-red-400 text-white rounded-lg py-3">-0.87</div>
                <div className="bg-green-500 text-white rounded-lg py-3">1.00</div>
                <div className="bg-orange-400 text-white rounded-lg py-3">-0.52</div>

                <div className="text-center font-bold text-gray-700">壓力</div>
                <div className="bg-yellow-400 text-white rounded-lg py-3">0.65</div>
                <div className="bg-orange-400 text-white rounded-lg py-3">-0.52</div>
                <div className="bg-green-500 text-white rounded-lg py-3">1.00</div>
              </div>
              <p className="text-sm text-gray-500 mt-4">
                * 顏色說明: 
                <span className="ml-2 text-green-600">綠色 = 強正相關</span>
                <span className="ml-2 text-yellow-600">黃色 = 中等正相關</span>
                <span className="ml-2 text-red-600">紅色 = 強負相關</span>
              </p>
            </div>
          </div>
        )}

        {/* Learning Capability Tab */}
        {selectedTab === 'learning' && (
          <div className="space-y-6">
            {/* Learning Stats */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white rounded-xl shadow-lg p-6 border-t-4 border-purple-500">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                    <Cpu className="text-purple-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">訓練輪次</p>
                    <p className="text-2xl">50 / 100</p>
                  </div>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div className="bg-purple-600 h-2 rounded-full" style={{ width: '50%' }}></div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6 border-t-4 border-blue-500">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                    <Target className="text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">當前準確度</p>
                    <p className="text-2xl">94.2%</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-green-600 text-sm">
                  <TrendingUp size={16} />
                  <span>↑ 2.3% 較上次提升</span>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6 border-t-4 border-green-500">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                    <Brain className="text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">模型狀態</p>
                    <p className="text-xl">學習中</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                  <span className="text-sm text-gray-600">實時更新中</span>
                </div>
              </div>
            </div>

            {/* Learning Progress Chart */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <Brain className="text-purple-600" />
                AI 學習進度曲線
              </h3>
              <ResponsiveContainer width="100%" height={350}>
                <AreaChart data={learningData}>
                  <defs>
                    <linearGradient id="colorAccuracy" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.8}/>
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="epoch" label={{ value: '訓練輪次', position: 'insideBottom', offset: -5 }} />
                  <YAxis label={{ value: '準確度 (%)', angle: -90, position: 'insideLeft' }} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="accuracy" stroke="#8b5cf6" fillOpacity={1} fill="url(#colorAccuracy)" name="準確度" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Training Details */}
            <div className="grid grid-cols-2 gap-6">
              <div className="bg-white rounded-xl shadow-lg p-6">
                <h3 className="text-lg mb-4 flex items-center gap-2">
                  <LineChart className="text-blue-600" />
                  損失函數收斂
                </h3>
                <ResponsiveContainer width="100%" height={250}>
                  <RechartsLineChart data={learningData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="epoch" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="loss" stroke="#3b82f6" strokeWidth={3} name="損失值" />
                  </RechartsLineChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6">
                <h3 className="text-lg mb-4 flex items-center gap-2">
                  <Settings className="text-green-600" />
                  模型參數配置
                </h3>
                <div className="space-y-4">
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-gray-600">學習率</span>
                    <span className="font-semibold">0.001</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-gray-600">批次大小</span>
                    <span className="font-semibold">32</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-gray-600">隱藏層數</span>
                    <span className="font-semibold">4</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-gray-600">神經元數量</span>
                    <span className="font-semibold">128</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-gray-600">激活函數</span>
                    <span className="font-semibold">ReLU</span>
                  </div>
                  <div className="flex justify-between items-center py-2">
                    <span className="text-gray-600">優化器</span>
                    <span className="font-semibold">Adam</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Learning Insights */}
            <div className="bg-gradient-to-r from-purple-500 to-blue-600 rounded-xl shadow-lg p-6 text-white">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <Brain size={24} />
                AI 學習洞察
              </h3>
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white/10 rounded-lg p-4 backdrop-blur">
                  <p className="text-sm opacity-90">已處理數據量</p>
                  <p className="text-2xl mt-1">158,342</p>
                  <p className="text-xs opacity-75 mt-1">筆數據記錄</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4 backdrop-blur">
                  <p className="text-sm opacity-90">模型複雜度</p>
                  <p className="text-2xl mt-1">2.3M</p>
                  <p className="text-xs opacity-75 mt-1">參數量</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4 backdrop-blur">
                  <p className="text-sm opacity-90">預測延遲</p>
                  <p className="text-2xl mt-1">15ms</p>
                  <p className="text-xs opacity-75 mt-1">平均響應時間</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Anomaly Detection Tab */}
        {selectedTab === 'anomaly' && (
          <div className="space-y-6">
            {/* Anomaly Stats */}
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-red-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">異常事件</p>
                    <p className="text-2xl mt-1">2</p>
                  </div>
                  <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center">
                    <AlertTriangle className="text-red-600" size={24} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-green-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">正常數據點</p>
                    <p className="text-2xl mt-1">6</p>
                  </div>
                  <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
                    <Activity className="text-green-600" size={24} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-blue-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">偵測準確率</p>
                    <p className="text-2xl mt-1">96%</p>
                  </div>
                  <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
                    <Target className="text-blue-600" size={24} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-4 border-l-4 border-purple-500">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-500">模型信心度</p>
                    <p className="text-2xl mt-1">94%</p>
                  </div>
                  <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
                    <Brain className="text-purple-600" size={24} />
                  </div>
                </div>
              </div>
            </div>

            {/* Anomaly Detection Chart */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <AlertTriangle className="text-red-600" />
                AI 異常偵測時序圖
              </h3>
              <ResponsiveContainer width="100%" height={400}>
                <RechartsLineChart data={anomalyData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line 
                    type="monotone" 
                    dataKey="value" 
                    stroke="#ef4444" 
                    strokeWidth={2} 
                    name="實際值"
                    dot={(props: any) => {
                      const { cx, cy, payload } = props;
                      if (payload.anomaly) {
                        return (
                          <circle cx={cx} cy={cy} r={6} fill="#ef4444" stroke="#fff" strokeWidth={2} />
                        );
                      }
                      return <circle cx={cx} cy={cy} r={3} fill="#3b82f6" />;
                    }}
                  />
                  <Line type="monotone" dataKey="predicted" stroke="#3b82f6" strokeWidth={2} strokeDasharray="5 5" name="預測值" />
                </RechartsLineChart>
              </ResponsiveContainer>
              <div className="mt-4 flex items-center gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                  <span>異常點</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
                  <span>正常點</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-0.5 bg-blue-500" style={{ borderTop: '2px dashed' }}></div>
                  <span>AI 預測基準線</span>
                </div>
              </div>
            </div>

            {/* Anomaly List */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <AlertTriangle className="text-orange-600" />
                異常事件記錄
              </h3>
              <div className="space-y-3">
                <div className="flex items-center gap-4 p-4 bg-red-50 rounded-xl border border-red-200">
                  <div className="w-10 h-10 bg-red-500 rounded-lg flex items-center justify-center text-white flex-shrink-0">
                    <AlertTriangle size={20} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="font-semibold text-red-900">溫度異常飆升</h4>
                      <span className="text-xs text-red-600 bg-red-100 px-2 py-1 rounded">嚴重</span>
                    </div>
                    <p className="text-sm text-red-700">檢測時間: 06:00 | 實際值: 45°C | 預測值: 25.2°C | 偏差: +78.6%</p>
                  </div>
                  <button className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors">
                    查看詳情
                  </button>
                </div>

                <div className="flex items-center gap-4 p-4 bg-orange-50 rounded-xl border border-orange-200">
                  <div className="w-10 h-10 bg-orange-500 rounded-lg flex items-center justify-center text-white flex-shrink-0">
                    <AlertTriangle size={20} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="font-semibold text-orange-900">溫度突然上升</h4>
                      <span className="text-xs text-orange-600 bg-orange-100 px-2 py-1 rounded">警告</span>
                    </div>
                    <p className="text-sm text-orange-700">檢測時間: 12:00 | 實際值: 52°C | 預測值: 28.2°C | 偏差: +84.4%</p>
                  </div>
                  <button className="px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors">
                    查看詳情
                  </button>
                </div>
              </div>
            </div>

            {/* AI Detection Mechanism */}
            <div className="bg-gradient-to-r from-purple-600 to-blue-600 rounded-xl shadow-lg p-6 text-white">
              <h3 className="text-lg mb-4 flex items-center gap-2">
                <Cpu size={24} />
                AI 異常偵測機制
              </h3>
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white/10 rounded-lg p-4 backdrop-blur">
                  <div className="text-3xl mb-2">🔍</div>
                  <h4 className="font-semibold mb-1">特徵提取</h4>
                  <p className="text-sm opacity-90">深度學習自動提取時序特徵</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4 backdrop-blur">
                  <div className="text-3xl mb-2">🧠</div>
                  <h4 className="font-semibold mb-1">模式識別</h4>
                  <p className="text-sm opacity-90">LSTM 神經網絡預測正常模式</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4 backdrop-blur">
                  <div className="text-3xl mb-2">⚡</div>
                  <h4 className="font-semibold mb-1">實時告警</h4>
                  <p className="text-sm opacity-90">毫秒級異常檢測並觸發告警</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
