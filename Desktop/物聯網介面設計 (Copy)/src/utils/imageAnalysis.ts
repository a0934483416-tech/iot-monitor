// 圖像分析工具
export interface ColorInfo {
  name: string;
  hex: string;
  rgb: { r: number; g: number; b: number };
  percentage: number;
  count: number;
}

export interface ImageQuality {
  score: number;
  brightness: number;
  contrast: number;
  sharpness: number;
  saturation: number;
}

export interface AnalysisResult {
  colors: ColorInfo[];
  quality: ImageQuality;
  dominantColor: ColorInfo;
  totalPixels: number;
}

// RGB 轉 HEX
function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(x => {
    const hex = x.toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

// 計算兩個顏色之間的距離
function colorDistance(c1: { r: number; g: number; b: number }, c2: { r: number; g: number; b: number }): number {
  return Math.sqrt(
    Math.pow(c1.r - c2.r, 2) +
    Math.pow(c1.g - c2.g, 2) +
    Math.pow(c1.b - c2.b, 2)
  );
}

// 找到最接近的顏色名稱
function getColorName(r: number, g: number, b: number): string {
  const colorMap = [
    { name: '紅色', rgb: { r: 255, g: 0, b: 0 } },
    { name: '橙色', rgb: { r: 255, g: 165, b: 0 } },
    { name: '黃色', rgb: { r: 255, g: 255, b: 0 } },
    { name: '綠色', rgb: { r: 0, g: 255, b: 0 } },
    { name: '青色', rgb: { r: 0, g: 255, b: 255 } },
    { name: '藍色', rgb: { r: 0, g: 0, b: 255 } },
    { name: '紫色', rgb: { r: 128, g: 0, b: 128 } },
    { name: '粉色', rgb: { r: 255, g: 192, b: 203 } },
    { name: '白色', rgb: { r: 255, g: 255, b: 255 } },
    { name: '灰色', rgb: { r: 128, g: 128, b: 128 } },
    { name: '黑色', rgb: { r: 0, g: 0, b: 0 } },
    { name: '棕色', rgb: { r: 165, g: 42, b: 42 } },
  ];

  // 特殊判斷
  const brightness = (r + g + b) / 3;
  const saturation = Math.max(r, g, b) - Math.min(r, g, b);

  if (saturation < 30) {
    if (brightness > 220) return '白色';
    if (brightness < 50) return '黑色';
    return '灰色';
  }

  let minDistance = Infinity;
  let closestColor = '未知';

  for (const color of colorMap) {
    const distance = colorDistance({ r, g, b }, color.rgb);
    if (distance < minDistance) {
      minDistance = distance;
      closestColor = color.name;
    }
  }

  return closestColor;
}

// 量化顏色（減少顏色數量以便分組）
function quantizeColor(r: number, g: number, b: number, levels: number = 4): { r: number; g: number; b: number } {
  const step = Math.floor(256 / levels);
  return {
    r: Math.floor(r / step) * step,
    g: Math.floor(g / step) * step,
    b: Math.floor(b / step) * step,
  };
}

// 計算圖像亮度
function calculateBrightness(imageData: ImageData): number {
  const data = imageData.data;
  let totalBrightness = 0;
  
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // 使用感知亮度公式
    const brightness = (0.299 * r + 0.587 * g + 0.114 * b);
    totalBrightness += brightness;
  }
  
  const avgBrightness = totalBrightness / (data.length / 4);
  return Math.round((avgBrightness / 255) * 100);
}

// 計算圖像對比度
function calculateContrast(imageData: ImageData): number {
  const data = imageData.data;
  let min = 255;
  let max = 0;
  
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const brightness = (0.299 * r + 0.587 * g + 0.114 * b);
    
    if (brightness < min) min = brightness;
    if (brightness > max) max = brightness;
  }
  
  const contrast = (max - min) / 255;
  return Math.round(contrast * 100);
}

// 計算圖像飽和度
function calculateSaturation(imageData: ImageData): number {
  const data = imageData.data;
  let totalSaturation = 0;
  
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : ((max - min) / max);
    
    totalSaturation += saturation;
  }
  
  const avgSaturation = totalSaturation / (data.length / 4);
  return Math.round(avgSaturation * 100);
}

// 簡單的清晰度估算（基於邊緣檢測）
function calculateSharpness(imageData: ImageData): number {
  const data = imageData.data;
  const width = imageData.width;
  const height = imageData.height;
  
  let edgeCount = 0;
  const threshold = 30;
  
  // 簡化的 Sobel 算子
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      const current = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      
      const right = ((data[idx + 4] + data[idx + 5] + data[idx + 6]) / 3);
      const bottom = ((data[idx + width * 4] + data[idx + width * 4 + 1] + data[idx + width * 4 + 2]) / 3);
      
      const gx = Math.abs(current - right);
      const gy = Math.abs(current - bottom);
      const gradient = Math.sqrt(gx * gx + gy * gy);
      
      if (gradient > threshold) {
        edgeCount++;
      }
    }
  }
  
  const edgeRatio = edgeCount / ((width - 2) * (height - 2));
  return Math.min(Math.round(edgeRatio * 500), 100);
}

