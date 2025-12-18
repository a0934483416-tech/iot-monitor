# MQTT 數據上傳整合指南

## 概述
本系統支援透過 MQTT 協議接收物聯網設備的即時數據。當 MQTTX 或其他 MQTT 客戶端發送數據到我們的 API 端點時，系統會自動：
1. 根據設備號 (SN) 找到對應的設備
2. 更新設備的即時數值
3. 將數據保存到歷史記錄中

## API 端點

### MQTT 數據接收端點
```
POST https://{your-project-id}.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest
```

### 請求標頭
```
Authorization: Bearer {your-anon-key}
Content-Type: application/json
```

### 請求格式 (JSON)
```json
{
  "deviceSN": "SN001234567",
  "value": 25.5,
  "unit": "°C",
  "timestamp": "2025-12-16 18:30:00"
}
```

### 參數說明
- `deviceSN` (必填): 設備序號，必須與系統中已建立的設備 SN 相符
- `value` (必填): 感測器數值
- `unit` (選填): 數值單位，如未提供則使用設備預設單位
- `timestamp` (選填): 數據時間戳記，格式為 "YYYY-MM-DD HH:MM:SS"，如未提供則使用當前時間

### 回應格式
成功回應：
```json
{
  "success": true,
  "device": {
    "id": "1734349200000",
    "title": "溫度感測器01",
    "value": "25.5",
    "unit": "°C",
    "timestamp": "2025-12-16 18:30:00",
    ...
  }
}
```

失敗回應：
```json
{
  "success": false,
  "error": "Device not found"
}
```

## MQTTX 設定範例

### 方法一：使用 HTTP 橋接

由於本系統使用 HTTP API 而非傳統 MQTT Broker，您需要設定 MQTT 到 HTTP 的橋接。

#### Node.js 橋接腳本範例
```javascript
const mqtt = require('mqtt');
const fetch = require('node-fetch');

// MQTT Broker 設定
const mqttClient = mqtt.connect('mqtt://your-mqtt-broker.com:1883', {
  username: 'your-username',
  password: 'your-password'
});

// API 設定
const API_URL = 'https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest';
const API_KEY = 'your-anon-key';

// 訂閱主題
mqttClient.on('connect', () => {
  console.log('Connected to MQTT broker');
  mqttClient.subscribe('sensors/+/data', (err) => {
    if (err) {
      console.error('Subscribe error:', err);
    }
  });
});

// 接收並轉發數據
mqttClient.on('message', async (topic, message) => {
  try {
    // 解析 MQTT 訊息
    const data = JSON.parse(message.toString());
    
    // 轉發到 HTTP API
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        deviceSN: data.deviceSN,
        value: data.value,
        unit: data.unit,
        timestamp: data.timestamp
      })
    });
    
    const result = await response.json();
    console.log('Data forwarded:', result);
  } catch (error) {
    console.error('Error forwarding data:', error);
  }
});
```

### 方法二：直接使用 HTTP POST

使用 MQTTX 的 HTTP 功能或任何 HTTP 客戶端直接發送數據。

#### cURL 範例
```bash
curl -X POST \
  https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest \
  -H 'Authorization: Bearer your-anon-key' \
  -H 'Content-Type: application/json' \
  -d '{
    "deviceSN": "SN001234567",
    "value": 25.5,
    "unit": "°C",
    "timestamp": "2025-12-16 18:30:00"
  }'
```

#### Python 範例
```python
import requests
import json
from datetime import datetime

API_URL = 'https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest'
API_KEY = 'your-anon-key'

def send_sensor_data(device_sn, value, unit='°C'):
    headers = {
        'Authorization': f'Bearer {API_KEY}',
        'Content-Type': 'application/json'
    }
    
    data = {
        'deviceSN': device_sn,
        'value': value,
        'unit': unit,
        'timestamp': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    }
    
    response = requests.post(API_URL, headers=headers, json=data)
    return response.json()

# 使用範例
result = send_sensor_data('SN001234567', 25.5)
print(result)
```

## MQTT 訊息格式規範

### 標準格式
```json
{
  "deviceSN": "設備序號",
  "value": 數值,
  "unit": "單位",
  "timestamp": "YYYY-MM-DD HH:MM:SS"
}
```

