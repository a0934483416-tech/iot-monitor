# 🧪 ESP32 ACK 功能快速測試指南

10 分鐘完成測試驗證

---

## ✅ 測試前檢查清單

在開始測試之前，請確認：

- [ ] **已完成 Supabase 環境變數設定**（EMQX_BROKER, EMQX_PORT, EMQX_USERNAME, EMQX_PASSWORD）
- [ ] **EMQX Cloud 已配置 Webhook**（指向 Supabase `/mqtt/webhook`）
- [ ] **PUYOUNG 中已創建設備**（知道設備 SN）
- [ ] **ESP32 開發板已連接**
- [ ] **Arduino IDE 已安裝必要庫**

---

## 📚 Arduino 函式庫安裝

### 必需的函式庫

1. **WiFiClientSecure** - ESP32 內建
2. **PubSubClient** - MQTT 客戶端
3. **ArduinoJson** - JSON 處理

### 安裝步驟

1. 打開 Arduino IDE
2. 選單：**工具** → **管理程式庫**
3. 搜尋並安裝：
   - `PubSubClient` by Nick O'Leary
   - `ArduinoJson` by Benoit Blanchon (版本 6.x)

---

## 🚀 快速測試步驟

### 步驟 1：準備測試代碼

我已經為您準備了測試代碼：**`/esp32_ack_test.ino`**

**修改配置**（只需修改這 6 個變數）：

```cpp
// WiFi 設定
const char* ssid = "你的WiFi名稱";
const char* password = "你的WiFi密碼";

// EMQX 設定
const char* mqtt_server = "你的EMQX地址.emqxsl.com";
const char* mqtt_username = "你的用戶名";
const char* mqtt_password = "你的密碼";
const char* device_sn = "12345";  // PUYOUNG 中的設備 SN
```

**如何填寫**：

1. **WiFi**：您的路由器 WiFi 名稱和密碼
2. **mqtt_server**：從 EMQX Cloud 控制台複製（例如：`xxx.emqxsl.com`）
3. **mqtt_username/password**：EMQX 認證管理中創建的用戶
4. **device_sn**：在 PUYOUNG 系統中創建的設備序號

---

### 步驟 2：上傳代碼

1. **連接 ESP32**
   - 使用 USB 線連接 ESP32 到電腦

2. **選擇開發板**
   - Arduino IDE → **工具** → **開發板** → **ESP32 Dev Module**

3. **選擇端口**
   - **工具** → **端口** → 選擇 ESP32 的 COM 端口

4. **上傳**
   - 點擊「上傳」按鈕（→）
   - 等待編譯和上傳完成

---

### 步驟 3：觀察測試結果

**打開串口監視器**：
- **工具** → **串口監視器**
- 設定波特率：**115200**

**預期輸出**（成功情況）：

```
========================================
   PUYOUNG IoT ACK 測試程式
========================================

正在連接 WiFi: YourWiFi
.....
✅ WiFi 已連接
   IP: 192.168.1.100

正在連接 EMQX Cloud...
嘗試連接 EMQX... ✅ 已連接!
✅ 已訂閱: devices/12345/ack

========================================
   準備就緒！
   等待 10 秒後發送第一筆測試數據...
========================================

========================================
📤 發送測試數據
========================================
Topic: devices/12345/data
Payload: {"temperature":25.5,"msg_id":"12345_1234567890","device_sn":"12345"}
msg_id: 12345_1234567890
溫度: 25.5°C

✅ 發送成功！
等待 ACK 確認...
（如果 30 秒內收到 ACK，表示功能正常）
========================================

📩 收到訊息 [devices/12345/ack]: {"msg_id":"12345_1234567890","status":"ok","timestamp":"2026-03-16T12:00:00.000Z","source":"supabase"}
   msg_id: 12345_1234567890
   status: ok

✅✅✅ ACK 確認成功！✅✅✅
   響應時間: 1523 ms
```

---

## 🎯 測試結果判斷

### ✅ 成功標誌

如果看到以下訊息，表示 **ACK 功能完全正常**：

```
✅✅✅ ACK 確認成功！✅✅✅
   響應時間: XXXX ms
```

**這表示**：
- ✅ ESP32 成功發送數據到 EMQX
- ✅ EMQX Webhook 成功轉發到 Supabase
- ✅ Supabase 成功保存數據
- ✅ Supabase 成功連接 EMQX 發送 ACK
- ✅ ESP32 成功接收 ACK

---

### ❌ 常見錯誤及解決方案

#### 錯誤 1：WiFi 連接失敗

```
❌ WiFi 連接失敗
請檢查 WiFi 名稱和密碼
```

**解決方案**：
- 檢查 `ssid` 和 `password` 是否正確
- 確認 ESP32 在 WiFi 信號範圍內

---

#### 錯誤 2：MQTT 連接失敗

```
❌ 失敗 rc=5
   錯誤碼說明:
   5: 認證失敗（檢查用戶名/密碼）
```

**錯誤碼說明**：
- `-4`: 連接超時（檢查網路）
- `-2`: 網路失敗（檢查 WiFi）
- `5`: 認證失敗（檢查 EMQX 用戶名/密碼）

**解決方案**：
- 檢查 `mqtt_server` 地址是否正確
- 檢查 `mqtt_username` 和 `mqtt_password`
- 確認 EMQX Cloud 認證用戶已創建
- 檢查端口（8883 或 1883）

---

#### 錯誤 3：發送成功但未收到 ACK

