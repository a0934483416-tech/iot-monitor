# 🔧 時區問題修復說明

## 📋 問題描述

系統在判斷設備離線時間時使用的是 **UTC+0**（協調世界時），而不是預期的 **UTC+8**（台灣時間），導致時間戳處理不一致，可能造成離線判斷誤差。

### 根本原因

1. **後端保存數據時**：使用了錯誤的時區轉換方法
   ```typescript
   // ❌ 錯誤方法
   const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000));
   const timestamp = utc8Time.toISOString(); // 產生混亂的時間戳
   ```

2. **時間戳格式不清晰**：保存的格式 `"2026-03-08 10:00:00"` 沒有時區標記

3. **解析行為不一致**：不同環境（瀏覽器 vs Edge Function）可能有不同的解析結果

---

## ✅ 修復方案

### 核心策略：統一使用 UTC，顯示時轉換

```
存儲層（數據庫）→ UTC 格式（ISO 8601）
     ↓
計算層（離線判斷）→ UTC 毫秒數
     ↓
顯示層（前端 UI）→ 轉換為台灣時間（UTC+8）
```

---

## 🔨 修復內容

### 1. 後端修復

**文件：** `/supabase/functions/server/index.tsx`  
**位置：** 第 212-234 行（POST `/mqtt/data` 端點）

**修改前：**
```typescript
const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000));
const timestamp = utc8Time.toISOString();
const historyRecord = {
  value: parseFloat(value) || value,
  timestamp: timestamp.replace('T', ' ').substring(0, 19) // "2026-01-06 22:43:27"
};
```

**修改後：**
```typescript
const timestamp = new Date().toISOString(); // "2026-03-08T10:00:00.000Z"
const historyRecord = {
  value: parseFloat(value) || value,
  timestamp: timestamp // 保留完整 ISO 格式
};
```

**改進：**
- ✅ 直接使用 UTC 時間
- ✅ 保留完整的 ISO 8601 格式（包含 T 和 Z 標記）
- ✅ 時間戳清晰明確，不會產生歧義

---

### 2. 前端修復

#### 2.1 Dashboard 組件
**文件：** `/src/app/components/Dashboard.tsx`  
**函數：** `formatTimestamp`

**修改：** 使用 `toLocaleString` 明確轉換為台灣時間

```typescript
const formatTimestamp = (timestamp: string | null): string => {
  if (!timestamp) return '尚無數據'
  
  const date = new Date(timestamp)
  return date.toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).replace(/\//g, '/').replace(',', '')
}
```

#### 2.2 BackgroundMonitor 組件
**文件：** `/src/app/components/BackgroundMonitor.tsx`  
**修改：** 簡化時間戳解析，移除舊格式相容代碼

**修改前：**
```typescript
let lastTime: number
if (deviceData.timestamp.includes('T')) {
  lastTime = new Date(deviceData.timestamp).getTime()
} else {
  const timestampWithTimezone = deviceData.timestamp.replace(' ', 'T') + '+08:00'
  lastTime = new Date(timestampWithTimezone).getTime()
}
```

**修改後：**
```typescript
const lastTime = new Date(deviceData.timestamp).getTime()
```

#### 2.3 ProjectMonitoring 組件
**文件：** `/src/app/components/ProjectMonitoring.tsx`  
**修改：** 同樣簡化解析邏輯，並更新 `formatTimestamp` 函數

---

## 📊 修復效果

| 項目 | 修復前 | 修復後 |
|------|--------|--------|
| **時間戳格式** | `"2026-03-08 10:00:00"` | `"2026-03-08T10:00:00.000Z"` |
| **時區標記** | ❌ 無 | ✅ 有（Z 表示 UTC） |
| **解析一致性** | ❌ 依賴運行環境 | ✅ 全球統一 |
| **離線判斷** | ⚠️ 可能有誤差 | ✅ 準確 |
| **顯示時間** | ⚠️ 可能錯誤 | ✅ 正確（台灣時間） |

---

## 🧪 驗證方法

### 快速測試

在瀏覽器控制台執行：

