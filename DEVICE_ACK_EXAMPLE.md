# 📡 EMQX Cloud 設備 ACK 確認範例

使用 EMQX Cloud 實現數據確認機制的設備端代碼

---

## 🎯 工作流程

```
設備發送數據（帶 msg_id）
    ↓ Publish: devices/12345/data
    ↓ Payload: {"temperature":25.5,"msg_id":"12345_1710567890123"}
    ↓
EMQX Cloud
    ↓ Webhook
Supabase (/mqtt/webhook)
    ↓ 保存數據成功
    ↓ 調用 /mqtt/send-ack（異步）
    ↓ 連接到 EMQX
    ↓ Publish: devices/12345/ack
    ↓ Payload: {"msg_id":"12345_1710567890123","status":"ok"}
    ↓
EMQX Cloud
    ↓
設備（訂閱 devices/12345/ack）
    ↓ 收到確認 ✅
```

---

## 📝 Arduino/ESP32 完整範例

```cpp
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ========== WiFi 設定 ==========
const char* ssid = "你的WiFi名稱";
const char* password = "你的WiFi密碼";

// ========== EMQX Cloud 設定 ==========
const char* mqtt_server = "你的部署地址.emqxsl.com";  // 從 EMQX 控制台複製
const int mqtt_port = 8883;  // 如果用 TLS，使用 8883；如果是 1883 則改用 WiFiClient
const char* mqtt_username = "你的EMQX用戶名";
const char* mqtt_password = "你的EMQX密碼";
const char* device_sn = "12345";  // 設備序號（需在 PUYOUNG 中創建）

// ========== MQTT 客戶端 ==========
// 如果使用 8883 (TLS)
#include <WiFiClientSecure.h>
WiFiClientSecure espClient;

// 如果使用 1883 (非加密)
// WiFiClient espClient;

PubSubClient client(espClient);

// ========== 訊息確認機制 ==========
struct PendingMessage {
  String msgId;
  String payload;
  unsigned long sentTime;
  int retryCount;
  bool acknowledged;
};

#define MAX_PENDING_MESSAGES 10
#define ACK_TIMEOUT 30000  // 30 秒超時
#define MAX_RETRY 3        // 最多重試 3 次

PendingMessage pendingMessages[MAX_PENDING_MESSAGES];
int pendingCount = 0;

// ========== 生成唯一訊息 ID ==========
String generateMsgId() {
  return String(device_sn) + "_" + String(millis());
}

// ========== 添加待確認訊息 ==========
void addPendingMessage(String msgId, String payload) {
  if (pendingCount >= MAX_PENDING_MESSAGES) {
    Serial.println("⚠️  待確認訊息已滿，移除最舊的");
    for (int i = 0; i < pendingCount - 1; i++) {
      pendingMessages[i] = pendingMessages[i + 1];
    }
    pendingCount--;
  }
  
  pendingMessages[pendingCount].msgId = msgId;
  pendingMessages[pendingCount].payload = payload;
  pendingMessages[pendingCount].sentTime = millis();
  pendingMessages[pendingCount].retryCount = 0;
  pendingMessages[pendingCount].acknowledged = false;
  pendingCount++;
  
  Serial.println("📝 添加待確認訊息: " + msgId);
}

// ========== 標記訊息已確認 ==========
void markAsAcknowledged(String msgId) {
  for (int i = 0; i < pendingCount; i++) {
    if (pendingMessages[i].msgId == msgId) {
      Serial.println("✅ 訊息已確認: " + msgId);
      
      // 移除已確認的訊息
      for (int j = i; j < pendingCount - 1; j++) {
        pendingMessages[j] = pendingMessages[j + 1];
      }
      pendingCount--;
      return;
    }
  }
}

// ========== 檢查超時並重試 ==========
void checkAndRetryTimeouts() {
  unsigned long now = millis();
  
  for (int i = 0; i < pendingCount; i++) {
    if (pendingMessages[i].acknowledged) {
      continue;
    }
    
    unsigned long elapsed = now - pendingMessages[i].sentTime;
    
    if (elapsed > ACK_TIMEOUT) {
      if (pendingMessages[i].retryCount < MAX_RETRY) {
        // 重試發送
        Serial.println("⏰ 訊息超時，重試發送: " + pendingMessages[i].msgId);
        
        String topic = "devices/" + String(device_sn) + "/data";
        client.publish(topic.c_str(), pendingMessages[i].payload.c_str(), true);
        
        pendingMessages[i].sentTime = millis();
        pendingMessages[i].retryCount++;
        
        Serial.println("   重試次數: " + String(pendingMessages[i].retryCount) + "/" + String(MAX_RETRY));
      } else {
        // 超過重試次數，放棄
        Serial.println("❌ 訊息失敗，放棄: " + pendingMessages[i].msgId);
        
        // 移除失敗的訊息
        for (int j = i; j < pendingCount - 1; j++) {
          pendingMessages[j] = pendingMessages[j + 1];
        }
        pendingCount--;
        i--;
      }
    }
  }
}

// ========== MQTT 回調函數（接收 ACK） ==========
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.print("📩 收到訊息 [");
  Serial.print(topic);
  Serial.print("]: ");
  
  String message = "";
  for (unsigned int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  Serial.println(message);
  
  // 解析 ACK 訊息
  StaticJsonDocument<256> doc;
  DeserializationError error = deserializeJson(doc, message);
  
  if (error) {
    Serial.println("❌ ACK 解析失敗");
    return;
  }
  
  String msgId = doc["msg_id"].as<String>();
  String status = doc["status"].as<String>();
  
  if (status == "ok") {
    Serial.println("✅ 收到確認: " + msgId);
    markAsAcknowledged(msgId);
  } else {
    Serial.println("⚠️  收到錯誤 ACK: " + msgId);
  }
}

// ========== 初始化 ==========
void setup() {
  Serial.begin(115200);
  delay(1000);
  
  Serial.println("\n========================================");
  Serial.println("   PUYOUNG IoT 設備啟動中...");
  Serial.println("========================================\n");
  
  // 連接 WiFi
  Serial.print("正在連接 WiFi: ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);
  
  int wifiRetry = 0;
  while (WiFi.status() != WL_CONNECTED && wifiRetry < 20) {
    delay(500);
    Serial.print(".");
    wifiRetry++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ WiFi 已連接");
    Serial.print("   IP 地址: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n❌ WiFi 連接失敗，請檢查設定");
    return;
  }
  
  // 設定 MQTT
  // 如果使用 TLS (8883)，設定為不驗證證書
  espClient.setInsecure();
  
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  client.setBufferSize(512);
  
  reconnect();
}

// ========== MQTT 重連 ==========
void reconnect() {
  while (!client.connected()) {
    Serial.print("正在連接 EMQX Cloud...");
    
    String clientId = "ESP32_" + String(device_sn);
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println(" ✅ 已連接!");
      
      // 訂閱 ACK Topic
      String ackTopic = "devices/" + String(device_sn) + "/ack";
      client.subscribe(ackTopic.c_str(), 1);
      Serial.println("✅ 已訂閱: " + ackTopic);
      
    } else {
      Serial.print(" ❌ 失敗, rc=");
      Serial.print(client.state());
      Serial.println(" 5秒後重試...");
      delay(5000);
    }
  }
}

// ========== 主循環 ==========
void loop() {
  // 保持 MQTT 連接
  if (!client.connected()) {
    reconnect();
  }
  client.loop();
  
  // 檢查超時訊息
  checkAndRetryTimeouts();
  
  // 每 60 秒發送一次數據
  static unsigned long lastMsg = 0;
  unsigned long now = millis();
  if (now - lastMsg > 60000) {
    lastMsg = now;
    
    // 讀取溫度（這裡用隨機數模擬）
    float temperature = random(200, 300) / 10.0;
    
    // 生成訊息 ID
    String msgId = generateMsgId();
    
    // 組成 JSON payload（包含 msg_id）
    StaticJsonDocument<256> doc;
    doc["temperature"] = temperature;
    doc["msg_id"] = msgId;
    doc["device_sn"] = device_sn;
    
    String payload;
    serializeJson(doc, payload);
    
    // 發布到 Topic
    String topic = "devices/" + String(device_sn) + "/data";
    
    Serial.println("\n========================================");
    if (client.publish(topic.c_str(), payload.c_str(), true)) {
      Serial.println("✅ 數據已發送");
      Serial.println("   Topic: " + topic);
      Serial.println("   Payload: " + payload);
      Serial.println("   訊息 ID: " + msgId);
      
      // 添加到待確認列表
      addPendingMessage(msgId, payload);
      
      Serial.print("   待確認訊息數: ");
      Serial.println(pendingCount);
    } else {
      Serial.println("❌ 發送失敗");
    }
    Serial.println("========================================\n");
  }
  
  // 每 5 秒顯示狀態
  static unsigned long lastStatus = 0;
  if (now - lastStatus > 5000) {
    lastStatus = now;
    if (pendingCount > 0) {
      Serial.print("📊 待確認訊息: ");
      Serial.println(pendingCount);
    }
  }
}
```

