📊 系統架構總覽
系統使用雙軌並行的檢測機制：

🔄 前端即時監控（BackgroundMonitor）- 負責狀態變化即時通報
⏰ 後端定時檢測（API定時調用）- 負責定期掃描離線設備
🎯 核心邏輯一：在線/離線判斷標準
判斷公式
當前時間 - 設備最後上傳時間 >= 上傳週期 + 10秒 → 離線
當前時間 - 設備最後上傳時間 < 上傳週期 + 10秒 → 在線
實際範例
// 設備配置
uploadCycle = 60秒  // 設備每60秒上傳一次數據

// 離線閾值計算
onlineThreshold = uploadCycle + 10 = 70秒

// 最後一次數據時間
lastDataTime = "2026-03-08 10:00:00"

// 現在時間
currentTime = "2026-03-08 10:01:30"  (90秒後)

// 時間差
timeDiff = 90秒

// 判斷
90秒 >= 70秒 → 設備離線 ❌
為什麼要 +10 秒？

網絡延遲容錯
MQTT 傳輸延遲
系統時鐘誤差
避免誤判
🔄 機制一：前端即時監控（BackgroundMonitor）
位置
/src/app/components/BackgroundMonitor.tsx

運作原理
這是一個全局React組件，在用戶登入後持續在後台運行，實時監控所有設備的狀態變化。

步驟 1：數據獲取（每10秒）
// 1️⃣ 載入使用者的所有設備卡片配置
const loadDeviceCards = async () => {
  const response = await fetch(`${API_BASE}/device/cards?username=${username}`);
  // 返回：設備列表（包含 sn, name, uploadCycle 等）
  deviceCardsRef.current = result.cards;
};

// 2️⃣ 載入所有設備的最新 MQTT 數據
const loadMqttData = async () => {
  const response = await fetch(`${API_BASE}/mqtt/data`);
  // 返回：所有設備的最新數據（sn, value, timestamp）
  mqttDataRef.current = result.data;
};
執行頻率：每 10 秒

const monitoringInterval = setInterval(runMonitoring, 10000);
步驟 2：狀態計算
const checkStatusChanges = async () => {
  const now = new Date().getTime();
  
  for (const device of deviceCardsRef.current) {
    // 找到該設備的最新數據
    const deviceData = mqttDataRef.current.find(data => data.sn === device.sn);
    
    let isOnline = false;
    
    if (deviceData && deviceData.timestamp) {
      // 解析時間戳（處理台北時區）
      const lastTime = new Date(
        deviceData.timestamp.replace(' ', 'T') + '+08:00'
      ).getTime();
      
      // 計算時間差（毫秒）
      const timeDiff = now - lastTime;
      
      // 計算離線閾值（毫秒）
      const onlineThreshold = (device.uploadCycle + 10) * 1000;
      
      // 判斷在線狀態
      isOnline = timeDiff < onlineThreshold;
    }
    
    // 檢查狀態是否變化...
  }
};
步驟 3：狀態變化檢測
// 使用 Map 記錄每個設備的上一次狀態
const previousStatusRef = useRef<Map<string, boolean>>(new Map());

// 檢查狀態是否變化
const previousStatus = previousStatusRef.current.get(device.sn);

if (previousStatus !== undefined && previousStatus !== isOnline) {
  // 🔔 狀態發生變化！
  console.log(`設備 ${device.name} 狀態變化: ${previousStatus ? '在線' : '離線'} → ${isOnline ? '在線' : '離線'}`);
  
  // 記錄需要通報的設備
  statusChanges.push({
    device: { sn: device.sn, name: device.name, isOnline, timestamp },
    isOnline
  });
}

// 更新狀態記錄
previousStatusRef.current.set(device.sn, isOnline);
狀態變化範例：

第1次檢查：設備A = 在線  → 記錄狀態
第2次檢查：設備A = 在線  → 無變化，不通報
第3次檢查：設備A = 離線  → 狀態變化！發送離線通報 🚨
第4次檢查：設備A = 離線  → 無變化，不通報
第5次檢查：設備A = 在線  → 狀態變化！發送上線通報 ✅
步驟 4：發送狀態變化通報
// 調用後端 API
const response = await fetch(`${API_BASE}/alert/status-change`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${publicAnonKey}`,
  },
  body: JSON.stringify({
    deviceSN: device.sn,
    deviceName: device.name,
    isOnline,              // true=上線, false=離線
    timestamp: device.timestamp,
    username: user.username
  }),
});
⏰ 機制二：後端定時離線檢測
觸發方式
前端每 60 秒調用一次離線檢測API：

// 位置：/src/app/components/ProjectMonitoring.tsx

useEffect(() => {
  const checkOfflineAlerts = async () => {
    await fetch(`${API_BASE}/alert/check-offline`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${publicAnonKey}`,
      },
    });
  };
  
  // 立即執行一次
  checkOfflineAlerts();
  
  // 每60秒執行一次
  const offlineCheckInterval = setInterval(checkOfflineAlerts, 60000);
  
  return () => clearInterval(offlineCheckInterval);
}, []);
後端檢測邏輯
位置：/supabase/functions/server/index.tsx 第 4516 行

