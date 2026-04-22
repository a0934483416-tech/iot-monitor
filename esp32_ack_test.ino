/*
 * PUYOUNG IoT - ESP32 ACK 測試代碼
 * 用於測試數據確認機制
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ========== WiFi 設定 ==========
const char* ssid = "你的WiFi名稱";        // 修改這裡
const char* password = "你的WiFi密碼";     // 修改這裡

// ========== EMQX Cloud 設定 ==========
const char* mqtt_server = "你的EMQX地址.emqxsl.com";  // 修改這裡，例如：2901f11.ala.cn-shenzhen-1.emqxsl.cn
const int mqtt_port = 8883;               // 8883=TLS, 1883=非加密
const char* mqtt_username = "你的用戶名";  // 修改這裡
const char* mqtt_password = "你的密碼";    // 修改這裡
const char* device_sn = "12345";          // 修改這裡（必須是 PUYOUNG 中已創建的設備）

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
      Serial.println("\n✅✅✅ ACK 確認成功！✅✅✅");
      Serial.print("   響應時間: ");
      Serial.print(ackTime);
      Serial.println(" ms");
    }
  }
}

// ========== 初始化 ==========
void setup() {
  Serial.begin(115200);
  delay(2000);
  
  Serial.println("\n\n========================================");
  Serial.println("   PUYOUNG IoT ACK 測試程式");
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
    Serial.print("   IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n❌ WiFi 連接失敗");
    Serial.println("請檢查 WiFi 名稱和密碼");
    while(1) delay(1000);
  }
  
  // 設定 MQTT
  espClient.setInsecure();  // 不驗證證書
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  client.setBufferSize(512);
  
  Serial.println("\n正在連接 EMQX Cloud...");
  reconnect();
  
  Serial.println("\n========================================");
  Serial.println("   準備就緒！");
  Serial.println("   等待 10 秒後發送第一筆測試數據...");
  Serial.println("========================================\n");
}

// ========== MQTT 重連 ==========
void reconnect() {
  int attempts = 0;
  while (!client.connected() && attempts < 5) {
    Serial.print("嘗試連接 EMQX... ");
    
    String clientId = "ESP32_Test_" + String(device_sn);
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("✅ 已連接!");
      
      // 訂閱 ACK Topic
      String ackTopic = "devices/" + String(device_sn) + "/ack";
      if (client.subscribe(ackTopic.c_str(), 1)) {
        Serial.print("✅ 已訂閱: ");
        Serial.println(ackTopic);
      } else {
        Serial.println("❌ 訂閱失敗");
      }
      
    } else {
      Serial.print("❌ 失敗 rc=");
      Serial.println(client.state());
      Serial.println("   錯誤碼說明:");
      Serial.println("   -4: 連接超時");
      Serial.println("   -3: 連接斷開");
      Serial.println("   -2: 網路失敗");
      Serial.println("   5: 認證失敗（檢查用戶名/密碼）");
      attempts++;
      if (attempts < 5) {
        Serial.println("   5 秒後重試...");
        delay(5000);
      }
    }
  }
  
  if (!client.connected()) {
    Serial.println("\n❌ 無法連接到 EMQX，請檢查:");
    Serial.println("   1. EMQX 地址是否正確");
    Serial.println("   2. 用戶名和密碼是否正確");
    Serial.println("   3. 端口是否正確（8883/1883）");
    while(1) delay(1000);
  }
}

// ========== 主循環 ==========
void loop() {
  if (!client.connected()) {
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
    
    // 生成測試數據
    float temperature = random(200, 300) / 10.0;
    
    // 組成 JSON
    StaticJsonDocument<256> doc;
    doc["temperature"] = temperature;
    doc["msg_id"] = lastMsgId;
    doc["device_sn"] = device_sn;
    
    String payload;
    serializeJson(doc, payload);
    
    // 發送
    String topic = "devices/" + String(device_sn) + "/data";
    
    Serial.println("\n========================================");
    Serial.println("📤 發送測試數據");
    Serial.println("========================================");
    Serial.println("Topic: " + topic);
    Serial.println("Payload: " + payload);
    Serial.println("msg_id: " + lastMsgId);
    Serial.println("溫度: " + String(temperature) + "°C");
    
    if (client.publish(topic.c_str(), payload.c_str(), true)) {
      sendTime = millis();
      Serial.println("\n✅ 發送成功！");
      Serial.println("等待 ACK 確認...");
      Serial.println("（如果 30 秒內收到 ACK，表示功能正常）");
    } else {
      Serial.println("\n❌ 發送失敗");
    }
    Serial.println("========================================\n");
  }
  
  // 檢查 ACK 超時
  if (!ackReceived && lastMsgId != "" && (now - sendTime > 30000)) {
    Serial.println("\n⚠️  警告：30 秒內未收到 ACK");
    Serial.println("可能原因:");
    Serial.println("1. Supabase 環境變數未設定");
    Serial.println("2. EMQX Webhook 未配置");
    Serial.println("3. 網路延遲");
    Serial.println("請檢查 Supabase Logs\n");
    lastMsgId = "";  // 重置，避免重複警告
  }
  
  delay(100);
}
