# 🚨 異常通報功能使用指南

完整的設備異常監控和多渠道通報系統。

![Alert System](https://images.unsplash.com/photo-1633613286991-611fe299c4be?w=1200&h=400&fit=crop)

## 📋 目錄

- [功能概述](#功能概述)
- [快速開始](#快速開始)
- [告警規則設定](#告警規則設定)
- [通報方式配置](#通報方式配置)
- [告警條件說明](#告警條件說明)
- [整合第三方服務](#整合第三方服務)
- [常見問題](#常見問題)

---

## 功能概述

### ✨ 主要功能

- **🎯 靈活的告警規則**
  - 支援多種條件判斷（大於、小於、等於、不等於）
  - 可設定多個監控欄位
  - 每個設備可建立多條規則

- **📱 多渠道通報**
  - LINE Notify 推播
  - Email 郵件通知
  - 語音電話告警

- **⚡ 實時監控**
  - 自動檢測數據異常
  - 即時觸發告警
  - 記錄告警歷史

- **🎨 視覺化管理**
  - 統計儀表板
  - 規則列表管理
  - 啟用/停用控制

---

## 快速開始

### 1. 進入異常通報頁面

在側邊欄點擊 **「異常通報」** 菜單項。

### 2. 創建第一條告警規則

1. 點擊右上角 **「新增規則」** 按鈕
2. 選擇要監控的設備
3. 選擇監控欄位（如：溫度、濕度、壓力等）
4. 設定告警條件和閾值
5. 選擇通報方式
6. 輸入接收者信息
7. 點擊 **「保存規則」**

### 3. 測試告警

使用 MQTT 測試工具發送超過閾值的數據，檢查是否正確觸發告警。

---

## 告警規則設定

### 基本設定

#### 設備選擇
選擇要監控的設備。每個設備可以設定多條告警規則。

#### 監控欄位
根據設備的數據欄位選擇要監控的項目。例如：
- 溫度
- 濕度
- 壓力
- 流量
- 電壓
- 電流
- 等等...

#### 告警條件

| 條件 | 符號 | 說明 | 示例 |
|------|------|------|------|
| 大於 | > | 當前值大於閾值時觸發 | 溫度 > 30°C |
| 小於 | < | 當前值小於閾值時觸發 | 濕度 < 20% |
| 等於 | = | 當前值等於閾值時觸發 | 狀態 = 1 |
| 不等於 | ≠ | 當前值不等於閾值時觸發 | 模式 ≠ 0 |

#### 閾值設定
輸入觸發告警的數值。支援小數點。

**示例：**
```
溫度 > 35     → 當溫度高於35度時告警
濕度 < 30     → 當濕度低於30%時告警
壓力 > 100    → 當壓力超過100時告警
```

---

## 通報方式配置

### 📱 LINE Notify

#### 設定步驟

1. **啟用 LINE 通知**
   - 勾選「LINE 通知」選項
   
2. **獲取 LINE User ID**
   - 方法一：使用 LINE Bot 獲取
   - 方法二：從 LINE Notify API 獲取

3. **輸入接收者**
   - 單個：`U1234567890abcdef`
   - 多個：`U123..., U456..., U789...`（用逗號分隔）

#### LINE Notify API 整合

在後端 `/supabase/functions/server/index.tsx` 中實現：

```typescript
async function sendLineNotify(userIds: string[], message: string) {
  const LINE_NOTIFY_TOKEN = Deno.env.get('LINE_NOTIFY_TOKEN');
  
  for (const userId of userIds) {
    try {
      await fetch('https://notify-api.line.me/api/notify', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${LINE_NOTIFY_TOKEN}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          message: message,
          to: userId
        })
      });
      console.log(`✅ LINE notification sent to ${userId}`);
    } catch (error) {
      console.error(`❌ Failed to send LINE to ${userId}:`, error);
    }
  }
}
```

#### 設定環境變數

```bash
# 在 Supabase 設定 secrets
supabase secrets set LINE_NOTIFY_TOKEN=your_line_notify_token
```

---

### 📧 Email 通知

#### 設定步驟

1. **啟用 Email 通知**
   - 勾選「Email 通知」選項
   
2. **輸入收件人**
   - 單個：`user@example.com`
   - 多個：`user1@example.com, user2@example.com`

#### Email API 整合

推薦使用以下服務之一：

##### 選項 1：SendGrid

```typescript
async function sendEmail(emails: string[], subject: string, message: string) {
  const SENDGRID_API_KEY = Deno.env.get('SENDGRID_API_KEY');
  
  for (const email of emails) {
    try {
      await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{
            to: [{ email }],
            subject: subject
          }],
          from: { email: 'alert@puyoung.com' },
          content: [{
            type: 'text/plain',
            value: message
          }]
        })
      });
      console.log(`✅ Email sent to ${email}`);
    } catch (error) {
      console.error(`❌ Failed to send email to ${email}:`, error);
    }
  }
}
```

##### 選項 2：Resend

```typescript
async function sendEmail(emails: string[], subject: string, message: string) {
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
  
  for (const email of emails) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'PUYOUNG Alert <alert@puyoung.com>',
          to: email,
          subject: subject,
          text: message
        })
      });
      console.log(`✅ Email sent to ${email}`);
    } catch (error) {
      console.error(`❌ Failed to send email to ${email}:`, error);
    }
  }
}
```

#### 設定環境變數

```bash
# SendGrid
supabase secrets set SENDGRID_API_KEY=your_sendgrid_api_key

# 或 Resend
supabase secrets set RESEND_API_KEY=your_resend_api_key
```

---

### 📞 語音電話告警

#### 設定步驟

1. **啟用語音通知**
   - 勾選「語音通知」選項
   
2. **輸入電話號碼**
   - 格式：`+886912345678`（包含國碼）
   - 多個：`+886912..., +886987...`

#### Twilio API 整合

```typescript
async function sendVoiceCall(phones: string[], message: string) {
  const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID');
  const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN');
  const TWILIO_PHONE = Deno.env.get('TWILIO_PHONE');
  
  const twiml = `
    <Response>
      <Say language="zh-TW">${message}</Say>
      <Pause length="2"/>
      <Say language="zh-TW">請確認收到告警訊息</Say>
    </Response>
  `;
  
  for (const phone of phones) {
    try {
      const credentials = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);
      
      await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls.json`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: TWILIO_PHONE,
            To: phone,
            Twiml: twiml
          })
        }
      );
      console.log(`✅ Voice call sent to ${phone}`);
    } catch (error) {
      console.error(`❌ Failed to call ${phone}:`, error);
    }
  }
}
```

#### 設定環境變數

```bash
supabase secrets set TWILIO_ACCOUNT_SID=your_account_sid
supabase secrets set TWILIO_AUTH_TOKEN=your_auth_token
supabase secrets set TWILIO_PHONE=+1234567890
```

---

## 告警條件說明

### 條件類型

#### 1. 大於 (Greater Than)

適用於監控數值上限，例如：
- 溫度過高
- 壓力超標
- 電流過載

**配置示例：**
```
設備：冷卻系統
欄位：溫度
條件：大於
閾值：80
```

當溫度超過 80°C 時觸發告警。

#### 2. 小於 (Less Than)

適用於監控數值下限，例如：
- 溫度過低
- 電壓不足
- 流量異常

**配置示例：**
```
設備：電源供應器
欄位：電壓
條件：小於
閾值：220
```

當電壓低於 220V 時觸發告警。

#### 3. 等於 (Equal)

適用於特定狀態監控，例如：
- 設備故障狀態
- 特定模式切換

**配置示例：**
```
設備：控制器
欄位：狀態碼
條件：等於
閾值：99
```

當狀態碼為 99（錯誤代碼）時觸發告警。

#### 4. 不等於 (Not Equal)

適用於監控應保持特定值的情況，例如：
- 運行模式異常
- 連線狀態斷開

**配置示例：**
```
設備：網關
欄位：連線狀態
條件：不等於
閾值：1
```

當連線狀態不為 1（已連線）時觸發告警。

---

## 整合第三方服務

### 完整後端實現

更新 `/supabase/functions/server/index.tsx` 中的 `sendNotifications` 函數：

```typescript
async function sendNotifications(rule: any, deviceId: string, field: string, value: number) {
  const message = `⚠️ 異常通報\n設備: ${rule.deviceName}\n監控項: ${field}\n當前值: ${value}\n條件: ${rule.condition} ${rule.threshold}\n時間: ${new Date().toLocaleString('zh-TW')}`;
  
  // LINE notification
  if (rule.notificationMethods.line && rule.recipients.line?.length > 0) {
    await sendLineNotify(rule.recipients.line, message);
  }
  
  // Email notification
  if (rule.notificationMethods.email && rule.recipients.email?.length > 0) {
    await sendEmail(rule.recipients.email, '設備異常通報', message);
  }
  
  // Voice notification
  if (rule.notificationMethods.voice && rule.recipients.phone?.length > 0) {
    await sendVoiceCall(rule.recipients.phone, message);
  }
}

// LINE Notify 實現
async function sendLineNotify(userIds: string[], message: string) {
  const LINE_NOTIFY_TOKEN = Deno.env.get('LINE_NOTIFY_TOKEN');
  
  if (!LINE_NOTIFY_TOKEN) {
    console.error('LINE_NOTIFY_TOKEN not configured');
    return;
  }
  
  for (const userId of userIds) {
    try {
      const response = await fetch('https://notify-api.line.me/api/notify', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${LINE_NOTIFY_TOKEN}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ message })
      });
      
      if (response.ok) {
        console.log(`✅ LINE notification sent to ${userId}`);
      } else {
        console.error(`❌ LINE notification failed: ${await response.text()}`);
      }
    } catch (error) {
      console.error(`❌ Failed to send LINE to ${userId}:`, error);
    }
  }
}