app.post("/make-server-897c1128/alert/check-offline", async (c) => {
  // 1️⃣ 獲取所有啟用「離線告警」的規則
  const allRules = await getAllAlertRules();
  
  const offlineRules = allRules.filter(rule => 
    rule.enabled && rule.offlineAlert  // 必須啟用離線通報
  );
  
  console.log(`找到 ${offlineRules.length} 個啟用離線告警的規則`);
  
  // 2️⃣ 逐一檢查每個設備
  for (const rule of offlineRules) {
    // 獲取設備的最新數據（最近1筆）
    const history = await mqttService.getDeviceHistoryBySN(rule.deviceSN, 1);
    
    if (history.length === 0) {
      console.log(`設備 ${rule.deviceSN} 沒有歷史數據，跳過`);
      continue;
    }
    
    const lastData = history[0];
    
    // 3️⃣ 解析時間戳
    let lastTime: number;
    if (lastData.timestamp.includes('T')) {
      lastTime = new Date(lastData.timestamp).getTime();
    } else {
      // 處理格式：2026-03-08 10:30:00
      const timestampWithTimezone = lastData.timestamp.replace(' ', 'T') + '+08:00';
      lastTime = new Date(timestampWithTimezone).getTime();
    }
    
    // 4️⃣ 計算時間差和閾值
    const card = await mqttService.getDeviceCardBySn(rule.deviceSN);
    const now = new Date().getTime();
    const timeDiff = (now - lastTime) / 1000;  // 秒
    const onlineThreshold = card.uploadCycle + 10;  // 容錯10秒
    
    const isOffline = timeDiff >= onlineThreshold;
    
    console.log(`設備 ${rule.deviceSN}:`, {
      lastTime: new Date(lastTime).toLocaleString('zh-TW'),
      timeDiff: Math.floor(timeDiff),
      threshold: onlineThreshold,
      isOffline
    });
    
    // 5️⃣ 如果設備離線
    if (isOffline) {
      console.log(`🚨 設備 ${rule.deviceName} 離線！`);
      
      // 檢查延遲通報（如果有設定）
      const shouldAlert = await checkDelayedAlert(rule, ...);
      
      if (shouldAlert) {
        // 檢查連續通報設定（單次 vs 連續）
        const shouldSendNotification = await checkContinuousAlert(rule, ...);
        
        if (shouldSendNotification) {
          // 發送通報
          if (rule.notificationMethods?.slack) {
            await sendSlackOfflineAlert(rule, lastTime, timeDiff);
          }
          
          if (rule.notificationMethods?.email) {
            await sendEmailOfflineAlert(rule, lastTime, timeDiff);
          }
          
          // 保存告警歷史記錄
          await saveOfflineAlertHistory(rule, deviceSN, lastTime, timeDiff);
          
          // 更新最後觸發時間
          await updateAlertLastTriggered(rule.id);
        }
      }
    } else {
      console.log(`✅ 設備 ${rule.deviceName} 在線`);
    }
  }
});
🔔 機制三：狀態變化通報API
當 BackgroundMonitor 檢測到狀態變化後，會調用此 API。

位置：/supabase/functions/server/index.tsx 第 4705 行

