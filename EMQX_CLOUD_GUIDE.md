# ☁️ EMQX Cloud 雲端服務集成指南

本指南將一步一步教您如何使用 EMQX Cloud 雲端 MQTT 服務連接到 PUYOUNG IoT 系統。

---

## 🎯 為什麼選擇 EMQX Cloud？

✅ **無需自建伺服器** - 完全託管服務  
✅ **全球部署** - 多個區域可選（包含台灣/香港）  
✅ **自動擴展** - 根據設備數量自動調整  
✅ **高可用性** - 99.99% SLA 保證  
✅ **免費試用** - 提供免費方案（14 天試用）  

---

## 📋 步驟一：註冊 EMQX Cloud 帳號

### 1. 前往 EMQX Cloud 官網

打開瀏覽器訪問：
```
https://www.emqx.com/zh/cloud
```

或直接訪問控制台：
```
https://cloud.emqx.com/console/
```

### 2. 註冊帳號

點擊「免費試用」或「註冊」按鈕

**方式一：使用 Email 註冊**
- 輸入您的 Email
- 設定密碼
- 接收驗證郵件並驗證

**方式二：使用 Google/GitHub 帳號**
- 點擊對應的社交登入按鈕
- 授權登入

### 3. 登入控制台

註冊完成後，您會進入 EMQX Cloud 控制台首頁。

---

## 🚀 步驟二：創建 MQTT 部署（Deployment）

### 1. 創建新部署

點擊頁面上的 **「新建部署」** 或 **「Create Deployment」** 按鈕

### 2. 選擇方案

EMQX Cloud 提供三種方案：

| 方案 | 適用場景 | 價格 | 建議 |
|------|----------|------|------|
| **Serverless** | 測試、小型項目 | 按量計費 | ⭐ 開發測試推薦 |
| **Professional** | 生產環境 | 按月計費 | 生產環境推薦 |
| **BYOC** | 企業級 | 自定義 | 大型企業 |

**推薦選擇**：
- 測試階段：**Serverless（免費額度）**
- 正式使用：**Professional（標準版）**

### 3. 配置部署參數

#### 選擇 Serverless（測試推薦）

1. **部署名稱**: 輸入 `puyoung-iot`
2. **區域**: 選擇 `ap-southeast-1 (新加坡)` 或 `ap-east-1 (香港)`
3. **點擊「立即部署」**

#### 或選擇 Professional（生產推薦）

1. **部署名稱**: 輸入 `puyoung-iot-prod`
2. **版本**: 選擇 `EMQX 5.x` （最新版本）
3. **區域**: 選擇離您最近的區域
   - `ap-southeast-1` - 新加坡
   - `ap-east-1` - 香港  
   - `ap-northeast-1` - 日本東京
4. **規格**: 
   - 小型項目：1000 連接 / 1000 TPS
   - 中型項目：5000 連接 / 5000 TPS
5. **點擊「立即部署」**

### 4. 等待部署完成

- Serverless：約 1-2 分鐘
- Professional：約 5-10 分鐘

部署完成後，狀態會變成 **「執行中」** 或 **"Running"**

---

## 🔐 步驟三：設定認證（Authentication）

### 1. 進入部署詳情

點擊剛創建的部署名稱，進入詳情頁面

### 2. 查看連接資訊

在「概覽」頁面，記下以下重要資訊：

```
連接地址 (Broker Address): xxxxx.emqxsl.com  (Serverless)
                           xxxxx.emqx.cloud   (Professional)
連接端口:
  - MQTT: 8883 (TLS/SSL)
  - MQTTS: 8883
  - WebSocket: 8084
  - WebSockets: 8084
```

⚠️ **重要**: EMQX Cloud 預設使用 **TLS 加密連接**！

### 3. 創建認證憑證

#### 點擊左側選單「認證」或「Authentication」

#### 添加設備憑證

點擊「添加」按鈕，填寫：

| 欄位 | 值 | 範例 |
|------|-----|------|
| **Username** | 設備標識或用戶名 | `puyoung_user` 或 `device_12345` |
| **Password** | 設備密碼 | `your_secure_password_123` |
| **備註** | 說明 | `PUYOUNG 測試設備` |

⭐ **建議**：
- 為每個設備/用戶創建獨立的憑證
- 使用強密碼（至少 12 位，包含字母數字符號）
- 記錄好憑證資訊

#### 範例憑證配置

