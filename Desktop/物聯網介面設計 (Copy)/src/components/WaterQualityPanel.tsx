import { useState, useEffect, useRef } from 'react';
import { X, Droplet, Target, Brain, Save, Trash2, Play, Square, Check, AlertCircle, TrendingUp, Database } from 'lucide-react';
import {
  analyzeWaterRegion,
  detectWaterRegion,
  compareWithSamples,
  saveWaterSample,
  getWaterSamples,
  deleteWaterSample,
  type WaterRegion,
  type WaterQualityResult,
  type WaterColorSample
} from '../utils/waterQualityAnalysis';

interface WaterQualityPanelProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  imageName: string;
}

export function WaterQualityPanel({ isOpen, onClose, imageUrl, imageName }: WaterQualityPanelProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<WaterQualityResult | null>(null);
  const [samples, setSamples] = useState<WaterColorSample[]>([]);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<WaterRegion | null>(null);
  const [showSamples, setShowSamples] = useState(false);
  const [saveSampleName, setSaveSampleName] = useState('');
  const [saveSampleQuality, setSaveSampleQuality] = useState<'excellent' | 'good' | 'fair' | 'poor' | 'bad'>('good');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (isOpen) {
      loadSamples();
      loadImage();
    }
  }, [isOpen, imageUrl]);

  const loadSamples = () => {
    setSamples(getWaterSamples());
  };

  const loadImage = () => {
    if (!canvasRef.current) return;
    
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (imgRef.current) {
        imgRef.current.src = img.src;
      }
      
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
    };
    img.src = imageUrl;
  };

  const handleAutoDetect = async () => {
    setIsAnalyzing(true);
    
    try {
      const canvas = canvasRef.current;
      if (!canvas) return;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const region = detectWaterRegion(imageData);
      
      if (region) {
        setSelectedRegion(region);
        drawRegion(region);
        await analyzeRegion(region);
      } else {
        alert('未能自動偵測到水質區域，請手動選擇');
      }
    } catch (error) {
      console.error('自動偵測失敗:', error);
      alert('自動偵測失敗');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleManualSelect = () => {
    setIsSelecting(true);
    setSelectedRegion(null);
    setResult(null);
    loadImage();
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isSelecting) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    setStartPos({ x, y });
    setIsDrawing(true);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !isSelecting) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    // 重繪圖像
    loadImage();
    
    // 繪製選擇框
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 5]);
    ctx.strokeRect(
      startPos.x,
      startPos.y,
      x - startPos.x,
      y - startPos.y
    );
  };

  const handleCanvasMouseUp = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !isSelecting) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    const region: WaterRegion = {
      x: Math.min(startPos.x, x),
      y: Math.min(startPos.y, y),
      width: Math.abs(x - startPos.x),
      height: Math.abs(y - startPos.y),
      type: 'manual'
    };
    
    setIsDrawing(false);
    setIsSelecting(false);
    setSelectedRegion(region);
    
    drawRegion(region);
    await analyzeRegion(region);
  };

  const drawRegion = (region: WaterRegion) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    loadImage();
    
    setTimeout(() => {
      ctx.strokeStyle = region.type === 'auto' ? '#10b981' : '#3b82f6';
      ctx.lineWidth = 4;
      ctx.setLineDash([]);
      ctx.strokeRect(region.x, region.y, region.width, region.height);
      
      // 繪製標籤
      ctx.fillStyle = region.type === 'auto' ? '#10b981' : '#3b82f6';
      ctx.fillRect(region.x, region.y - 30, 120, 30);
      ctx.fillStyle = 'white';
      ctx.font = '16px sans-serif';
      ctx.fillText(region.type === 'auto' ? '自動偵測' : '手動選擇', region.x + 10, region.y - 8);
    }, 100);
  };

  const analyzeRegion = async (region: WaterRegion) => {
    setIsAnalyzing(true);
    
    try {
      const analysisResult = await analyzeWaterRegion(imageUrl, region);
      
      // 與樣本比對
      const comparison = compareWithSamples(analysisResult, samples);
      
      setResult({
        ...analysisResult,
        comparison
      });
    } catch (error) {
      console.error('分析失敗:', error);
      alert('分析失敗，請重試');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveSample = () => {
    if (!result || !saveSampleName.trim()) {
      alert('請輸入樣本名稱');
      return;
    }
    
    const sample: WaterColorSample = {
      id: Date.now().toString(),
      name: saveSampleName.trim(),
      quality: saveSampleQuality,
      colors: result.colors,
      dominantColor: result.dominantColor.rgb,
      timestamp: new Date().toISOString(),
      imageUrl: imageUrl
    };
    
    saveWaterSample(sample);
    loadSamples();
    setSaveSampleName('');
    alert('樣本已保存！');
  };

  const handleDeleteSample = (id: string) => {
    if (confirm('確定要刪除此樣本嗎？')) {
      deleteWaterSample(id);
      loadSamples();
    }
  };

  const getQualityColor = (level: string) => {
    switch (level) {
      case 'excellent': return 'text-green-600 bg-green-50 border-green-500';
      case 'good': return 'text-blue-600 bg-blue-50 border-blue-500';
      case 'fair': return 'text-yellow-600 bg-yellow-50 border-yellow-500';
      case 'poor': return 'text-orange-600 bg-orange-50 border-orange-500';
      case 'bad': return 'text-red-600 bg-red-50 border-red-500';
      default: return 'text-gray-600 bg-gray-50 border-gray-500';
    }
  };

  const getQualityLabel = (level: string) => {
    switch (level) {
      case 'excellent': return '優良';
      case 'good': return '良好';
      case 'fair': return '普通';
      case 'poor': return '不佳';
      case 'bad': return '惡劣';
      default: return '未知';
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-7xl max-h-[95vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-cyan-600 text-white p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur">
              <Droplet size={24} />
            </div>
            <div>
              <h2 className="text-2xl">AI 水質監控分析</h2>
              <p className="text-sm opacity-90">{imageName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/20 rounded-lg transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-6">
          <div className="grid grid-cols-3 gap-6">
            {/* Left - Image & Selection */}
            <div className="col-span-2 space-y-4">
              {/* Controls */}
              <div className="bg-white rounded-xl shadow-lg p-4 border border-gray-200">
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleAutoDetect}
                    disabled={isAnalyzing || isSelecting}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-emerald-500 text-white rounded-lg hover:shadow-lg transition-all disabled:opacity-50"
                  >
                    <Brain size={18} />
                    AI 自動偵測
                  </button>
                  
                  <button
                    onClick={handleManualSelect}
                    disabled={isAnalyzing || isSelecting}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-500 to-cyan-500 text-white rounded-lg hover:shadow-lg transition-all disabled:opacity-50"
                  >
                    <Target size={18} />
                    手動選擇區域
                  </button>
                  
                  <button
                    onClick={() => setShowSamples(!showSamples)}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-lg hover:shadow-lg transition-all"
                  >
                    <Database size={18} />
                    樣本庫 ({samples.length})
                  </button>
                  
                  {isSelecting && (
                    <span className="text-sm text-blue-600 animate-pulse flex items-center gap-2">
                      <Square size={16} />
                      請在圖像上拖曳選擇水質區域...
                    </span>
                  )}
                </div>
              </div>

              {/* Canvas */}
              <div className="bg-white rounded-xl shadow-lg overflow-hidden border border-gray-200">
                <div className="bg-gray-100 p-3 border-b border-gray-200">
                  <span className="text-sm font-semibold text-gray-700">圖像分析區域</span>
                </div>
                <div className="p-4 bg-gray-50">
                  <div className="relative inline-block">
                    <canvas
                      ref={canvasRef}
                      onMouseDown={handleCanvasMouseDown}
                      onMouseMove={handleCanvasMouseMove}
                      onMouseUp={handleCanvasMouseUp}
                      className={`max-w-full h-auto rounded-lg shadow-lg ${isSelecting ? 'cursor-crosshair' : ''}`}
                      style={{ maxHeight: '500px' }}
                    />
                    <img ref={imgRef} className="hidden" alt="" />
                  </div>
                </div>
              </div>
            </div>

            {/* Right - Analysis Results */}
            <div className="space-y-4">
              {isAnalyzing ? (
                <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-200 flex flex-col items-center justify-center">
                  <div className="relative mb-4">
                    <div className="w-16 h-16 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
                    <Droplet className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-blue-600" size={28} />
                  </div>
                  <p className="text-gray-600">AI 正在分析水質...</p>
                </div>
              ) : result ? (
                <>
                  {/* Quality Score */}
                  <div className={`rounded-xl shadow-lg p-6 border-l-4 ${getQualityColor(result.quality.level)}`}>
                    <h3 className="text-lg mb-3 flex items-center gap-2">
                      <Droplet size={20} />
                      水質評估
                    </h3>
                    <div className="text-center mb-4">
                      <div className="text-4xl font-bold mb-2">{result.quality.score}</div>
                      <div className="text-sm opacity-80">{getQualityLabel(result.quality.level)}</div>
                    </div>
                    <p className="text-sm">{result.quality.description}</p>
                  </div>

                  {/* Features */}
                  <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-200">
                    <h3 className="text-lg mb-4 flex items-center gap-2">
                      <TrendingUp size={20} className="text-blue-600" />
                      水質特徵
                    </h3>
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm text-gray-600">清澈度</span>
                          <span className="text-sm font-bold text-blue-600">{result.features.clarity}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-blue-500 h-2 rounded-full transition-all duration-500"
                            style={{ width: `${result.features.clarity}%` }}
                          ></div>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm text-gray-600">濁度</span>
                          <span className="text-sm font-bold text-orange-600">{result.features.turbidity}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-orange-500 h-2 rounded-full transition-all duration-500"
                            style={{ width: `${result.features.turbidity}%` }}
                          ></div>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm text-gray-600">顏色偏差</span>
                          <span className="text-sm font-bold text-purple-600">{result.features.colorDeviation}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-purple-500 h-2 rounded-full transition-all duration-500"
                            style={{ width: `${result.features.colorDeviation}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Color Distribution */}
                  <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-200">
                    <h3 className="text-lg mb-4 flex items-center gap-2">
                      <Droplet size={20} className="text-cyan-600" />
                      水質色彩分布
                    </h3>
                    <div className="space-y-2">
                      {result.colors.slice(0, 5).map((color, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <div
                            className="w-6 h-6 rounded-full border-2 border-gray-300 flex-shrink-0"
                            style={{ backgroundColor: color.hex }}
                          ></div>
                          <div className="flex-1">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs text-gray-700">{color.name}</span>
                              <span className="text-xs font-bold">{color.percentage}%</span>
                            </div>
                            <div className="w-full bg-gray-200 rounded-full h-1.5">
                              <div
                                className="h-1.5 rounded-full transition-all duration-500"
                                style={{
                                  width: `${color.percentage}%`,
                                  backgroundColor: color.hex
                                }}
                              ></div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Sample Comparison */}
                  {result.comparison && result.comparison.matchedSample && (
                    <div className="bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl shadow-lg p-6 border border-purple-200">
                      <h3 className="text-lg mb-3 flex items-center gap-2">
                        <Brain size={20} className="text-purple-600" />
                        AI 比對結果
                      </h3>
                      <div className="space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-gray-600">最相似樣本</span>
                          <span className="font-semibold text-purple-700">
                            {result.comparison.matchedSample.name}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-gray-600">相似度</span>
                          <span className="font-bold text-purple-700">
                            {result.comparison.similarity}%
                          </span>
                        </div>
                        <div className="w-full bg-purple-200 rounded-full h-2 mt-2">
                          <div
                            className="bg-purple-600 h-2 rounded-full transition-all duration-500"
                            style={{ width: `${result.comparison.similarity}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Save Sample */}
                  <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-200">
                    <h3 className="text-lg mb-4 flex items-center gap-2">
                      <Save size={20} className="text-green-600" />
                      保存為學習樣本
                    </h3>
                    <div className="space-y-3">
                      <input
                        type="text"
                        placeholder="樣本名稱（例如：A池正常水質）"
                        value={saveSampleName}
                        onChange={(e) => setSaveSampleName(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm"
                      />
                      <select
                        value={saveSampleQuality}
                        onChange={(e) => setSaveSampleQuality(e.target.value as any)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm"
                      >
                        <option value="excellent">優良水質</option>
                        <option value="good">良好水質</option>
                        <option value="fair">普通水質</option>
                        <option value="poor">不佳水質</option>
                        <option value="bad">惡劣水質</option>
                      </select>
                      <button
                        onClick={handleSaveSample}
                        className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm flex items-center justify-center gap-2"
                      >
                        <Save size={16} />
                        保存樣本
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-gray-50 rounded-xl shadow-lg p-8 border border-gray-200 text-center">
                  <AlertCircle size={48} className="text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-600">請選擇水質區域開始分析</p>
                  <p className="text-sm text-gray-400 mt-2">可使用 AI 自動偵測或手動選擇</p>
                </div>
              )}
            </div>
          </div>

          {/* Sample Library */}
          {showSamples && (
            <div className="mt-6 bg-white rounded-xl shadow-lg p-6 border border-gray-200">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg flex items-center gap-2">
                  <Database size={20} className="text-purple-600" />
                  AI 學習樣本庫
                </h3>
                <span className="text-sm text-gray-500">共 {samples.length} 個樣本</span>
              </div>
              
              {samples.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <Database size={48} className="mx-auto mb-3 opacity-50" />
                  <p>尚無學習樣本</p>
                  <p className="text-sm mt-2">分析水質後可保存為樣本供 AI 學習</p>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-4">
                  {samples.map((sample) => (
                    <div key={sample.id} className="bg-gray-50 rounded-lg p-4 border border-gray-200 hover:shadow-md transition-all">
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="font-semibold text-sm truncate">{sample.name}</h4>
                        <button
                          onClick={() => handleDeleteSample(sample.id)}
                          className="p-1 hover:bg-red-100 rounded text-red-600"
                          title="刪除樣本"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className={`text-xs px-2 py-1 rounded mb-2 inline-block ${getQualityColor(sample.quality)}`}>
                        {getQualityLabel(sample.quality)}
                      </div>
                      <div
                        className="w-full h-8 rounded border border-gray-300 mb-2"
                        style={{ backgroundColor: `rgb(${sample.dominantColor.r}, ${sample.dominantColor.g}, ${sample.dominantColor.b})` }}
                      ></div>
                      <p className="text-xs text-gray-500">
                        {new Date(sample.timestamp).toLocaleDateString('zh-TW')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-gray-50 border-t border-gray-200 p-4 flex items-center justify-between">
          <div className="text-sm text-gray-600">
            <span className="font-semibold">AI 技術：</span> 區域偵測 + 色彩分析 + 機器學習比對
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