app.post("/make-server-897c1128/alert/status-change", async (c) => {
  const { deviceSN, deviceName, isOnline, timestamp, username } = await c.req.json();
  
  console.log(`收到狀態變化通知:`);
  console.log(`   → 設備: ${deviceName} (${deviceSN})`);
  console.log(`   → 當前狀態: ${isOnline ? '在線' : '離線'}`);
  console.log(`   → 使用者: ${username}`);
  
  // 1️⃣ 查找該設備的告警規則
  const deviceRule = await findDeviceRule(deviceSN, username);
  
  if (!deviceRule || !deviceRule.offlineAlert) {
    console.log(`設備沒有啟用離線告警規則`);
    return c.json({ success: true, notificationSent: false });
  }
  
  // 2️⃣ 根據狀態發送不同的通報
  if (!isOnline) {
    // 🚨 設備離線通報
    console.log(`設備離線，發送離線通報...`);
    
    // 計算離線時間
    const now = new Date().getTime();
    const lastTime = new Date(timestamp).getTime();
    const timeDiff = (now - lastTime) / 1000;
    
    // 發送 Slack 通報
    if (deviceRule.notificationMethods?.slack) {
      await sendSlackOfflineAlert(deviceRule, lastTime, timeDiff);
    }
    
    // 發送 Email 通報
    if (deviceRule.notificationMethods?.email) {
      await sendEmailOfflineAlert(deviceRule, lastTime, timeDiff);
    }
    
    // 保存告警歷史記錄
    await saveOfflineAlertHistory(deviceRule, deviceSN, lastTime, timeDiff);
    
  } else {
    // ✅ 設備上線（恢復）通報
    console.log(`設備上線，檢查是否發送恢復通報...`);
    
    if (deviceRule.recoveryNotification) {
      console.log(`恢復通報已啟用，發送通報...`);
      
      const recoveryTime = new Date().toISOString();
      
      // 發送 Slack 恢復通報
      if (deviceRule.notificationMethods?.slack) {
        await sendSlackOfflineRecoveryAlert(deviceRule, recoveryTime);
      }
      
      // 發送 Email 恢復通報
      if (deviceRule.notificationMethods?.email) {
        await sendEmailOfflineRecoveryAlert(deviceRule, recoveryTime);
      }
      
      // 更新告警歷史記錄（標記為已恢復）
      await updateAlertRecoveryStatus(deviceRule, deviceSN, recoveryTime);
    }
  }
});
📋 完整流程圖
離線檢測 → 離線通報流程
┌─────────────────────────────────────────────────────────┐
│  1️⃣ 設備正常上傳數據（每60秒）                           │
│     MQTT → Bridge → Supabase → mqtt:latest:SN001       │
│     時間戳記: 2026-03-08 10:00:00                       │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  2️⃣ 設備停止上傳（故障/斷電/網絡中斷）                   │
│     最後數據時間: 2026-03-08 10:00:00                   │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  3️⃣ 前端 BackgroundMonitor 每10秒檢查一次（即時）        │
│     - 現在時間: 10:01:30 (90秒後)                       │
│     - 時間差: 90秒 >= 70秒（60+10）                     │
│     - 判斷: 設備離線 ❌                                  │
│     - 狀態變化: 在線 → 離線                             │
│     → 立即調用 /alert/status-change API                │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  4️⃣ 後端檢查告警規則                                     │
│     - 是否啟用離線告警？ ✅                              │
│     - 檢查延遲通報設定（如果有）                         │
│     - 檢查連續通報設定（單次 vs 連續）                   │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  5️⃣ 發送離線通報                                         │
│     - Slack 通報 📤                                      │
│     - Email 通報 📧                                      │
│     - 保存告警歷史記錄到 alert:history:{id}             │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  6️⃣ 備用：後端定時掃描（每60秒）                         │
│     - ProjectMonitoring 頁面調用 /alert/check-offline  │
│     - 掃描所有啟用離線告警的設備                         │
│     - 作為雙保險機制                                     │
└─────────────────────────────────────────────────────────┘
上線恢復 → 恢復通報流程
┌─────────────────────────────────────────────────────────┐
│  1️⃣ 設備重新上傳數據                                     │
│     MQTT → Bridge → Supabase → mqtt:latest:SN001       │
│     新時間戳: 2026-03-08 10:05:00                       │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  2️⃣ 前端 BackgroundMonitor 檢測到（即時）                │
│     - 時間差: 5秒 < 70秒（60+10）                       │
│     - 判斷: 設備在線 ✅                                  │
│     - 狀態變化: 離線 → 在線                             │
│     → 立即調用 /alert/status-change API                │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  3️⃣ 後端檢查恢復通報設定                                 │
│     - 是否啟用恢復通報？ ✅                              │
│     - recoveryNotification: true                        │
└─────────────────────────────────────────────────────────┘
                       ↓
┌─────────────────────────────────────────────────────────┐
│  4️⃣ 發送恢復通報                                         │
│     - Slack 恢復通報 📤 "設備已恢復上線"                 │
│     - Email 恢復通報 📧                                  │
│     - 更新告警歷史記錄（標記 recoveredAt）              │
└─────────────────────────────────────────────────────────┘
🎛️ 告警規則配置
在前端設定（異常告警頁面）
interface AlertRule {
  deviceSN: string;
  deviceName: string;
  enabled: boolean;
  
