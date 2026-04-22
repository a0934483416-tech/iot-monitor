# 🔍 時區修復驗證清單

## ✅ 已完成的修復

### 後端修復
- [x] **`/supabase/functions/server/index.tsx`** (第 212-234 行)
  - ✅ 修改時間戳保存為 UTC 格式：`new Date().toISOString()`
  - ✅ 保留完整 ISO 格式（包含 T 和 Z）
  - ✅ 添加詳細註解說明時區處理策略

### 前端修復
- [x] **`/src/app/components/Dashboard.tsx`** (第 325-338 行)
  - ✅ 修改 `formatTimestamp` 函數使用 `toLocaleString`
  - ✅ 明確指定 `timeZone: 'Asia/Taipei'`

- [x] **`/src/app/components/BackgroundMonitor.tsx`** (第 112-134 行)
  - ✅ 簡化時間戳解析邏輯
  - ✅ 移除舊格式相容性代碼
  - ✅ 統一使用 UTC 格式

- [x] **`/src/app/components/ProjectMonitoring.tsx`** (第 101-152 行)
  - ✅ 簡化 `isDeviceOnline` 函數的時間戳解析
  - ✅ 修改 `formatTimestamp` 使用 `toLocaleString`
  - ✅ 移除雙格式處理邏輯

### 已驗證正確的組件
- [x] **`/src/app/components/HistoryQuery.tsx`**
  - ✅ 使用 `new Date(timestamp).getTime()` - 正確
  - ✅ 使用 `toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })` - 正確

- [x] **`/src/app/components/ChartBuilder.tsx`**
  - ✅ 使用 `new Date(timestamp).getTime()` - 正確
  - ✅ 時間戳排序邏輯正確

- [x] **`/src/app/components/TemperatureInspection.tsx`**
  - ✅ 使用 `toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })` - 正確

---

## 🧪 功能測試清單

### 測試 1：數據上傳與顯示
**目標：** 驗證新上傳的數據時間戳格式正確

**步驟：**
1. 使用 TestDataUpload 組件上傳一筆測試數據
2. 檢查 Dashboard 顯示的時間是否為台灣時間
3. 打開瀏覽器開發者工具 → Network → 查看 API 響應
4. 確認返回的 timestamp 格式為：`"2026-03-08T10:00:00.000Z"`

**預期結果：**
- ✅ 數據庫保存格式：`2026-03-08T10:00:00.000Z` (UTC)
- ✅ 前端顯示時間：`2026/03/08 18:00:00` (UTC+8)

---

### 測試 2：離線檢測準確性
**目標：** 驗證離線判斷計算正確

**步驟：**
1. 創建一個測試設備，上傳週期設為 60 秒
2. 上傳一筆數據後停止上傳
3. 等待 70 秒（60 秒週期 + 10 秒緩衝）
4. 觀察 ProjectMonitoring 頁面的設備狀態
5. 檢查是否收到 Slack 離線通報（如已設定）

**預期結果：**
- ✅ 在 70 秒後設備顯示為離線（紅色）
- ✅ 時間計算準確，誤差 < 1 秒
- ✅ 如有設定通報，應收到離線警告

---

### 測試 3：歷史數據查詢
**目標：** 驗證歷史數據時間戳顯示正確

**步驟：**
1. 進入 HistoryQuery 頁面
2. 選擇設備和日期範圍
3. 查詢歷史數據
4. 檢查數據表格中的時間列
5. 導出 CSV 檔案，檢查時間格式

**預期結果：**
- ✅ 表格顯示台灣時間（UTC+8）
- ✅ CSV 檔案中時間格式正確
- ✅ 時間排序正確

---

### 測試 4：圖表顯示
**目標：** 驗證圖表的時間軸正確

**步驟：**
1. 進入 ChartBuilder 頁面
2. 選擇設備和日期範圍
3. 生成圖表
4. 檢查 X 軸時間標籤
5. 將滑鼠懸停在數據點上，查看 tooltip 時間

**預期結果：**
- ✅ X 軸顯示台灣時間
- ✅ Tooltip 時間正確
- ✅ 數據點時間順序正確

---

### 測試 5：跨時區一致性
**目標：** 驗證不同環境下時間計算一致

