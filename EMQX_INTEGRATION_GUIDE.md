# 📡 EMQX 與 PUYOUNG IoT 系統集成指南

本指南將一步一步教您如何將 EMQX MQTT Broker 連接到 Supabase 後端。

---

## 🎯 架構概覽

```
IoT 設備 
   ↓ (MQTT Publish)
EMQX Broker
   ↓ (HTTP Webhook)
Supabase Edge Function (/mqtt/webhook)
   ↓
KV Store (資料庫)
```

---

## 📋 前置準備

### 1. 您需要的資訊

在開始之前，請準備以下資訊：

- **Supabase Project ID**: `您的項目ID`
- **Webhook URL**: `https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook`
- **EMQX 管理後台地址**: 通常是 `http://您的EMQX伺服器IP:18083`
- **EMQX 登入帳密**: 預設為 `admin` / `public`

### 2. 測試 Webhook 端點

在配置 EMQX 之前，先測試 Webhook 是否正常工作：

```bash
curl -X POST https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "clientid": "test_device_12345",
    "username": "your_username",
    "topic": "devices/12345/data",
    "payload": "{\"temperature\":25.5,\"humidity\":60}",
    "qos": 1,
    "timestamp": 1647856123456
  }'
```

**預期回應**：
```json
{
  "success": true,
  "message": "Data received from EMQX",
  "deviceSn": "12345",
  "value": 25.5,
  "timestamp": "2026-03-14T12:00:00.000Z"
}
```

---

## 🔧 步驟一：登入 EMQX Dashboard

1. 打開瀏覽器，訪問 EMQX Dashboard：
   ```
   http://您的EMQX伺服器IP:18083
   ```

2. 使用以下預設帳密登入：
   - **用戶名**: `admin`
   - **密碼**: `public`

3. 登入成功後，您會看到 EMQX 的管理介面。

---

## 🌐 步驟二：創建 Webhook（規則引擎）

### EMQX 5.x 版本（推薦）

1. **進入「Integration」→「Data Bridges」**
   - 左側選單點擊 `Integration`
   - 選擇 `Data Bridges`

2. **創建新的 Data Bridge**
   - 點擊右上角 `+ Create` 按鈕
   - 選擇 `HTTP Server` 類型

3. **配置 HTTP Server**

   填寫以下資訊：

   | 欄位 | 值 |
   |------|-----|
   | **Name** | `supabase_webhook` |
   | **URL** | `https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook` |
   | **Method** | `POST` |
   | **Headers** | `Content-Type: application/json` |
   | **Body** | 見下方 👇 |

   **Body 模板**：
   ```json
   {
     "clientid": "${clientid}",
     "username": "${username}",
     "topic": "${topic}",
     "payload": "${payload}",
     "qos": ${qos},
     "timestamp": ${timestamp}
   }
   ```

4. **點擊「Test」測試連接**
   - 如果顯示綠色勾號 ✅，表示連接成功！

5. **點擊「Create」保存配置**

---

### EMQX 4.x 版本（舊版）

1. **進入「規則」→「規則」**
   - 左側選單點擊 `規則`

2. **創建新規則**
   - 點擊 `創建` 按鈕

3. **編寫 SQL 規則**

   在 SQL 編輯器中輸入：
   ```sql
   SELECT
     clientid,
     username,
     topic,
     payload,
     qos,
     timestamp
   FROM
     "devices/+/data"
   ```

   這條規則會匹配所有 `devices/*/data` 主題的消息。

4. **添加動作**
   - 點擊「添加動作」
   - 選擇「發送數據到 Web 服務」

5. **配置 Webhook**

   | 欄位 | 值 |
   |------|-----|
   | **URL** | `https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook` |
   | **請求方法** | `POST` |
   | **Body** | 見下方 👇 |

   **Body 模板**：
   ```json
   {
     "clientid": "${clientid}",
     "username": "${username}",
     "topic": "${topic}",
     "payload": "${payload}",
     "qos": ${qos},
     "timestamp": ${timestamp}
   }
   ```

6. **保存並啟用規則**

---

## 🔧 步驟三：創建規則（Rule）連接 Data Bridge

1. **進入「Integration」→「Rules」**

2. **創建新規則**
   - 點擊 `+ Create` 按鈕

3. **編寫 SQL**
   ```sql
   SELECT
     clientid,
     username,
     topic,
     payload,
     qos,
     timestamp
   FROM
     "devices/+/data"
   WHERE
     topic =~ 'devices/.*/data'
   ```

   **說明**：
   - `devices/+/data`：匹配所有設備的數據主題
   - `+`：單層通配符，匹配任意設備 SN
   - 例如：`devices/12345/data`、`devices/ABC001/data`

4. **添加動作（Action）**
   - 在頁面下方點擊 `Add Action`
   - 選擇 `Data Bridge` → `supabase_webhook`

5. **保存規則**
   - 點擊 `Create` 按鈕

---

## 📱 步驟四：測試 MQTT 連接

### 使用 MQTTX 客戶端測試

