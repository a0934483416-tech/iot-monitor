# 🚀 PUYOUNG IoT - MQTT ACK 完整配置指南

## 📐 系統架構

```
ESP32 設備
   ↓ 發送數據（devices/111/data）
EMQX Cloud
   ↓ Webhook 觸發
Supabase Edge Function
   ↓ 保存數據到 Supabase
   ↓ 使用 EMQX REST API 發送 ACK
EMQX Cloud
   ↓ MQTT 推送（devices/111/ack）
ESP32 設備（收到 OK 確認）✅
```

---

## 🎯 配置步驟

### **步驟 1：配置 Supabase 環境變數**

1. 登入 **Supabase Dashboard**
2. 前往 **Settings → Vault**
3. 確認以下環境變數已設定（✅ 您已完成）：

```
EMQX_BROKER = sc1260cc.ala.asia-southeast1.emqxsl.com
EMQX_PORT = 8883
EMQX_USERNAME = PUYOUNG
EMQX_PASSWORD = 42971843
```

4. **重新部署 Edge Function**（重要！）
   - 前往 **Edge Functions → make-server-58cb0914**
   - 點擊 **Redeploy**
   - 等待部署完成（約 1-2 分鐘）

---

### **步驟 2：獲取 Supabase Project ID**

1. 查看瀏覽器網址列：
   ```
   https://supabase.com/dashboard/project/[這裡是您的 Project ID]
   ```
   
2. 或前往 **Settings → API**，查看 **Project URL**：
   ```
   https://xxxxxx.supabase.co
   ```
   其中 `xxxxxx` 就是 Project ID

**⚠️ 請記下您的 Project ID，下一步需要用到！**

---

### **步驟 3：配置 EMQX Cloud Webhook**

1. 登入 **EMQX Cloud 控制台**
   - 網址：https://cloud.emqx.com/

2. 選擇您的部署（PUYOUNG）

3. 左側選單 → **Data Integration**（數據集成）

4. 點擊 **Create Rule**（創建規則）

5. 填寫規則配置：

   **規則 SQL**（Rule SQL）：
   ```sql
   SELECT
     payload.temperature as temperature,
     payload.msg_id as msg_id,
     payload.device_sn as device_sn,
     clientid,
     username,
     topic,
     qos,
     timestamp
   FROM
     "devices/+/data"
   ```

6. 點擊 **Add Action**（添加動作）

7. 選擇 **Webhook** 或 **HTTP Server**

8. 填寫 Webhook 配置：

   ```
   名稱: Supabase PUYOUNG Webhook
   
   URL: https://[您的ProjectID].supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
   
   方法: POST
   
   Headers:
     Content-Type: application/json
   
   Body（選擇 JSON 格式）:
   {
     "clientid": "${clientid}",
     "username": "${username}",
     "topic": "${topic}",
     "payload": "${payload}",
     "qos": ${qos},
     "timestamp": ${timestamp}
   }
   ```

   **⚠️ 注意：將 `[您的ProjectID]` 替換為您的實際 Project ID！**

9. 點擊 **Test**（測試）按鈕
   - 如果顯示綠色 ✅，表示連接成功！
   - 如果顯示紅色 ❌，檢查 URL 是否正確

10. 點擊 **Create**（創建）

---

### **步驟 4：在 PUYOUNG 系統中創建測試設備**

1. 登入 **PUYOUNG 系統**
2. 前往 **設備管理**
3. 點擊 **新增設備**
4. 填寫資訊：
   ```
   設備名稱: ESP32測試設備
   設備 SN: 111
   設備類型: 溫度感測器
   ```
5. 點擊 **確定**

---

### **步驟 5：上傳 ESP32 代碼**

1. 使用項目中的 `/esp32_ack_test_PUYOUNG.ino` 文件

2. 修改 WiFi 設定（第 12-13 行）：
   ```cpp
   const char* ssid = "你的WiFi名稱";
   const char* password = "你的WiFi密碼";
   ```

3. 在 Arduino IDE 中：
   - 安裝必要函式庫：`PubSubClient`、`ArduinoJson`
   - 選擇開發板：ESP32 Dev Module
   - 選擇端口
   - 上傳代碼

4. 打開串口監視器（波特率 115200）

---

## ✅ 預期結果

### **ESP32 串口輸出**

```
========================================
   PUYOUNG IoT ACK 測試程式
   設備 SN: 111
========================================

正在連接 WiFi: YourWiFi
.....
✅ WiFi 已連接
   IP 地址: 192.168.1.100

正在連接 EMQX Cloud...
✅ 已連接!
✅ 已訂閱 ACK Topic: devices/111/ack

========================================
📤 發送測試數據到 PUYOUNG
========================================
📍 Topic: devices/111/data
📦 Payload: {"temperature":25.5,"msg_id":"111_1234567890","device_sn":"111","timestamp":1234567890}
🆔 msg_id: 111_1234567890
🌡️  溫度: 25.5°C

✅ 發送成功！
⏳ 等待 ACK 確認中...

📩 收到訊息 [devices/111/ack]: {"msg_id":"111_1234567890","status":"ok","timestamp":"2026-03-16T12:00:00.000Z","source":"supabase"}

🎉🎉🎉 ACK 確認成功！🎉🎉🎉
   響應時間: 1523 ms
   ✅ 數據已成功保存到 PUYOUNG 系統！
```

### **Supabase Logs 輸出**

前往 **Supabase Dashboard → Edge Functions → Logs**，搜尋 `[MQTT`：