**測試方法：**
```javascript
// 在瀏覽器控制台執行
const testTimestamp = "2026-03-08T10:00:00.000Z";

// 解析測試
console.log('Timestamp:', testTimestamp);
console.log('Parsed time (ms):', new Date(testTimestamp).getTime());
console.log('UTC display:', new Date(testTimestamp).toISOString());
console.log('Taiwan display:', new Date(testTimestamp).toLocaleString('zh-TW', { 
  timeZone: 'Asia/Taipei' 
}));

// 時間差測試（假設現在是 10:01:10）
const now = new Date('2026-03-08T10:01:10.000Z').getTime();
const last = new Date(testTimestamp).getTime();
const diff = (now - last) / 1000;
console.log('Time difference:', diff, 'seconds'); // 應該是 70 秒
```

**預期輸出：**
```
Timestamp: 2026-03-08T10:00:00.000Z
Parsed time (ms): 1709888400000
UTC display: 2026-03-08T10:00:00.000Z
Taiwan display: 2026/3/8 18:00:00
Time difference: 70 seconds
```

---

### 測試 6：背景監控
**目標：** 驗證 BackgroundMonitor 組件的離線檢測

**步驟：**
1. 保持系統運行
2. 上傳一筆數據
3. 停止上傳並等待
4. 打開瀏覽器控制台，查看監控日誌
5. 觀察狀態變化通報

**預期結果：**
- ✅ 控制台顯示 `[背景監控] 設備 XXX 狀態變化: 在線 → 離線`
- ✅ 時間計算日誌顯示正確的秒數
- ✅ 狀態變化觸發通報 API 調用

---

## 🐛 常見問題排查

### 問題 1：時間顯示錯誤（差 8 小時）
**可能原因：**
- 前端仍使用舊格式時間戳
- 數據庫中有舊格式數據

**排查方法：**
1. 檢查 API 響應中 timestamp 格式
2. 確認是否為 ISO 格式（包含 T 和 Z）
3. 如果是舊數據，等待新數據覆蓋或手動清理

### 問題 2：離線判斷不準確
**可能原因：**
- 時間戳解析錯誤
- 上傳週期設定不正確

**排查方法：**
1. 在控制台執行時間差計算測試
2. 檢查設備的 uploadCycle 設定
3. 查看後端日誌中的時間差計算

### 問題 3：舊數據顯示異常
**可能原因：**
- 舊數據使用舊格式 `"2026-03-08 10:00:00"`（無 Z）

**解決方案：**
- 舊數據會隨著時間自然過期
- 或者運行一次數據清理（刪除舊歷史記錄）
- 新數據使用新格式，不受影響

---

## 📊 驗證報告模板

### 測試執行記錄

| 測試項目 | 狀態 | 備註 | 測試時間 |
|---------|------|------|---------|
| 數據上傳與顯示 | ⬜ 未測試 / ✅ 通過 / ❌ 失敗 | | |
| 離線檢測準確性 | ⬜ 未測試 / ✅ 通過 / ❌ 失敗 | | |
| 歷史數據查詢 | ⬜ 未測試 / ✅ 通過 / ❌ 失敗 | | |
| 圖表顯示 | ⬜ 未測試 / ✅ 通過 / ❌ 失敗 | | |
| 跨時區一致性 | ⬜ 未測試 / ✅ 通過 / ❌ 失敗 | | |
| 背景監控 | ⬜ 未測試 / ✅ 通過 / ❌ 失敗 | | |

---

## ✅ 驗證通過標準

所有測試項目需滿足以下條件才算通過：

1. ✅ 新上傳的數據時間戳格式為 ISO 8601 UTC
2. ✅ 前端顯示時間為台灣時間（UTC+8）
3. ✅ 離線判斷準確，誤差 < 5 秒
4. ✅ 歷史數據查詢時間正確
5. ✅ 圖表時間軸顯示正確
6. ✅ 不同環境（瀏覽器、Edge Function）計算結果一致
7. ✅ 背景監控狀態變化檢測準確

---

**驗證狀態：** ⬜ 待測試  
**最後更新：** 2026-03-08  
**負責人：** 開發團隊
