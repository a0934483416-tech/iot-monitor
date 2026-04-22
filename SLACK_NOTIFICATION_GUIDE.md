# 📱 Slack 通報訊息修改指南

## 📍 所有 Slack 通報訊息的位置

所有的 Slack 通報訊息都在後端文件中：

**文件路徑：** `/supabase/functions/server/index.tsx`

---

## 🔔 通報類型一覽表

| 通報類型 | 行號範圍 | 觸發條件 |
|---------|---------|---------|
| **1. 測試通知** | 927-955 | 用戶在通報設定頁面點擊「測試」按鈕 |
| **2. 設備離線通知** | 1541-1595 | 設備超過上傳週期未回應 |
| **3. 設備上線通知** | 1718-1780 | 離線設備恢復上線 |
| **4. 溫度異常告警** | 2090-2140 | 溫度超過設定的上下限 |

---

## ✏️ 修改方法（通用結構）

每個 Slack 訊息都是一個 JSON 物件，包含以下結構：

```typescript
const message = {
  text: "簡短的文字摘要（用於通知預覽）",
  blocks: [
    {
      type: "header",           // 標題區塊
      text: {
        type: "plain_text",
        text: "🚨 標題文字",
        emoji: true
      }
    },
    {
      type: "section",          // 內容區塊
      fields: [                 // 欄位列表
        {
          type: "mrkdwn",
          text: "*欄位標題：*\\n欄位內容"
        }
      ]
    },
    {
      type: "context",          // 底部資訊
      elements: [
        {
          type: "mrkdwn",
          text: "底部說明文字"
        }
      ]
    }
  ]
};
```

---

## 📝 詳細修改位置

### 1️⃣ 測試通知（行號 927-955）

**用途：** 用戶點擊「測試 Slack 通報」按鈕時發送

**位置：** `/supabase/functions/server/index.tsx` 第 927-955 行

**當前內容：**
```typescript
const testMessage = {
  text: "🧪 PUYOUNG IoT 系統測試訊息",
  blocks: [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "🧪 測試通知",
        emoji: true
      }
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: "*PUYOUNG IoT 管理系統*\\n\\n✅ Slack 通報設定成功！系統已準備好在設備離線時發送通知。"
      }
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `測試時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
        }
      ]
    }
  ]
};
```

**修改建議：**
- 修改 `text: "🧪 PUYOUNG IoT 系統測試訊息"` → 改成你想要的文字
- 修改標題 `text: "🧪 測試通知"` → 改成你想要的標題
- 修改內容 `text: "*PUYOUNG IoT 管理系統*\\n\\n✅ Slack 通報設定成功..."`

---

### 2️⃣ 設備離線通知（行號 1541-1595）

**用途：** 設備超過上傳週期未回應時自動發送

**位置：** `/supabase/functions/server/index.tsx` 第 1541-1595 行

**當前內容：**
```typescript
const offlineMessage = {
  text: `🚨 設備離線通知：${device.name}`,
  blocks: [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "🚨 設備離線通知",
        emoji: true
      }
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*設備名稱：*\\n${device.name}`
        },
        {
          type: "mrkdwn",
          text: `*SN 號碼：*\\n${device.sn}`
        },
        {
          type: "mrkdwn",
          text: `*離線時間：*\\n${new Date(device.offlineDetectedAt || Date.now()).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
        },
        {
          type: "mrkdwn",
          text: `*上傳週期：*\\n${device.uploadCycle || 60} 秒`
        },
        {
          type: "mrkdwn",
          text: `*最後數值：*\\n${device.lastValue || '無'} ${device.unit || ''}`
        }
      ]
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: "⚠️ *請盡快確認設備狀態！*"
      }
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `帳號：${device.username} | 通知時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
        }
      ]
    }
  ]
};
```

**修改範例：**

**範例 1：修改標題和表情符號**
```typescript
text: "❌ 設備已離線：${device.name}",  // 改成 ❌
// ...
text: "❌ 設備已離線",  // 改成你喜歡的文字
```

**範例 2：新增或移除欄位**
```typescript
fields: [
  // 保留原有欄位
  {
    type: "mrkdwn",
    text: `*設備名稱：*\\n${device.name}`
  },
  // 新增一個欄位
  {
    type: "mrkdwn",
    text: `*離線原因：*\\n超過 ${device.uploadCycle || 60} 秒未回應`
  }
]
```

**範例 3：修改底部警告文字**
```typescript
{
  type: "section",
  text: {
    type: "mrkdwn",
    text: "🔧 *請立即檢查設備電源與網路連線！*"  // 改成你想要的警告文字
  }
}
```

---

### 3️⃣ 設備上線通知（行號 1718-1780）

**用途：** 離線設備恢復上線時自動發送

