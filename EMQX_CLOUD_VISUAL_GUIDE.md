# 🎨 EMQX Cloud 視覺化配置指南

用圖解方式理解整個集成流程

---

## 📊 系統架構圖

```
┌─────────────────┐
│   IoT 設備      │
│  (ESP32/Arduino)│
│                 │
│  - WiFi 連接    │
│  - MQTT 客戶端  │
│  - TLS 加密     │
└────────┬────────┘
         │ MQTT Publish
         │ mqtts://xxxxx.emqxsl.com:8883
         │ Topic: devices/12345/data
         │ Payload: {"temperature":25.5}
         │
         ▼
┌─────────────────────────────────┐
│     EMQX Cloud (雲端 MQTT)      │
│                                 │
│  ┌───────────────────────────┐ │
│  │  1. 接收 MQTT 消息        │ │
│  └───────────┬───────────────┘ │
│              │                  │
│  ┌───────────▼───────────────┐ │
│  │  2. 規則引擎 (Rule)       │ │
│  │     SQL: SELECT * FROM    │ │
│  │          "devices/+/data" │ │
│  └───────────┬───────────────┘ │
│              │                  │
│  ┌───────────▼───────────────┐ │
│  │  3. 數據橋接 (Connector)  │ │
│  │     HTTP POST Webhook     │ │
│  └───────────┬───────────────┘ │
└──────────────┼─────────────────┘
               │ HTTP POST
               │ Content-Type: application/json
               │ Body: {clientid, username, topic, payload...}
               │
               ▼
┌───────────────────────────────────────┐
│   Supabase Edge Function             │
│   /mqtt/webhook                       │
│                                       │
│  ┌─────────────────────────────────┐ │
│  │ 1. 驗證設備存在                 │ │
│  │ 2. 解析 payload                 │ │
│  │ 3. 保存歷史記錄                 │ │
│  │ 4. 更新設備狀態                 │ │
│  │ 5. 檢查告警規則                 │ │
│  └─────────────┬───────────────────┘ │
└────────────────┼─────────────────────┘
                 │
                 ▼
┌─────────────────────────────────┐
│   Supabase KV Store (資料庫)    │
│                                 │
│  • history:12345:2026-03-14    │
│  • device:user:12345           │
│  • alert:user:12345            │
└─────────────┬───────────────────┘
              │
              ▼
┌─────────────────────────────────┐
│   PUYOUNG 前端 (React)          │
│                                 │
│  • 項目監控（實時數據）         │
│  • 歷史查詢（曲線圖）           │
│  • 設備管理                     │
│  • 異常告警                     │
└─────────────────────────────────┘
```

---

## 🔄 數據流向圖

```
設備感測器
    │
    ├─ 讀取溫度: 25.5°C
    ├─ 讀取濕度: 60%
    │
    ▼
建立 JSON
    │
    └─ {"temperature": 25.5, "humidity": 60}
    │
    ▼
MQTT 發布
    │
    ├─ Topic: devices/12345/data
    ├─ QoS: 1
    ├─ TLS: ✅
    │
    ▼
EMQX Cloud 接收
    │
    ├─ 檢查認證 ✅
    ├─ 儲存消息
    │
    ▼
觸發規則
    │
    ├─ SQL 匹配: devices/+/data ✅
    ├─ 提取欄位: clientid, username, topic, payload
    │
    ▼
調用 Webhook
    │
    ├─ POST https://xxx.supabase.co/.../mqtt/webhook
    ├─ 發送 JSON 數據
    │
    ▼
Supabase 處理
    │
    ├─ 解析 clientid → SN: 12345
    ├─ 解析 payload → temp: 25.5
    ├─ 查詢設備: device:user:12345 ✅
    │
    ▼
儲存數據
    │
    ├─ history:12345:2026-03-14 ← 追加記錄
    ├─ device:user:12345 ← 更新狀態 (isOnline: true)
    │
    ▼
檢查告警
    │
    ├─ 溫度上限: 30°C
    ├─ 當前溫度: 25.5°C ✅ 正常
    │
    ▼
返回成功
    │
    └─ {success: true, deviceSn: "12345", value: 25.5}
    │
    ▼
前端顯示
    │
    ├─ 設備狀態: ONLINE 🟢
    ├─ 最新數據: 25.5°C
    └─ 更新時間: 2026-03-14 15:30:25
```

---

## 🔐 認證流程圖

```
設備啟動
    │
    ▼
連接 EMQX Cloud
    │
    ├─ Host: xxxxx.emqxsl.com
    ├─ Port: 8883 (TLS)
    ├─ Client ID: device_sn_12345
    ├─ Username: puyoung_user
    ├─ Password: ************
    │
    ▼
TLS 握手
    │
    ├─ 驗證伺服器證書 ✅
    ├─ 建立加密通道 🔐
    │
    ▼
MQTT CONNECT
    │
    ├─ 發送 CONNECT 數據包
    │   └─ 包含 Username & Password
    │
    ▼
EMQX Cloud 驗證
    │
    ├─ 查詢認證資料庫
    ├─ Username: puyoung_user ✅
    ├─ Password: ************ ✅
    │
    ▼
驗證成功
    │
    ├─ 返回 CONNACK (rc=0)
    ├─ 設備狀態: Connected 🟢
    │
    ▼
開始發送數據
```

