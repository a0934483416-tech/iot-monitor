// 水質分析工具

export interface WaterRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'manual' | 'auto';
}

export interface WaterColorSample {
  id: string;
  name: string;
  quality: 'excellent' | 'good' | 'fair' | 'poor' | 'bad';
  colors: ColorInfo[];
  dominantColor: { r: number; g: number; b: number };
  timestamp: string;
  imageUrl?: string;
}

export interface ColorInfo {
  name: string;
  hex: string;
  rgb: { r: number; g: number; b: number };
  percentage: number;
}

export interface WaterQualityResult {
  region: WaterRegion;
  colors: ColorInfo[];
  dominantColor: ColorInfo;
  quality: {
    score: number;
    level: 'excellent' | 'good' | 'fair' | 'poor' | 'bad';
    description: string;
  };
  comparison?: {
    matchedSample?: WaterColorSample;
    similarity: number;
  };
  features: {
    clarity: number;
    turbidity: number;
    colorDeviation: number;
  };
}

// RGB 轉 HEX
function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(x => {
    const hex = Math.round(x).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

// 計算兩個顏色之間的距離
export function colorDistance(c1: { r: number; g: number; b: number }, c2: { r: number; g: number; b: number }): number {
  return Math.sqrt(
    Math.pow(c1.r - c2.r, 2) +
    Math.pow(c1.g - c2.g, 2) +
    Math.pow(c1.b - c2.b, 2)
  );
}

// 自動偵測水質區域（簡化版 - 基於藍色/綠色/灰色檢測）
export function detectWaterRegion(imageData: ImageData): WaterRegion | null {
  const data = imageData.data;
  const width = imageData.width;
  const height = imageData.height;
  
  let minX = width, minY = height, maxX = 0, maxY = 0;
  let waterPixelCount = 0;
  
  // 遍歷所有像素，找出可能是水的區域
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      
      // 水的特徵：藍色或綠色分量較高
      const isWaterLike = (
        (b > r && b > g * 0.8) || // 偏藍
        (g > r && g > b * 0.8) || // 偏綠
        (Math.abs(r - g) < 30 && Math.abs(g - b) < 30 && r < 200) // 灰色水
      );
      
      if (isWaterLike) {
        waterPixelCount++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  
  // 如果找到足夠的水像素
  if (waterPixelCount > (width * height * 0.1)) {
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      type: 'auto'
    };
  }
  
  return null;
}

// 分析指定區域的顏色
export async function analyzeWaterRegion(
  imageUrl: string, 
  region: WaterRegion
): Promise<WaterQualityResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        if (!ctx) {
          throw new Error('無法創建 Canvas Context');
        }
        
        // 設置 canvas 為原圖大小
        canvas.width = img.width;
        canvas.height = img.height;
        
        // 繪製完整圖像
        ctx.drawImage(img, 0, 0);
        
        // 只獲取選定區域的像素數據
        const regionData = ctx.getImageData(
          region.x, 
          region.y, 
          region.width, 
          region.height
        );
        
        // 分析區域顏色
        const colorAnalysis = analyzeRegionColors(regionData);
        
        // 計算水質特徵
        const features = calculateWaterFeatures(regionData);
        
        // 評估水質等級
        const quality = evaluateWaterQuality(colorAnalysis.dominantColor, features);
        
        resolve({
          region,
          colors: colorAnalysis.colors,
          dominantColor: colorAnalysis.dominantColor,
          quality,
          features
        });
      } catch (error) {
        reject(error);
      }
    };
    
    img.onerror = () => {
      reject(new Error('圖像載入失敗'));
    };
    
    img.src = imageUrl;
  });
}

// 分析區域的顏色分布
function analyzeRegionColors(imageData: ImageData): {
  colors: ColorInfo[];
  dominantColor: ColorInfo;
} {
  const data = imageData.data;
  const colorMap = new Map<string, ColorInfo>();
  const totalPixels = data.length / 4;
  
  // 統計顏色
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    
    if (a < 128) continue;
    
    // 使用較高精度的量化
    const qr = Math.floor(r / 10) * 10;
    const qg = Math.floor(g / 10) * 10;
    const qb = Math.floor(b / 10) * 10;
    const key = `${qr},${qg},${qb}`;
    
    if (colorMap.has(key)) {
      const color = colorMap.get(key)!;
      color.percentage++;
    } else {
      colorMap.set(key, {
        name: getWaterColorName(qr, qg, qb),
        hex: rgbToHex(qr, qg, qb),
        rgb: { r: qr, g: qg, b: qb },
        percentage: 1
      });
    }
  }
  
  // 計算百分比並排序
  const colors = Array.from(colorMap.values())
    .map(color => ({
      ...color,
      percentage: (color.percentage / totalPixels) * 100
    }))
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 10)
    .map(color => ({
      ...color,
      percentage: Math.round(color.percentage * 10) / 10
    }));
  
  return {
    colors,
    dominantColor: colors[0]
  };
}

