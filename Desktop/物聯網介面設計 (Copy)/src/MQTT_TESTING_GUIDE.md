# MQTT 數據上傳測試指南

## 關於 MQTT Explorer 和本系統的差異

您圖片中的 **MQTT Explorer** 是一個用來連接傳統 MQTT Broker（如 Mosquitto、EMQ X 等）的工具。

但是，本系統使用的是 **HTTP REST API**，而不是傳統的 MQTT Broker，因此：

- ❌ **無法直接使用 MQTT Explorer 連接**
- ✅ **需要使用 HTTP 請求**來發送數據

## 🎯 推薦測試方法（最簡單）

### 使用內建的測試工具

我已經為您建立了一個網頁版的測試工具，可以直接在系統中測試 MQTT 數據上傳！

#### 步驟：

1. **新增設備**
   - 點擊「新增卡片」按鈕
   - 填寫設備資訊，特別注意「設備號 (SN)」欄位（例如：`SN001234567`）
   - 儲存設備

2. **開啟測試工具**
   - 點擊頂部導航列的「測試 MQTT」按鈕（黃色按鈕）
   - 會彈出測試工具視窗

3. **快速選擇設備**
   - 在「快速選擇已建立的設備」區域，點擊您要測試的設備
   - 設備 SN 和單位會自動填入

4. **輸入測試數據**
   - 輸入數值（例如：`25.5`）
   - 單位會自動帶入（可修改）
   - 時間戳記可選填（點擊「現在」按鈕自動產生）

5. **發送數據**
   - 點擊「發送 MQTT 數據」按鈕
   - 等待回應
   - 如果成功，會顯示綠色成功訊息
   - 返回主畫面，可以看到設備卡片的數值已更新

6. **驗證結果**
   - 點擊設備卡片查看詳細資訊
   - 點擊「查看歷史數據」查看剛才上傳的數據是否已記錄

---

## 📡 使用 HTTP 客戶端測試（進階）

如果您想使用其他工具測試，以下是幾種方法：

### 方法 1：使用 Postman

1. **建立新請求**
   - Method: `POST`
   - URL: `https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest`

2. **設定 Headers**
   ```
   Authorization: Bearer your-anon-key
   Content-Type: application/json
   ```

3. **設定 Body（raw JSON）**
   ```json
   {
     "deviceSN": "SN001234567",
     "value": 25.5,
     "unit": "°C",
     "timestamp": "2025-12-16 18:30:00"
   }
   ```

4. **點擊 Send**

### 方法 2：使用 cURL（終端機）

```bash
curl -X POST \
  'https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest' \
  -H 'Authorization: Bearer your-anon-key' \
  -H 'Content-Type: application/json' \
  -d '{
    "deviceSN": "SN001234567",
    "value": 30.5,
    "unit": "°C"
  }'
```

### 方法 3：使用 Python 腳本

```python
import requests
from datetime import datetime

API_URL = 'https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest'
API_KEY = 'your-anon-key'

def send_data(device_sn, value, unit='°C'):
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

# 測試
result = send_data('SN001234567', 25.5)
print(result)
```

---

## 🔌 如果您堅持使用 MQTT Broker

如果您需要使用真正的 MQTT 協議，您需要建立一個**橋接程式**，將 MQTT 訊息轉發到我們的 HTTP API：

### Node.js MQTT 橋接範例

```javascript
const mqtt = require('mqtt');
const fetch = require('node-fetch');

// 連接到您的 MQTT Broker（如 MQTT Explorer 連接的那個）
const mqttClient = mqtt.connect('mqtt://www.iotpuyoung.com:1883', {
  username: 'your-username',  // 如有需要
  password: 'your-password'   // 如有需要
});

// API 設定
const API_URL = 'https://your-project-id.supabase.co/functions/v1/make-server-4ead94cd/mqtt/ingest';
const API_KEY = 'your-anon-key';

mqttClient.on('connect', () => {
  console.log('已連接到 MQTT Broker');
  
  // 訂閱主題（根據您的設備主題調整）
  mqttClient.subscribe('sensors/+/data', (err) => {
    if (err) {
      console.error('訂閱失敗:', err);
    } else {
      console.log('已訂閱主題: sensors/+/data');
    }
  });
});

mqttClient.on('message', async (topic, message) => {
  try {
    // 解析 MQTT 訊息
    const data = JSON.parse(message.toString());
    console.log('收到 MQTT 訊息:', data);
    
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
    console.log('轉發結果:', result);
  } catch (error) {
    console.error('處理訊息失敗:', error);
  }
});
```

---

## 📋 JSON 格式範例

### 基本格式
```json
{
  "deviceSN": "設備序號",
  "value": 數值,
  "unit": "單位",
  "timestamp": "YYYY-MM-DD HH:MM:SS"
}
```

### 溫度感測器範例
```json
{
  "deviceSN": "TEMP001",
  "value": 23.5,
  "unit": "°C",
  "timestamp": "2025-12-16 10:30:00"
}
```

### 濕度感測器範例
```json
{
  "deviceSN": "HUMI001",
  "value": 65.2,
  "unit": "%"
}
```

### 壓力感測器範例
```json
{
  "deviceSN": "PRES001",
  "value": 1013.25,
  "unit": "hPa"
}
```

---

## ✅ 驗證清單

測試前請確認：

- [ ] 設備已在系統中建立
- [ ] 設備 SN 號碼正確無誤
- [ ] API URL 正確（包含您的 project-id）
- [ ] Authorization token 正確
- [ ] JSON 格式正確
- [ ] 設備 SN 與系統中的設備相符

---

## 🎉 快速測試流程（推薦）

1. 點擊「新增卡片」建立測試設備
2. 填寫設備名稱：`測試溫度計`
3. 設備 SN：`TEST001`
4. 協議選擇：`MQTT`
5. 儲存
6. 點擊「測試 MQTT」按鈕
7. 選擇剛建立的設備
8. 輸入數值：`25.5`
9. 點擊「發送 MQTT 數據」
10. 查看主畫面卡片是否更新
11. 點擊卡片 → 查看歷史數據

---

## ❓ 常見問題

### Q: 為什麼不能直接用 MQTT Explorer？
A: 因為本系統使用 HTTP API，不是傳統的 MQTT Broker。MQTT Explorer 只能連接到 Broker（如 Mosquitto）。

### Q: 我一定要用 MQTT 嗎？
A: 不一定。您可以使用任何方式發送 HTTP POST 請求即可。

### Q: 如何獲取 project-id 和 anon-key？
A: 這些資訊在系統的 `/utils/supabase/info.tsx` 檔案中，或在瀏覽器開發者工具的 Network 請求中可以看到。

### Q: 數據上傳後看不到怎麼辦？
A: 
1. 檢查設備 SN 是否正確
2. 點擊刷新按鈕重新載入
3. 檢查瀏覽器 Console 是否有錯誤訊息

---

## 📞 需要幫助？

如果遇到問題，請：
1. 檢查瀏覽器開發者工具的 Console 訊息
2. 查看 Network 標籤中的 API 請求回應
3. 確認設備 SN 與系統中的設備相符

祝您測試順利！🚀