```
設備 1:
Username: device_sn_12345
Password: Abc123456!@#

設備 2:
Username: device_sn_67890
Password: Xyz789012!@#

用戶憑證（用於 PUYOUNG 系統）:
Username: your_puyoung_username
Password: YourSecurePass123!
```

---

## 🔗 步驟四：配置 Webhook 數據集成

### 1. 進入數據集成

點擊左側選單 **「數據集成」** 或 **"Data Integration"**

### 2. 創建 Webhook

#### 步驟 A: 創建 Connector（連接器）

1. 點擊 **「Connectors」** 標籤
2. 點擊 **「+ New Connector」**
3. 選擇 **「HTTP Server」**

填寫以下資訊：

| 欄位 | 值 |
|------|-----|
| **Name** | `supabase_webhook` |
| **URL** | `https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook` |
| **Method** | `POST` |
| **Headers** | `Content-Type: application/json` |

點擊 **「Test」** 測試連接，應該顯示 ✅ 成功

點擊 **「Create」** 保存

#### 步驟 B: 創建 Rule（規則）

1. 點擊 **「Rules」** 標籤
2. 點擊 **「+ New Rule」**

**配置規則**：

**Rule ID**: `forward_to_supabase`

**SQL 語句**:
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

**說明**：
- `devices/+/data` 匹配所有 `devices/任意SN/data` 主題
- 例如：`devices/12345/data`、`devices/ABC/data`

#### 步驟 C: 添加 Action（動作）

在規則下方，點擊 **「Add Action」**

1. **Action Type**: 選擇 `HTTP Server` (Connector)
2. **Connector**: 選擇剛創建的 `supabase_webhook`
3. **Method**: `POST`
4. **Body**: 填寫以下 JSON 模板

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

5. 點擊 **「Create」** 保存

### 3. 啟用規則

確保規則狀態為 **「已啟用」** 或 **"Enabled"**

---

## 🧪 步驟五：測試連接

### 方法一：使用 EMQX Cloud 控制台測試

#### 1. 進入 WebSocket 客戶端

在部署詳情頁，點擊頂部的 **「WebSocket 客戶端」** 或 **"WebSocket Client"** 按鈕

#### 2. 連接到 Broker

填寫連接資訊：
- **Host**: 自動填入
- **Port**: `8084` (WebSocket with TLS)
- **Client ID**: `test_client_001`
- **Username**: 您設定的認證用戶名
- **Password**: 您設定的認證密碼
- **SSL/TLS**: 開啟 ✅

點擊 **「Connect」**，連接成功後狀態變為綠色 🟢

#### 3. 發布測試消息

在「Publish」區域填寫：

| 欄位 | 值 |
|------|-----|
| **Topic** | `devices/12345/data` |
| **Payload** | `{"temperature":25.5,"humidity":60}` |
| **QoS** | `1` |

點擊 **「Publish」** 發送

#### 4. 檢查結果

前往 Supabase Dashboard → Edge Functions → Logs

應該看到類似的日誌：
```
[MQTT Webhook] 收到 EMQX 數據
[MQTT Webhook] 設備 SN: 12345
[MQTT Webhook] 提取的數值: 25.5
[MQTT Webhook] 已保存歷史記錄
```

---

### 方法二：使用 MQTTX 桌面客戶端

#### 1. 下載 MQTTX