---

## 📋 EMQX Cloud 控制台配置步驟

### 步驟 1: 創建部署

```
EMQX Cloud 首頁
    │
    ▼
┌─────────────────────────────────┐
│  [+ 新建部署]                   │
└─────────────────────────────────┘
    │
    ▼
選擇方案
    │
    ├─ ☐ Serverless (測試用) ⭐
    ├─ ☐ Professional (生產用)
    └─ ☐ BYOC
    │
    ▼
配置參數
    │
    ├─ 部署名稱: puyoung-iot
    ├─ 區域: ap-southeast-1 (新加坡)
    └─ 規格: 1000 連接
    │
    ▼
[立即部署]
    │
    ▼
等待 5-10 分鐘
    │
    ▼
狀態: ✅ 執行中
```

### 步驟 2: 設定認證

```
部署詳情頁
    │
    ▼
左側選單: [認證]
    │
    ▼
┌─────────────────────────────────┐
│  [+ 添加]                       │
└─────────────────────────────────┘
    │
    ▼
填寫表單
    │
    ├─ Username: puyoung_user
    ├─ Password: Abc123456!@#
    └─ 備註: PUYOUNG 測試設備
    │
    ▼
[確定]
    │
    ▼
✅ 認證已創建
```

### 步驟 3: 配置 Webhook

```
左側選單: [數據集成]
    │
    ▼
標籤: [Connectors]
    │
    ▼
┌─────────────────────────────────┐
│  [+ New Connector]              │
└─────────────────────────────────┘
    │
    ▼
選擇類型: HTTP Server
    │
    ▼
填寫配置
    │
    ├─ Name: supabase_webhook
    ├─ URL: https://xxx.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
    ├─ Method: POST
    └─ Headers: Content-Type: application/json
    │
    ▼
[Test] → ✅ 連接成功
    │
    ▼
[Create] → ✅ Connector 已創建
```

### 步驟 4: 創建規則

```
標籤: [Rules]
    │
    ▼
┌─────────────────────────────────┐
│  [+ New Rule]                   │
└─────────────────────────────────┘
    │
    ▼
填寫 SQL
    │
    └─ SELECT clientid, username, topic, payload, qos, timestamp
       FROM "devices/+/data"
    │
    ▼
[Add Action]
    │
    ├─ Action Type: HTTP Server
    ├─ Connector: supabase_webhook
    └─ Body: {模板 JSON}
    │
    ▼
[Create] → ✅ 規則已創建
    │
    ▼
確認狀態: ✅ 已啟用
```

---

## 🧪 測試流程圖

### 方法 A: WebSocket Client 測試

```
部署詳情頁
    │
    ▼
頂部按鈕: [WebSocket Client]
    │
    ▼
填寫連接資訊
    │
    ├─ Client ID: test_device_12345
    ├─ Username: puyoung_user
    ├─ Password: ************
    └─ SSL/TLS: ✅
    │
    ▼
[Connect] → 🟢 Connected
    │
    ▼
發送測試消息
    │
    ├─ Topic: devices/12345/data
    ├─ Payload: {"temperature":25.5}
    └─ QoS: 1
    │
    ▼
[Publish] → ✅ 已發送
    │
    ▼
檢查結果
    │
    ├─ EMQX 監控: 消息數 +1 ✅
    ├─ Supabase Logs: [MQTT Webhook] ✅
    └─ PUYOUNG 前端: 數據已更新 ✅
```

### 方法 B: Python 測試腳本

```
終端機
    │
    ▼
pip install paho-mqtt
    │
    ▼
編輯 test_emqx_cloud.py
    │
    ├─ BROKER = "xxxxx.emqxsl.com"
    ├─ USERNAME = "puyoung_user"
    └─ PASSWORD = "************"
    │
    ▼
python test_emqx_cloud.py
    │
    ▼
輸出結果
    │
    ├─ ✅ 成功連接到 EMQX Cloud!
    ├─ 📤 第 1/5 次發送: {"temperature":21.5}
    ├─    ✓ 消息已發送到 EMQX Cloud
    ├─ ...
    └─ ✅ 全部發送成功！
    │
    ▼
檢查 Supabase Logs ✅
    │
    ▼
檢查 PUYOUNG 前端 ✅
```

---

## 🎯 關鍵概念圖解

### MQTT Topic 結構