  // 🔴 離線相關設定
  offlineAlert: boolean;              // 啟用離線通報
  recoveryNotification: boolean;      // 啟用恢復通報（設備上線時）
  
  // ⏰ 延遲通報
  delayMinutes: number;              // 延遲N分鐘後才通報（避免瞬斷誤報）
  
  // 📢 通報方式
  notificationMethods: {
    slack: boolean;
    email: boolean;
  };
  
  emailTo: string;                   // Email收件人
}
設定範例
{
  deviceSN: "SN001",
  deviceName: "冷藏室溫度計A",
  enabled: true,
  
  offlineAlert: true,                 // ✅ 啟用離線通報
  recoveryNotification: true,         // ✅ 啟用恢復通報
  delayMinutes: 5,                    // ⏰ 延遲5分鐘通報
  
  notificationMethods: {
    slack: true,                      // 📤 發送到 Slack
    email: true                       // 📧 發送到 Email
  },
  
  emailTo: "admin@company.com"
}
延遲通報的作用：

設備瞬間斷線（網絡波動）不會立即通報
必須持續離線 5 分鐘後才發送通報
避免誤報，減少通報噪音
🔧 進階功能
1. 延遲通報機制
async function checkDelayedAlert(rule, deviceSN, alertType, threshold, timeDiff) {
  const delayMinutes = rule.delayMinutes || 0;
  
  if (delayMinutes === 0) {
    // 無延遲，立即通報
    return true;
  }
  
  // 檢查是否有待處理的告警
  const pendingAlert = await kv.get(`alert:pending:${rule.id}`);
  
  if (!pendingAlert) {
    // 第一次觸發，記錄待處理狀態
    console.log(`⏰ 延遲通報模式：將在 ${delayMinutes} 分鐘後通報`);
    await kv.set(`alert:pending:${rule.id}`, {
      deviceSN,
      alertType,
      firstTriggeredAt: new Date().toISOString(),
      timeDiff
    });
    return false;  // 還不發送通報
  } else {
    // 已有待處理告警，檢查是否超過延遲時間
    const firstTriggeredAt = new Date(pendingAlert.firstTriggeredAt).getTime();
    const now = Date.now();
    const elapsedMinutes = (now - firstTriggeredAt) / (1000 * 60);
    
    if (elapsedMinutes >= delayMinutes) {
      // 超過延遲時間，可以發送
      console.log(`🚨 超過延遲時間，開始發送通報！`);
      await kv.del(`alert:pending:${rule.id}`);  // 清除待處理狀態
      return true;
    } else {
      // 還沒超過，繼續等待
      console.log(`⏰ 等待中...還需要 ${(delayMinutes - elapsedMinutes).toFixed(1)} 分鐘`);
      return false;
    }
  }
}
2. 單次通報 vs 連續通報
async function checkContinuousAlert(rule, deviceSN, alertType) {
  // 檢查是否已經有進行中的告警
  const activeAlert = await kv.get(`alert:active:${rule.id}`);
  
  if (!activeAlert) {
    // 沒有進行中的告警，可以發送
    return true;
  }
  
  // 單次通報模式：已有告警，不重複發送
  if (!rule.maxNotificationCount || rule.maxNotificationCount === 0) {
    console.log(`單次通報模式，已有進行中的告警，不重複發送`);
    return false;
  }
  
  // 連續通報模式：檢查通報次數
  const notificationCount = activeAlert.notificationCount || 0;
  if (notificationCount >= rule.maxNotificationCount) {
    console.log(`已達最大通報次數 ${rule.maxNotificationCount}，不再發送`);
    return false;
  }
  
  // 更新通報次數
  await kv.set(`alert:active:${rule.id}`, {
    ...activeAlert,
    notificationCount: notificationCount + 1
  });
  
  return true;
}
📊 數據存儲結構
最新數據（用於狀態判斷）
// Key: mqtt:latest:SN001
{
  "sn": "SN001",
  "value": 22.5,
  "timestamp": "2026-03-08 10:00:00"  // 👈 用於計算時間差
}
告警規則
// Key: alert:rule:abc123
{
  "id": "abc123",
  "deviceSN": "SN001",
  "deviceName": "設備A",
  "enabled": true,
  "offlineAlert": true,
  "recoveryNotification": true,
  "delayMinutes": 5,
  "notificationMethods": {
    "slack": true,
    "email": true
  },
  "emailTo": "admin@example.com"
}
待處理告警（延遲通報用）
// Key: alert:pending:abc123
{
  "deviceSN": "SN001",
  "alertType": "設備離線",
  "firstTriggeredAt": "2026-03-08T10:00:00.000Z",  // 第一次檢測到異常的時間
  "timeDiff": 90
}
進行中告警
// Key: alert:active:abc123
{
  "deviceSN": "SN001",
  "alertType": "設備離線",
  "triggeredAt": "2026-03-08T10:05:00.000Z",
  "notificationCount": 1  // 已通報次數
}
告警歷史記錄
// Key: alert:history:xyz789
{
  "id": "xyz789",
  "ruleId": "abc123",
  "deviceSN": "SN001",
  "deviceName": "設備A",
  "alertType": "設備離線",
  "triggeredAt": "2026-03-08T10:05:00.000Z",
  "recoveredAt": "2026-03-08T10:30:00.000Z",  // 恢復時間
  "offlineDuration": 1500,  // 離線時長（秒）
  "notificationCount": 1,
  "status": "recovered"  // active | recovered | dismissed
}
🎨 前端顯示邏輯
設備卡片狀態顯示
// 位置：/src/app/components/ProjectMonitoring.tsx