---

## 🐍 Python 完整範例

```python
import paho.mqtt.client as mqtt
import json
import time
import random
import ssl
from threading import Lock

# ========== EMQX Cloud 設定 ==========
BROKER = "你的部署地址.emqxsl.com"
PORT = 8883  # 或 1883
USERNAME = "你的EMQX用戶名"
PASSWORD = "你的EMQX密碼"
DEVICE_SN = "12345"
USE_TLS = True  # 8883 使用 True, 1883 使用 False

# ========== 待確認訊息 ==========
pending_messages = {}
pending_lock = Lock()

ACK_TIMEOUT = 30  # 秒
MAX_RETRY = 3

# ========== 生成訊息 ID ==========
def generate_msg_id():
    return f"{DEVICE_SN}_{int(time.time() * 1000)}"

# ========== 連接成功回調 ==========
def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print("✅ MQTT 連接成功")
        
        # 訂閱 ACK Topic
        ack_topic = f"devices/{DEVICE_SN}/ack"
        client.subscribe(ack_topic, qos=1)
        print(f"✅ 已訂閱: {ack_topic}")
    else:
        print(f"❌ 連接失敗，錯誤碼: {rc}")

# ========== 收到 ACK 訊息回調 ==========
def on_message(client, userdata, msg):
    try:
        payload = json.loads(msg.payload.decode())
        msg_id = payload.get('msg_id')
        status = payload.get('status')
        
        print(f"\n📩 收到 ACK: msg_id={msg_id}, status={status}")
        
        with pending_lock:
            if msg_id in pending_messages:
                if status == 'ok':
                    print(f"✅ 訊息已確認: {msg_id}")
                    del pending_messages[msg_id]
                else:
                    print(f"⚠️  訊息錯誤: {msg_id}, {payload.get('error', '')}")
                    
    except Exception as e:
        print(f"❌ ACK 處理失敗: {e}")

# ========== 發送數據 ==========
def send_data(client):
    temperature = round(random.uniform(20.0, 30.0), 1)
    msg_id = generate_msg_id()
    
    payload = {
        "temperature": temperature,
        "device_sn": DEVICE_SN,
        "msg_id": msg_id
    }
    
    topic = f"devices/{DEVICE_SN}/data"
    
    print("\n" + "=" * 50)
    result = client.publish(topic, json.dumps(payload), qos=1)
    
    if result.rc == mqtt.MQTT_ERR_SUCCESS:
        print(f"✅ 已發送數據")
        print(f"   Topic: {topic}")
        print(f"   Payload: {payload}")
        print(f"   訊息 ID: {msg_id}")
        
        # 添加到待確認列表
        with pending_lock:
            pending_messages[msg_id] = {
                'payload': payload,
                'sent_time': time.time(),
                'retry_count': 0
            }
        
        print(f"   待確認訊息數: {len(pending_messages)}")
    else:
        print(f"❌ 發送失敗: {result.rc}")
    print("=" * 50 + "\n")

# ========== 檢查超時並重試 ==========
def check_timeouts(client):
    now = time.time()
    to_remove = []
    to_retry = []
    
    with pending_lock:
        for msg_id, info in pending_messages.items():
            elapsed = now - info['sent_time']
            
            if elapsed > ACK_TIMEOUT:
                if info['retry_count'] < MAX_RETRY:
                    to_retry.append((msg_id, info))
                else:
                    print(f"❌ 訊息失敗，放棄: {msg_id}")
                    to_remove.append(msg_id)
        
        # 移除失敗的訊息
        for msg_id in to_remove:
            del pending_messages[msg_id]
    
    # 重試超時訊息
    for msg_id, info in to_retry:
        print(f"\n⏰ 訊息超時，重試: {msg_id} (第 {info['retry_count'] + 1} 次)")
        
        topic = f"devices/{DEVICE_SN}/data"
        client.publish(topic, json.dumps(info['payload']), qos=1)
        
        with pending_lock:
            pending_messages[msg_id]['sent_time'] = time.time()
            pending_messages[msg_id]['retry_count'] += 1

# ========== 主程式 ==========
def main():
    print("\n" + "=" * 50)
    print("   PUYOUNG IoT 設備啟動中...")
    print("=" * 50 + "\n")
    
    client = mqtt.Client(f"Python_{DEVICE_SN}")
    client.username_pw_set(USERNAME, PASSWORD)
    client.on_connect = on_connect
    client.on_message = on_message
    
    # 如果使用 TLS
    if USE_TLS:
        client.tls_set(cert_reqs=ssl.CERT_NONE)
        client.tls_insecure_set(True)
    
    print(f"🔌 正在連接到 {BROKER}:{PORT}...")
    client.connect(BROKER, PORT, 60)
    
    client.loop_start()
    
    try:
        last_send = 0
        last_check = 0
        
        while True:
            now = time.time()
            
            # 每 60 秒發送一次數據
            if now - last_send >= 60:
                send_data(client)
                last_send = now
            
            # 每 5 秒檢查超時
            if now - last_check >= 5:
                check_timeouts(client)
                last_check = now
                
                # 顯示狀態
                with pending_lock:
                    if len(pending_messages) > 0:
                        print(f"📊 待確認訊息: {len(pending_messages)}")
            
            time.sleep(1)
            
    except KeyboardInterrupt:
        print("\n⏹️  程式已停止")
        client.loop_stop()
        client.disconnect()

if __name__ == "__main__":
    main()
```

