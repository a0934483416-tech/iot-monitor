#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// WiFi 設定
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// EMQX Cloud 設定
const char* mqtt_server = "你的EMQX域名.emqxsl.com";
const int mqtt_port = 8883;  // SSL 端口
const char* mqtt_username = "你的用戶名";
const char* mqtt_password = "你的密碼";

// 設備設定
const char* DEVICE_SN = "111";

WiFiClient espClient;
PubSubClient client(espClient);

// ACK 狀態
bool ackReceived = false;
String currentMsgId = "";

// ========================================
// 1. MQTT 訊息接收回調函數
// ========================================
void callback(char* topic, byte* payload, unsigned int length) {
  Serial.println("\n📨 收到 MQTT 訊息！");
  Serial.print("   Topic: ");
  Serial.println(topic);
  
  // 轉換 Payload 為字串
  String message = "";
  for (int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  
  Serial.print("   Payload: ");
  Serial.println(message);
  
  // 解析 JSON
  StaticJsonDocument<200> doc;
  DeserializationError error = deserializeJson(doc, message);
  
  if (error) {
    Serial.print("❌ JSON 解析失敗: ");
    Serial.println(error.c_str());
    return;
  }
  
  // 提取欄位
  String msg_id = doc["msg_id"] | "";
  String status = doc["status"] | "";
  String source = doc["source"] | "";
  
  Serial.println("   解析結果:");
  Serial.println("   - msg_id: " + msg_id);
  Serial.println("   - status: " + status);
  Serial.println("   - source: " + source);
  
  // 檢查是否為當前訊息的 ACK
  if (msg_id == currentMsgId && status == "ok") {
    Serial.println("✅ 收到 ACK 確認！數據已成功保存到 Supabase！");
    ackReceived = true;
  }
}

// ========================================
// 2. 連接到 WiFi
// ========================================
void setup_wifi() {
  delay(10);
  Serial.println("\n🔌 連接到 WiFi...");
  Serial.print("   SSID: ");
  Serial.println(ssid);
  
  WiFi.begin(ssid, password);
  
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  
  Serial.println("\n✅ WiFi 連接成功！");
  Serial.print("   IP 地址: ");
  Serial.println(WiFi.localIP());
}

// ========================================
// 3. 連接到 EMQX Cloud
// ========================================
void reconnect() {
  while (!client.connected()) {
    Serial.println("\n🔌 連接到 EMQX Cloud...");
    
    // 建立連接
    String clientId = "ESP32_" + String(DEVICE_SN);
    
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("✅ MQTT 連接成功！");
      
      // 訂閱 ACK Topic
      String ackTopic = "devices/" + String(DEVICE_SN) + "/ack";
      if (client.subscribe(ackTopic.c_str())) {
        Serial.println("✅ 已訂閱 ACK Topic: " + ackTopic);
      } else {
        Serial.println("❌ 訂閱 ACK Topic 失敗！");
      }
      
    } else {
      Serial.print("❌ MQTT 連接失敗，錯誤碼: ");
      Serial.println(client.state());
      Serial.println("   5 秒後重試...");
      delay(5000);
    }
  }
}

// ========================================
// 4. 發送數據並等待 ACK
// ========================================
void sendDataWithAck() {
  // 生成唯一訊息 ID
  currentMsgId = "esp32_" + String(DEVICE_SN) + "_" + String(millis());
  
  // 模擬溫度數據
  float temperature = 20.0 + random(0, 100) / 10.0;
  
  // 建立 JSON Payload
  StaticJsonDocument<200> doc;
  doc["sn"] = DEVICE_SN;
  doc["value"] = temperature;
  doc["msg_id"] = currentMsgId;
  
  String payload;
  serializeJson(doc, payload);
  
  // 發布到數據 Topic
  String dataTopic = "devices/" + String(DEVICE_SN) + "/data";
  
  Serial.println("\n📤 發送測試數據...");
  Serial.println("   設備 SN: " + String(DEVICE_SN));
  Serial.println("   溫度: " + String(temperature) + "°C");
  Serial.println("   訊息 ID: " + currentMsgId);
  Serial.println("   Topic: " + dataTopic);
  Serial.println("   Payload: " + payload);
  
  if (client.publish(dataTopic.c_str(), payload.c_str())) {
    Serial.println("✅ 數據已發送！");
  } else {
    Serial.println("❌ 數據發送失敗！");
    return;
  }
  
  // 等待 ACK（最多 30 秒）
  Serial.println("\n⏳ 等待 ACK 確認...");
  unsigned long startTime = millis();
  ackReceived = false;
  
  while (!ackReceived && (millis() - startTime < 30000)) {
    client.loop();  // ← 關鍵！處理接收的訊息
    delay(100);
  }
  
  if (!ackReceived) {
    Serial.println("❌ 30 秒內未收到 ACK");
  }
}

// ========================================
// 5. 初始化
// ========================================
void setup() {
  Serial.begin(115200);
  
  Serial.println("\n\n");
  Serial.println("========================================");
  Serial.println("   ESP32 MQTT ACK 測試程式");
  Serial.println("========================================");
  
  // 連接 WiFi
  setup_wifi();
  
  // 設定 MQTT
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(callback);  // ← 設定回調函數
  
  // 連接到 EMQX
  reconnect();
  
  Serial.println("\n⏰ 等待 10 秒後發送第一筆測試數據...");
  delay(10000);
}

// ========================================
// 6. 主循環
// ========================================
void loop() {
  // 確保 MQTT 連接
  if (!client.connected()) {
    reconnect();
  }
  client.loop();  // ← 必須不斷調用！
  
  // 每 60 秒發送一次數據
  static unsigned long lastSendTime = 0;
  if (millis() - lastSendTime > 60000) {
    sendDataWithAck();
    lastSendTime = millis();
  }
}
