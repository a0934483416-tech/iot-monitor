# ⚡ EMQX Cloud 15 分鐘快速開始

最快速的方式讓您的 IoT 設備連接到 PUYOUNG 系統！

---

## 🎯 目標

在 15 分鐘內完成：
- ✅ EMQX Cloud 帳號註冊
- ✅ 創建免費 MQTT 部署
- ✅ 配置 Webhook 到 Supabase
- ✅ 發送第一筆測試數據
- ✅ 在 PUYOUNG 前端看到數據

---

## 📋 準備工作（1 分鐘）

在開始之前，確保您有：

1. **Supabase Project ID**
   - 從 Supabase Dashboard URL 複製
   - 格式: `https://xxxxx.supabase.co` 中的 `xxxxx`

2. **PUYOUNG 用戶名**
   - 您登入 PUYOUNG 系統的用戶名

3. **測試設備資訊**
   - 設備 SN（例如：`12345`）
   - 確保設備已在 PUYOUNG 系統中創建

準備好？開始吧！⏱️

---

## 🚀 步驟 1: 註冊 EMQX Cloud（2 分鐘）

### 1.1 訪問註冊頁面

打開瀏覽器，前往：
```
https://accounts.emqx.com/signup?continue=https://cloud.emqx.com/console/
```

### 1.2 填寫註冊資訊

選擇註冊方式：

**方式 A: Email 註冊**
- 輸入您的 Email
- 設定密碼（至少 8 位）
- 勾選同意條款
- 點擊「註冊」
- 查收驗證郵件並點擊連結

**方式 B: Google 快速註冊**（推薦）
- 點擊「使用 Google 繼續」
- 選擇您的 Google 帳號
- 授權登入

✅ 註冊完成後會自動進入控制台

---

## ☁️ 步驟 2: 創建 Serverless 部署（3 分鐘）

### 2.1 開始創建

在控制台首頁，點擊 **「新建部署」** 或 **「Create Deployment」**

### 2.2 選擇 Serverless 方案

- 選擇 **「Serverless」** 選項
- 這是免費方案，適合測試和小型項目
- 免費額度: 100 萬消息/月

### 2.3 配置部署

只需填寫：
- **部署名稱**: `puyoung-test`
- **區域**: 選擇最近的區域
  - 台灣/香港用戶 → `ap-southeast-1 (新加坡)`
  - 日本用戶 → `ap-northeast-1 (東京)`

### 2.4 創建並等待

- 點擊 **「立即部署」**
- 等待 1-2 分鐘
- 狀態變為 **「執行中」** 時即完成

### 2.5 記錄連接資訊

點擊部署名稱進入詳情頁，複製以下資訊：

```
連接地址: _____________________.emqxsl.com
連接端口: 8883
```

⚠️ **重要**: 請妥善保存這個地址！

---

## 🔐 步驟 3: 設定認證（2 分鐘）

### 3.1 進入認證頁面

在部署詳情頁，點擊左側 **「認證」** 或 **"Authentication"**

### 3.2 添加認證憑證

點擊 **「添加」** 按鈕，填寫：

```yaml
Username: puyoung_test_user
Password: Test123456!@#
備註: PUYOUNG 測試設備
```

### 3.3 保存

- 點擊 **「確定」** 或 **「Confirm」**
- 看到憑證出現在列表中

✅ 認證設定完成！

---

## 🌐 步驟 4: 配置 Webhook（4 分鐘）

### 4.1 準備 Webhook URL

將以下 URL 中的 `YOUR_PROJECT_ID` 替換為您的 Supabase Project ID：

```
https://YOUR_PROJECT_ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
```

例如：
```
https://abcdefgh12345678.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
```

### 4.2 創建 Connector

1. 點擊左側 **「數據集成」** → **「Connectors」**
2. 點擊 **「+ New Connector」**
3. 選擇 **「HTTP Server」**
4. 填寫以下資訊：

```yaml
Name: supabase_webhook
URL: https://YOUR_PROJECT_ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
Method: POST
Headers (點擊 Add Header):
  Key: Content-Type
  Value: application/json
```

5. 點擊 **「Test」** 按鈕測試連接
   - 應該看到綠色勾號 ✅
6. 點擊 **「Create」** 保存

### 4.3 創建 Rule

1. 點擊 **「Rules」** 標籤
2. 點擊 **「+ New Rule」**
3. **Rule ID**: `forward_to_supabase`
4. **SQL 語句**: 直接複製貼上以下內容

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

5. 點擊下方 **「Add Action」**
6. 選擇剛創建的 **「supabase_webhook」**
7. **Body** 欄位填寫：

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

8. 點擊 **「Create」** 保存

✅ Webhook 配置完成！

---

## 🧪 步驟 5: 測試連接（3 分鐘）

### 5.1 使用內建 WebSocket Client

1. 在部署詳情頁頂部，點擊 **「WebSocket 客戶端」** 按鈕
2. 填寫連接資訊：

```yaml
Client ID: test_device_12345
Username: puyoung_test_user
Password: Test123456!@#
SSL/TLS: ✅ 開啟
```

3. 點擊 **「Connect」** 按鈕
4. 連接成功後，狀態變為 🟢 **Connected**

### 5.2 發送測試消息

在下方的 Publish 區域：

```yaml
Topic: devices/12345/data
Payload: {"temperature":25.5,"humidity":60}
QoS: 1
```

點擊 **「Publish」** 發送

### 5.3 檢查 EMQX 監控

- 點擊左側 **「監控」**
- 查看「消息發送」數量是否增加
- 點擊 **「數據集成」** → **「Rules」**
- 查看規則執行次數是否增加