```
✅ 發送成功！
等待 ACK 確認...

⚠️  警告：30 秒內未收到 ACK
可能原因:
1. Supabase 環境變數未設定
2. EMQX Webhook 未配置
3. 網路延遲
```

**檢查步驟**：

1. **檢查 Supabase 環境變數**
   - 登入 Supabase Dashboard
   - **Settings** → **Edge Functions** → **Secrets**
   - 確認 `EMQX_BROKER`, `EMQX_PORT`, `EMQX_USERNAME`, `EMQX_PASSWORD` 都已設定

2. **檢查 EMQX Webhook**
   - 登入 EMQX Cloud 控制台
   - **數據集成** → **Webhook**
   - 確認 URL 正確：`https://你的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook`

3. **檢查 Supabase Logs**
   - Supabase Dashboard → **Edge Functions** → **Logs**
   - 搜尋 `[MQTT ACK]`
   - 查看是否有錯誤訊息

4. **檢查 PUYOUNG 設備**
   - 登入 PUYOUNG
   - **設備管理**
   - 確認設備 SN 存在
   - 檢查設備是否綁定到您的帳號

---

## 🔍 詳細調試步驟

### 1. 檢查數據是否到達 Supabase

**方法 A：查看 PUYOUNG 前端**
- 登入 PUYOUNG
- 前往「項目監控」或「設備狀態查詢」
- 查看設備 `12345` 的最新數據
- 如果數據顯示，表示 Webhook 正常

**方法 B：查看 Supabase Logs**
- Supabase Dashboard → **Edge Functions** → **Logs**
- 搜尋 `[MQTT Webhook]`
- 應該看到：
  ```
  [MQTT Webhook] ✅ 已保存歷史記錄
  [MQTT Webhook] ✅ 已更新設備狀態
  ```

### 2. 檢查 ACK 是否發送

**查看 Supabase Logs**，搜尋 `[MQTT ACK]`：

**成功情況**：
```
[MQTT ACK] 📤 準備發送 ACK 確認
[MQTT ACK]    設備 SN: 12345
[MQTT ACK]    訊息 ID: 12345_1234567890
[MQTT ACK] 🔌 正在連接到 EMQX: xxx.emqxsl.com
[MQTT ACK] ✅ 已連接到 EMQX
[MQTT ACK] 📨 發布到 Topic: devices/12345/ack
[MQTT ACK] ✅ ACK 已成功發送
```

**失敗情況**：
```
[MQTT ACK] ❌ EMQX 環境變數未設定
```
→ 需要設定環境變數

```
[MQTT ACK] ❌ MQTT 錯誤: Connection refused
```
→ EMQX 用戶名/密碼錯誤

### 3. 檢查 ESP32 是否訂閱 ACK Topic

確認串口輸出中有：
```
✅ 已訂閱: devices/12345/ack
```

如果沒有，表示訂閱失敗。

---

## 📊 性能基準

**正常響應時間**：
- 本地網路：500ms - 2000ms
- 4G/5G：1000ms - 3000ms
- 超過 5000ms：可能有網路延遲

**數據流程時間分解**：
1. ESP32 → EMQX：50-200ms
2. EMQX Webhook → Supabase：200-800ms
3. Supabase 保存數據：100-300ms
4. Supabase → EMQX (ACK)：200-500ms
5. EMQX → ESP32：50-200ms

**總計**：約 600ms - 2000ms

---

## 🎉 測試成功後的下一步

完成測試後，您可以：

1. **部署到生產環境**
   - 使用完整的設備代碼（`/DEVICE_ACK_EXAMPLE.md`）
   - 添加重試機制和錯誤處理

2. **監控數據可靠性**
   - 在 PUYOUNG 中查看數據接收率
   - 檢查是否有遺失的數據

3. **擴展功能**
   - 添加更多感測器
   - 實現批量數據發送
   - 添加離線緩存

---

## 📞 遇到問題？

### 常見問題快速解決

| 問題 | 檢查項目 | 解決方案 |
|------|---------|---------|
| WiFi 連接失敗 | WiFi 設定 | 檢查 ssid 和 password |
| MQTT 連接失敗 (rc=5) | EMQX 認證 | 檢查用戶名和密碼 |
| 發送成功但無 ACK | Supabase 環境變數 | 設定 EMQX_BROKER 等 |
| ACK 延遲超過 10 秒 | 網路速度 | 檢查網路連接 |
| 編譯錯誤 | 函式庫 | 安裝 PubSubClient 和 ArduinoJson |

### 獲取詳細日誌

**Supabase Logs**：
```
Supabase Dashboard → Edge Functions → Logs
搜尋關鍵字：
- [MQTT Webhook]
- [MQTT ACK]
- Error
```

**EMQX Logs**：
```
EMQX Cloud → 日誌
查看 Webhook 調用記錄
```

---

## ✅ 測試完成檢查清單

測試成功後，確認：

- [ ] ESP32 成功連接 WiFi
- [ ] ESP32 成功連接 EMQX Cloud
- [ ] ESP32 成功訂閱 ACK Topic
- [ ] ESP32 成功發送數據
- [ ] Supabase 成功保存數據
- [ ] Supabase Logs 顯示 ACK 已發送
- [ ] ESP32 收到 ACK 確認
- [ ] 響應時間在 5 秒內
- [ ] PUYOUNG 前端顯示最新數據

---

**測試時間**: 約 10 分鐘  
**難度**: ⭐⭐ (簡單)  
**成功率**: 95%+（如果環境變數正確設定）

祝測試順利！🚀