**位置：** `/supabase/functions/server/index.tsx` 第 1718-1780 行

**當前內容：**
```typescript
const recoveryMessage = {
  text: `✅ 設備上線通知：${device.name}`,
  blocks: [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "✅ 設備已恢復上線",
        emoji: true
      }
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*設備名稱：*\\n${device.name}`
        },
        {
          type: "mrkdwn",
          text: `*SN 號碼：*\\n${device.sn}`
        },
        {
          type: "mrkdwn",
          text: `*恢復時間：*\\n${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
        },
        {
          type: "mrkdwn",
          text: `*當前數值：*\\n${device.lastValue || '無'} ${device.unit || ''}`
        }
      ]
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: "✨ 設備已恢復正常運作。"
      }
    }
  ]
};
```

**修改範例：**

**範例 1：修改恢復訊息**
```typescript
text: "🎉 設備已恢復連線！"  // 改成更開心的語氣
```

**範例 2：添加離線時長**

首先需要計算離線時長，然後添加到欄位中：
```typescript
// 在 recoveryMessage 之前添加計算
const offlineTime = device.offlineDetectedAt 
  ? new Date().getTime() - new Date(device.offlineDetectedAt).getTime()
  : 0;
const offlineMinutes = Math.floor(offlineTime / 60000);

// 在 fields 中添加欄位
{
  type: "mrkdwn",
  text: `*離線時長：*\\n約 ${offlineMinutes} 分鐘`
}
```

---

### 4️⃣ 溫度異常告警（行號 2090-2140）

**用途：** 溫度超過設定的上下限時自動發送

**位置：** `/supabase/functions/server/index.tsx` 第 2090-2140 行

**當前內容：**
```typescript
const slackMessage = {
  text: `⚠️ 異常告警：${deviceInfo.name}`,
  blocks: [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "⚠️ 溫度異常告警",
        emoji: true
      }
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*設備名稱：*\\n${deviceInfo.name}`
        },
        {
          type: "mrkdwn",
          text: `*SN 號碼：*\\n${deviceSn}`
        },
        {
          type: "mrkdwn",
          text: `*當前數值：*\\n${value} ${deviceInfo.unit || '°C'}`
        },
        {
          type: "mrkdwn",
          text: `*設定範圍：*\\n${alert.lowerLimit || '-'} ~ ${alert.upperLimit || '-'} ${deviceInfo.unit || '°C'}`
        },
        {
          type: "mrkdwn",
          text: `*持續時間：*\\n${alert.duration} 秒`
        },
        {
          type: "mrkdwn",
          text: `*觸發時間：*\\n${new Date(alertState.abnormalStartTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
        }
      ]
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `⚠️ *${alert.alertName || '溫度異常'}*\\n請立即確認設備狀態！`
      }
    }
  ]
};
```

**修改範例：**

**範例 1：根據超標程度顯示不同警告**
```typescript
// 計算超標程度
const exceedPercent = alert.upperLimit 
  ? ((value - alert.upperLimit) / alert.upperLimit * 100).toFixed(1)
  : 0;

// 修改警告文字
{
  type: "section",
  text: {
    type: "mrkdwn",
    text: `🔥 *溫度超標 ${exceedPercent}%*\\n請立即處理！`
  }
}
```

**範例 2：添加顏色標記（使用 emoji）**
```typescript
{
  type: "mrkdwn",
  text: `*當前數值：*\\n🔴 ${value} ${deviceInfo.unit || '°C'}`  // 紅色圓點表示異常
}
```

---

## 🎨 常用修改技巧

### 技巧 1：修改表情符號

```typescript
// 離線通知
"🚨" → "❌" "⚠️" "🔴" "📵"

// 上線通知
"✅" → "🟢" "✨" "🎉" "💚"

// 溫度異常
"⚠️" → "🔥" "🌡️" "📈" "🔴"
```

### 技巧 2：修改文字格式

```typescript
// 粗體
text: "*這是粗體文字*"

// 斜體
text: "_這是斜體文字_"

// 刪除線
text: "~這是刪除線~"

// 換行
text: "第一行\\n第二行"

// 連結
text: "<https://example.com|點此連結>"
```

### 技巧 3：添加分隔線

```typescript
blocks: [
  // ... 其他區塊
  {
    type: "divider"  // 添加一條分隔線
  },
  // ... 其他區塊
]
```

### 技巧 4：添加按鈕（互動元素）

```typescript
{
  type: "actions",
  elements: [
    {
      type: "button",
      text: {
        type: "plain_text",
        text: "查看詳情"
      },
      url: "https://your-dashboard-url.com"
    }
  ]
}
```

### 技巧 5：修改時間格式

```typescript
// 當前格式（台灣時間）
new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
// 輸出：2026/3/8 下午6:00:00

// 改成只顯示日期和時間
new Date().toLocaleString('zh-TW', { 
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
})
// 輸出：2026/03/08 18:00

// 改成更易讀的格式
const now = new Date();
const formattedTime = `${now.getFullYear()}年${now.getMonth()+1}月${now.getDate()}日 ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
// 輸出：2026年3月8日 18:00
```

---

## 🔍 快速定位修改位置

### 方法 1：使用行號跳轉

在編輯器中：
1. 按 `Ctrl + G`（Windows/Linux）或 `Cmd + G`（Mac）
2. 輸入行號（例如：`1541`）
3. 按 Enter 跳轉

### 方法 2：使用搜尋功能

在編輯器中：
1. 按 `Ctrl + F`（Windows/Linux）或 `Cmd + F`（Mac）
2. 搜尋關鍵字：
   - 測試通知：搜尋 `🧪 測試通知`
   - 離線通知：搜尋 `🚨 設備離線通知`
   - 上線通知：搜尋 `✅ 設備已恢復上線`
   - 溫度異常：搜尋 `⚠️ 溫度異常告警`

---

## ⚠️ 修改注意事項

### ✅ 可以修改的部分

- ✅ 所有顯示文字（中文、英文、符號）
- ✅ 表情符號（emoji）
- ✅ 欄位順序
- ✅ 新增或移除欄位
- ✅ 時間格式
- ✅ 警告文字

### ❌ 不要修改的部分

- ❌ `type: "header"` / `"section"` / `"context"` → JSON 結構類型
- ❌ `${device.name}` / `${device.sn}` → 變數名稱（可以移動位置但不要改名）
- ❌ `\\n` → 換行符號（不要改成 `\n`，要保留兩個反斜線）
- ❌ 外層的 `const offlineMessage = {` 變數名稱

### 🐛 常見錯誤

**錯誤 1：單反斜線換行**
```typescript
// ❌ 錯誤
text: "*標題：*\n內容"

// ✅ 正確
text: "*標題：*\\n內容"
```

**錯誤 2：忘記逗號**
```typescript
// ❌ 錯誤
{
  type: "mrkdwn",
  text: "第一個欄位"
}
{  // 缺少逗號
  type: "mrkdwn",
  text: "第二個欄位"
}

// ✅ 正確
{
  type: "mrkdwn",
  text: "第一個欄位"
},  // 要加逗號
{
  type: "mrkdwn",
  text: "第二個欄位"
}
```

**錯誤 3：引號不匹配**
```typescript
// ❌ 錯誤
text: "這是文字'

// ✅ 正確
text: "這是文字"
```

---

## 📚 Slack 訊息格式參考資源

- [Slack Block Kit Builder](https://app.slack.com/block-kit-builder) - 視覺化編輯器
- [Slack API 文檔](https://api.slack.com/messaging/composing/layouts) - 官方文檔
- [Slack Markdown 格式](https://api.slack.com/reference/surfaces/formatting) - 文字格式化

---

## 💡 修改範例：完整流程

### 範例：修改離線通知的標題和內容

**步驟 1：** 打開文件
```
/supabase/functions/server/index.tsx
```

**步驟 2：** 跳轉到第 1541 行（或搜尋 `🚨 設備離線通知`）

**步驟 3：** 修改內容

**修改前：**
```typescript
const offlineMessage = {
  text: `🚨 設備離線通知：${device.name}`,
  blocks: [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "🚨 設備離線通知",
        emoji: true
      }
    },
```

**修改後：**
```typescript
const offlineMessage = {
  text: `❌ 設備失聯警報：${device.name}`,  // ✏️ 修改 1
  blocks: [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: "❌ 設備失聯警報",  // ✏️ 修改 2
        emoji: true
      }
    },
```

**步驟 4：** 儲存文件（`Ctrl + S` 或 `Cmd + S`）

**步驟 5：** 測試
- 方法 1：在通報設定頁面點擊「測試」按鈕
- 方法 2：讓設備離線，等待通報觸發

---

## ✅ 修改檢查清單

修改完成後，請檢查：

- [ ] 所有引號都正確配對（`"..."` 或 `'...'`）
- [ ] 所有大括號都正確配對（`{...}`）
- [ ] 所有方括號都正確配對（`[...]`）
- [ ] 每個區塊之間都有逗號分隔
- [ ] 換行符號使用 `\\n`（兩個反斜線）
- [ ] 變數名稱沒有被改動（例如 `${device.name}`）
- [ ] 文件已儲存

---

**文件更新日期：** 2026-03-08  
**適用版本：** PUYOUNG IoT 管理系統  
**文件狀態：** ✅ 完整版本

如有任何疑問，請隨時詢問！🙋‍♂️