訪問 [https://mqttx.app/](https://mqttx.app/) 下載並安裝

#### 2. 創建新連接

點擊 **「New Connection」**

填寫以下資訊：

| 欄位 | 值 | 範例 |
|------|-----|------|
| **Name** | `PUYOUNG Cloud Test` | - |
| **Client ID** | `device_sn_12345` | - |
| **Host** | `mqtts://xxxxx.emqxsl.com` | ⚠️ 注意是 **mqtts://** |
| **Port** | `8883` | - |
| **Username** | 您的認證用戶名 | `puyoung_user` |
| **Password** | 您的認證密碼 | `your_password` |
| **SSL/TLS** | ✅ 啟用 | - |
| **SSL Secure** | ✅ CA signed server | 或選擇 Self signed |

#### 3. 連接

點擊右上角 **「Connect」** 按鈕

連接成功後，狀態變為 **「Connected」** 🟢

#### 4. 發送測試數據

在下方的發送區域：

| 欄位 | 值 |
|------|-----|
| **Topic** | `devices/12345/data` |
| **Payload** | `{"temperature":26.8,"humidity":55}` |
| **QoS** | `1` |

點擊發送按鈕 ➤

#### 5. 驗證

1. 檢查 Supabase Logs（應該看到 Webhook 日誌）
2. 登入 PUYOUNG 系統
3. 進入「項目監控」
4. 查看設備 `12345` 的狀態（應該是 ONLINE）

---

### 方法三：使用 Python 測試腳本

創建一個新的測試腳本 `test_emqx_cloud.py`：

```python
import paho.mqtt.client as mqtt
import json
import time
import ssl

# ========== 配置區域 ==========
BROKER = "xxxxx.emqxsl.com"  # 替換為您的 EMQX Cloud 地址
PORT = 8883  # TLS 端口
USERNAME = "your_username"  # 認證用戶名
PASSWORD = "your_password"  # 認證密碼
DEVICE_SN = "12345"
CLIENT_ID = f"device_sn_{DEVICE_SN}"
# ==============================

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print("✅ 成功連接到 EMQX Cloud!")
    else:
        print(f"❌ 連接失敗，錯誤碼: {rc}")

def on_publish(client, userdata, mid):
    print(f"📤 消息已發送 (mid: {mid})")

# 創建客戶端
client = mqtt.Client(CLIENT_ID)
client.username_pw_set(USERNAME, PASSWORD)
client.on_connect = on_connect
client.on_publish = on_publish

# 配置 TLS/SSL
client.tls_set(cert_reqs=ssl.CERT_REQUIRED, tls_version=ssl.PROTOCOL_TLS)

# 連接到 EMQX Cloud
print(f"🔌 正在連接到 {BROKER}:{PORT}...")
client.connect(BROKER, PORT, 60)
client.loop_start()

# 等待連接
time.sleep(2)

# 發送測試數據
for i in range(3):
    payload = json.dumps({
        "temperature": round(20 + i * 2.5, 1),
        "humidity": round(50 + i * 5, 1)
    })
    
    topic = f"devices/{DEVICE_SN}/data"
    result = client.publish(topic, payload, qos=1)
    
    print(f"📊 第 {i+1} 次發送: {payload}")
    time.sleep(5)

print("✅ 測試完成！")
client.loop_stop()
client.disconnect()
```

**運行測試**：
```bash
# 安裝依賴
pip install paho-mqtt

# 運行測試
python test_emqx_cloud.py
```

---

## 📱 步驟六：設備端代碼（生產環境）

### Arduino / ESP32（使用 TLS）

```cpp
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// WiFi 設定
const char* ssid = "您的WiFi名稱";
const char* password = "您的WiFi密碼";

// EMQX Cloud 設定
const char* mqtt_server = "xxxxx.emqxsl.com";  // EMQX Cloud 地址
const int mqtt_port = 8883;  // TLS 端口
const char* mqtt_username = "your_username";
const char* mqtt_password = "your_password";
const char* device_sn = "12345";

// TLS 根證書（EMQX Cloud 使用 Let's Encrypt）
const char* root_ca = \
"-----BEGIN CERTIFICATE-----\n" \
"MIIFFjCCAv6gAwIBAgIRAJErCErPDBinU/bWLiWnX1owDQYJKoZIhvcNAQELBQAw\n" \
"TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh\n" \
"cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMjAwOTA0MDAwMDAw\n" \
"WhcNMjUwOTE1MTYwMDAwWjAyMQswCQYDVQQGEwJVUzEWMBQGA1UEChMNTGV0J3Mg\n" \
"RW5jcnlwdDELMAkGA1UEAxMCUjMwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEK\n" \
"AoIBAQC7AhUozPaglNMPEuyNVZLD+ILxmaZ6QoinXSaqtSu5xUyxr45r+XXIo9cP\n" \
"R5QUVTVXjJ6oojkZ9YI8QqlObvU7wy7bjcCwXPNZOOftz2nwWgsbvsCUJCWH+jdx\n" \
"sxPnHKzhm+/b5DtFUkWWqcFTzjTIUu61ru2P3mBw4qVUq7ZtDpelQDRrK9O8Zutm\n" \
"NHz6a4uPVymZ+DAXXbpyb/uBxa3Shlg9F8fnCbvxK/eG3MHacV3URuPMrSXBiLxg\n" \
"Z3Vms/EY96Jc5lP/Ooi2R6X/ExjqmAl3P51T+c8B5fWmcBcUr2Ok/5mzk53cU6cG\n" \
"/kiFHaFpriV1uxPMUgP17VGhi9sVAgMBAAGjggEIMIIBBDAOBgNVHQ8BAf8EBAMC\n" \
"AYYwHQYDVR0lBBYwFAYIKwYBBQUHAwIGCCsGAQUFBwMBMBIGA1UdEwEB/wQIMAYB\n" \
"Af8CAQAwHQYDVR0OBBYEFBQusxe3WFbLrlAJQOYfr52LFMLGMB8GA1UdIwQYMBaA\n" \
"FHm0WeZ7tuXkAXOACIjIGlj26ZtuMDIGCCsGAQUFBwEBBCYwJDAiBggrBgEFBQcw\n" \
"AoYWaHR0cDovL3gxLmkubGVuY3Iub3JnLzAnBgNVHR8EIDAeMBygGqAYhhZodHRw\n" \
"Oi8veDEuYy5sZW5jci5vcmcvMCIGA1UdIAQbMBkwCAYGZ4EMAQIBMA0GCysGAQQB\n" \
"gt8TAQEBMA0GCSqGSIb3DQEBCwUAA4ICAQCFyk5HPqP3hUSFvNVneLKYY611TR6W\n" \
"PTNlclQtgaDqw+34IL9fzLdwALduO/ZelN7kIJ+m74uyA+eitRY8kc607TkC53wl\n" \
"ikfmZW4/RvTZ8M6UK+5UzhK8jCdLuMGYL6KvzXGRSgi3yLgjewQtCPkIVz6D2QQz\n" \
"CkcheAmCJ8MqyJu5zlzyZMjAvnnAT45tRAxekrsu94sQ4egdRCnbWSDtY7kh+BIm\n" \
"lJNXoB1lBMEKIq4QDUOXoRgffuDghje1WrG9ML+Hbisq/yFOGwXD9RiX8F6sw6W4\n" \
"avAuvDszue5L3sz85K+EC4Y/wFVDNvZo4TYXao6Z0f+lQKc0t8DQYzk1OXVu8rp2\n" \
"yJMC6alLbBfODALZvYH7n7do1AZls4I9d1P4jnkDrQoxB3UqQ9hVl3LEKQ73xF1O\n" \
"yK5GhDDX8oVfGKF5u+decIsH4YaTw7mP3GFxJSqv3+0lUFJoi5Lc5da149p90Ids\n" \
"hCExroL1+7mryIkXPeFM5TgO9r0rvZaBFOvV2z0gp35Z0+L4WPlbuEjN/lxPFin+\n" \
"HlUjr8gRsI3qfJOQFy/9rKIJR0Y/8Omwt/8oTWgy1mdeHmmjk7j1nYsvC9JSQ6Zv\n" \
"MldlTTKB3zhThV1+XWYp6rjd5JW1zbVWEkLNxE7GJThEUG3szgBVGP7pSWTUTsqX\n" \
"nLRbwHOoq7hHwg==\n" \
"-----END CERTIFICATE-----\n";

WiFiClientSecure espClient;
PubSubClient client(espClient);

void setup() {
  Serial.begin(115200);
  
  // 連接 WiFi
  WiFi.begin(ssid, password);
  Serial.print("連接 WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\n✅ WiFi 已連接!");
  
  // 設定 TLS 證書
  espClient.setCACert(root_ca);
  
  // 設定 MQTT
  client.setServer(mqtt_server, mqtt_port);
  
  // 連接到 EMQX Cloud
  reconnect();
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("連接到 EMQX Cloud...");
    
    String clientId = "device_sn_" + String(device_sn);
    
    if (client.connect(clientId.c_str(), mqtt_username, mqtt_password)) {
      Serial.println("✅ 已連接!");
    } else {
      Serial.print("❌ 失敗, rc=");
      Serial.print(client.state());
      Serial.println(" 5秒後重試");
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
  static unsigned long lastSend = 0;
  if (millis() - lastSend > 60000) {
    lastSend = millis();
    
    // 讀取感測器（這裡使用隨機值示範）
    float temp = random(200, 300) / 10.0;
    float hum = random(400, 700) / 10.0;
    
    // 建立 JSON
    StaticJsonDocument<200> doc;
    doc["temperature"] = temp;
    doc["humidity"] = hum;
    
    String payload;
    serializeJson(doc, payload);
    
    // 發布
    String topic = "devices/" + String(device_sn) + "/data";
    if (client.publish(topic.c_str(), payload.c_str())) {
      Serial.println("📤 已發送: " + payload);
    }
  }
}
```

---

## 🔍 步驟七：監控與驗證

### 1. EMQX Cloud 控制台監控

在部署詳情頁查看：

**監控指標**:
- 當前連接數
- 消息發送/接收速率
- 規則執行次數
- Webhook 調用統計

**日誌**:
- 點擊「日誌」查看連接和消息日誌
- 可以看到設備連接/斷開事件

### 2. Supabase 日誌

前往 `Edge Functions` → `Logs`

搜尋 `[MQTT Webhook]` 關鍵字

### 3. PUYOUNG 前端

登入系統查看：
- 項目監控：設備實時狀態
- 歷史查詢：數據記錄
- 設備管理：在線狀態

---

## 💡 重要提示

### 連接資訊總結

```yaml
# EMQX Cloud 連接參數
Broker: xxxxx.emqxsl.com (或 .emqx.cloud)
Port: 8883 (MQTT over TLS)
Protocol: mqtts://
Username: 您設定的認證用戶名
Password: 您設定的認證密碼
SSL/TLS: 必須啟用 ✅
Client ID: device_sn_{設備SN}
Topic: devices/{設備SN}/data
QoS: 1
```

### 安全性建議

1. ✅ **始終使用 TLS 加密** (Port 8883)
2. ✅ **為每個設備創建獨立憑證**
3. ✅ **使用強密碼**
4. ✅ **定期輪換密碼**
5. ✅ **啟用 IP 白名單**（在 EMQX Cloud 控制台設定）

### 成本優化

**Serverless 方案**:
- 免費額度：100 萬消息/月
- 超出後按量計費
- 適合測試和小型項目

**Professional 方案**:
- 按月固定費用
- 包含一定消息量
- 適合生產環境

---

## 🐛 常見問題

### Q1: 連接失敗，錯誤碼 5

**原因**: 認證失敗

**解決**:
1. 檢查 Username 和 Password 是否正確
2. 確認憑證已在 EMQX Cloud 中創建
3. 檢查是否有拼寫錯誤

---

### Q2: 無法使用 TLS 連接

**原因**: 證書問題

**解決**:
- ESP32: 確保已設置 CA 證書
- Python: 使用 `tls_set(cert_reqs=ssl.CERT_REQUIRED)`
- MQTTX: 選擇 "CA signed server"

---

### Q3: Webhook 沒有��觸發

**檢查步驟**:
1. 確認規則狀態為「已啟用」
2. 檢查 Topic 是否匹配規則
3. 查看 EMQX Cloud 日誌中的錯誤
4. 測試 Webhook URL 是否可訪問

---

### Q4: Serverless 連接限制

**Serverless 限制**:
- 最多 100 個並發連接
- 消息大小限制 1 MB
- 消息保留時間 1 小時

**解決**: 升級到 Professional 方案

---

## 📞 獲取幫助

### EMQX Cloud 支援

- 文檔: https://docs.emqx.com/zh/cloud/latest/
- 工單: 控制台 → 支援 → 提交工單
- 社區: https://askemq.com/

### PUYOUNG 系統支援

如果數據沒有正確顯示：
1. 檢查 Supabase Logs
2. 確認設備已在系統中創建
3. 驗證 Username 匹配

---

## ✅ 完成檢查清單

確認以下所有步驟都已完成：

- [ ] 已註冊 EMQX Cloud 帳號
- [ ] 已創建部署（Serverless 或 Professional）
- [ ] 已設定設備認證憑證
- [ ] 已配置 Webhook Connector
- [ ] 已創建數據轉發規則
- [ ] 已測試連接（WebSocket Client 或 MQTTX）
- [ ] Webhook 成功調用（查看 Supabase Logs）
- [ ] 數據顯示在 PUYOUNG 前端
- [ ] 設備狀態顯示為 ONLINE

---

## 🎉 恭喜！

您已成功完成 EMQX Cloud 與 PUYOUNG 的集成！

現在您的 IoT 設備可以通過全球雲端 MQTT 服務將數據安全地傳送到系統了！

### 下一步

1. 部署更多設備
2. 配置告警規則
3. 設置 Slack 通報
4. 查看歷史數據分析
5. 創建自定義儀表板

祝您使用愉快！🚀

---

**文檔版本**: 1.0  
**最後更新**: 2026-03-14  
**適用於**: EMQX Cloud (Serverless & Professional)
