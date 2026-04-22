# ☁️ 雲端 MQTT Broker 部署完整教學

支持 1883 端口的雲端 MQTT 解決方案（不需要本地電腦）

---

## 🎯 推薦方案對比

| 方案 | 難度 | 費用 | 設定時間 | 穩定性 | 推薦度 |
|------|------|------|---------|--------|--------|
| **HiveMQ Cloud** | ⭐ 極簡單 | 免費 | 5分鐘 | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| **VPS + Mosquitto** | ⭐⭐ 中等 | $3.5-6/月 | 30分鐘 | ⭐⭐⭐⭐ | ⭐⭐⭐⭐ |

---

# 方案一：HiveMQ Cloud（強烈推薦）✨

**為什麼選擇 HiveMQ Cloud？**
- ✅ **100% 雲端託管**，不依賴本地電腦
- ✅ **免費方案**支持 100 個設備連接
- ✅ **原生支持 1883 端口**（無需額外配置）
- ✅ 全球 CDN，低延遲
- ✅ 自動備份和高可用性
- ✅ Web 管理界面，輕鬆監控

---

## 📝 HiveMQ Cloud 完整設定教學

### 步驟 1：註冊帳號（2分鐘）

1. 打開瀏覽器，前往：
   ```
   https://console.hivemq.cloud/
   ```

2. 點擊 **"Sign up for free"**

3. 選擇註冊方式：
   - Email + 密碼
   - 或使用 Google/GitHub 快速註冊

4. 驗證郵箱（檢查收件箱）

5. 登入控制台

---

### 步驟 2：創建 MQTT 集群（3分鐘）

1. 登入後，點擊 **"Create new cluster"**

2. 選擇方案：
   ```
   ⚪ Professional   (付費)
   🔘 Serverless     (選這個 - 免費) ✅
   ```

3. 填寫集群資訊：
   ```yaml
   Cluster name: puyoung-mqtt-broker
   Cloud provider: AWS
   Region: ap-southeast-1 (Singapore - 新加坡)
   ```
   
   💡 **為什麼選新加坡**？離台灣最近，延遲最低

4. 點擊 **"Create"**

5. 等待 1-2 分鐘，狀態變為 **"Running"** 🟢

---

### 步驟 3：獲取連接資訊（1分鐘）

創建完成後，您會看到：

```
┌─────────────────────────────────────────────┐
│  Cluster Details                             │
├─────────────────────────────────────────────┤
│  Host: xxxxxxxxxx.s2.eu.hivemq.cloud        │
│  Port (MQTT):           1883 ✅             │
│  Port (MQTT over TLS):  8883                │
│  Port (WebSocket):      8000                │
│  Port (WebSocket TLS):  8884                │
└─────────────────────────────────────────────┘
```

**📋 請記錄下來**：
```
Broker 地址: __________.s2.eu.hivemq.cloud
MQTT Port: 1883
```

---

### 步驟 4：創建設備認證（2分鐘）

1. 在集群頁面，點擊 **"Access Management"** 標籤

2. 點擊 **"+ Add Credentials"**

3. 填寫認證資訊：
   ```
   Username: puyoung_device_01
   Password: [設定強密碼，至少12字元]
   
   範例密碼: PuYoung@2026!Secure
   ```

4. 點擊 **"Add"**

5. ✅ 成功！您會看到用戶列表中出現新用戶

💡 **提示**：每個設備可以使用相同的帳號，或為每個設備創建獨立帳號

---

### 步驟 5：配置數據轉發到 Supabase（重要）

HiveMQ Cloud 免費版**不直接支持 Webhook**，我們需要一個中間轉發器。

有兩個選擇：

#### 選項 A：使用 Supabase Edge Function 訂閱（推薦）⭐

我們可以創建一個 Supabase Edge Function 來訂閱 HiveMQ 並接收數據。

**在 `/supabase/functions/server/` 創建新文件 `mqtt-subscriber.tsx`**：