### 範例

溫度感測器：
```json
{
  "deviceSN": "TEMP001",
  "value": 23.5,
  "unit": "°C",
  "timestamp": "2025-12-16 10:30:00"
}
```

濕度感測器：
```json
{
  "deviceSN": "HUMI001",
  "value": 65.2,
  "unit": "%",
  "timestamp": "2025-12-16 10:30:00"
}
```

壓力感測器：
```json
{
  "deviceSN": "PRES001",
  "value": 1013.25,
  "unit": "hPa",
  "timestamp": "2025-12-16 10:30:00"
}
```

## 測試步驟

### 1. 在系統中建立設備
- 登入系統
- 點擊「新增卡片」
- 填寫設備資訊，特別注意「設備號 (SN)」欄位
- 選擇對應的 MQTT 協議
- 儲存設備

### 2. 測試數據發送
使用以下任一方式測試：

#### 使用 cURL
```bash
curl -X POST \
  https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest \
  -H 'Authorization: Bearer your-anon-key' \
  -H 'Content-Type: application/json' \
  -d '{
    "deviceSN": "你的設備SN",
    "value": 30.5,
    "unit": "°C"
  }'
```

#### 使用 Postman
1. 建立新的 POST 請求
2. URL: `https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest`
3. Headers:
   - `Authorization`: `Bearer your-anon-key`
   - `Content-Type`: `application/json`
4. Body (raw JSON):
   ```json
   {
     "deviceSN": "你的設備SN",
     "value": 30.5,
     "unit": "°C"
   }
   ```

### 3. 驗證結果
- 在系統主畫面中，檢查對應的設備卡片數值是否已更新
- 點擊設備卡片，查看詳細資訊
- 點擊「查看歷史數據」，確認數據已保存到歷史記錄

## 資料庫結構

### 設備資料 (Device)
```
Key: device:{deviceId}
Value: {
  id: string,
  title: string,
  value: string,
  unit: string,
  timestamp: string,
  deviceData: {
    deviceSN: string,
    protocol: string,
    ...
  },
  createdAt: string,
  updatedAt: string
}
```

### 歷史記錄 (History)
```
Key: history:{deviceId}:{timestamp}
Value: {
  deviceId: string,
  deviceSN: string,
  value: string,
  unit: string,
  timestamp: string
}
```

## 錯誤處理

### 常見錯誤

#### 1. Device not found (404)
**原因**: 找不到對應的設備 SN
**解決方法**: 
- 確認設備已在系統中建立
- 檢查 deviceSN 是否正確

#### 2. deviceSN is required (400)
**原因**: 缺少必填參數 deviceSN
**解決方法**: 在請求中加入 deviceSN 參數

#### 3. Unauthorized (401)
**原因**: API 金鑰錯誤或缺失
**解決方法**: 檢查 Authorization header 是否正確

## 注意事項

1. **設備 SN 必須唯一**: 每個設備的序號必須在系統中是唯一的
2. **數據格式**: value 參數會被轉換為字串儲存
3. **時間格式**: timestamp 格式必須為 "YYYY-MM-DD HH:MM:SS"
4. **歷史數據**: 所有接收到的數據都會自動保存到歷史記錄中
5. **即時更新**: 發送數據後，設備卡片會顯示最新的數值

## 系統功能

### 1. 即時數值顯示
- 每次收到 MQTT 數據，對應設備的卡片會自動更新數值
- 時間戳記會更新為最新的接收時間

### 2. 歷史數據記錄
- 所有接收到的數據都會保存到資料庫
- 可透過「查看歷史數據」功能查看完整記錄

### 3. 數據視覺化
- 支援選擇時間區間查看數據趨勢
- 自動繪製數據曲線圖
- 顯示統計資訊（最大值、最小值、平均值）

### 4. PDF 匯出
- 可將圖表和統計資訊匯出為 PDF 文件
- 適用於報告和存檔

## 技術支援

如有任何問題，請檢查：
1. 伺服器日誌 (Supabase Functions logs)
2. 瀏覽器開發者工具 Console
3. API 回應訊息

祝您使用愉快！
