# ✅ EMQX Cloud 設定檢查表

快速完成 EMQX Cloud 與 PUYOUNG 集成的步驟清單

---

## 📋 第一階段：帳號與部署

### ☐ 1. 註冊 EMQX Cloud 帳號
- [ ] 訪問 https://cloud.emqx.com/console/
- [ ] 使用 Email 或 Google/GitHub 註冊
- [ ] 驗證郵箱
- [ ] 成功登入控制台

### ☐ 2. 創建部署
- [ ] 點擊「新建部署」
- [ ] 選擇方案（測試用 Serverless / 生產用 Professional）
- [ ] 部署名稱：`puyoung-iot`
- [ ] 選擇區域：新加坡/香港/東京
- [ ] 等待部署完成（狀態變為「執行中」）

### ☐ 3. 記錄連接資訊
```
Broker 地址: _________________.emqxsl.com
MQTT Port (非加密): 1883
MQTT Port (TLS加密): 8883
WebSocket Port: 8084
注意：建議生產環境使用 8883 (TLS) 以確保安全
```

---

## 🔐 第二階段：認證設定

### ☐ 4. 創建設備認證
- [ ] 進入部署詳情 → 認證
- [ ] 點擊「添加」
- [ ] 填寫認證資訊：

```
Username: _________________________
Password: _________________________
備註: PUYOUNG 測試設備
```

⚠️ **請妥善保存這些憑證！**

---

## 🌐 第三階段：Webhook 配置

### ☐ 5. 獲取 Supabase Webhook URL

您的 Webhook URL：
```
https://________________.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
```

### ☐ 6. 創建 Connector
- [ ] 進入「數據集成」→「Connectors」
- [ ] 點擊「+ New Connector」
- [ ] 選擇「HTTP Server」
- [ ] 填寫配置：

```yaml
Name: supabase_webhook
URL: https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
Method: POST
Headers: Content-Type: application/json
```

- [ ] 點擊「Test」測試連接（應該顯示 ✅）
- [ ] 點擊「Create」保存

### ☐ 7. 創建 Rule
- [ ] 進入「數據集成」→「Rules」
- [ ] 點擊「+ New Rule」
- [ ] Rule ID: `forward_to_supabase`
- [ ] 複製以下 SQL：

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

- [ ] 添加 Action → 選擇 `supabase_webhook`
- [ ] Body 模板：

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

- [ ] 點擊「Create」保存
- [ ] 確認規則狀態為「已啟用」

---

## 🧪 第四階段：測試驗證

### ☐ 8. 準備測試設備

在 PUYOUNG 系統中創建測試設備：
- [ ] 登入 PUYOUNG
- [ ] 進入「設備管理」
- [ ] 新增設備

```
設備名稱: 測試設備
設備 SN: 12345
監測項: temperature
單位: °C
上傳週期: 60 秒
```

### ☐ 9. 使用 WebSocket Client 測試

- [ ] 在 EMQX Cloud 控制台點擊「WebSocket Client」
- [ ] 填寫連接資訊：

```yaml
Client ID: test_device_12345
Username: [您的認證用戶名]
Password: [您的認證密碼]
SSL/TLS: ✅ 啟用
```

- [ ] 點擊「Connect」（狀態變為 🟢 Connected）
- [ ] 發布測試消息：

```yaml
Topic: devices/12345/data
Payload: {"temperature":25.5,"humidity":60}
QoS: 1
```

- [ ] 點擊「Publish」

### ☐ 10. 驗證數據傳輸

**檢查 EMQX Cloud**:
- [ ] 查看「監控」頁面，消息數增加
- [ ] 查看「規則」頁面，執行次數增加

**檢查 Supabase**:
- [ ] 打開 Supabase Dashboard
- [ ] 進入 Edge Functions → Logs
- [ ] 搜尋 `[MQTT Webhook]`
- [ ] 看到成功日誌：
  ```
  [MQTT Webhook] 收到 EMQX 數據
  [MQTT Webhook] 設備 SN: 12345
  [MQTT Webhook] 已保存歷史記錄
  ```

**檢查 PUYOUNG 前端**:
- [ ] 登入 PUYOUNG 系統
- [ ] 進入「項目監控」
- [ ] 設備 `12345` 狀態顯示為 **ONLINE** 🟢
- [ ] 最新數據顯示為 `25.5`
- [ ] 時間戳正確

---

## 📱 第五階段：實際設備連接

### ☐ 11. 準備設備代碼

選擇您的平台：
- [ ] Arduino/ESP32 → 參考 EMQX_CLOUD_GUIDE.md 中的代碼
- [ ] Python → 使用 paho-mqtt 套件
- [ ] 其他平台 → 使用對應的 MQTT 庫

### ☐ 12. 設備連接參數

在設備代碼中填寫：