---

## ⚙️ Supabase 環境變數設定

在 Supabase Dashboard 中設定以下環境變數：

1. 前往 **Project Settings** → **Edge Functions**
2. 點擊 **Add new secret**
3. 添加以下變數：

```
EMQX_BROKER = 你的部署地址.emqxsl.com
EMQX_PORT = 8883
EMQX_USERNAME = 你的EMQX用戶名
EMQX_PASSWORD = 你的EMQX密碼
```

**重要**：設定完成後，需要重新部署 Edge Function！

---

## 📊 測試驗證

### 1. 設備端日誌（成功）

```
========================================
✅ 數據已發送
   Topic: devices/12345/data
   Payload: {"temperature":25.5,"msg_id":"12345_1710567890123","device_sn":"12345"}
   訊息 ID: 12345_1710567890123
📝 添加待確認訊息: 12345_1710567890123
   待確認訊息數: 1
========================================

📩 收到訊息 [devices/12345/ack]: {"msg_id":"12345_1710567890123","status":"ok","timestamp":"2026-03-15T10:30:00.000Z","source":"supabase"}
✅ 收到確認: 12345_1710567890123
   待確認訊息數: 0
```

### 2. Supabase 日誌

```
[MQTT Webhook] ========== 開始處理 EMQX 請求 ==========
[MQTT Webhook] 📌 訊息 ID: 12345_1710567890123
[MQTT Webhook] ✅ 提取的數值: 25.5
[MQTT Webhook] ✅ 已保存歷史記錄
[MQTT Webhook] ✅ 已更新設備狀態
[MQTT Webhook] 📤 準備發送 ACK 確認...
[MQTT Webhook] ✅ ACK 請求已發送（異步）
[MQTT ACK] 📤 準備發送 ACK 確認
[MQTT ACK]    設備 SN: 12345
[MQTT ACK]    訊息 ID: 12345_1710567890123
[MQTT ACK]    狀態: ok
[MQTT ACK] 🔌 正在連接到 EMQX: xxx.emqxsl.com
[MQTT ACK] ✅ 已連接到 EMQX
[MQTT ACK] 📨 發布到 Topic: devices/12345/ack
[MQTT ACK] ✅ ACK 已成功發送
```