```
devices/12345/data
   │      │     │
   │      │     └─ 數據類型 (data/command/status)
   │      │
   │      └─ 設備序號 (SN)
   │
   └─ 根主題

匹配規則:
devices/+/data      ✅ 匹配 devices/12345/data
devices/+/data      ✅ 匹配 devices/ABC/data
devices/#           ✅ 匹配 devices/12345/data
devices/12345/#     ✅ 匹配 devices/12345/data
devices/12345/data  ✅ 精確匹配
```

### Client ID 命名規範

```
建議格式: device_sn_{設備SN}

範例:
device_sn_12345     ✅ 推薦
device_sn_ABC001    ✅ 推薦
sensor_001          ⚠️  可用但不推薦
12345               ⚠️  可用但不推薦
test-device         ⚠️  可用但不推薦

優點:
• 易於識別設備
• 與 Topic 結構一致
• 便於調試和日誌追蹤
```

### Payload 格式範例

```json
// ✅ 推薦: 多欄位 JSON
{
  "temperature": 25.5,
  "humidity": 60,
  "timestamp": 1647856123456
}

// ✅ 可用: 單一數值
{
  "value": 123.45
}

// ✅ 可用: 自定義欄位
{
  "sensor_reading": 78.9,
  "battery": 95,
  "signal": -45
}

// ❌ 不推薦: 純字串
"25.5"

// ❌ 不推薦: 純數字
25.5
```

---

## 📊 監控儀表板

### EMQX Cloud 監控指標

```
┌─────────────────────────────────────────┐
│  EMQX Cloud Dashboard                   │
├─────────────────────────────────────────┤
│                                         │
│  📊 連接數                              │
│  ┌─────────────────┐                   │
│  │     5 / 1000    │  ▁▂▃▅▇█          │
│  └─────────────────┘                   │
│                                         │
│  📨 消息速率                            │
│  ┌─────────────────┐                   │
│  │   120 msg/s     │  ▃▅▇▅▃▂          │
│  └─────────────────┘                   │
│                                         │
│  🔄 規則執行                            │
│  ┌─────────────────┐                   │
│  │  forward_to_    │  Success: 1,234  │
│  │  supabase       │  Failed: 0       │
│  └─────────────────┘                   │
│                                         │
└─────────────────────────────────────────┘
```

### PUYOUNG 系統監控

```
┌─────────────────────────────────────────┐
│  PUYOUNG 項目監控                       │
├─────────────────────────────────────────┤
│                                         │
│  設備總數: 10    在線: 8    離線: 2    │
│                                         │
│  ┌─────────────────────────────────┐   │
│  │ 設備 12345          🟢 ONLINE   │   │
│  │ 溫度: 25.5°C                    │   │
│  │ 更新: 2 秒前                    │   │
│  └─────────────────────────────────┘   │
│                                         │
│  ┌─────────────────────────────────┐   │
│  │ 設備 67890          🟢 ONLINE   │   │
│  │ 溫度: 23.8°C                    │   │
│  │ 更新: 5 秒前                    │   │
│  └─────────────────────────────────┘   │
│                                         │
└─────────────────────────────────────────┘
```

---

## 🔍 問題診斷流程圖

```
設備無法連接？
    │
    ├─ 是否顯示連接超時？
    │   │
    │   ├─ 是 → 檢查 Broker 地址
    │   │     檢查網路連接
    │   │     檢查防火牆
    │   │
    │   └─ 否 → 繼續
    │
    ├─ 錯誤碼是 4 或 5？
    │   │
    │   ├─ 是 → 檢查 Username/Password
    │   │     確認認證憑證已創建
    │   │
    │   └─ 否 → 繼續
    │
    └─ TLS 握手失敗？
        │
        ├─ 是 → 確認使用 Port 8883
        │     檢查 TLS 設定
        │     更新根證書
        │
        └─ 否 → 查看詳細日誌

數據沒有顯示？
    │
    ├─ EMQX 規則有執行？
    │   │
    │   ├─ 否 → 檢查 Topic 是否匹配
    │   │     檢查規則是否啟用
    │   │
    │   └─ 是 → 繼續
    │
    ├─ Webhook 有被調用？
    │   │
    │   ├─ 否 → 檢查 Connector 配置
    │   │     測試 Webhook URL
    │   │
    │   └─ 是 → 繼續
    │
    ├─ Supabase 返回錯誤？
    │   │
    │   ├─ 404 → 設備不存在，需先創建
    │   ├─ 400 → Payload 格式錯誤
    │   └─ 500 → 查看詳細錯誤日誌
    │
    └─ 設備 SN 和 Username 是否正確？
```

---

## 🎓 總結

透過以上圖解，您應該清楚了解：

1. **整體架構**: 設備 → EMQX Cloud → Supabase → PUYOUNG
2. **數據流向**: 從感測器到前端顯示的完整路徑
3. **認證機制**: TLS 加密 + Username/Password
4. **配置步驟**: 一步一步的視覺化流程
5. **測試方法**: 多種測試工具和方式
6. **問題診斷**: 系統化的排錯流程

現在可以開始實際操作了！🚀