```typescript
// 這個文件會持續訂閱 HiveMQ 的 MQTT 數據
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { connect } from "npm:mqtt@5.3.5";
import * as kv from "./kv_store.tsx";

const HIVEMQ_BROKER = Deno.env.get('HIVEMQ_BROKER') || '';
const HIVEMQ_PORT = 1883;
const HIVEMQ_USERNAME = Deno.env.get('HIVEMQ_USERNAME') || '';
const HIVEMQ_PASSWORD = Deno.env.get('HIVEMQ_PASSWORD') || '';

console.log('[MQTT Subscriber] 正在啟動...');

// 連接到 HiveMQ
const mqttClient = connect(`mqtt://${HIVEMQ_BROKER}:${HIVEMQ_PORT}`, {
  username: HIVEMQ_USERNAME,
  password: HIVEMQ_PASSWORD,
  clientId: `supabase_subscriber_${Date.now()}`,
  clean: true,
  reconnectPeriod: 5000,
});

mqttClient.on('connect', () => {
  console.log('[MQTT Subscriber] ✅ 已連接到 HiveMQ');
  
  // 訂閱所有設備數據
  mqttClient.subscribe('devices/+/data', (err) => {
    if (err) {
      console.error('[MQTT Subscriber] ❌ 訂閱失敗:', err);
    } else {
      console.log('[MQTT Subscriber] ✅ 已訂閱 Topic: devices/+/data');
    }
  });
});

mqttClient.on('message', async (topic: string, message: Buffer) => {
  try {
    const payload = JSON.parse(message.toString());
    console.log(`[MQTT Subscriber] 📥 收到訊息 [${topic}]:`, payload);
    
    // 提取設備 SN
    const match = topic.match(/devices\/(.+)\/data/);
    if (!match) {
      console.log('[MQTT Subscriber] ⚠️  Topic 格式不正確');
      return;
    }
    
    const deviceSN = match[1];
    
    // 保存到 KV Store
    const timestamp = new Date().toISOString();
    
    // 儲存最新值
    await kv.set(`device:${deviceSN}:latest`, {
      ...payload,
      timestamp,
      device_sn: deviceSN,
    });
    
    // 儲存歷史記錄
    const historyKey = `device:${deviceSN}:history:${timestamp}`;
    await kv.set(historyKey, {
      ...payload,
      timestamp,
      device_sn: deviceSN,
    });
    
    console.log(`[MQTT Subscriber] ✅ 已保存設備 ${deviceSN} 的數據`);
    
  } catch (error) {
    console.error('[MQTT Subscriber] ❌ 處理訊息失敗:', error);
  }
});

mqttClient.on('error', (error) => {
  console.error('[MQTT Subscriber] ❌ MQTT 錯誤:', error);
});

mqttClient.on('offline', () => {
  console.log('[MQTT Subscriber] ⚠️  離線，嘗試重連...');
});

mqttClient.on('reconnect', () => {
  console.log('[MQTT Subscriber] 🔄 正在重連...');
});