### 3. 超時重試測試

暫時斷開 Supabase 連接（或停止 Edge Function），設備會自動重試：

```
⏰ 訊息超時，重試發送: 12345_1710567890123
   重試次數: 1/3

⏰ 訊息超時，重試發送: 12345_1710567890123
   重試次數: 2/3

⏰ 訊息超時，重試發送: 12345_1710567890123
   重試次數: 3/3

❌ 訊息失敗，放棄: 12345_1710567890123
```

---

## 🎯 完成檢查清單

- [ ] Supabase Edge Function 已更新（添加 ACK 邏輯）
- [ ] Supabase 環境變數已設定（EMQX_BROKER, USERNAME, PASSWORD）
- [ ] 設備代碼已更新（添加 msg_id 和 ACK 訂閱）
- [ ] 設備發送數據帶 msg_id
- [ ] Supabase 成功保存數據
- [ ] Supabase 發送 ACK 到 EMQX
- [ ] 設備收到 ACK 確認
- [ ] 測試超時重試功能
- [ ] PUYOUNG 前端正常顯示數據

---

## 💡 注意事項

1. **環境變數**：必須在 Supabase Dashboard 設定 EMQX 相關環境變數
2. **MQTT 連接**：Supabase Edge Function 會為每個 ACK 建立短暫的 MQTT 連接
3. **異步處理**：ACK 發送是異步的，不會阻塞 Webhook 響應
4. **重試機制**：設備端會自動重試未確認的訊息
5. **記憶體管理**：ESP32 最多保留 10 條待確認訊息

---

## 📞 故障排查

### Q: 設備收不到 ACK？
✅ 檢查 Supabase 環境變數是否正確設定  
✅ 檢查 Supabase Logs 是否有 "[MQTT ACK] ✅ ACK 已成功發送"  
✅ 檢查設備是否訂閱了 devices/{sn}/ack  
✅ 檢查 EMQX ACL 規則是否允許

### Q: Supabase 無法連接 EMQX？
✅ 檢查 EMQX_BROKER 地址是否正確  
✅ 檢查 EMQX_USERNAME 和 PASSWORD 是否正確  
✅ 檢查 EMQX 防火牆設定  
✅ 查看 Supabase Logs 中的錯誤訊息

### Q: 訊息一直重試？
✅ 檢查 Supabase Edge Function 是否正常運行  
✅ 檢查 EMQX Webhook 是否觸發  
✅ 檢查網路連接

---

**文檔版本**: 1.0  
**最後更新**: 2026-03-16  
**適用於**: PUYOUNG IoT 管理系統 + EMQX Cloud