```
[MQTT Webhook] ========== 開始處理 EMQX 請求 ==========
[MQTT Webhook] 請求內容: {...}
[MQTT Webhook] 📌 訊息 ID: 111_1234567890
[MQTT Webhook] ✅ 已保存歷史記錄
[MQTT Webhook] 📤 準備發送 ACK 確認...
[MQTT ACK] 📤 準備發送 ACK 確認
[MQTT ACK]    設備 SN: 111
[MQTT ACK]    訊息 ID: 111_1234567890
[MQTT ACK] 🔗 EMQX API URL: https://sc1260cc.ala.asia-southeast1.emqxsl.com:8443/api/v5/publish
[MQTT ACK] ✅ ACK 已成功發送（通過 REST API）
```

### **PUYOUNG 系統**

1. 登入系統
2. 前往 **項目監控** 或 **設備狀態查詢**
3. 查看設備 `111` 的最新數據
4. 應該看到最新溫度值

---

## 🧪 測試工具

### **Webhook 連接測試**

使用 `/test_webhook.html` 測試 EMQX → Supabase 連接：

1. 用瀏覽器打開 `test_webhook.html`
2. 填入 Project ID
3. 點擊「發送測試請求」
4. 查看 Supabase Logs 是否有日誌

---

## 🔧 故障排查

### **問題 1：ESP32 無法連接 WiFi**

**症狀**：
```
❌ WiFi 連接失敗
```

**解決方案**：
- 檢查 WiFi 名稱和密碼是否正確
- 確認 ESP32 在信號範圍內
- 嘗試使用手機熱點測試

---

### **問題 2：ESP32 無法連接 EMQX**

**症狀**：
```
❌ 失敗 rc=5
原因: 認證失敗（用戶名或密碼錯誤）
```

**解決方案**：
- 確認 EMQX 認證資訊正確：
  ```cpp
  const char* mqtt_username = "PUYOUNG";
  const char* mqtt_password = "42971843";
  ```
- 檢查 EMQX Cloud 控制台中的認證設定

---

### **問題 3：收不到 ACK**

**症狀**：
```
⚠️⚠️⚠️ 警告：30 秒內未收到 ACK ⚠️⚠️⚠️
```

**可能原因 & 解決方案**：

#### **原因 A：Webhook 未觸發**
- 前往 Supabase Logs 搜尋 `[MQTT Webhook]`
- 如果沒有日誌，表示 Webhook 沒有觸發
- 檢查 EMQX Webhook URL 是否正確
- 檢查 EMQX Rule SQL 是否正確

#### **原因 B：Supabase 環境變數未設定**
- 前往 Supabase Dashboard → Settings → Vault
- 確認 `EMQX_BROKER`、`EMQX_USERNAME`、`EMQX_PASSWORD` 已設定
- 重新部署 Edge Function

#### **原因 C：EMQX REST API 失敗**
- 在 Supabase Logs 中搜尋 `[MQTT ACK]`
- 查看是否有錯誤訊息
- 可能是 EMQX API Key 或 URL 不正確

---

### **問題 4：設備數據未顯示在 PUYOUNG**

**症狀**：ESP32 顯示成功，但 PUYOUNG 系統看不到數據

**解決方案**：
1. 確認設備 SN 在 PUYOUNG 系統中已創建
2. 檢查 Supabase Logs 是否有錯誤
3. 前往 Supabase Dashboard → Table Editor → kv_store_58cb0914
4. 搜尋 `history:111` 查看是否有數據

---

## 📊 數據流程驗證

### **完整測試流程**

1. **ESP32 發送數據**
   - 串口監視器顯示：`✅ 發送成功！`

2. **EMQX 接收數據**
   - EMQX Cloud 控制台 → Monitoring → Messages
   - 應該看到 `devices/111/data` 的消息

3. **EMQX 觸發 Webhook**
   - Supabase Logs 顯示：`[MQTT Webhook] 開始處理`

4. **Supabase 保存數據**
   - Supabase Logs 顯示：`[MQTT Webhook] ✅ 已保存歷史記錄`

5. **Supabase 發送 ACK**
   - Supabase Logs 顯示：`[MQTT ACK] ✅ ACK 已成功發送`

6. **EMQX 推送 ACK**
   - EMQX Cloud 控制台應該看到 `devices/111/ack` 的消息

7. **ESP32 收到 ACK**
   - 串口監視器顯示：`🎉🎉🎉 ACK 確認成功！🎉🎉🎉`

---

## 🎉 成功標誌

如果看到以下所有訊息，表示系統完全正常：

✅ ESP32：`🎉🎉🎉 ACK 確認成功！🎉🎉🎉`  
✅ Supabase：`[MQTT ACK] ✅ ACK 已成功發送（通過 REST API）`  
✅ PUYOUNG：設備狀態顯示最新數據

---

## 🔗 相關資源

- **EMQX Cloud 文檔**: https://docs.emqx.com/zh/cloud/latest/
- **Supabase Edge Functions**: https://supabase.com/docs/guides/functions
- **ESP32 + MQTT**: https://randomnerdtutorials.com/esp32-mqtt-publish-subscribe-arduino-ide/

---

## 📞 需要幫助？

如果遇到任何問題：
1. 複製完整的錯誤訊息
2. 截圖 Supabase Logs
3. 截圖 ESP32 串口輸出
4. 提供給技術支援

---

**祝您配置順利！🎊**