**選項 A：使用 1883 非加密（測試環境）**
```cpp
BROKER = "_________________.emqxsl.com"
PORT = 1883              // 非加密端口
USERNAME = "_____________________"
PASSWORD = "_____________________"
DEVICE_SN = "12345"
USE_TLS = false          // 關閉 TLS
```

**選項 B：使用 8883 加密（生產環境推薦）**
```cpp
BROKER = "_________________.emqxsl.com"
PORT = 8883              // TLS 加密端口
USERNAME = "_____________________"
PASSWORD = "_____________________"
DEVICE_SN = "12345"
USE_TLS = true           // 啟用 TLS
```

⚠️ **重要說明**：
- EMQX Cloud 部分部署可能只支持 8883（TLS）端口
- 如果 1883 無法連接，請確認您的部署是否支持非加密端口
- 生產環境強烈建議使用 8883（TLS）以確保數據安全

### ☐ 13. 燒錄並測試

- [ ] 編譯並上傳代碼到設備
- [ ] 打開串口監視器
- [ ] 確認 WiFi 連接成功
- [ ] 確認 MQTT 連接成功
- [ ] 確認數據發送成功
- [ ] 每 60 秒發送一次數據

### ☐ 14. 長時間運行測試

- [ ] 設備運行至少 10 分鐘
- [ ] 數據持續上傳
- [ ] 沒有斷線重連
- [ ] PUYOUNG 前端持續顯示 ONLINE

---

## 🎯 第六階段：生產環境準備

### ☐ 15. 安全性檢查

- [ ] 已啟用 TLS/SSL 加密
- [ ] 每個設備使用獨立憑證
- [ ] 密碼強度足夠（12+ 字元）
- [ ] 考慮啟用 IP 白名單
- [ ] 定期輪換密碼計劃

### ☐ 16. 監控設置

- [ ] 設定 EMQX Cloud 告警通知
- [ ] 配置 PUYOUNG 溫度告警
- [ ] 設定 Slack 通報（如需要）
- [ ] 配置郵件通知（如需要）

### ☐ 17. 備份與恢復

- [ ] 記錄所有設備憑證
- [ ] 保存 Webhook 配置
- [ ] 保存規則配置
- [ ] 文檔化部署參數

---

## 📊 故障排查清單

### 如果連接失敗：

- [ ] 檢查 Broker 地址是否正確
- [ ] 檢查 Port 是否為 8883
- [ ] 檢查 Username/Password 是否正確
- [ ] 檢查是否啟用了 TLS/SSL
- [ ] 檢查網路連接
- [ ] 查看設備端錯誤日誌

### 如果數據沒有顯示：

- [ ] Webhook 是否被觸發（查看 EMQX 日誌）
- [ ] Supabase Logs 是否有錯誤
- [ ] 設備 SN 是否匹配
- [ ] Username 是否正確
- [ ] Payload 格式是否正確
- [ ] 設備是否已在 PUYOUNG 中創建

---

## 🎉 完成確認

### 全部完成後，您應該能夠：

✅ 設備成功連接到 EMQX Cloud  
✅ 數據通過 Webhook 發送到 Supabase  
✅ PUYOUNG 前端實時顯示設備狀態  
✅ 歷史數據可以查詢  
✅ 設備離線時系統能檢測到  
✅ 溫度超限時能觸發告警  

---

## 📞 需要幫助？

### 常用資源

- **EMQX Cloud 文檔**: https://docs.emqx.com/zh/cloud/latest/
- **EMQX 社區**: https://askemq.com/
- **Supabase 文檔**: https://supabase.com/docs
- **PUYOUNG 文檔**: 查看項目中的 .md 文件

### 提問時請提供

1. EMQX Cloud 日誌截圖
2. Supabase Edge Function Logs
3. 設備端串口輸出
4. 您使用的配置參數（隱藏密碼）

---

## 📝 配置記錄表

請填寫您的實際配置（妥善保管）：

```yaml
# EMQX Cloud
部署名稱: ____________________
Broker: ____________________.emqxsl.com
部署區域: ____________________

# 認證憑證
Username: ____________________
Password: ____________________

# PUYOUNG
Supabase Project ID: ____________________
PUYOUNG 用戶名: ____________________

# 測試設備
設備 SN: ____________________
設備名稱: ____________________
監測項: ____________________

# Webhook
Connector Name: supabase_webhook
Rule ID: forward_to_supabase
規則狀態: ☐ 已啟用

# 測試結果
WebSocket 測試: ☐ 通過
實際設備測試: ☐ 通過
數據顯示測試: ☐ 通過
長時間運行: ☐ 通過
```

---

**檢查表版本**: 1.0  
**最後更新**: 2026-03-14

---

🎯 **提示**: 逐項完成這個檢查表，不要跳過任何步驟，這樣可以避免 90% 的常見問題！