// 計算設備在線狀態
const isOnline = (device, mqttData) => {
  const deviceData = mqttData.find(d => d.sn === device.sn);
  
  if (!deviceData || !deviceData.timestamp) {
    return false;  // 沒有數據，視為離線
  }
  
  const now = new Date().getTime();
  const lastTime = new Date(
    deviceData.timestamp.replace(' ', 'T') + '+08:00'
  ).getTime();
  
  const timeDiff = now - lastTime;
  const threshold = (device.uploadCycle + 10) * 1000;
  
  return timeDiff < threshold;
};

// UI 顯示
{isOnline(device, mqttData) ? (
  <span className="text-green-500">● 在線</span>
) : (
  <span className="text-red-500">● 離線</span>
)}
🔍 調試與監控
前端 Console 日誌
// BackgroundMonitor 輸出
🔄 [背景監控] 已載入 5 個設備卡片
🔔 [背景監控] 設備 冷藏室溫度計A (SN001) 狀態變化: 在線 → 離線
📤 [背景監控] 發送狀態變化通報: 冷藏室溫度計A - 離線
✅ [背景監控] 狀態變化通報發送成功
後端 Edge Function 日誌
// 離線檢測日誌
🚨🚨🚨 離線檢測 v2.2 🚨🚨🚨 開始檢查設備離線狀態...
🚨🚨🚨 離線檢測 🚨🚨🚨 獲取到 3 個告警規則
🚨🚨🚨 離線檢測 🚨🚨🚨 找到 2 個啟用離線告警的規則
🔍 設備 SN001 (冷藏室溫度計A): {
  lastTime: '2026/3/8 上午10:00:00',
  timeDiff: 90,
  threshold: 70,
  isOffline: true
}
🚨🚨🚨 離線檢測 🚨🚨🚨 設備 冷藏室溫度計A 離線！時間差 90 秒
📤📤📤 開始發送 Slack 離線告警...
✅✅✅ Slack 通報發送完成
✅✅✅ 離線告警通報發送完成：冷藏室溫度計A
💡 優化建議
當前設計的優點
✅ 雙軌檢測，即時性高（10秒響應）
✅ 有備用機制（60秒定時掃描）
✅ 支援延遲通報（避免瞬斷誤報）
✅ 支援恢復通報（設備上線通知）
✅ 通報方式靈活（Slack + Email）
可以改進的地方
💡 前端檢測間隔可以改為使用者可配置（預設10秒）
💡 離線閾值的容錯時間可以改為可配置（預設+10秒）
💡 可以添加「假日靜默模式」（特定時間不發送通報）
💡 可以添加「告警分組」（同一設備多個異常只發送一次）
💡 可以添加「通報升級機制」（離線超過N小時後發送給更高層級）
📝 總結
離線判斷公式
當前時間 - 最後數據時間 >= 上傳週期 + 10秒 → 離線
雙軌並行機制
前端：每 10 秒檢查，即時通報狀態變化
後端：每 60 秒掃描，作為備用保險
通報流程
檢測到狀態變化
檢查告警規則是否啟用
檢查延遲通報設定
檢查單次/連續通報設定
發送 Slack/Email 通報
保存告警歷史記錄
您現在了解整個離線/上線通報的邏輯了嗎？