// 主要的圖像分析函數
export async function analyzeImage(imageUrl: string): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    img.onload = () => {
      try {
        // 創建 canvas
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        if (!ctx) {
          throw new Error('無法創建 Canvas Context');
        }
        
        // 設置 canvas 大小（縮小以提高性能）
        const maxSize = 400;
        let width = img.width;
        let height = img.height;
        
        if (width > height) {
          if (width > maxSize) {
            height = (height * maxSize) / width;
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = (width * maxSize) / height;
            height = maxSize;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        
        // 繪製圖像
        ctx.drawImage(img, 0, 0, width, height);
        
        // 獲取像素數據
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;
        
        // 顏色統計
        const colorMap = new Map<string, ColorInfo>();
        const totalPixels = data.length / 4;
        
        // 遍歷所有像素
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          
          // 跳過透明像素
          if (a < 128) continue;
          
          // 量化顏色
          const quantized = quantizeColor(r, g, b, 6);
          const key = `${quantized.r},${quantized.g},${quantized.b}`;
          
          if (colorMap.has(key)) {
            const color = colorMap.get(key)!;
            color.count++;
          } else {
            colorMap.set(key, {
              name: getColorName(quantized.r, quantized.g, quantized.b),
              hex: rgbToHex(quantized.r, quantized.g, quantized.b),
              rgb: quantized,
              percentage: 0,
              count: 1,
            });
          }
        }
        
        // 計算百分比
        const colors: ColorInfo[] = Array.from(colorMap.values())
          .map(color => ({
            ...color,
            percentage: (color.count / totalPixels) * 100,
          }))
          .sort((a, b) => b.percentage - a.percentage);
        
        // 合併相同名稱的顏色
        const mergedColors = new Map<string, ColorInfo>();
        colors.forEach(color => {
          if (mergedColors.has(color.name)) {
            const existing = mergedColors.get(color.name)!;
            existing.count += color.count;
            existing.percentage += color.percentage;
          } else {
            mergedColors.set(color.name, { ...color });
          }
        });
        
        // 取前 10 個顏色
        const topColors = Array.from(mergedColors.values())
          .sort((a, b) => b.percentage - a.percentage)
          .slice(0, 10)
          .map(color => ({
            ...color,
            percentage: Math.round(color.percentage * 10) / 10,
          }));
        
        // 計算圖像品質
        const brightness = calculateBrightness(imageData);
        const contrast = calculateContrast(imageData);
        const saturation = calculateSaturation(imageData);
        const sharpness = calculateSharpness(imageData);
        
        // 綜合評分
        const score = Math.round(
          brightness * 0.2 +
          contrast * 0.2 +
          saturation * 0.2 +
          sharpness * 0.4
        );
        
        const quality: ImageQuality = {
          score: Math.min(score, 100),
          brightness,
          contrast,
          saturation,
          sharpness,
        };
        
        resolve({
          colors: topColors,
          quality,
          dominantColor: topColors[0],
          totalPixels: Math.round(totalPixels),
        });
      } catch (error) {
        reject(error);
      }
    };
    
    img.onerror = () => {
      reject(new Error('圖像載入失敗'));
    };
    
    // 處理 base64 和 URL
    img.src = imageUrl;
  });
}

// 檢測圖像中的異常（基於顏色分析）
export function detectAnomalies(colors: ColorInfo[], quality: ImageQuality): Array<{
  type: string;
  severity: 'info' | 'warning' | 'error';
  description: string;
}> {
  const anomalies: Array<{
    type: string;
    severity: 'info' | 'warning' | 'error';
    description: string;
  }> = [];
  
  // 檢查紅色比例（可能是警示燈或告警）
  const redColor = colors.find(c => c.name === '紅色');
  if (redColor && redColor.percentage > 5) {
    anomalies.push({
      type: '警示顏色偵測',
      severity: 'warning',
      description: `偵測到 ${redColor.percentage.toFixed(1)}% 的紅色區域，可能是警示燈或異常狀態`,
    });
  }
  
  // 檢查亮度
  if (quality.brightness < 30) {
    anomalies.push({
      type: '亮度過低',
      severity: 'warning',
      description: '圖像亮度過低，可能影響監控效果，建議增加光源',
    });
  } else if (quality.brightness > 85) {
    anomalies.push({
      type: '亮度過高',
      severity: 'info',
      description: '圖像亮度較高，可能存在過曝現象，建議調整曝光',
    });
  }
  
  // 檢查清晰度
  if (quality.sharpness < 40) {
    anomalies.push({
      type: '清晰度不足',
      severity: 'warning',
      description: '圖像清晰度較低，可能影響細節識別，建議檢查鏡頭對焦',
    });
  }
  
  // 檢查對比度
  if (quality.contrast < 30) {
    anomalies.push({
      type: '對比度過低',
      severity: 'info',
      description: '圖像對比度較低，細節可能不夠明顯',
    });
  }
  
  // 檢查黑色或白色佔比過高（可能是曝光問題）
  const blackColor = colors.find(c => c.name === '黑色');
  const whiteColor = colors.find(c => c.name === '白色');
  
  if (blackColor && blackColor.percentage > 40) {
    anomalies.push({
      type: '畫面過暗',
      severity: 'warning',
      description: `黑色區域佔 ${blackColor.percentage.toFixed(1)}%，畫面可能過暗`,
    });
  }
  
  if (whiteColor && whiteColor.percentage > 40) {
    anomalies.push({
      type: '畫面過亮',
      severity: 'warning',
      description: `白色區域佔 ${whiteColor.percentage.toFixed(1)}%，畫面可能過曝`,
    });
  }
  
  // 如果沒有異常
  if (anomalies.length === 0) {
    anomalies.push({
      type: '圖像正常',
      severity: 'info',
      description: '圖像品質良好，各項指標正常',
    });
  }
  
  return anomalies;
}
