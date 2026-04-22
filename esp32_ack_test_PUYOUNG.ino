/*
 * PUYOUNG IoT - ESP32 ACK 測試代碼
 * 設備 SN: 111
 * 已預先配置好 EMQX Cloud 設定
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ========== WiFi 設定 ==========
const char* ssid = "你的WiFi名稱";        // ⭐ 只需修改這裡
const char* password = "你的WiFi密碼";     // ⭐ 只需修改這裡

// ========== EMQX Cloud 設定（已配置好） ==========
const char* mqtt_server = "sc1260cc.ala.asia-southeast1.emqxsl.com";
const int mqtt_port = 8883;
const char* mqtt_username = "PUYOUNG";
const char* mqtt_password = "42971843";
const char* device_sn = "111";

// ========== MQTT 客戶端 ==========
#include <WiFiClientSecure.h>
WiFiClientSecure espClient;
PubSubClient client(espClient);

// ========== ACK 追蹤 ==========
String lastMsgId = "";
bool ackReceived = false;
unsigned long sendTime = 0;

// ========== 生成訊息 ID ==========
String generateMsgId() {
  return String(device_sn) + "_" + String(millis());
}

// ========== MQTT 回調（接收 ACK） ==========
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.print("\n📩 收到訊息 [");
  Serial.print(topic);
  Serial.print("]: ");
  
  String message = "";
  for (unsigned int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  Serial.println(message);
  
  // 解析 ACK
  StaticJsonDocument<256> doc;
  DeserializationError error = deserializeJson(doc, message);
  
  if (!error) {
    String msgId = doc["msg_id"].as<String>();
    String status = doc["status"].as<String>();
    
    Serial.println("   msg_id: " + msgId);
    Serial.println("   status: " + status);
    
    if (msgId == lastMsgId && status == "ok") {
      ackReceived = true;
      unsigned long ackTime = millis() - sendTime;
      Serial.println("\n🎉🎉🎉 ACK 確認成功！🎉🎉🎉");
      Serial.print("   響應時間: ");
      Serial.print(ackTime);
      Serial.println(" ms");
      Serial.println("   ✅ 數據已成功保存到 PUYOUNG 系統！");
    }
  }
}

// ========== 初始化 ==========
void setup() {
  Serial.begin(115200);
  delay(2000);
  
  Serial.println("\n\n========================================");
  Serial.println("   PUYOUNG IoT ACK 測試程式");
  Serial.println("   設備 SN: 111");
  Serial.println("========================================\n");
  
  // 連接 WiFi
  Serial.print("正在連接 WiFi: ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);
  
  int retry = 0;
  while (WiFi.status() != WL_CONNECTED && retry < 30) {
    delay(500);
    Serial.print(".");
    retry++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ WiFi 已連接");
    Serial.print("   IP 地址: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n❌ WiFi 連接失敗");
    Serial.println("⚠️  請檢查 WiFi 名稱和密碼");
    Serial.println("⚠️  程式將在 30 秒後自動重啟...");
    delay(30000);
    ESP.restart();
  }
  
  // 設定 MQTT
  espClient.setInsecure();  // 不驗證證書
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  client.setBufferSize(512);
  
  Serial.println("\n正在連接 EMQX Cloud...");
  Serial.print("伺服器: ");
  Serial.println(mqtt_server);
  Serial.print("端口: ");
  Serial.println(mqtt_port);
  
  reconnect();
  
  Serial.println("\n========================================");
  Serial.println("   ✅ 準備就緒！");
  Serial.println("   等待 10 秒後發送第一筆測試數據...");
  Serial.println("========================================\n");
}

// ========== MQTT 重連 ==========
void reconnect() {
  int attempts = 0;
  while (!client.connected() && attempts < 5) {
    Serial.print("嘗試連接 EMQX (");
    Serial.print(attempts + 1);
    Serial.print("/5)... ");
    
    String clientId = "ESP32_PUYOUNG_" + String(device_sn) + "_" + String(random(1000, 9999));
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("✅ 已連接!");
      
      // 訂閱 ACK Topic
      String ackTopic = "devices/" + String(device_sn) + "/ack";
      if (client.subscribe(ackTopic.c_str(), 1)) {
        Serial.print("✅ 已訂閱 ACK Topic: ");
        Serial.println(ackTopic);
      } else {
        Serial.println("❌ 訂閱 ACK Topic 失敗");
      }
      
    } else {
      Serial.print("❌ 失敗 rc=");
      Serial.println(client.state());
      
      switch (client.state()) {
        case -4:
          Serial.println("   原因: 連接超時");
          break;
        case -3:
          Serial.println("   原因: 連接斷開");
          break;
        case -2:
          Serial.println("   原因: 網路失敗");
          break;
        case 5:
          Serial.println("   原因: 認證失敗（用戶名或密碼錯誤）");
          Serial.println("   ⚠️  請檢查 EMQX 認證設定");
          break;
        default:
          Serial.println("   原因: 未知錯誤");
      }
      
      attempts++;
      if (attempts < 5) {
        Serial.println("   5 秒後重試...");
        delay(5000);
      }
    }
  }
  
  if (!client.connected()) {
    Serial.println("\n❌❌❌ 無法連接到 EMQX Cloud ❌❌❌");
    Serial.println("\n請檢查:");
    Serial.println("1. EMQX 伺服器地址是否正確");
    Serial.println("2. EMQX 用戶名和密碼是否正確");
    Serial.println("3. 網路連接是否正常");
    Serial.println("4. EMQX Cloud 部署是否正常運行");
    Serial.println("\n程式將在 30 秒後自動重啟...");
    delay(30000);
    ESP.restart();
  }
}

// ========== 主循環 ==========
void loop() {
  if (!client.connected()) {
    Serial.println("\n⚠️  MQTT 連接斷開，正在重連...");
    reconnect();
  }
  client.loop();
  
  // 每 30 秒發送一次測試數據
  static unsigned long lastSend = 0;
  unsigned long now = millis();
  
  if (now - lastSend > 30000) {
    lastSend = now;
    
    // 重置 ACK 狀態
    ackReceived = false;
    lastMsgId = generateMsgId();
    
    // 生成測試溫度數據（20.0 ~ 30.0°C）
    float temperature = random(200, 300) / 10.0;
    
    // 組成 JSON（包含 msg_id）
    StaticJsonDocument<256> doc;
    doc["temperature"] = temperature;
    doc["msg_id"] = lastMsgId;
    doc["device_sn"] = device_sn;
    doc["timestamp"] = millis();
    
    String payload;
    serializeJson(doc, payload);
    
    // 發送到 EMQX
    String topic = "devices/" + String(device_sn) + "/data";
    
    Serial.println("\n========================================");
    Serial.println("📤 發送測試數據到 PUYOUNG");
    Serial.println("========================================");
    Serial.println("📍 Topic: " + topic);
    Serial.println("📦 Payload: " + payload);
    Serial.println("🆔 msg_id: " + lastMsgId);
    Serial.println("🌡️  溫度: " + String(temperature) + "°C");
    
    if (client.publish(topic.c_str(), payload.c_str(), true)) {
      sendTime = millis();
      Serial.println("\n✅ 發送成功！");
      Serial.println("⏳ 等待 ACK 確認中...");
      Serial.println("   （如果在 10 秒內收到 ACK，表示功能正常）");
    } else {
      Serial.println("\n❌ 發送失敗");
      Serial.println("⚠️  請檢查 MQTT 連接狀態");
    }
    Serial.println("========================================\n");
  }
  
  // 檢查 ACK 超時（30 秒）
  if (!ackReceived && lastMsgId != "" && (now - sendTime > 30000)) {
    Serial.println("\n⚠️⚠️⚠️ 警告：30 秒內未收到 ACK ⚠️⚠️⚠️");
    Serial.println("\n可能原因:");
    Serial.println("1. ❌ Supabase 環境變數未正確設定");
    Serial.println("2. ❌ EMQX Webhook 規則未正確配置");
    Serial.println("3. ⏰ 網路延遲過高");
    Serial.println("4. ❌ Supabase Edge Function 部署失敗");
    Serial.println("\n建議操作:");
    Serial.println("📋 前往 Supabase Dashboard → Edge Functions → Logs");
    Serial.println("🔍 搜尋關鍵字: [MQTT ACK]");
    Serial.println("📊 查看是否有錯誤訊息");
    Serial.println("\n下一筆數據將在 30 秒後發送...\n");
    lastMsgId = "";  // 重置，避免重複警告
  }
  
  // 顯示狀態指示器
  static unsigned long lastBlink = 0;
  if (now - lastBlink > 1000) {
    lastBlink = now;
    if (!ackReceived && lastMsgId != "") {
      Serial.print("⏳");  // 等待 ACK 中
    }
  }
  
  delay(100);
}