// 保持 Edge Function 運行
serve(async (req) => {
  return new Response(
    JSON.stringify({
      status: 'running',
      mqtt_status: mqttClient.connected ? 'connected' : 'disconnected',
      broker: HIVEMQ_BROKER,
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
});
```

**⚠️ 重要說明**：Supabase Edge Functions 預設是短暫執行的，不適合長期訂閱。更好的方案是使用選項 B。

---

#### 選項 B：使用免費的 Render.com 部署轉發器（推薦）⭐⭐⭐

**這是最穩定的方案！**

**優點**：
- ✅ 完全免費
- ✅ 24/7 運行
- ✅ 自動重啟
- ✅ 雲端託管，不依賴本地

**步驟詳解**：

##### B1. 創建轉發器代碼

創建新文件夾 `mqtt-forwarder/`，包含以下文件：

**`package.json`**：
```json
{
  "name": "puyoung-mqtt-forwarder",
  "version": "1.0.0",
  "description": "HiveMQ to Supabase forwarder",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "mqtt": "^5.3.5",
    "axios": "^1.6.5",
    "express": "^4.18.2"
  }
}
```

**`index.js`**：
```javascript
const mqtt = require('mqtt');
const axios = require('axios');
const express = require('express');

// 從環境變數讀取配置
const HIVEMQ_BROKER = process.env.HIVEMQ_BROKER;
const HIVEMQ_PORT = process.env.HIVEMQ_PORT || 1883;
const HIVEMQ_USERNAME = process.env.HIVEMQ_USERNAME;
const HIVEMQ_PASSWORD = process.env.HIVEMQ_PASSWORD;
const SUPABASE_WEBHOOK = process.env.SUPABASE_WEBHOOK;
const PORT = process.env.PORT || 3000;

console.log('🚀 PUYOUNG MQTT Forwarder 啟動中...');
console.log(`📡 Broker: ${HIVEMQ_BROKER}:${HIVEMQ_PORT}`);

// 創建 Express 應用（Render 需要 HTTP 服務）
const app = express();

app.get('/', (req, res) => {
  res.json({
    status: 'running',
    mqtt_status: client.connected ? 'connected' : 'disconnected',
    broker: HIVEMQ_BROKER,
    uptime: process.uptime(),
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// 連接到 HiveMQ
const client = mqtt.connect(`mqtt://${HIVEMQ_BROKER}:${HIVEMQ_PORT}`, {
  username: HIVEMQ_USERNAME,
  password: HIVEMQ_PASSWORD,
  clientId: `puyoung_forwarder_${Date.now()}`,
  clean: true,
  reconnectPeriod: 5000,
});

client.on('connect', () => {
  console.log('✅ 已連接到 HiveMQ');
  
  client.subscribe('devices/+/data', { qos: 1 }, (err) => {
    if (err) {
      console.error('❌ 訂閱失敗:', err);
    } else {
      console.log('✅ 已訂閱 Topic: devices/+/data');
    }
  });
});

client.on('message', async (topic, message) => {
  const timestamp = new Date().toISOString();
  console.log(`📥 [${timestamp}] 收到訊息 [${topic}]`);
  
  try {
    const payload = JSON.parse(message.toString());
    console.log('   數據:', payload);
    
    // 提取設備 SN
    const match = topic.match(/devices\/(.+)\/data/);
    if (!match) {
      console.log('⚠️  Topic 格式不正確');
      return;
    }
    
    const deviceSN = match[1];
    
    // 轉發到 Supabase
    const webhookData = {
      clientid: `device_${deviceSN}`,
      username: HIVEMQ_USERNAME,
      topic: topic,
      payload: payload,
      qos: 1,
      timestamp: Date.now(),
    };
    
    const response = await axios.post(SUPABASE_WEBHOOK, webhookData, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 10000,
    });
    
    console.log(`✅ 已轉發到 Supabase (Status: ${response.status})`);
    
  } catch (error) {
    console.error('❌ 處理失敗:', error.message);
  }
});

client.on('error', (error) => {
  console.error('❌ MQTT 錯誤:', error);
});

client.on('offline', () => {
  console.log('⚠️  離線，嘗試重連...');
});

client.on('reconnect', () => {
  console.log('🔄 正在重連...');
});

// 啟動 HTTP 服務
app.listen(PORT, () => {
  console.log(`🌐 HTTP 服務運行於 Port ${PORT}`);
});

// 優雅退出
process.on('SIGTERM', () => {
  console.log('⏹️  收到 SIGTERM，正在關閉...');
  client.end();
  process.exit(0);
});
```

##### B2. 部署到 Render.com（免費）

1. **創建 GitHub 倉庫**（如果沒有）
   - 前往 https://github.com/new
   - 倉庫名稱：`puyoung-mqtt-forwarder`
   - 選擇 Public 或 Private
   - 創建倉庫

2. **上傳代碼到 GitHub**
   ```bash
   cd mqtt-forwarder/
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/你的用戶名/puyoung-mqtt-forwarder.git
   git push -u origin main
   ```

3. **註冊 Render.com**
   - 前往 https://render.com/
   - 點擊 "Get Started for Free"
   - 使用 GitHub 帳號登入

4. **創建 Web Service**
   - 點擊 "New +" → "Web Service"
   - 選擇 "Connect GitHub"
   - 授權 Render 訪問您的倉庫
   - 選擇 `puyoung-mqtt-forwarder` 倉庫

5. **配置 Web Service**
   ```
   Name: puyoung-mqtt-forwarder
   Region: Singapore (最近)
   Branch: main
   Runtime: Node
   Build Command: npm install
   Start Command: npm start
   Instance Type: Free ✅
   ```

6. **設定環境變數**
   
   在 "Environment" 區塊，添加以下變數：
   
   ```
   HIVEMQ_BROKER = xxxxxxxx.s2.eu.hivemq.cloud
   HIVEMQ_PORT = 1883
   HIVEMQ_USERNAME = puyoung_device_01
   HIVEMQ_PASSWORD = [您的HiveMQ密碼]
   SUPABASE_WEBHOOK = https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
   ```

7. **部署**
   - 點擊 "Create Web Service"
   - 等待 2-3 分鐘
   - 狀態變為 **"Live"** 🟢

8. **驗證運行**
   - 訪問 `https://puyoung-mqtt-forwarder.onrender.com/`
   - 應該看到：
     ```json
     {
       "status": "running",
       "mqtt_status": "connected",
       "broker": "xxxxxxxx.s2.eu.hivemq.cloud"
     }
     ```

✅ **完成！現在您有一個 24/7 運行的雲端 MQTT 轉發器！**

---

### 步驟 6：測試連接（5分鐘）

#### 方法 A：使用 HiveMQ Web Client（最簡單）

1. 在 HiveMQ Cloud 控制台，點擊 **"Web Client"** 標籤

2. 填寫連接資訊：
   ```
   Host: [自動填入]
   Port: 1883 ✅
   Client ID: test_web_client
   Username: puyoung_device_01
   Password: [您的密碼]
   ```

3. 點擊 **"Connect"**

4. 狀態變為 **"Connected"** 🟢

5. 發布測試訊息：
   ```yaml
   Topic: devices/12345/data
   QoS: 1
   Payload: {"temperature":25.5,"humidity":60}
   ```

6. 點擊 **"Publish"**

7. ✅ 檢查 Render.com 日誌，應該看到：
   ```
   📥 收到訊息 [devices/12345/data]
   ✅ 已轉發到 Supabase
   ```

#### 方法 B：使用 MQTT.fx (桌面工具)

1. 下載 MQTT.fx：https://mqttfx.jensd.de/

2. 安裝後開啟，點擊 **設定**

3. 新增連接配置：
   ```
   Profile Name: HiveMQ PUYOUNG
   Broker Address: xxxxxxxx.s2.eu.hivemq.cloud
   Broker Port: 1883
   Client ID: mqtt_fx_test
   
   User Credentials:
   ✅ 勾選
   Username: puyoung_device_01
   Password: [您的密碼]
   ```

4. 點擊 **OK**，然後 **Connect**

5. 切換到 **Publish** 標籤：
   ```
   Topic: devices/12345/data
   QoS: 1
   Payload: {"temperature":25.5}
   ```

6. 點擊 **Publish**

---

### 步驟 7：驗證數據流（重要）

**完整的數據流程**：
```
設備 (ESP32/Python/等)
    ↓ (MQTT, Port 1883)
HiveMQ Cloud
    ↓ (MQTT Subscribe)
Render.com 轉發器
    ↓ (HTTP POST)
Supabase Edge Function (/mqtt/webhook)
    ↓ (保存)
KV Store 資料庫
    ↓ (讀取)
PUYOUNG 前端
```

**驗證步驟**：

1. **檢查 Render.com 日誌**
   - 進入 Render Dashboard
   - 點擊您的 Service
   - 查看 "Logs" 標籤
   - 應該看到：`✅ 已連接到 HiveMQ`

2. **檢查 Supabase 日誌**
   - 進入 Supabase Dashboard
   - Edge Functions → Logs
   - 搜尋 `[MQTT Webhook]`
   - 應該看到成功訊息

3. **檢查 PUYOUNG 前端**
   - 登入 PUYOUNG
   - 進入「項目監控」
   - 設備狀態應該顯示 **ONLINE** 🟢
   - 最新數據應該更新

---

### 步驟 8：連接真實設備

現在修改您的設備代碼：

**Arduino/ESP32 範例**：
```cpp
#include <WiFi.h>
#include <PubSubClient.h>

// WiFi 設定
const char* ssid = "你的WiFi";
const char* password = "WiFi密碼";

// HiveMQ Cloud 設定
const char* mqtt_server = "xxxxxxxx.s2.eu.hivemq.cloud";  // 替換
const int mqtt_port = 1883;  // 使用 1883！
const char* mqtt_username = "puyoung_device_01";
const char* mqtt_password = "你的HiveMQ密碼";
const char* device_sn = "12345";

WiFiClient espClient;
PubSubClient client(espClient);

void setup() {
  Serial.begin(115200);
  
  // 連接 WiFi
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\n✅ WiFi 已連接");
  
  // 設定 MQTT
  client.setServer(mqtt_server, mqtt_port);
  reconnect();
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("正在連接 HiveMQ...");
    
    String clientId = "ESP32_" + String(device_sn);
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("✅ 已連接!");
    } else {
      Serial.print("❌ 失敗, rc=");
      Serial.println(client.state());
      delay(5000);
    }
  }
}

void loop() {
  if (!client.connected()) {
    reconnect();
  }
  client.loop();
  
  // 每 60 秒發送一次
  static unsigned long lastMsg = 0;
  unsigned long now = millis();
  if (now - lastMsg > 60000) {
    lastMsg = now;
    
    float temp = random(200, 300) / 10.0;
    String payload = "{\"temperature\":" + String(temp) + "}";
    String topic = "devices/" + String(device_sn) + "/data";
    
    if (client.publish(topic.c_str(), payload.c_str())) {
      Serial.println("✅ 數據已發送: " + payload);
    }
  }
}
```

上傳代碼到設備，打開串口監視器，應該看到：
```
✅ WiFi 已連接
✅ 已連接 HiveMQ!
✅ 數據已發送: {"temperature":25.3}
```

---

## 🎉 完成檢查清單

- [ ] HiveMQ Cloud 集群已創建並運行
- [ ] 已獲取連接資訊（Broker 地址和 1883 端口）
- [ ] 已創建設備認證（Username/Password）
- [ ] 已部署 Render.com 轉發器
- [ ] 轉發器顯示 "connected" 狀態
- [ ] Web Client 測試發布成功
- [ ] Supabase 收到數據
- [ ] PUYOUNG 前端顯示數據
- [ ] 真實設備已連接並發送數據

---

## 📊 方案總結

**您現在擁有的架構**：

```
┌─────────────────┐
│  IoT 設備       │ (ESP32/Arduino/Python/等)
│  Port: 1883     │
└────────┬────────┘
         │ MQTT over TCP (非加密)
         ↓
┌─────────────────┐
│ HiveMQ Cloud    │ (免費託管)
│ 全球 CDN        │
└────────┬────────┘
         │ MQTT Subscribe
         ↓
┌─────────────────┐
│ Render.com      │ (免費轉發器)
│ 24/7 運行       │
└────────┬────────┘
         │ HTTP POST
         ↓
┌─────────────────┐
│ Supabase        │ (Webhook + 資料庫)
│ Edge Function   │
└────────┬────────┘
         │
         ↓
┌─────────────────┐
│ PUYOUNG 前端    │ (監控界面)
└─────────────────┘
```

**優勢**：
- ✅ 100% 雲端，不依賴本地電腦
- ✅ 支持 1883 端口
- ✅ 完全免費
- ✅ 穩定性高
- ✅ 全球訪問

---

## ❓ 常見問題

### Q: Render.com 免費版會自動休眠嗎？
A: 是的，15分鐘無請求會休眠。但我們的轉發器會持續收到 MQTT 訊息，所以不會休眠。

### Q: HiveMQ 免費版有流量限制嗎？
A: 免費版限制：
- 100 個連接
- 10 GB/月流量
- 對於 IoT 應用綽綽有餘

### Q: 如果超過免費額度怎麼辦？
A: 
- HiveMQ 付費版：$49/月起
- 或改用方案二（VPS自建）

### Q: 數據延遲多少？
A: 通常 < 1 秒（設備 → HiveMQ → Render → Supabase）

---

## 📞 需要幫助？

如果遇到問題，請提供：
1. HiveMQ Cluster URL
2. Render.com 日誌截圖
3. Supabase Edge Function 日誌
4. 設備端錯誤訊息

---

**文檔版本**: 1.0  
**最後更新**: 2026-03-15  
**適��於**: PUYOUNG IoT 管理系統