1. **下載安裝 MQTTX**
   - 前往 [MQTTX 官網](https://mqttx.app/) 下載

2. **創建新連接**
   - **Name**: `PUYOUNG Test`
   - **Host**: `mqtt://您的EMQX伺服器IP`
   - **Port**: `1883`
   - **Client ID**: `test_device_12345`
   - **Username**: `your_username` （您的 PUYOUNG 用戶名）
   - **Password**: （如果 EMQX 需要密碼）

3. **連接到 EMQX**
   - 點擊 `Connect` 按鈕
   - 狀態變為綠色表示連接成功

4. **發送測試消息**

   在 MQTTX 中發送消息：

   | 欄位 | 值 |
   |------|-----|
   | **Topic** | `devices/12345/data` |
   | **Payload** | `{"temperature":25.5,"humidity":60}` |
   | **QoS** | `1` |

5. **檢查 Supabase 日誌**
   - 前往 Supabase Dashboard
   - 進入 `Edge Functions` → `Logs`
   - 查看是否有 `[MQTT Webhook]` 相關日誌

---

### 使用命令列測試（mosquitto_pub）

```bash
mosquitto_pub \
  -h 您的EMQX伺服器IP \
  -p 1883 \
  -t "devices/12345/data" \
  -m '{"temperature":25.5,"humidity":60}' \
  -i "test_device_12345" \
  -u "your_username" \
  -q 1
```

---

## 🎨 步驟五：設備端代碼範例

### Arduino / ESP32

```cpp
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// WiFi 設定
const char* ssid = "您的WiFi名稱";
const char* password = "您的WiFi密碼";

// MQTT 設定
const char* mqtt_server = "您的EMQX伺服器IP";
const int mqtt_port = 1883;
const char* mqtt_username = "your_username"; // PUYOUNG 用戶名
const char* device_sn = "12345"; // 設備序號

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
  Serial.println("\nWiFi connected!");
  
  // 設定 MQTT
  client.setServer(mqtt_server, mqtt_port);
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("Attempting MQTT connection...");
    
    String clientId = "device_sn_" + String(device_sn);
    
    if (client.connect(clientId.c_str(), mqtt_username, "")) {
      Serial.println("connected!");
    } else {
      Serial.print("failed, rc=");
      Serial.print(client.state());
      Serial.println(" try again in 5 seconds");
      delay(5000);
    }
  }
}

void loop() {
  if (!client.connected()) {
    reconnect();
  }
  client.loop();
  
  // 每 60 秒發送一次數據
  static unsigned long lastMsg = 0;
  unsigned long now = millis();
  
  if (now - lastMsg > 60000) {
    lastMsg = now;
    
    // 讀取感測器數據（這裡用隨機值示範）
    float temperature = random(200, 300) / 10.0; // 20.0 - 30.0
    float humidity = random(400, 700) / 10.0;    // 40.0 - 70.0
    
    // 建立 JSON
    StaticJsonDocument<200> doc;
    doc["temperature"] = temperature;
    doc["humidity"] = humidity;
    
    String payload;
    serializeJson(doc, payload);
    
    // 發布到 MQTT
    String topic = "devices/" + String(device_sn) + "/data";
    client.publish(topic.c_str(), payload.c_str());
    
    Serial.println("Published: " + payload);
  }
}
```

---

### Python

```python
import paho.mqtt.client as mqtt
import json
import time
import random

# MQTT 設定
MQTT_BROKER = "您的EMQX伺服器IP"
MQTT_PORT = 1883
MQTT_USERNAME = "your_username"  # PUYOUNG 用戶名
DEVICE_SN = "12345"
CLIENT_ID = f"device_sn_{DEVICE_SN}"

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print("✅ 連接到 EMQX 成功！")
    else:
        print(f"❌ 連接失敗，錯誤碼：{rc}")

def on_publish(client, userdata, mid):
    print(f"📤 消息已發送 (mid: {mid})")

# 創建 MQTT 客戶端
client = mqtt.Client(CLIENT_ID)
client.username_pw_set(MQTT_USERNAME)
client.on_connect = on_connect
client.on_publish = on_publish

# 連接到 MQTT Broker
print(f"🔌 正在連接到 {MQTT_BROKER}:{MQTT_PORT}...")
client.connect(MQTT_BROKER, MQTT_PORT, 60)
client.loop_start()

try:
    while True:
        # 模擬感測器數據
        temperature = round(random.uniform(20.0, 30.0), 1)
        humidity = round(random.uniform(40.0, 70.0), 1)
        
        # 建立 payload
        payload = json.dumps({
            "temperature": temperature,
            "humidity": humidity
        })
        
        # 發布到 MQTT
        topic = f"devices/{DEVICE_SN}/data"
        result = client.publish(topic, payload, qos=1)
        
        print(f"📊 發送數據: {payload}")
        
        # 每 60 秒發送一次
        time.sleep(60)
        
except KeyboardInterrupt:
    print("\n⏹ 停止發送")
    client.loop_stop()
    client.disconnect()
```

---

## 🔍 步驟六：驗證數據

### 1. 查看 Supabase 日誌

前往 Supabase Dashboard：
- `Edge Functions` → `make-server-58cb0914` → `Logs`

應該看到類似的日誌：
```
[MQTT Webhook] 收到 EMQX 數據
[MQTT Webhook] 設備 SN: 12345
[MQTT Webhook] 用戶名: your_username
[MQTT Webhook] 提取的數值: 25.5
[MQTT Webhook] 已保存歷史記錄
[MQTT Webhook] 已更新設備狀態
[MQTT Webhook] 已檢查告警規則
```

### 2. 查看前端顯示

登入 PUYOUNG 系統：
1. 進入「項目監控」頁面
2. 找到設備 `12345`
3. 應該看到最新數據和時間戳
4. 設備狀態應該顯示為「ONLINE」

### 3. 查看歷史數據

1. 進入「歷史查詢」頁面
2. 選擇設備 `12345`
3. 選擇今天的日期
4. 應該看到剛才上傳的數據記錄

---

## 🎯 重要概念說明

### Topic 命名規範

建議使用以下格式：
```
devices/{設備SN}/data
```

例如：
- `devices/12345/data`
- `devices/ABC001/data`
- `devices/TEMP_SENSOR_01/data`

### Client ID 命名規範

建議使用以下格式：
```
device_sn_{設備SN}
```

例如：
- `device_sn_12345`
- `device_sn_ABC001`

### Username 設定

**必須**使用 PUYOUNG 系統中的用戶名，這樣後端才能找到對應的設備。

### Payload 格式

支援多種格式：

1. **單一數值**：
   ```json
   {"value": 25.5}
   ```

2. **溫濕度**：
   ```json
   {"temperature": 25.5, "humidity": 60}
   ```

3. **自定義欄位**（根據設備配置的 key）：
   ```json
   {"my_sensor_value": 123.45}
   ```

---

## 🔐 安全性建議

### 1. 啟用 EMQX 認證

在 EMQX Dashboard 中：
- `Authentication` → `Create`
- 選擇 `Password-Based`
- 為每個設備創建獨立的帳密

### 2. 使用 TLS/SSL

將連接升級為加密連接：
- MQTT over TLS: Port `8883`
- 配置 SSL 證書

### 3. ACL 權限控制

限制每個設備只能發布到自己的 Topic：
```
# 用戶 device_12345 只能發布到 devices/12345/*
allow publish devices/12345/#
```

---

## 🐛 常見問題排解

### 問題 1: Webhook 返回 404

**原因**: 設備在系統中不存在

**解決方案**:
1. 登入 PUYOUNG
2. 進入「設備管理」
3. 新增設備，SN 必須與 MQTT clientid 或 topic 中的 SN 一致

---

### 問題 2: Webhook 返回 400 "Value not found"

**原因**: Payload 中找不到數值

**解決方案**:
1. 檢查設備配置的 `key` 欄位
2. 確保 payload 中包含該欄位
3. 或使用通用欄位名稱：`value`、`temperature`、`temp`

---

### 問題 3: 數據沒有顯示在前端

**可能原因**:
- Username 不匹配
- 設備 SN 不匹配
- Webhook 未正確觸發

**檢查步驟**:
1. 查看 Supabase Logs 確認 Webhook 是否被調用
2. 檢查日誌中的錯誤訊息
3. 確認設備狀態是否更新為 Online

---

### 問題 4: EMQX 無法連接到 Supabase

**可能原因**:
- 防火牆阻擋
- URL 錯誤
- SSL 證書問題

**解決方案**:
1. 測試 Webhook URL 是否可訪問：
   ```bash
   curl -I https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
   ```
2. 檢查 EMQX 伺服器的網路連接
3. 查看 EMQX 日誌：`/var/log/emqx/`

---

## 📊 監控與維護

### 1. EMQX Dashboard 監控

- `Monitoring` → `Metrics`：查看消息統計
- `Monitoring` → `Clients`：查看連接的設備
- `Integration` → `Rules`：查看規則執行統計

### 2. Supabase 日誌監控

定期檢查：
- Edge Function 執行次數
- 錯誤率
- 平均響應時間

### 3. 設備狀態監控

PUYOUNG 系統會自動監控：
- 設備在線/離線狀態
- 數據上傳頻率
- 告警觸發情況

---

## 🎉 完成！

恭喜您完成 EMQX 與 PUYOUNG 的集成！

現在您的 IoT 設備可以通過 MQTT 協議將數據實時推送到系統了。

### 下一步建議

1. ✅ 配置設備告警規則（溫度上下限）
2. ✅ 設定 Slack/Email 通報
3. ✅ 建立設備分組管理
4. ✅ 查看歷史數據曲線圖
5. ✅ 設置子帳號權限

---

## 📞 技術支援

如遇到問題，請檢查：
1. Supabase Edge Function Logs
2. EMQX Dashboard Logs
3. 設備端串口輸出

祝您使用愉快！🚀