✅ 如果數字增加，表示 EMQX 端工作正常！

---

## 🔍 步驟 6: 驗證數據（3 分鐘）

### 6.1 檢查 Supabase Logs

1. 打開新分頁，前往 Supabase Dashboard
2. 進入 **「Edge Functions」**
3. 點擊 **「make-server-58cb0914」**
4. 點擊 **「Logs」** 標籤
5. 搜尋關鍵字: `[MQTT Webhook]`

應該看到類似的日誌：
```
[MQTT Webhook] 收到 EMQX 數據
[MQTT Webhook] 設備 SN: 12345
[MQTT Webhook] 提取的數值: 25.5
[MQTT Webhook] 已保存歷史記錄
[MQTT Webhook] 已更新設備狀態
```

✅ 如果看到這些日誌，表示數據已成功到達 Supabase！

### 6.2 檢查 PUYOUNG 前端

1. 登入 PUYOUNG 系統
2. 進入 **「項目監控」** 頁面
3. 找到設備 `12345`
4. 確認：
   - 狀態顯示 **ONLINE** 🟢
   - 最新數據顯示 `25.5`
   - 時間戳剛剛更新

✅ 如果數據顯示正確，恭喜您完成集成！

---

## 🎉 完成！接下來做什麼？

### 立即可以做的事情

1. **多發幾筆測試數據**
   - 在 WebSocket Client 中修改 payload 數值
   - 觀察 PUYOUNG 前端的即時更新

2. **查看歷史數據**
   - 進入 PUYOUNG 的「歷史查詢」
   - 選擇設備和日期
   - 查看數據曲線圖

3. **設定告警**
   - 進入「異常告警」
   - 設定溫度上下限
   - 測試告警觸發

### 下一步進階設定

1. **連接實際設備**
   - 參考 `EMQX_CLOUD_GUIDE.md` 中的設備代碼
   - 使用 Arduino/ESP32/Python 等
   - 將測試數據改為真實感測器數據

2. **增加設備數量**
   - 為每個設備創建獨立認證
   - 使用不同的 Client ID 和 Topic
   - 管理多個設備

3. **設定通報**
   - 配置 Slack Webhook
   - 設定郵件通知
   - 測試離線通報

4. **優化安全性**
   - 為每個設備設定獨立密碼
   - 啟用 IP 白名單
   - 定期輪換密碼

---

## 📊 成功確認清單

確保以下所有項目都完成：

- [x] EMQX Cloud 帳號已註冊
- [x] Serverless 部署已創建並運行
- [x] 認證憑證已設定
- [x] Webhook Connector 已創建並測試通過
- [x] Rule 已創建並啟用
- [x] WebSocket Client 連接成功
- [x] 測試消息已發送
- [x] Supabase Logs 顯示 Webhook 被調用
- [x] PUYOUNG 前端顯示數據
- [x] 設備狀態顯示 ONLINE

全部打勾？太棒了！🎉

---

## ⏱️ 時間檢查

| 步驟 | 預估時間 | 實際時間 |
|------|---------|---------|
| 準備工作 | 1 分鐘 | ___ 分鐘 |
| 註冊帳號 | 2 分鐘 | ___ 分鐘 |
| 創建部署 | 3 分鐘 | ___ 分鐘 |
| 設定認證 | 2 分鐘 | ___ 分鐘 |
| 配置 Webhook | 4 分鐘 | ___ 分鐘 |
| 測試連接 | 3 分鐘 | ___ 分鐘 |
| 驗證數據 | 3 分鐘 | ___ 分鐘 |
| **總計** | **15 分鐘** | **___ 分鐘** |

---

## 🆘 遇到問題？

### 常見問題快速解決

**Q: WebSocket Client 連接失敗？**
```
✓ 檢查 Username 和 Password 是否正確
✓ 確認 SSL/TLS 已開啟
✓ 確認認證憑證已創建
```

**Q: Webhook Test 失敗？**
```
✓ 檢查 Supabase Project ID 是否正確
✓ 確認 URL 拼寫無誤
✓ 測試網路連接
```

**Q: 數據沒有顯示在 PUYOUNG？**
```
✓ 確認設備已在 PUYOUNG 中創建
✓ 確認設備 SN 與 Topic 中的 SN 一致
✓ 檢查 Supabase Logs 是否有錯誤
```

### 獲取更多幫助

- 📘 **詳細文檔**: `EMQX_CLOUD_GUIDE.md`
- 📗 **視覺化指南**: `EMQX_CLOUD_VISUAL_GUIDE.md`
- 📋 **完整檢查表**: `EMQX_CLOUD_CHECKLIST.md`
- 🔬 **測試腳本**: `test_emqx_cloud.py`

---

## 🎯 核心要點速記

### 連接參數
```
Broker: xxxxx.emqxsl.com
Port: 8883 (必須使用 TLS)
Client ID: device_sn_{設備SN}
Username: 您設定的認證用戶名
Password: 您設定的認證密碼
Topic: devices/{設備SN}/data
```

### Webhook URL 格式
```
https://{您的項目ID}.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
```

### Payload 範例
```json
{"temperature": 25.5, "humidity": 60}
```

---

## 🚀 開始您的 IoT 之旅！

現在您已經掌握了基礎，可以：

1. 🔌 連接更多設備
2. 📊 分析數據趨勢
3. 🔔 設定智能告警
4. 🎨 自定義儀表板
5. 🌐 構建完整的 IoT 解決方案

祝您使用愉快！💙

---

**文檔版本**: 1.0  
**最後更新**: 2026-03-14  
**適用對象**: 第一次使用 EMQX Cloud 的用戶
