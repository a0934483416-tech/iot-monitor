# ✅ API 端點修復說明

## 問題描述

前端組件 `BackgroundMonitor` 和 `ProjectMonitoring` 在調用以下兩個 API 端點時收到 404 錯誤：

1. `GET /device/cards` - 獲取設備卡片配置
2. `GET /mqtt/data` - 獲取最新 MQTT 數據

## 修復內容

在 `/supabase/functions/server/index.tsx` 中添加了這兩個端點。

### 1. GET /device/cards

**路徑：** `/make-server-58cb0914/device/cards`

**功能：**
- 獲取指定用戶的所有設備卡片配置
- 用於前端監控組件顯示設備列表

**請求參數：**
- `username` (query parameter) - 用戶名

**響應格式：**
```json
{
  "data": [
    {
      "sn": "SN001",
      "name": "溫度感測器01",
      "uploadCycle": 60,
      "unit": "°C",
      "username": "admin",
      "isOnline": true,
      "lastValue": "25.3",
      "lastStatusCheck": "2026-03-08T10:00:00.000Z",
      "offlineDetectedAt": null,
      "offlineNotificationSent": false
    }
  ]
}
```

**特點：**
- 只返回啟用的設備（`isActive !== false`）
- 按 `sortOrder` 排序
- 包含設備在線狀態信息

---

### 2. GET /mqtt/data

**路徑：** `/make-server-58cb0914/mqtt/data`

**功能：**
- 獲取所有設備的最新 MQTT 數據
- 用於前端監控組件顯示實時數據和判斷在線狀態

**響應格式：**
```json
{
  "data": [
    {
      "sn": "SN001",
      "value": 25.3,
      "timestamp": "2026-03-08T10:00:00.000Z"
    },
    {
      "sn": "SN002",
      "value": 68.5,
      "timestamp": "2026-03-08T10:00:15.000Z"
    }
  ]
}
```

**數據來源邏輯：**
1. **優先**：從今天的歷史記錄中獲取最新數據（`history:SN:DATE:username`）
2. **備用**：如果今天沒有數據，使用設備對象中的 `lastValue` 和 `lastStatusCheck`

**時區處理：**
- 使用 UTC+8 計算今天的日期（用於查找歷史記錄 key）
- 返回的時間戳為 UTC 格式（ISO 8601）

---

## 使用場景

### BackgroundMonitor 組件
```typescript
// 每 10 秒執行一次
const response1 = await fetch(`${API_BASE}/device/cards?username=${username}`)
const response2 = await fetch(`${API_BASE}/mqtt/data`)

// 用於：
// 1. 檢查設備在線狀態
// 2. 偵測狀態變化（在線 ↔ 離線）
// 3. 觸發通報
```

### ProjectMonitoring 組件
```typescript
// 初始化和定期更新
const response1 = await fetch(`${API_BASE}/device/cards?username=${username}`)
const response2 = await fetch(`${API_BASE}/mqtt/data`)

// 用於：
// 1. 顯示設備列表
// 2. 顯示實時數據
// 3. 顯示在線/離線狀態
```

---

## 測試驗證

### 測試 1：設備卡片 API
```bash
# 替換 {projectId} 和 {token}
curl -X GET "https://{projectId}.supabase.co/functions/v1/make-server-58cb0914/device/cards?username=admin" \
  -H "Authorization: Bearer {token}"
```

**預期結果：** 返回設備列表

### 測試 2：MQTT 數據 API
```bash
curl -X GET "https://{projectId}.supabase.co/functions/v1/make-server-58cb0914/mqtt/data" \
  -H "Authorization: Bearer {token}"
```

**預期結果：** 返回最新數據列表

---

## 錯誤處理

兩個端點都包含完整的錯誤處理：

1. **認證檢查**：通過 `authMiddleware` 驗證用戶身份
2. **參數驗證**：檢查必要參數
3. **數據獲取錯誤**：捕獲並記錄 KV 存儲訪問錯誤
4. **詳細日誌**：記錄請求和響應信息

---

## 修復狀態

✅ **已完成**
- [x] 添加 `/device/cards` 端點
- [x] 添加 `/mqtt/data` 端點
- [x] 包含認證中間件
- [x] 完整錯誤處理
- [x] 詳細日誌記錄

🔍 **待驗證**
- [ ] 前端 BackgroundMonitor 正常運作
- [ ] 前端 ProjectMonitoring 正常顯示
- [ ] 離線檢測功能正常

---

**修復日期：** 2026-03-08  
**相關組件：** BackgroundMonitor, ProjectMonitoring  
**API 版本：** v1.0
