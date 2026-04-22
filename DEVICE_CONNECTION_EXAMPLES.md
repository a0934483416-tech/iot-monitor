# 📡 設備連接範例代碼

本文檔提供不同平台連接 EMQX Cloud 的範例代碼，包含 **1883 非加密** 和 **8883 加密** 兩種連接方式。

---

## 📋 目錄

1. [Arduino/ESP32 範例](#arduinoesp32-範例)
2. [Python 範例](#python-範例)
3. [Node.js 範例](#nodejs-範例)
4. [連接參數說明](#連接參數說明)

---

## Arduino/ESP32 範例

### 方式 A：使用 1883 端口（非加密）

```cpp
#include <WiFi.h>
#include <PubSubClient.h>

// WiFi 設定
const char* ssid = "你的WiFi名稱";
const char* password = "你的WiFi密碼";

// MQTT 設定 - 使用 1883 非加密端口
const char* mqtt_server = "2901f11.ala.asia-southeast1.emqxsl.com";
const int mqtt_port = 1883;  // 非加密端口
const char* mqtt_username = "你的EMQX用戶名";
const char* mqtt_password = "你的EMQX密碼";
const char* device_sn = "12345";  // 設備序號

// 使用普通 WiFiClient（非 SSL）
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
  Serial.println("\nWiFi 已連接");
  
  // 設定 MQTT 伺服器
  client.setServer(mqtt_server, mqtt_port);
  
  // 連接 MQTT
  reconnect();
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("正在連接 MQTT...");
    
    // 建立連接
    String clientId = "ESP32_" + String(device_sn);
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("已連接!");
    } else {
      Serial.print("連接失敗, rc=");
      Serial.print(client.state());
      Serial.println(" 5秒後重試...");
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
    
    // 讀取溫度（這裡用隨機數模擬）
    float temperature = random(200, 300) / 10.0;
    
    // 組成 JSON payload
    String payload = "{\"temperature\":" + String(temperature) + "}";
    
    // 發布到 Topic
    String topic = "devices/" + String(device_sn) + "/data";
    
    if (client.publish(topic.c_str(), payload.c_str())) {
      Serial.println("數據已發送: " + payload);
    } else {
      Serial.println("發送失敗");
    }
  }
}
```

---

### 方式 B：使用 8883 端口（TLS 加密）

```cpp
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>

// WiFi 設定
const char* ssid = "你的WiFi名稱";
const char* password = "你的WiFi密碼";

// MQTT 設定 - 使用 8883 加密端口
const char* mqtt_server = "2901f11.ala.asia-southeast1.emqxsl.com";
const int mqtt_port = 8883;  // TLS 加密端口
const char* mqtt_username = "你的EMQX用戶名";
const char* mqtt_password = "你的EMQX密碼";
const char* device_sn = "12345";

// 使用 WiFiClientSecure（支援 SSL/TLS）
WiFiClientSecure espClient;
PubSubClient client(espClient);

void setup() {
  Serial.begin(115200);
  
  // 連接 WiFi
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi 已連接");
  
  // 設定為不驗證 SSL 證書（簡化測試）
  // 生產環境建議載入正確的 CA 證書
  espClient.setInsecure();
  
  // 設定 MQTT 伺服器
  client.setServer(mqtt_server, mqtt_port);
  
  // 連接 MQTT
  reconnect();
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("正在連接 MQTT (TLS)...");
    
    String clientId = "ESP32_" + String(device_sn);
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("已連接!");
    } else {
      Serial.print("連接失敗, rc=");
      Serial.print(client.state());
      Serial.println(" 5秒後重試...");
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
    
    float temperature = random(200, 300) / 10.0;
    String payload = "{\"temperature\":" + String(temperature) + "}";
    String topic = "devices/" + String(device_sn) + "/data";
    
    if (client.publish(topic.c_str(), payload.c_str())) {
      Serial.println("數據已發送: " + payload);
    } else {
      Serial.println("發送失敗");
    }
  }
}
```

---

## Python 範例

### 方式 A：使用 1883 端口（非加密）

```python
import paho.mqtt.client as mqtt
import json
import time
import random

# MQTT 設定 - 使用 1883 非加密端口
BROKER = "2901f11.ala.asia-southeast1.emqxsl.com"
PORT = 1883  # 非加密端口
USERNAME = "你的EMQX用戶名"
PASSWORD = "你的EMQX密碼"
DEVICE_SN = "12345"

# 連接成功回調
def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print("✅ MQTT 連接成功")
    else:
        print(f"❌ 連接失敗，錯誤碼: {rc}")

# 訊息發布回調
def on_publish(client, userdata, mid):
    print(f"📤 訊息已發送 (ID: {mid})")

# 建立 MQTT 客戶端
client = mqtt.Client(f"Python_{DEVICE_SN}")
client.username_pw_set(USERNAME, PASSWORD)
client.on_connect = on_connect
client.on_publish = on_publish

# 連接到 MQTT Broker（不使用 TLS）
print(f"🔌 正在連接到 {BROKER}:{PORT}...")
client.connect(BROKER, PORT, 60)

# 啟動網路循環
client.loop_start()

# 主循環：每 60 秒發送一次數據
try:
    while True:
        # 模擬溫度數據
        temperature = round(random.uniform(20.0, 30.0), 1)
        
        # 組成 payload
        payload = {
            "temperature": temperature
        }
        
        # Topic
        topic = f"devices/{DEVICE_SN}/data"
        
        # 發布訊息
        result = client.publish(topic, json.dumps(payload), qos=1)
        
        if result.rc == mqtt.MQTT_ERR_SUCCESS:
            print(f"✅ 已發送: {payload}")
        else:
            print(f"❌ 發送失敗: {result.rc}")
        
        # 等待 60 秒
        time.sleep(60)
        
except KeyboardInterrupt:
    print("\n⏹️  程式已停止")
    client.loop_stop()
    client.disconnect()
```

---

### 方式 B：使用 8883 端口（TLS 加密）

```python
import paho.mqtt.client as mqtt
import ssl
import json
import time
import random

# MQTT 設定 - 使用 8883 加密端口
BROKER = "2901f11.ala.asia-southeast1.emqxsl.com"
PORT = 8883  # TLS 加密端口
USERNAME = "你的EMQX用戶名"
PASSWORD = "你的EMQX密碼"
DEVICE_SN = "12345"

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print("✅ MQTT 連接成功 (TLS)")
    else:
        print(f"❌ 連接失敗，錯誤碼: {rc}")

def on_publish(client, userdata, mid):
    print(f"📤 訊息已發送 (ID: {mid})")

# 建立 MQTT 客戶端
client = mqtt.Client(f"Python_{DEVICE_SN}")
client.username_pw_set(USERNAME, PASSWORD)
client.on_connect = on_connect
client.on_publish = on_publish

# 設定 TLS/SSL（不驗證證書，簡化測試）
client.tls_set(cert_reqs=ssl.CERT_NONE)
client.tls_insecure_set(True)

# 連接到 MQTT Broker（使用 TLS）
print(f"🔌 正在連接到 {BROKER}:{PORT} (TLS)...")
client.connect(BROKER, PORT, 60)

client.loop_start()

try:
    while True:
        temperature = round(random.uniform(20.0, 30.0), 1)
        payload = {"temperature": temperature}
        topic = f"devices/{DEVICE_SN}/data"
        
        result = client.publish(topic, json.dumps(payload), qos=1)
        
        if result.rc == mqtt.MQTT_ERR_SUCCESS:
            print(f"✅ 已發送: {payload}")
        else:
            print(f"❌ 發送失敗: {result.rc}")
        
        time.sleep(60)
        
except KeyboardInterrupt:
    print("\n⏹️  程式已停止")
    client.loop_stop()
    client.disconnect()
```

---

## Node.js 範例

### 方式 A：使用 1883 端口（非加密）

```javascript
const mqtt = require('mqtt');

// MQTT 設定 - 使用 1883 非加密端口
const BROKER = 'mqtt://2901f11.ala.asia-southeast1.emqxsl.com:1883';
const USERNAME = '你的EMQX用戶名';
const PASSWORD = '你的EMQX密碼';
const DEVICE_SN = '12345';

// 連接選項
const options = {
  clientId: `NodeJS_${DEVICE_SN}`,
  username: USERNAME,
  password: PASSWORD,
  clean: true,
  reconnectPeriod: 5000
};

// 建立連接
console.log(`🔌 正在連接到 ${BROKER}...`);
const client = mqtt.connect(BROKER, options);

// 連接成功
client.on('connect', () => {
  console.log('✅ MQTT 連接成功');
  
  // 每 60 秒發送一次數據
  setInterval(() => {
    const temperature = (Math.random() * 10 + 20).toFixed(1);
    const payload = JSON.stringify({ temperature: parseFloat(temperature) });
    const topic = `devices/${DEVICE_SN}/data`;
    
    client.publish(topic, payload, { qos: 1 }, (err) => {
      if (err) {
        console.log('❌ 發送失敗:', err);
      } else {
        console.log(`✅ 已發送: ${payload}`);
      }
    });
  }, 60000);
});

// 錯誤處理
client.on('error', (err) => {
  console.log('❌ 連接錯誤:', err);
});

// 斷線處理
client.on('offline', () => {
  console.log('⚠️  已離線，嘗試重連...');
});
```

---

### 方式 B：使用 8883 端口（TLS 加密）

```javascript
const mqtt = require('mqtt');

// MQTT 設定 - 使用 8883 加密端口
const BROKER = 'mqtts://2901f11.ala.asia-southeast1.emqxsl.com:8883';
const USERNAME = '你的EMQX用戶名';
const PASSWORD = '你的EMQX密碼';
const DEVICE_SN = '12345';

// 連接選項（啟用 TLS）
const options = {
  clientId: `NodeJS_${DEVICE_SN}`,
  username: USERNAME,
  password: PASSWORD,
  clean: true,
  reconnectPeriod: 5000,
  rejectUnauthorized: false  // 不驗證證書（測試用）
};

console.log(`🔌 正在連接到 ${BROKER} (TLS)...`);
const client = mqtt.connect(BROKER, options);

client.on('connect', () => {
  console.log('✅ MQTT 連接成功 (TLS)');
  
  setInterval(() => {
    const temperature = (Math.random() * 10 + 20).toFixed(1);
    const payload = JSON.stringify({ temperature: parseFloat(temperature) });
    const topic = `devices/${DEVICE_SN}/data`;
    
    client.publish(topic, payload, { qos: 1 }, (err) => {
      if (err) {
        console.log('❌ 發送失敗:', err);
      } else {
        console.log(`✅ 已發送: ${payload}`);
      }
    });
  }, 60000);
});

client.on('error', (err) => {
  console.log('❌ 連接錯誤:', err);
});

client.on('offline', () => {
  console.log('⚠️  已離線，嘗試重連...');
});
```

---

## 連接參數說明

### 必填參數

| 參數 | 說明 | 範例 |
|------|------|------|
| **Broker** | EMQX Cloud 部署地址 | `2901f11.ala.asia-southeast1.emqxsl.com` |
| **Port** | 連接端口 | `1883`（非加密）或 `8883`（TLS） |
| **Username** | EMQX 認證用戶名 | 在 EMQX Cloud 控制台創建 |
| **Password** | EMQX 認證密碼 | 在 EMQX Cloud 控制台創建 |
| **Device SN** | 設備序號 | `12345`（需在 PUYOUNG 中創建） |

### Topic 格式

**發布 Topic**：
```
devices/{device_sn}/data
```

範例：`devices/12345/data`

### Payload 格式

**標準 JSON 格式**：
```json
{
  "temperature": 25.5,
  "humidity": 60
}
```

或單一數值：
```json
{
  "temperature": 25.5
}
```

---

## 🔍 故障排查

### 連接失敗（rc = 5）
- ✅ 檢查 Username/Password 是否正確
- ✅ 檢查 EMQX Cloud 認證是否已創建

### 連接失敗（rc = -1 或 timeout）
- ✅ 檢查 Broker 地址是否正確
- ✅ 檢查 Port 是否正確（1883 或 8883）
- ✅ 檢查網路連接

### TLS 連接失敗
- ✅ 確認使用 8883 端口
- ✅ 確認啟用了 TLS/SSL
- ✅ 嘗試設定 `rejectUnauthorized: false`（測試用）

### 數據發送成功但 PUYOUNG 沒顯示
- ✅ 檢查 EMQX Webhook 是否配置正確
- ✅ 檢查 Topic 格式是否為 `devices/{sn}/data`
- ✅ 檢查設備 SN 是否在 PUYOUNG 中存在
- ✅ 查看 Supabase Edge Function Logs

---

## 📌 重要提醒

### 1️⃣ 端口選擇建議

| 環境 | 推薦端口 | 原因 |
|------|---------|------|
| **測試開發** | 1883 或 8883 | 1883 配置簡單，8883 更安全 |
| **生產環境** | 8883 | 必須使用加密傳輸保護數據 |

### 2️⃣ EMQX Cloud 限制

⚠️ **重要**：某些 EMQX Cloud 部署可能**僅支持 8883**（TLS）端口，不提供 1883 非加密端口。

**檢查方法**：
1. 登入 EMQX Cloud 控制台
2. 進入您的部署詳情頁面
3. 查看 "MQTT Connection Information"
4. 確認是否列出 1883 端口

如果只顯示 8883，表示該部署不支持非加密連接。

### 3️⃣ 安全建議

- 🔒 生產環境務必使用 8883（TLS）
- 🔑 定期更換 MQTT 密碼
- 🚫 不要在代碼中硬編碼密碼
- 📝 每個設備使用獨立的 Client ID

---

## 📞 需要幫助？

如果連接遇到問題，請提供：
1. 使用的平台（Arduino/Python/Node.js）
2. 使用的端口（1883/8883）
3. 錯誤訊息或日誌
4. EMQX Cloud 部署截圖

---

**文檔版本**: 1.0  
**最後更新**: 2026-03-15