```javascript
// 1. 檢查時間戳格式
const testTimestamp = "2026-03-08T10:00:00.000Z";
console.log('✅ 格式正確:', testTimestamp.includes('T') && testTimestamp.includes('Z'));

// 2. 驗證時間解析
const parsedTime = new Date(testTimestamp).getTime();
console.log('✅ 可解析為毫秒數:', !isNaN(parsedTime));

// 3. 驗證顯示轉換
const taiwanTime = new Date(testTimestamp).toLocaleString('zh-TW', { 
  timeZone: 'Asia/Taipei' 
});
console.log('台灣時間顯示:', taiwanTime); // 應該顯示 18:00（UTC+8）

// 4. 驗證時間差計算
const now = new Date('2026-03-08T10:01:10.000Z').getTime();
const last = new Date(testTimestamp).getTime();
const diff = (now - last) / 1000;
console.log('✅ 時間差計算:', diff, '秒'); // 應該是 70 秒
```

### 詳細測試清單

請參考：`/src/imports/timezone-verification-checklist.md`

---

## 📚 相關文檔

1. **詳細技術分析：** `/src/imports/timezone-analysis.md`
2. **問題診斷報告：** `/src/imports/timezone-diagnosis-report.md`
3. **修復總結：** `/src/imports/timezone-fix-summary.md`
4. **驗證清單：** `/src/imports/timezone-verification-checklist.md`

---

## 🎯 影響範圍

### 修改的文件
- ✅ `/supabase/functions/server/index.tsx` - 後端 API
- ✅ `/src/app/components/Dashboard.tsx` - 儀表板
- ✅ `/src/app/components/BackgroundMonitor.tsx` - 背景監控
- ✅ `/src/app/components/ProjectMonitoring.tsx` - 項目監控

### 已驗證正確的文件（無需修改）
- ✅ `/src/app/components/HistoryQuery.tsx`
- ✅ `/src/app/components/ChartBuilder.tsx`
- ✅ `/src/app/components/TemperatureInspection.tsx`

---

## ⚠️ 注意事項

### 1. 舊數據相容性

- **新數據**：使用新格式 `"2026-03-08T10:00:00.000Z"`
- **舊數據**（如有）：格式為 `"2026-03-08 10:00:00"`
  - 舊數據會隨時間自然過期
  - 或手動清理歷史數據
  - 不影響新數據的正常運作

### 2. 後端離線檢測邏輯

後端的離線檢測邏輯（`/alert/check-offline` 等端點）已經使用正確的時間戳解析方式：
```typescript
const lastUpdateTime = new Date(lastUpdate).getTime();
const currentTime = Date.now();
const timeDiffSeconds = (currentTime - lastUpdateTime) / 1000;
```
這個邏輯對 ISO 格式時間戳是正確的，無需修改。

### 3. 時區顯示

- **數據庫保存**：UTC 時間（`2026-03-08T10:00:00.000Z`）
- **用戶看到**：台灣時間（`2026/03/08 18:00:00`）
- **實際差異**：8 小時（UTC+8）

---

## 🚀 部署建議

### 部署前
1. 備份當前數據庫（如有重要數據）
2. 在開發環境測試所有功能
3. 特別測試離線檢測功能

### 部署後
1. 上傳測試數據，驗證時間戳格式
2. 檢查 Dashboard 時間顯示是否正確
3. 測試離線檢測是否準確（設置短週期設備）
4. 觀察 Slack 通報時間是否正確

### 監控重點
- 離線通報的準確性
- 告警歷史的時間戳
- 圖表的時間軸顯示

---

## ✅ 總結

**問題：** 時區處理不一致，離線判斷可能不準確

**解決：** 統一使用 UTC 存儲和計算，顯示時轉換為台灣時間

**效果：**
- ✅ 時間戳格式清晰（ISO 8601 with Z）
- ✅ 時間計算準確（基於 UTC 毫秒數）
- ✅ 離線判斷正確（不受時區影響）
- ✅ 跨環境一致（瀏覽器、Edge Function 等）
- ✅ 用戶體驗良好（顯示台灣本地時間）

---

**修復日期：** 2026-03-08  
**版本：** v1.0  
**狀態：** ✅ 修復完成，等待驗證
