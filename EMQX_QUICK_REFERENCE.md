# 🚀 EMQX 集成快速參考卡

## 📍 關鍵資訊速查

### Webhook 端點
```
https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
```

### EMQX Dashboard
```
http://您的EMQX伺服器IP:18083
預設帳密: admin / public
```

---

## 🎯 EMQX 規則配置（複製貼上）

### SQL 規則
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
WHERE
  topic =~ 'devices/.*/data'
```

### Webhook Body 模板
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

---

## 📱 設備代碼範例

### MQTT 連接參數
| 參數 | 值 | 說明 |
|------|-----|------|
| **Host** | `您的EMQX伺服器IP` | EMQX 伺服器地址 |
| **Port** | `1883` | 標準 MQTT 端口 |
| **Client ID** | `device_sn_12345` | 格式：`device_sn_{設備SN}` |
| **Username** | `your_username` | PUYOUNG 用戶名 |
| **Topic** | `devices/12345/data` | 格式：`devices/{SN}/data` |

### Payload 格式範例
```json
{
  "temperature": 25.5,
  "humidity": 60
}
```

或單一數值：
```json
{
  "value": 123.45
}
```

---

## 🧪 測試命令

### 1. 測試 Webhook（curl）
```bash
curl -X POST https://您的項目ID.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "clientid": "device_sn_12345",
    "username": "your_username",
    "topic": "devices/12345/data",
    "payload": "{\"temperature\":25.5}",
    "qos": 1,
    "timestamp": 1647856123456
  }'
```

### 2. 測試 MQTT 發布（mosquitto）
```bash
mosquitto_pub \
  -h 您的EMQX伺服器IP \
  -p 1883 \
  -t "devices/12345/data" \
  -m '{"temperature":25.5}' \
  -i "device_sn_12345" \
  -u "your_username" \
  -q 1
```

### 3. Python 測試腳本
```bash
# 先修改腳本中的配置
python test_mqtt_webhook.py
```

---

## 🔍 故障排查清單

### ✅ 檢查清單

- [ ] EMQX Data Bridge 狀態是否為「已連接」
- [ ] EMQX Rule 狀態是否為「已啟用」
- [ ] Supabase Edge Function 是否正常運行
- [ ] 設備在 PUYOUNG 系統中是否已創建
- [ ] 設備 SN 是否與 MQTT clientid/topic 一致
- [ ] Username 是否與 PUYOUNG 用戶名一致
- [ ] Payload 格式是否正確
- [ ] 網路連接是否正常

### 📊 日誌位置

| 系統 | 日誌位置 |
|------|----------|
| **EMQX** | Dashboard → Monitoring → Logs |
| **Supabase** | Dashboard → Edge Functions → Logs |
| **PUYOUNG** | 前端瀏覽器 Console (F12) |

---

## 🎨 常用 Topic 規範

```
devices/{SN}/data          # 數據上傳
devices/{SN}/command       # 命令下發（未來擴展）
devices/{SN}/status        # 狀態查詢（未來擴展）
devices/{SN}/alert         # 告警通知（未來擴展）
```

---

## 📞 快速診斷

### 問題：數據沒有顯示

1. **檢查 Supabase Logs**
   ```
   看到 [MQTT Webhook] 日誌？
   ├─ 是 → 檢查是否有錯誤訊息
   └─ 否 → EMQX Webhook 未觸發，檢查 EMQX 規則
   ```

2. **檢查回應碼**
   - `200`: 成功 ✅
   - `400`: Payload 格式錯誤 ❌
   - `404`: 設備不存在 ❌
   - `500`: 伺服器錯誤 ❌

### 問題：設備顯示離線

可能原因：
1. 上傳間隔 > 設備配置的上傳週期 + 10秒
2. MQTT 連接斷開
3. Webhook 處理失敗

---

## 🔐 安全配置（可選）

### EMQX 認證
```
Dashboard → Authentication → Create
選擇：Password-Based
為每個設備設置獨立密碼
```

### ACL 權限
```
# 限制設備只能發布到自己的 Topic
allow publish devices/{username}/#
```

### TLS/SSL
```
使用 Port 8883
配置 SSL 證書
```

---

## 📈 性能建議

| 項目 | 建議值 | 說明 |
|------|--------|------|
| **上傳頻率** | 30-300秒 | 根據實際需求調整 |
| **QoS** | 1 | 確保至少送達一次 |
| **Keep Alive** | 60秒 | MQTT 心跳間隔 |
| **Clean Session** | false | 保留會話狀態 |

---

## 🎉 成功標誌

當看到以下情況表示集成成功：

✅ EMQX Dashboard 顯示設備已連接  
✅ EMQX Rule 執行次數增加  
✅ Supabase Logs 顯示 Webhook 被調用  
✅ PUYOUNG 前端顯示設備狀態為 ONLINE  
✅ 數據實時更新  
✅ 歷史數據可查詢  

---

**最後更新**: 2026-03-14  
**版本**: 1.0.0