// 水質顏色命名
function getWaterColorName(r: number, g: number, b: number): string {
  // 計算色相
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  
  let hue = 0;
  if (delta !== 0) {
    if (max === r) {
      hue = ((g - b) / delta) % 6;
    } else if (max === g) {
      hue = (b - r) / delta + 2;
    } else {
      hue = (r - g) / delta + 4;
    }
    hue = Math.round(hue * 60);
    if (hue < 0) hue += 360;
  }
  
  const brightness = (r + g + b) / 3;
  const saturation = max === 0 ? 0 : (delta / max) * 100;
  
  // 水質常見顏色分類
  if (saturation < 15) {
    if (brightness > 200) return '清澈無色';
    if (brightness > 150) return '淺灰色';
    if (brightness > 100) return '灰色';
    if (brightness > 50) return '深灰色';
    return '黑色';
  }
  
  // 有色水質
  if (hue >= 170 && hue <= 200) return '藍綠色';
  if (hue >= 150 && hue < 170) return '青色';
  if (hue >= 80 && hue < 150) return '綠色';
  if (hue >= 60 && hue < 80) return '黃綠色';
  if (hue >= 40 && hue < 60) return '黃色';
  if (hue >= 20 && hue < 40) return '橙黃色';
  if (hue >= 200 && hue < 250) return '藍色';
  if (hue >= 0 && hue < 20 || hue >= 340) return '紅色';
  if (hue >= 20 && hue < 40) return '棕色';
  
  return '未知色';
}

// 計算水質特徵
function calculateWaterFeatures(imageData: ImageData): {
  clarity: number;
  turbidity: number;
  colorDeviation: number;
} {
  const data = imageData.data;
  let totalVariance = 0;
  let totalBrightness = 0;
  
  // 計算亮度和方差
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const brightness = (r + g + b) / 3;
    totalBrightness += brightness;
  }
  
  const avgBrightness = totalBrightness / (data.length / 4);
  
  // 計算方差（反映濁度）
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const brightness = (r + g + b) / 3;
    totalVariance += Math.pow(brightness - avgBrightness, 2);
  }
  
  const variance = totalVariance / (data.length / 4);
  const stdDev = Math.sqrt(variance);
  
  // 清澈度：亮度越高越清澈
  const clarity = Math.min((avgBrightness / 255) * 100, 100);
  
  // 濁度：標準差越大越渾濁
  const turbidity = Math.min((stdDev / 50) * 100, 100);
  
  // 顏色偏差：與純水（淺藍色）的偏差
  const pureWaterColor = { r: 200, g: 220, b: 255 };
  let totalColorDeviation = 0;
  
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const deviation = colorDistance({ r, g, b }, pureWaterColor);
    totalColorDeviation += deviation;
  }
  
  const avgColorDeviation = totalColorDeviation / (data.length / 4);
  const colorDeviation = Math.min((avgColorDeviation / 200) * 100, 100);
  
  return {
    clarity: Math.round(clarity),
    turbidity: Math.round(turbidity),
    colorDeviation: Math.round(colorDeviation)
  };
}

// 評估水質等級
function evaluateWaterQuality(
  dominantColor: ColorInfo,
  features: { clarity: number; turbidity: number; colorDeviation: number }
): {
  score: number;
  level: 'excellent' | 'good' | 'fair' | 'poor' | 'bad';
  description: string;
} {
  // 綜合評分
  const clarityScore = features.clarity * 0.4;
  const turbidityScore = (100 - features.turbidity) * 0.3;
  const colorScore = (100 - features.colorDeviation) * 0.3;
  
  const score = Math.round(clarityScore + turbidityScore + colorScore);
  
  let level: 'excellent' | 'good' | 'fair' | 'poor' | 'bad';
  let description: string;
  
  if (score >= 85) {
    level = 'excellent';
    description = '水質優良，清澈透明，符合飲用水標準';
  } else if (score >= 70) {
    level = 'good';
    description = '水質良好，輕微色澤，適合一般用途';
  } else if (score >= 55) {
    level = 'fair';
    description = '水質普通，有明顯色澤或濁度，需注意';
  } else if (score >= 40) {
    level = 'poor';
    description = '水質不佳，顏色異常或濁度高，建議處理';
  } else {
    level = 'bad';
    description = '水質惡劣，嚴重汙染，不可使用';
  }
  
  return { score, level, description };
}

// 比對水質樣本
export function compareWithSamples(
  currentResult: WaterQualityResult,
  samples: WaterColorSample[]
): {
  matchedSample?: WaterColorSample;
  similarity: number;
} {
  if (samples.length === 0) {
    return { similarity: 0 };
  }
  
  let bestMatch: WaterColorSample | undefined;
  let highestSimilarity = 0;
  
  for (const sample of samples) {
    // 計算顏色相似度
    const colorDist = colorDistance(
      currentResult.dominantColor.rgb,
      sample.dominantColor
    );
    
    // 相似度：距離越小越相似
    const similarity = Math.max(0, 100 - (colorDist / 4));
    
    if (similarity > highestSimilarity) {
      highestSimilarity = similarity;
      bestMatch = sample;
    }
  }
  
  return {
    matchedSample: bestMatch,
    similarity: Math.round(highestSimilarity)
  };
}

// 保存水質樣本到 LocalStorage
export function saveWaterSample(sample: WaterColorSample): void {
  const samples = getWaterSamples();
  samples.push(sample);
  localStorage.setItem('waterQualitySamples', JSON.stringify(samples));
}

// 獲取所有水質樣本
export function getWaterSamples(): WaterColorSample[] {
  const stored = localStorage.getItem('waterQualitySamples');
  if (!stored) return [];
  
  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

// 刪除水質樣本
export function deleteWaterSample(id: string): void {
  const samples = getWaterSamples();
  const filtered = samples.filter(s => s.id !== id);
  localStorage.setItem('waterQualitySamples', JSON.stringify(filtered));
}

// 更新水質樣本
export function updateWaterSample(id: string, updates: Partial<WaterColorSample>): void {
  const samples = getWaterSamples();
  const index = samples.findIndex(s => s.id === id);
  
  if (index !== -1) {
    samples[index] = { ...samples[index], ...updates };
    localStorage.setItem('waterQualitySamples', JSON.stringify(samples));
  }
}

// 清空所有樣本
export function clearAllSamples(): void {
  localStorage.removeItem('waterQualitySamples');
}