// Email 實現 (使用 Resend)
async function sendEmail(emails: string[], subject: string, message: string) {
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
  
  if (!RESEND_API_KEY) {
    console.error('RESEND_API_KEY not configured');
    return;
  }
  
  for (const email of emails) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'PUYOUNG Alert <alert@puyoung.com>',
          to: email,
          subject: subject,
          text: message,
          html: `<pre>${message}</pre>`
        })
      });
      
      if (response.ok) {
        console.log(`✅ Email sent to ${email}`);
      } else {
        console.error(`❌ Email failed: ${await response.text()}`);
      }
    } catch (error) {
      console.error(`❌ Failed to send email to ${email}:`, error);
    }
  }
}

// 語音電話實現 (使用 Twilio)
async function sendVoiceCall(phones: string[], message: string) {
  const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID');
  const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN');
  const TWILIO_PHONE = Deno.env.get('TWILIO_PHONE');
  
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE) {
    console.error('Twilio credentials not configured');
    return;
  }
  
  const twiml = `
    <Response>
      <Say language="zh-TW">${message}</Say>
      <Pause length="2"/>
      <Say language="zh-TW">請確認收到告警訊息。再見。</Say>
    </Response>
  `;
  
  for (const phone of phones) {
    try {
      const credentials = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);
      
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls.json`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: TWILIO_PHONE,
            To: phone,
            Twiml: twiml
          })
        }
      );
      
      if (response.ok) {
        console.log(`✅ Voice call sent to ${phone}`);
      } else {
        console.error(`❌ Voice call failed: ${await response.text()}`);
      }
    } catch (error) {
      console.error(`❌ Failed to call ${phone}:`, error);
    }
  }
}
```

### 啟用告警檢測

在 MQTT 數據接收時自動檢測告警。更新 MQTT ingest endpoint：

```typescript
app.post("/make-server-4ead94cd/mqtt/ingest", async (c) => {
  try {
    const { deviceSN, value, unit, timestamp } = await c.req.json();
    
    // ... existing code to save device data ...
    
    // 檢查告警（假設數據欄位名為 "value"）
    if (typeof value === 'number') {
      await checkAlerts(device.id, 'value', value);
    }
    
    return c.json({ success: true, device: updatedDevice });
  } catch (error) {
    // ... error handling ...
  }
});
```

---

## 常見問題

### Q1: 如何獲取 LINE Notify Token？

**A:** 
1. 前往 [LINE Notify](https://notify-bot.line.me/)
2. 登入您的 LINE 帳號
3. 點擊「個人頁面」→「發行權杖」
4. 選擇要發送通知的聊天室
5. 複製產生的 Token

### Q2: 告警沒有觸發怎麼辦？

**A:** 檢查以下項目：
1. 規則是否已啟用（綠色「已啟用」狀態）
2. 設備 ID 和欄位名稱是否正確
3. 條件和閾值設定是否合理
4. 查看瀏覽器控制台和伺服器日誌
5. 使用 MQTT 測試工具發送測試數據

### Q3: 可以同時使用多種通報方式嗎？

**A:** 可以！您可以同時勾選 LINE、Email 和語音通知，系統會並行發送所有已啟用的通知。

### Q4: 如何避免告警過於頻繁？

**A:** 建議：
1. 設定合理的閾值避免頻繁觸發
2. 在後端實現冷卻時間（例如：同一規則 5 分鐘內只觸發一次）
3. 使用「大於」或「小於」條件時考慮加入緩衝區間

### Q5: 支援哪些語言的語音播報？

**A:** Twilio 支援多種語言，包括：
- 繁體中文（zh-TW）
- 簡體中文（zh-CN）
- 英文（en-US）
- 日文（ja-JP）
- 等等...

在 TwiML 中設定 `language` 屬性即可。

### Q6: 告警歷史記錄保存多久？

**A:** `lastTriggered` 欄位記錄最後一次觸發時間。如需完整歷史，建議在後端添加告警日誌功能：

```typescript
// 保存告警歷史
const alertLog = {
  ruleId: rule.id,
  deviceId,
  field,
  value,
  threshold: rule.threshold,
  condition: rule.condition,
  triggeredAt: new Date().toISOString()
};
await kv.set(`alert_log:${Date.now()}`, alertLog);
```

---

## 💡 最佳實踐

### 1. 規則命名規範

使用清晰的規則名稱：
- ❌ 不好：「規則1」
- ✅ 好：「冷卻系統 - 溫度過高告警」

### 2. 測試流程

創建新規則後：
1. 使用 MQTT 測試工具模擬異常數據
2. 確認告警正確觸發
3. 檢查通知是否成功送達
4. 調整閾值至合適範圍

### 3. 分級告警

針對不同嚴重程度設定不同規則：
- **警告級**：Email 通知
- **嚴重級**：LINE + Email
- **緊急級**：LINE + Email + 語音

### 4. 定期檢查

每週/每月檢查：
- 停用不需要的規則
- 更新閾值設定
- 檢視告警統計數據
- 優化通知接收者列表

---

## 📞 技術支援

如有問題或建議，請聯繫：

- 📧 Email: support@puyoung.com
- 💬 Discord: [加入社群](https://discord.gg/puyoung)
- 📚 文檔: [完整文檔](https://docs.puyoung.com)

---

**享受智能監控帶來的便利！** 🎉
