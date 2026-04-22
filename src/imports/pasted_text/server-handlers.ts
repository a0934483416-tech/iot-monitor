import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";
import { createClient } from "npm:@supabase/supabase-js";
import { z } from "npm:zod";

const app = new Hono();

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Middleware to check auth and get user ID
const authMiddleware = async (c: any, next: any) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  
  const token = authHeader.split(' ')[1];
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? "",
    Deno.env.get('SUPABASE_ANON_KEY') ?? ""
  );

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  c.set('user', user);
  await next();
};

// Helper function to get the effective username for data access
// If user is a sub account, return the parent username; otherwise return the user's own username
function getEffectiveUsername(user: any): string {
  const isSubAccount = user.user_metadata?.isSubAccount === true;
  if (isSubAccount) {
    const parentUsername = user.user_metadata?.parentUsername;
    console.log(`[Auth] Sub account detected. Using parent username: ${parentUsername}`);
    return parentUsername || user.user_metadata?.username || user.email?.split('@')[0] || user.id;
  }
  return user.user_metadata?.username || user.email?.split('@')[0] || user.id;
}

// Helper function to retry KV operations with exponential backoff
async function retryKVOperation<T>(
  operation: () => Promise<T>,
  operationName: string,
  maxRetries: number = 3,
  baseDelay: number = 1000
): Promise<T | null> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error: any) {
      // Enhanced error message extraction
      let errorMsg = 'Unknown error';
      if (error?.message) {
        errorMsg = error.message;
      } else if (typeof error === 'string') {
        errorMsg = error;
      } else if (error) {
        try {
          errorMsg = JSON.stringify(error);
        } catch {
          errorMsg = String(error);
        }
      }
      
      const is502Error = errorMsg.includes('502') || errorMsg.includes('Bad gateway');
      
      if (is502Error && attempt < maxRetries - 1) {
        const delay = baseDelay * Math.pow(2, attempt);
        console.log(`[KV Retry] ${operationName} failed with 502, retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries})...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        // Last attempt or non-502 error - throw
        if (is502Error) {
          console.error(`[KV Retry] ${operationName} failed after ${maxRetries} attempts with 502 error`);
        } else {
          console.error(`[KV Retry] ${operationName} failed:`, errorMsg.substring(0, 300));
        }
        throw error;
      }
    }
  }
  return null;
}

// Helper function to send email using SMTP
interface EmailOptions {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassword: string;
  senderEmail: string;
  senderName: string;
  to: string;
  subject: string;
  html: string;
}

async function sendEmail(options: EmailOptions): Promise<boolean> {
  try {
    const { smtpHost, smtpPort, smtpUser, smtpPassword, senderEmail, senderName, to, subject, html } = options;
    
    // Use nodemailer via npm for SMTP
    const nodemailer = await import("npm:nodemailer@6.9.7");
    
    // Create transporter
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465, // true for 465, false for other ports
      auth: {
        user: smtpUser,
        pass: smtpPassword,
      },
    });
    
    // Send email
    await transporter.sendMail({
      from: `"${senderName}" <${senderEmail}>`,
      to: to,
      subject: subject,
      html: html,
    });
    
    console.log(`[Email] Sent to ${to}`);
    return true;
  } catch (error: any) {
    console.error('[Email] Failed to send:', error?.message || error);
    return false;
  }
}

// Health check endpoint
app.get("/make-server-58cb0914/health", (c) => {
  return c.json({ status: "ok" });
});

app.post("/make-server-58cb0914/signup", async (c) => {
  try {
    const { email, password, name, username } = await c.req.json();
    
    if (!email || !password) {
      return c.json({ error: "Email and password are required" }, 400);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // Extract username from email if not provided (format: username@domain)
    const extractedUsername = username || email.split('@')[0];

    // Automatically confirm the user's email since an email server hasn't been configured.
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      user_metadata: { name, username: extractedUsername, role: '超級管理員' },
      email_confirm: true
    });

    if (error) {
      // If user already exists, that's okay - return success
      if (error.message.includes('already registered')) {
        return c.json({ message: 'User already exists' }, 200);
      }
      return c.json({ error: error.message }, 400);
    }

    // Save user profile to KV store
    if (data.user) {
      const userProfile = {
        note: '',
        role: '超級管理員',
        password,
        username: extractedUsername,
        createdAt: new Date().toISOString()
      };
      await kv.set(`user:${extractedUsername}`, userProfile);
    }

    return c.json(data);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// IoT Data Routes

// GET /iot-data: List all items for the authenticated user
app.get("/make-server-58cb0914/iot-data", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    // Fetch all items that start with "userID:"
    const items = await kv.getByPrefix(`${user.id}:`);
    return c.json(items);
  } catch (e: any) {
    console.error("Error fetching data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /mqtt/webhook: EMQX Webhook endpoint (無需認證)
// EMQX 會發送以下格式的數據：
// {
//   "clientid": "device_001",
//   "username": "admin",
//   "topic": "devices/111/data",
//   "payload": "{\"value\":25.6}" 或 "{\"sn\":\"111\",\"value\":25.6}" 或 "[{\"sn\":\"111\",\"value\":25.6},{\"sn\":\"222\",\"value\":30}]",
//   "qos": 1,
//   "timestamp": 1647856123456
// }

// OPTIONS 請求處理
app.options("/make-server-58cb0914/mqtt/webhook", async (c) => {
  return c.json({ status: 'ok' }, 200);
});

app.post("/make-server-58cb0914/mqtt/webhook", async (c) => {
  try {
    console.log('[MQTT Webhook] ========== 開始處理 EMQX 請求 ==========');
    
    // 打印所有 Headers 用於調試
    const allHeaders: Record<string, string> = {};
    c.req.raw.headers.forEach((value, key) => {
      allHeaders[key] = value;
    });
    console.log('[MQTT Webhook] 所有 Headers:', JSON.stringify(allHeaders, null, 2));
    
    const body = await c.req.json();
    console.log('[MQTT Webhook] 請求內容:', JSON.stringify(body, null, 2));

    // 解析 EMQX 發送的數據
    const { clientid, username, topic, payload, timestamp } = body;

    if (!username) {
      console.error('[MQTT Webhook] 缺少必要參數: username');
      return c.json({ error: 'username is required' }, 400);
    }

    // 解析 payload
    let parsedPayload: any = {};
    try {
      if (typeof payload === 'string') {
        parsedPayload = JSON.parse(payload);
      } else {
        parsedPayload = payload;
      }
    } catch (error) {
      console.error('[MQTT Webhook] Payload 解析失敗:', error);
      return c.json({ error: 'Invalid payload format' }, 400);
    }

    console.log('[MQTT Webhook] 解析後的 Payload:', parsedPayload);

    // 🆕 提取 msg_id（用於 ACK 確認）
    const msgId = parsedPayload.msg_id || parsedPayload.message_id || null;
    if (msgId) {
      console.log('[MQTT Webhook] 📌 訊息 ID:', msgId);
    }

    // ⭐ 支持两种批量数据格式
    let dataArray: any[] = [];
    
    if (Array.isArray(parsedPayload)) {
      // 格式 1: 数组格式 [{"sn":"111","value":20.5}, {"sn":"222","value":30.2}]
      dataArray = parsedPayload;
    } else if (typeof parsedPayload === 'object' && parsedPayload !== null) {
      // 检查是否为键值对格式 {"111":20.5, "222":30.2}
      // 如果对象有 sn 或 value 字段，则为单个设备数据
      const hasSn = 'sn' in parsedPayload || 'deviceSn' in parsedPayload || 'device_sn' in parsedPayload;
      const hasValue = 'value' in parsedPayload;
      
      if (hasSn || hasValue) {
        // 格式 2: 单个设备对象 {"sn":"111","value":20.5} 或 {"value":25.6}
        dataArray = [parsedPayload];
      } else {
        // 格式 3: 键值对格式 {"111":20.5, "222":30.2, "333":25.8}
        // 转换为数组格式
        dataArray = Object.entries(parsedPayload).map(([sn, value]) => ({
          sn,
          value
        }));
        console.log('[MQTT Webhook] 检测到键值对格式，已转换为数组:', dataArray);
      }
    } else {
      console.error('[MQTT Webhook] 不��持的 Payload 格式');
      return c.json({ error: 'Unsupported payload format' }, 400);
    }
    
    const results = [];
    const errors = [];

    for (const dataItem of dataArray) {
      try {
        // 1. 優先從 payload 中提取 SN
        let deviceSn = dataItem.sn || dataItem.deviceSn || dataItem.device_sn;
        
        // 2. 如果 payload 沒有 SN，從 topic 提取 (向後兼容)
        if (!deviceSn) {
          if (topic && topic.includes('/')) {
            const topicParts = topic.split('/');
            if (topicParts.length >= 2) {
              deviceSn = topicParts[1];
            }
          }
        }
        
        // 3. 如果還是沒有 SN，從 clientid 提取
        if (!deviceSn && clientid) {
          deviceSn = clientid;
          if (clientid.includes('_')) {
            const parts = clientid.split('_');
            deviceSn = parts[parts.length - 1];
          }
        }

        if (!deviceSn) {
          errors.push({ error: 'Cannot extract device SN from payload, topic or clientid', dataItem });
          continue;
        }

        console.log('[MQTT Webhook] 處理設備 SN:', deviceSn, 'MQTT用戶:', username);

        // 🔥 新逻辑：根据 SN 搜索数据库中的设备，提取真实用户名
        console.log('[MQTT Webhook] 🔍 搜索數據庫中 SN 為', deviceSn, '的設備...');
        console.log('[MQTT Webhook] 🔍 deviceSn 類型:', typeof deviceSn, '值:', deviceSn);
        
        // 直接使用 Supabase 查询，获取完整的 key 和 value
        const supabase = createClient(
          Deno.env.get('SUPABASE_URL')!,
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
        );
        
        // 🚀 优化：直接查询特定 SN 的设备，避免遍历所有设备
        // 查询格式: device:%:deviceSn
        const { data: matchingDevices, error: queryError } = await supabase
          .from('kv_store_58cb0914')
          .select('key, value')
          .like('key', `device:%:${deviceSn}`);
        
        if (queryError) {
          console.error('[MQTT Webhook] ❌ 查詢設備失敗:', queryError);
          errors.push({ error: queryError.message, deviceSn });
          continue;
        }
        
        console.log('[MQTT Webhook] 🔍 查詢 SN:', deviceSn, '找到', matchingDevices?.length || 0, '個匹配設備');
        
        let deviceInfo: any = null;
        let realUsername: string | null = null;
        let deviceKey: string | null = null;
        
        // 应该只有一个匹配的设备
        if (matchingDevices && matchingDevices.length > 0) {
          const item = matchingDevices[0];
          if (item.key && typeof item.key === 'string') {
            // Key 格式: device:username:sn
            const parts = item.key.split(':');
            if (parts.length === 3 && parts[2] === deviceSn) {
              deviceInfo = item.value;
              realUsername = parts[1];
              deviceKey = item.key;
              console.log('[MQTT Webhook] ✅ 找到設備！');
              console.log('[MQTT Webhook]    Key:', deviceKey);
              console.log('[MQTT Webhook]    SN:', deviceSn);
              console.log('[MQTT Webhook]    用戶名:', realUsername);
            }
          }
        }

        if (!realUsername) {
          console.error('[MQTT Webhook] ❌ 數據庫中找不到 SN:', deviceSn, '的設備');
          errors.push({ error: `Device with SN ${deviceSn} not found in database`, deviceSn });
          continue;
        }
        
        // 提取数值
        let value = dataItem.value || dataItem.temperature || dataItem.temp || 
                    dataItem.humidity || dataItem.data;

        if (value === undefined) {
          console.error('[MQTT Webhook] 無法從 payload 中提取數值');
          errors.push({ error: 'Value not found in payload', deviceSn, dataItem });
          continue;
        }

        console.log('[MQTT Webhook] ✅ 提取的數值:', value);

        // 使用 UTC 時間
        const now = new Date();
        const timestampISO = now.toISOString();
        
        // 獲取 UTC+8 日期用於歷史記錄分組
        const utc8Date = new Date(now.getTime() + (8 * 60 * 60 * 1000));
        const date = utc8Date.toISOString().split('T')[0];
        
        // 使用真实用户名保存历史记录
        const historyKey = `history:${deviceSn}:${date}:${realUsername}`;
        console.log('[MQTT Webhook] 📝 歷史記錄 Key:', historyKey);

        // 獲取今日歷史記錄
        let historyArray: any[] = await kv.get(historyKey) || [];
        
        if (!Array.isArray(historyArray)) {
          historyArray = [];
        }

        // 添加新記錄
        const historyRecord = {
          value: parseFloat(value) || value,
          timestamp: timestampISO,
          source: 'mqtt' // 標記數據來源
        };
        
        historyArray.push(historyRecord);
        await kv.set(historyKey, historyArray);

        console.log('[MQTT Webhook] ✅ 已保存歷史記錄，當前共', historyArray.length, '筆');

        // 更新設備狀態
        if (deviceInfo && deviceKey) {
          const updatedDevice = {
            ...deviceInfo,
            lastValue: value,
            isOnline: true,
            lastStatusCheck: timestampISO,
            offlineDetectedAt: null,
            offlineNotificationSent: false
          };
          await kv.set(deviceKey, updatedDevice);
          console.log('[MQTT Webhook] ✅ 已更新設備狀態');

          // 檢查告警規則
          try {
            await checkAlertRules(realUsername, deviceSn, parseFloat(value) || value, updatedDevice);
            console.log('[MQTT Webhook] ✅ 已檢查告警規則');
          } catch (error) {
            console.error('[MQTT Webhook] 告警檢查失敗:', error);
          }
        }

        results.push({
          success: true,
          deviceSn,
          value,
          timestamp: timestampISO,
          msg_id: msgId  // 🆕 包含訊息 ID
        });

      } catch (itemError: any) {
        console.error('[MQTT Webhook] 處理單筆數據錯誤:', itemError);
        errors.push({ error: itemError.message, dataItem });
      }
    }

    console.log('[MQTT Webhook] ========== 處理完成 ==========');
    console.log('[MQTT Webhook] ✅ 成功:', results.length, '筆');
    console.log('[MQTT Webhook] ❌ 錯誤:', errors.length, '筆');
    if (errors.length > 0) {
      console.error('[MQTT Webhook] 錯誤詳情:', JSON.stringify(errors, null, 2));
    }

    // 🆕 如果有 msg_id，嘗試發送 ACK 回設備
    if (msgId && results.length > 0 && results[0].deviceSn) {
      try {
        const deviceSn = results[0].deviceSn;
        console.log('[MQTT Webhook] 📤 準備發送 ACK 確認...');
        
        // 發送 ACK 到專門的端點（異步，不阻塞響應）
        fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/make-server-58cb0914/mqtt/send-ack`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${Deno.env.get('SUPABASE_ANON_KEY')}`
          },
          body: JSON.stringify({
            device_sn: deviceSn,
            msg_id: msgId,
            status: 'ok',
            timestamp: new Date().toISOString()
          })
        }).catch(err => {
          console.error('[MQTT Webhook] ACK 發送失敗:', err);
        });
        
        console.log('[MQTT Webhook] ✅ ACK 請求已發送（異步）');
      } catch (ackError: any) {
        console.error('[MQTT Webhook] ACK 發送錯誤:', ackError.message);
      }
    }

    return c.json({ 
      success: results.length > 0,
      message: `Processed ${results.length} device(s) from EMQX`,
      msg_id: msgId,  // 🆕 返回訊息 ID
      results,
      errors: errors.length > 0 ? errors : undefined
    });

  } catch (e: any) {
    console.error('[MQTT Webhook] ��理錯誤:', e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

// POST /iot-data: Create or update an item
app.post("/make-server-58cb0914/iot-data", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const { key, value, sn } = await c.req.json();

    if (!key || value === undefined) {
      return c.json({ error: "Key and value are required" }, 400);
    }

    if (!sn) {
      return c.json({ error: "SN is required" }, 400);
    }

    // Use UTC time for all timestamp storage (fix timezone issue)
    const timestamp = new Date().toISOString(); // UTC time with Z marker: "2026-03-08T10:00:00.000Z"
    
    // Get current date in YYYY-MM-DD format (UTC+8 for history key grouping)
    // Note: We convert to UTC+8 ONLY for the date part of the history key
    // The timestamp itself remains in UTC for accurate time calculations
    const now = new Date();
    const utc8Date = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const date = utc8Date.toISOString().split('T')[0];
    const historyKey = `history:${sn}:${date}:${username}`;
    
    // Get existing history for today
    let historyArray: any[] = await kv.get(historyKey) || [];
    
    // Ensure it's an array
    if (!Array.isArray(historyArray)) {
      historyArray = [];
    }
    
    // Store timestamp in ISO format (UTC) for accurate time calculations
    // This ensures consistent parsing across all environments
    const historyRecord = {
      value: parseFloat(value) || value, // Try to convert to number
      timestamp: timestamp // Keep full ISO format: "2026-03-08T10:00:00.000Z"
    };
    
    historyArray.push(historyRecord);
    
    // Save updated history
    await kv.set(historyKey, historyArray);

    // Update device status - mark as online and save last value
    const deviceInfo: any = await kv.get(`device:${username}:${sn}`);
    if (deviceInfo) {
      const updatedDevice = {
        ...deviceInfo,
        lastValue: value,
        isOnline: true, // Device just sent data, so it's online
        lastStatusCheck: new Date().toISOString(),
        offlineDetectedAt: null, // Clear offline timestamp
        offlineNotificationSent: false // Reset notification flag
      };
      await kv.set(`device:${username}:${sn}`, updatedDevice);
      
      // Check alert rules and send notifications
      await checkAlertRules(username, sn, parseFloat(value) || value, updatedDevice);
    }

    return c.json({ success: true, record: historyRecord });
  } catch (e: any) {
    console.error("Error creating data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /iot-data/:key: Delete an item
app.delete("/make-server-58cb0914/iot-data/:key", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const key = c.req.param('key');
    const decodedKey = decodeURIComponent(key);

    await kv.del(`${user.id}:${decodedKey}`);

    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /history/:sn/:date: Get historical data for a specific device and date
app.get("/make-server-58cb0914/history/:sn/:date", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const sn = c.req.param('sn');
    const date = c.req.param('date'); // Format: YYYY-MM-DD
    
    const historyKey = `history:${sn}:${date}:${username}`;
    
    try {
      const historyData = await kv.get(historyKey);
      
      if (!historyData || !Array.isArray(historyData)) {
        // Return empty array if no data found (not an error)
        return c.json([]);
      }
      
      // Convert data format and enrich with sn and username
      // Data is stored as [timestamp, value] arrays, need to convert to objects
      const enrichedData = historyData.map((record: any) => {
        // Handle both array format [timestamp, value] and object format
        if (Array.isArray(record)) {
          return {
            timestamp: record[0],
            value: record[1],
            sn,
            username
          };
        } else {
          // Already in object format
          return {
            ...record,
            sn,
            username
          };
        }
      });
      
      return c.json(enrichedData);
    } catch (kvError: any) {
      // Log KV errors but return empty array to avoid breaking the frontend
      console.error(`[History API] KV error for key ${historyKey}:`, kvError?.message || kvError);
      return c.json([]);
    }
  } catch (e: any) {
    console.error("[History API] Unexpected error:", e?.message || e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

// GET /history/:sn: Get all available dates for a device's historical data
app.get("/make-server-58cb0914/history/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const sn = c.req.param('sn');
    
    // Get all history keys for this device
    const historyPrefix = `history:${sn}:`;
    const allHistory = await kv.getByPrefix(historyPrefix);
    
    // Filter by username and extract dates
    const dates = allHistory
      .map((item: any) => {
        // Parse the key to extract date and username
        // Key format: history:sn:date:username
        const keyParts = item.key?.split(':');
        if (keyParts && keyParts.length >= 4) {
          const itemUsername = keyParts[3];
          const date = keyParts[2];
          if (itemUsername === username) {
            return { date, count: Array.isArray(item) ? item.length : 0 };
          }
        }
        return null;
      })
      .filter((item: any) => item !== null);
    
    return c.json(dates);
  } catch (e: any) {
    console.error("Error fetching history dates:", e);
    return c.json({ error: e.message }, 500);
  }
});

// User Management Routes

// GET /users: List all users
app.get("/make-server-58cb0914/users", authMiddleware, async (c) => {
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    const { data, error } = await supabase.auth.admin.listUsers();

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Sync Check: Ensure all users exist in KV store
    // This runs on every fetch to "repair" missing KV entries (e.g. admin created before KV logic)
    for (const user of data.users) {
      const username = user.user_metadata?.username;
      if (username) {
        try {
          const key = `user:${username}`;
          const existingProfile = await kv.get(key);
          
          if (!existingProfile) {
            // KV entry missing, create it
            // Note: We cannot recover the password hash, so we store a placeholder
            // The user must "Edit" the user and re-enter password to update it in KV if they want to see it.
            const userProfile = {
              note: user.user_metadata.note || "",
              role: user.user_metadata.role || "一般使用者",
              password: "******", // Placeholder
              username: username,
              createdAt: user.created_at
            };
            await kv.set(key, userProfile);
          }
        } catch (err) {
          console.error(`Failed to sync user ${username} to KV:`, err);
        }
      }
    }

    return c.json(data.users);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// POST /users: Create a new user
app.post("/make-server-58cb0914/users", async (c) => {
  try {
    const { email, password, role, note, username } = await c.req.json();

    // Manual Auth Check
    const authHeader = c.req.header('Authorization');
    let isAuthenticated = false;

    if (authHeader) {
      const token = authHeader.split(' ')[1];
      const supabaseAnon = createClient(
        Deno.env.get('SUPABASE_URL') ?? "",
        Deno.env.get('SUPABASE_ANON_KEY') ?? ""
      );
      const { data: { user }, error } = await supabaseAnon.auth.getUser(token);
      if (!error && user) {
        isAuthenticated = true;
      }
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // If not authenticated, check if system is empty (Bootstrap mode)
    if (!isAuthenticated) {
      const { data: { users }, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
      // If there are no users, allow creating the first one (Admin Bootstrap)
      const isSystemEmpty = !error && users && users.length === 0;

      if (!isSystemEmpty) {
        return c.json({ error: 'Unauthorized' }, 401);
      }
    }

    if (!email || !password) {
      return c.json({ error: "Email and password are required" }, 400);
    }

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      user_metadata: { role, note, username },
      email_confirm: true
    });

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Save user profile to KV store for visibility in Supabase Table Editor
    if (data.user) {
      const userProfile = {
        note,
        role,
        password,
        username,
        createdAt: new Date().toISOString()
      };
      // Use simpler key format as requested: user:{username}
      await kv.set(`user:${username}`, userProfile);
    }

    return c.json(data);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// PUT /users/:id: Update a user
app.put("/make-server-58cb0914/users/:id", authMiddleware, async (c) => {
  try {
    const id = c.req.param('id');
    const { email, password, role, note, username } = await c.req.json();
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // Get current user to check if username changed
    const { data: { user: currentUser }, error: getUserError } = await supabase.auth.admin.getUserById(id);
    if (getUserError || !currentUser) {
      return c.json({ error: "User not found" }, 404);
    }

    const oldUsername = currentUser.user_metadata?.username;

    // Prepare update object
    const updateData: any = {
      user_metadata: { role, note, username },
      email_confirm: true
    };
    
    if (email) updateData.email = email;
    if (password) updateData.password = password;

    const { data, error } = await supabase.auth.admin.updateUserById(id, updateData);

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Update KV Store
    // 1. Delete old key if username changed
    if (oldUsername && oldUsername !== username) {
      await kv.del(`user:${oldUsername}`);
    }
    
    // 2. Set new data
    const userProfile = {
      note,
      role,
      password: password || "******", // Keep old password or mask it if not provided in update? Actually for admin display we might want it.
      // Ideally we shouldn't store passwords in plain text, but based on user requirement to see it in KV...
      // If password is not updated, we might lose it if we don't fetch it from old KV record.
      // Let's try to fetch old KV record to preserve password if not changing.
      username,
      updatedAt: new Date().toISOString()
    };

    // Try to get old profile to preserve password if not provided
    try {
       const oldKey = oldUsername ? `user:${oldUsername}` : `user:${username}`;
       const oldProfile: any = await kv.get(oldKey);
       if (oldProfile && !password) {
         userProfile.password = oldProfile.password;
       }
       if (oldProfile && oldProfile.createdAt) {
         (userProfile as any).createdAt = oldProfile.createdAt;
       }
    } catch (e) {
      // Ignore
    }

    await kv.set(`user:${username}`, userProfile);

    return c.json(data);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /users/:id: Delete a user
app.delete("/make-server-58cb0914/users/:id", authMiddleware, async (c) => {
  try {
    const id = c.req.param('id');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // Get user to find username for KV deletion before deleting the user
    const { data: { user }, error: getError } = await supabase.auth.admin.getUserById(id);

    const { error } = await supabase.auth.admin.deleteUser(id);

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Also delete from KV store if user and username existed
    if (user && user.user_metadata && user.user_metadata.username) {
      await kv.del(`user:${user.user_metadata.username}`);
      // Also try to delete old format just in case
      await kv.del(`user_profile:${id}`);
    } else {
       // Fallback for old format
       await kv.del(`user_profile:${id}`);
    }

    return c.json({ success: true });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// Device Management Routes

// GET /devices: List all devices for the authenticated user
app.get("/make-server-58cb0914/devices", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[Devices List] Fetching devices for user: ${username}`);
    
    // Fetch all devices that start with "device:username:"
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    console.log(`[Devices List] Found ${devices.length} devices for user ${username}`);
    
    if (devices.length > 0) {
      console.log(`[Devices List] First device sample:`, JSON.stringify(devices[0]));
    }
    
    // Transform the data to include the full key structure
    const transformedDevices = devices.map((device: any) => ({
      ...device,
      id: device.sn, // Use SN as ID for frontend
      username: username
    }));
    
    return c.json(transformedDevices);
  } catch (e: any) {
    console.error("[Devices List] Error fetching devices:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /devices: Create a new device
app.post("/make-server-58cb0914/devices", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const { name, sn, unit, uploadCycle, isActive, sortOrder } = await c.req.json();

    if (!name || !sn || !unit) {
      return c.json({ error: "Name, SN, and unit are required" }, 400);
    }

    // Check if device with this SN already exists across ALL users (global uniqueness)
    const allDevicesWithSN = await kv.getByPrefix(`device:`);
    const snExists = allDevicesWithSN.some((device: any) => device.sn === sn);
    
    if (snExists) {
      return c.json({ error: "設備號(SN)已存在於系統中，請使用不同的SN" }, 400);
    }

    const deviceData = {
      sn,
      name,
      unit,
      username, // Store username in device object
      isActive: isActive !== undefined ? isActive : true,
      sortOrder: sortOrder !== undefined ? sortOrder : 0,
      uploadCycle: uploadCycle || 60,
      isOnline: true, // Initially set as waiting (not offline)
      offlineNotificationSent: false,
      offlineDetectedAt: null
    };

    // Store with key format: device:username:sn
    // No need to create IoT data here - it will be created when actual data is uploaded
    await kv.set(`device:${username}:${sn}`, deviceData);

    return c.json({ ...deviceData, id: sn });
  } catch (e: any) {
    console.error("Error creating device:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /devices/:sn: Update a device
app.put("/make-server-58cb0914/devices/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('sn');
    const { name, unit, uploadCycle, isActive, sortOrder } = await c.req.json();

    // Get existing device
    const existingDevice: any = await kv.get(`device:${username}:${deviceSn}`);
    if (!existingDevice) {
      return c.json({ error: "Device not found" }, 404);
    }

    // Use existing values if not provided, preserve status fields
    const updatedDeviceData = {
      sn: deviceSn, // SN cannot be changed
      name: name || existingDevice.name,
      unit: unit || existingDevice.unit,
      username: existingDevice.username || username, // Preserve or set username
      isActive: isActive !== undefined ? isActive : existingDevice.isActive,
      sortOrder: sortOrder !== undefined ? sortOrder : existingDevice.sortOrder,
      uploadCycle: uploadCycle || existingDevice.uploadCycle || 60,
      // Preserve online status and notification fields
      isOnline: existingDevice.isOnline !== undefined ? existingDevice.isOnline : true,
      lastValue: existingDevice.lastValue,
      offlineNotificationSent: existingDevice.offlineNotificationSent || false,
      offlineDetectedAt: existingDevice.offlineDetectedAt || null,
      lastStatusCheck: existingDevice.lastStatusCheck
    };

    await kv.set(`device:${username}:${deviceSn}`, updatedDeviceData);

    // Update IoT data key if name changed
    if (name && existingDevice.name !== name) {
      // Get existing IoT data
      const oldIotData: any = await kv.get(`${user.id}:${existingDevice.name}`);
      if (oldIotData) {
        // Delete old key
        await kv.del(`${user.id}:${existingDevice.name}`);
        // Create new key with updated name
        const newIotData = {
          ...oldIotData,
          key: name,
          device_sn: deviceSn
        };
        await kv.set(`${user.id}:${name}`, newIotData);
      }
    }

    return c.json({ ...updatedDeviceData, id: deviceSn, username });
  } catch (e: any) {
    console.error("Error updating device:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PATCH /devices/:sn: Update device name only (for quick inline editing)
app.patch("/make-server-58cb0914/devices/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('sn');
    const { name } = await c.req.json();

    if (!name || !name.trim()) {
      return c.json({ error: "Device name cannot be empty" }, 400);
    }

    // Get existing device
    const existingDevice: any = await kv.get(`device:${username}:${deviceSn}`);
    if (!existingDevice) {
      return c.json({ error: "Device not found" }, 404);
    }

    // Update only the name
    const updatedDeviceData = {
      ...existingDevice,
      name: name.trim()
    };

    await kv.set(`device:${username}:${deviceSn}`, updatedDeviceData);

    console.log(`[Device Update] Device ${deviceSn} name updated to: ${name}`);

    return c.json({ success: true, device: updatedDeviceData });
  } catch (e: any) {
    console.error("Error updating device name:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /devices/:sn: Delete a device
app.delete("/make-server-58cb0914/devices/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('sn');

    // Get device to find its name for IoT data deletion
    const device: any = await kv.get(`device:${username}:${deviceSn}`);
    
    // Delete device configuration
    await kv.del(`device:${username}:${deviceSn}`);

    // Delete associated IoT data if exists
    if (device && device.name) {
      await kv.del(`${user.id}:${device.name}`);
    }

    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting device:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Group Management Routes

// GET /groups: List all groups for the authenticated user
app.get("/make-server-58cb0914/groups", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[Groups List] Fetching groups for user: ${username}`);
    
    // Fetch all groups that start with "group:username:"
    const groups = await kv.getByPrefix(`group:${username}:`);
    
    console.log(`[Groups List] Found ${groups.length} groups for user ${username}`);
    
    return c.json({ groups });
  } catch (e: any) {
    console.error("[Groups List] Error fetching groups:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /groups: Create a new group
app.post("/make-server-58cb0914/groups", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const { name, deviceSns } = await c.req.json();

    if (!name) {
      return c.json({ error: "分組名稱是必填的" }, 400);
    }

    // Check if group name already exists
    const existingGroups = await kv.getByPrefix(`group:${username}:`);
    const nameExists = existingGroups.some((g: any) => g.name === name);
    
    if (nameExists) {
      return c.json({ error: "分組名稱已存在" }, 400);
    }

    // Generate unique ID
    const groupId = `group-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const groupData = {
      id: groupId,
      name,
      username,
      createdAt: new Date().toISOString()
    };

    // Save group
    await kv.set(`group:${username}:${groupId}`, groupData);

    // If deviceSns array is provided, assign devices to this group
    if (Array.isArray(deviceSns) && deviceSns.length > 0) {
      const devices = await kv.getByPrefix(`device:${username}:`);
      for (const device of devices) {
        if (deviceSns.includes(device.sn)) {
          device.group = name;
          await kv.set(`device:${username}:${device.sn}`, device);
        }
      }
    }

    console.log(`[Group Create] Created group ${name} for user ${username}`);

    return c.json({ success: true, group: groupData });
  } catch (e: any) {
    console.error("Error creating group:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /groups/:id: Update a group
app.put("/make-server-58cb0914/groups/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const groupId = c.req.param('id');
    const { name, deviceSns } = await c.req.json();

    if (!name) {
      return c.json({ error: "分組名稱是必填的" }, 400);
    }

    // Get existing group
    const group: any = await kv.get(`group:${username}:${groupId}`);
    
    if (!group) {
      return c.json({ error: "分組不存在" }, 404);
    }

    // Check if new name conflicts with another group
    const existingGroups = await kv.getByPrefix(`group:${username}:`);
    const nameExists = existingGroups.some((g: any) => g.name === name && g.id !== groupId);
    
    if (nameExists) {
      return c.json({ error: "分組名稱已存在" }, 400);
    }

    // Get the old group name for updating devices
    const oldGroupName = group.name;

    // Update group
    group.name = name;
    group.updatedAt = new Date().toISOString();
    await kv.set(`group:${username}:${groupId}`, group);

    // Update all devices
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    // If deviceSns array is provided, use it to update device assignments
    if (Array.isArray(deviceSns)) {
      for (const device of devices) {
        if (device.group === oldGroupName) {
          // Remove old group assignment if device is not in the new list
          if (!deviceSns.includes(device.sn)) {
            device.group = undefined;
            await kv.set(`device:${username}:${device.sn}`, device);
          } else {
            // Update to new group name if it changed
            if (name !== oldGroupName) {
              device.group = name;
              await kv.set(`device:${username}:${device.sn}`, device);
            }
          }
        } else if (deviceSns.includes(device.sn)) {
          // Add device to this group
          device.group = name;
          await kv.set(`device:${username}:${device.sn}`, device);
        }
      }
    } else {
      // Legacy behavior: just rename the group for existing devices
      for (const device of devices) {
        if (device.group === oldGroupName) {
          device.group = name;
          await kv.set(`device:${username}:${device.sn}`, device);
        }
      }
    }

    console.log(`[Group Update] Updated group ${groupId} to ${name} for user ${username}`);

    return c.json({ success: true, group });
  } catch (e: any) {
    console.error("Error updating group:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /groups/:id: Delete a group
app.delete("/make-server-58cb0914/groups/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const groupId = c.req.param('id');

    // Get group to find its name
    const group: any = await kv.get(`group:${username}:${groupId}`);
    
    if (!group) {
      return c.json({ error: "分組不存在" }, 404);
    }

    // Delete group
    await kv.del(`group:${username}:${groupId}`);

    // Remove group from all devices that belong to this group
    const devices = await kv.getByPrefix(`device:${username}:`);
    for (const device of devices) {
      if (device.group === group.name) {
        device.group = undefined;
        await kv.set(`device:${username}:${device.sn}`, device);
      }
    }

    console.log(`[Group Delete] Deleted group ${groupId} for user ${username}`);

    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting group:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /device/cards: Get device cards for monitoring (used by BackgroundMonitor and ProjectMonitoring)
app.get("/make-server-58cb0914/device/cards", authMiddleware, async (c) => {
  try {
    const username = c.req.query('username');
    
    if (!username) {
      return c.json({ error: "Username is required" }, 400);
    }
    
    console.log(`[Device Cards] Fetching device cards for user: ${username}`);
    
    // Fetch all devices for this user
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    console.log(`[Device Cards] Found ${devices.length} devices for user ${username}`);
    
    // Transform to device card format
    const deviceCards = devices
      .filter((device: any) => device.isActive !== false) // Only active devices
      .map((device: any) => ({
        sn: device.sn,
        name: device.name,
        uploadCycle: device.uploadCycle || 60,
        unit: device.unit,
        username: device.username || username,
        group: device.group,
        isOnline: device.isOnline,
        lastValue: device.lastValue,
        lastStatusCheck: device.lastStatusCheck,
        offlineDetectedAt: device.offlineDetectedAt,
        offlineNotificationSent: device.offlineNotificationSent
      }))
      .sort((a: any, b: any) => {
        // Sort by sortOrder if available
        const orderA = devices.find((d: any) => d.sn === a.sn)?.sortOrder || 0;
        const orderB = devices.find((d: any) => d.sn === b.sn)?.sortOrder || 0;
        return orderA - orderB;
      });
    
    return c.json({ data: deviceCards });
  } catch (e: any) {
    console.error("[Device Cards] Error fetching device cards:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /mqtt/data: Get latest MQTT data for all devices (used by BackgroundMonitor and ProjectMonitoring)
app.get("/make-server-58cb0914/mqtt/data", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[MQTT Data] Fetching latest MQTT data for user: ${username}`);
    
    // Get all devices for this user
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    // Get current date in UTC+8 for history lookup
    const now = new Date();
    const utc8Date = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const today = utc8Date.toISOString().split('T')[0];
    
    // Collect latest data for each device
    const mqttData = [];
    
    for (const device of devices) {
      try {
        // Try to get today's history
        const historyKey = `history:${device.sn}:${today}:${username}`;
        const historyArray: any[] = await kv.get(historyKey) || [];
        
        if (Array.isArray(historyArray) && historyArray.length > 0) {
          // Get the latest record
          const latestRecord = historyArray[historyArray.length - 1];
          
          mqttData.push({
            sn: device.sn,
            value: latestRecord.value,
            timestamp: latestRecord.timestamp
          });
        } else if (device.lastValue !== undefined && device.lastValue !== null) {
          // Fallback: use lastValue from device object if no history today
          mqttData.push({
            sn: device.sn,
            value: device.lastValue,
            timestamp: device.lastStatusCheck || new Date().toISOString()
          });
        }
      } catch (error) {
        console.error(`[MQTT Data] Error fetching data for device ${device.sn}:`, error);
      }
    }
    
    console.log(`[MQTT Data] Found ${mqttData.length} data records`);
    
    return c.json({ data: mqttData });
  } catch (e: any) {
    console.error("[MQTT Data] Error fetching MQTT data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Notification Settings Routes

// GET /notification-settings: Get notification settings
app.get("/make-server-58cb0914/notification-settings", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get notification settings from KV store
    const settings: any = await kv.get(`notification:${username}`);
    
    if (!settings) {
      // Return default settings
      return c.json({
        slackEnabled: false,
        slackWebhookUrl: '',
        emailEnabled: false,
        smtpHost: '',
        smtpPort: '587',
        smtpUser: '',
        smtpPassword: '',
        senderEmail: '',
        senderName: 'PUYOUNG IoT 系統'
      });
    }
    
    return c.json(settings);
  } catch (e: any) {
    console.error("Error fetching notification settings:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /notification-settings: Save notification settings
app.post("/make-server-58cb0914/notification-settings", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    const { 
      slackEnabled, 
      slackWebhookUrl,
      emailEnabled,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPassword,
      senderEmail,
      senderName
    } = await c.req.json();
    
    // Save to KV store
    await kv.set(`notification:${username}`, {
      slackEnabled: slackEnabled || false,
      slackWebhookUrl: slackWebhookUrl || '',
      emailEnabled: emailEnabled || false,
      smtpHost: smtpHost || '',
      smtpPort: smtpPort || '587',
      smtpUser: smtpUser || '',
      smtpPassword: smtpPassword || '',
      senderEmail: senderEmail || '',
      senderName: senderName || 'PUYOUNG IoT 系統',
      updatedAt: new Date().toISOString()
    });
    
    console.log(`[Notification Settings] Updated for user ${username}: Slack ${slackEnabled ? 'enabled' : 'disabled'}, Email ${emailEnabled ? 'enabled' : 'disabled'}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error saving notification settings:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /notification-settings/test: Send test Slack notification
app.post("/make-server-58cb0914/notification-settings/test", authMiddleware, async (c) => {
  try {
    const { slackWebhookUrl } = await c.req.json();
    
    if (!slackWebhookUrl) {
      return c.json({ error: 'Slack Webhook URL is required' }, 400);
    }
    
    // Send test message to Slack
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
            text: "*PUYOUNG IoT 管理系統*\n\n✅ Slack 通報設定��功！系統已準備好在設備離線時發送通知。"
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
    
    const response = await fetch(slackWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testMessage)
    });
    
    if (!response.ok) {
      throw new Error('Failed to send Slack notification');
    }
    
    console.log('[Notification Test] Test notification sent successfully');
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error sending test notification:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /notification-settings/test-email: Send test Email notification
app.post("/make-server-58cb0914/notification-settings/test-email", authMiddleware, async (c) => {
  try {
    const { smtpHost, smtpPort, smtpUser, smtpPassword, senderEmail, senderName, testEmailAddress } = await c.req.json();
    
    if (!smtpHost || !smtpUser || !smtpPassword || !senderEmail || !testEmailAddress) {
      return c.json({ error: '缺少必要的 Email 設定' }, 400);
    }
    
    // Send test email using SMTP
    const emailSent = await sendEmail({
      smtpHost,
      smtpPort: parseInt(smtpPort) || 587,
      smtpUser,
      smtpPassword,
      senderEmail,
      senderName: senderName || 'PUYOUNG IoT 系統',
      to: testEmailAddress,
      subject: '🧪 PUYOUNG IoT 系統測試訊息',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #14b8a6 0%, #10b981 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
            <h1 style="color: white; margin: 0; font-size: 24px;">🧪 測試通知</h1>
          </div>
          <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
            <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <h2 style="color: #1e293b; margin-top: 0;">PUYOUNG IoT 管理系統</h2>
              <p style="color: #64748b; line-height: 1.6;">
                ✅ Email 通報設定成功！系統已準備好在設備異常時發送通知。
              </p>
              <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
                <p style="color: #94a3b8; font-size: 12px; margin: 0;">
                  測試時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                </p>
              </div>
            </div>
          </div>
        </div>
      `
    });
    
    if (!emailSent) {
      throw new Error('Failed to send email');
    }
    
    console.log('[Email Test] Test email sent successfully to', testEmailAddress);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error sending test email:", e);
    return c.json({ error: e.message || 'Email 發送失敗' }, 500);
  }
});

// Role Management Routes

// GET /roles: Get all roles
app.get("/make-server-58cb0914/roles", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    // Get all roles from KV store
    const rolesData = await kv.getByPrefix(`role:${username}:`);
    
    // Transform to frontend format
    const roles = rolesData.map((role: any) => ({
      id: role.id,
      name: role.name,
      description: role.description || '',
      permissions: role.permissions || [],
      createdAt: role.createdAt
    }));
    
    return c.json(roles);
  } catch (e: any) {
    console.error("Error fetching roles:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /roles: Create a new role
app.post("/make-server-58cb0914/roles", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    const { name, description, permissions } = await c.req.json();
    
    if (!name || !permissions || permissions.length === 0) {
      return c.json({ error: 'Name and permissions are required' }, 400);
    }
    
    // Generate unique ID
    const roleId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const roleData = {
      id: roleId,
      name,
      description: description || '',
      permissions,
      createdAt: new Date().toISOString(),
      username
    };
    
    // Save to KV store
    await kv.set(`role:${username}:${roleId}`, roleData);
    
    console.log(`[Role Management] Created role: ${name} for user ${username}`);
    
    return c.json(roleData);
  } catch (e: any) {
    console.error("Error creating role:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /roles/:id: Update a role
app.put("/make-server-58cb0914/roles/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const roleId = c.req.param('id');
    
    const { name, description, permissions } = await c.req.json();
    
    if (!name || !permissions || permissions.length === 0) {
      return c.json({ error: 'Name and permissions are required' }, 400);
    }
    
    // Get existing role
    const existingRole: any = await kv.get(`role:${username}:${roleId}`);
    
    if (!existingRole) {
      return c.json({ error: 'Role not found' }, 404);
    }
    
    const updatedRole = {
      ...existingRole,
      name,
      description: description || '',
      permissions,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated role
    await kv.set(`role:${username}:${roleId}`, updatedRole);
    
    console.log(`[Role Management] Updated role: ${name} for user ${username}`);
    
    return c.json(updatedRole);
  } catch (e: any) {
    console.error("Error updating role:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /roles/:id: Delete a role
app.delete("/make-server-58cb0914/roles/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const roleId = c.req.param('id');
    
    // Delete role from KV store
    await kv.del(`role:${username}:${roleId}`);
    
    console.log(`[Role Management] Deleted role ${roleId} for user ${username}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting role:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Alert Rules Management Routes

// GET /alert-rules: Get all alert rules
app.get("/make-server-58cb0914/alert-rules", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all alert rules from KV store
    const alertsData = await kv.getByPrefix(`alert:${username}:`);
    
    // Transform to frontend format
    const alerts = alertsData.map((alert: any) => ({
      id: alert.id,
      deviceId: alert.deviceId,
      deviceName: alert.deviceName,
      deviceSn: alert.deviceSn,
      upperLimit: alert.upperLimit,
      lowerLimit: alert.lowerLimit,
      emailNotification: alert.emailNotification,
      slackNotification: alert.slackNotification,
      description: alert.description || '',
      enabled: alert.enabled !== false,
      offlineAlert: alert.offlineAlert || false,
      recoveryAlert: alert.recoveryAlert || false,
      delayMinutes: alert.delayMinutes !== undefined && alert.delayMinutes !== null ? alert.delayMinutes : 5,
      notificationMode: alert.notificationMode || 'immediate',
      continuousAlert: alert.continuousAlert || false,
      continuousIntervalMinutes: alert.continuousIntervalMinutes || 5,
      createdAt: alert.createdAt
    }));
    
    return c.json(alerts);
  } catch (e: any) {
    console.error("Error fetching alert rules:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /alert-rules: Create a new alert rule
app.post("/make-server-58cb0914/alert-rules", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    const { 
      deviceId, deviceName, deviceSn, upperLimit, lowerLimit,
      emailNotification, emailRecipients, slackNotification, description,
      enabled, offlineAlert, recoveryAlert, delayMinutes, notificationMode,
      continuousAlert, continuousIntervalMinutes
    } = await c.req.json();
    
    if (!deviceId) {
      return c.json({ error: 'Device ID is required' }, 400);
    }
    
    if (upperLimit === null && lowerLimit === null) {
      return c.json({ error: 'At least one limit (upper or lower) is required' }, 400);
    }
    
    if (!emailNotification && !slackNotification) {
      return c.json({ error: 'At least one notification method is required' }, 400);
    }
    
    if (emailNotification && !emailRecipients) {
      return c.json({ error: 'Email recipients are required when email notification is enabled' }, 400);
    }
    
    // Generate unique ID
    const alertId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const alertData = {
      id: alertId,
      deviceId,
      deviceName,
      deviceSn,
      upperLimit,
      lowerLimit,
      emailNotification: emailNotification || false,
      emailRecipients: emailRecipients || '',
      slackNotification: slackNotification || false,
      description: description || '',
      enabled: enabled !== false,
      offlineAlert: offlineAlert || false,
      recoveryAlert: recoveryAlert || false,
      delayMinutes: delayMinutes || 5,
      notificationMode: notificationMode || 'immediate',
      continuousAlert: continuousAlert || false,
      continuousIntervalMinutes: continuousIntervalMinutes || 5,
      createdAt: new Date().toISOString(),
      username
    };
    
    // Save to KV store
    await kv.set(`alert:${username}:${alertId}`, alertData);
    
    console.log(`[Alert Rules] Created alert rule for device ${deviceName} (${deviceSn})`);
    
    return c.json(alertData);
  } catch (e: any) {
    console.error("Error creating alert rule:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /alert-rules/:id: Update an alert rule
app.put("/make-server-58cb0914/alert-rules/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const alertId = c.req.param('id');
    
    const { 
      deviceId, deviceName, deviceSn, upperLimit, lowerLimit,
      emailNotification, emailRecipients, slackNotification, description,
      enabled, offlineAlert, recoveryAlert, delayMinutes, notificationMode,
      continuousAlert, continuousIntervalMinutes
    } = await c.req.json();
    
    // Get existing alert
    const existingAlert: any = await kv.get(`alert:${username}:${alertId}`);
    
    if (!existingAlert) {
      return c.json({ error: 'Alert rule not found' }, 404);
    }
    
    const updatedAlert = {
      ...existingAlert,
      deviceId: deviceId !== undefined ? deviceId : existingAlert.deviceId,
      deviceName: deviceName !== undefined ? deviceName : existingAlert.deviceName,
      deviceSn: deviceSn !== undefined ? deviceSn : existingAlert.deviceSn,
      upperLimit: upperLimit !== undefined ? upperLimit : existingAlert.upperLimit,
      lowerLimit: lowerLimit !== undefined ? lowerLimit : existingAlert.lowerLimit,
      emailNotification: emailNotification !== undefined ? emailNotification : existingAlert.emailNotification,
      emailRecipients: emailRecipients !== undefined ? emailRecipients : (existingAlert.emailRecipients || ''),
      slackNotification: slackNotification !== undefined ? slackNotification : existingAlert.slackNotification,
      description: description !== undefined ? description : existingAlert.description,
      enabled: enabled !== undefined ? enabled : existingAlert.enabled,
      offlineAlert: offlineAlert !== undefined ? offlineAlert : existingAlert.offlineAlert,
      recoveryAlert: recoveryAlert !== undefined ? recoveryAlert : existingAlert.recoveryAlert,
      delayMinutes: delayMinutes !== undefined ? delayMinutes : existingAlert.delayMinutes,
      notificationMode: notificationMode !== undefined ? notificationMode : (existingAlert.notificationMode || 'immediate'),
      continuousAlert: continuousAlert !== undefined ? continuousAlert : (existingAlert.continuousAlert || false),
      continuousIntervalMinutes: continuousIntervalMinutes !== undefined ? continuousIntervalMinutes : (existingAlert.continuousIntervalMinutes || 5),
      updatedAt: new Date().toISOString()
    };
    
    // Save updated alert
    await kv.set(`alert:${username}:${alertId}`, updatedAlert);
    
    console.log(`[Alert Rules] Updated alert rule ${alertId}`);
    
    return c.json(updatedAlert);
  } catch (e: any) {
    console.error("Error updating alert rule:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /alert-rules/:id: Delete an alert rule
app.delete("/make-server-58cb0914/alert-rules/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const alertId = c.req.param('id');
    
    // Delete alert rule from KV store
    await kv.del(`alert:${username}:${alertId}`);
    
    console.log(`[Alert Rules] Deleted alert rule ${alertId}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting alert rule:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /alert-states: Get current abnormal states for all devices
app.get("/make-server-58cb0914/alert-states", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[Alert States] Fetching alert states for user: ${username}`);
    
    // Get all alert states from KV store
    const alertStates = await kv.getByPrefix(`alert-state:${username}:`);
    
    console.log(`[Alert States] Found ${alertStates?.length || 0} alert states`);
    
    // Ensure alertStates is an array
    if (!Array.isArray(alertStates)) {
      console.error('[Alert States] alertStates is not an array:', alertStates);
      return c.json([]);
    }
    
    // Filter only abnormal states and return them
    const abnormalDevices = alertStates
      .filter((state: any) => state && state.isAbnormal && state.deviceSn)
      .map((state: any) => ({
        alertId: state.alertId,
        deviceSn: state.deviceSn,
        isAbnormal: state.isAbnormal,
        abnormalStartTime: state.abnormalStartTime,
        notificationSent: state.notificationSent
      }));
    
    console.log(`[Alert States] Returning ${abnormalDevices.length} abnormal devices`);
    
    return c.json(abnormalDevices);
  } catch (e: any) {
    console.error("Error fetching alert states:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Alert History Management Routes

// GET /alert-history: Get all alert history records
app.get("/make-server-58cb0914/alert-history", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all alert history from KV store
    const historyData = await kv.getByPrefix(`alert-history:${username}:`);
    
    // Sort by occurred time (newest first)
    const sortedHistory = historyData.sort((a: any, b: any) => {
      const dateA = new Date(a.occurredAt).getTime();
      const dateB = new Date(b.occurredAt).getTime();
      return dateB - dateA;
    });
    
    return c.json(sortedHistory);
  } catch (e: any) {
    console.error("Error fetching alert history:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /alert-history/:id: Update alert history (e.g., change status, add remark)
app.put("/make-server-58cb0914/alert-history/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const historyId = c.req.param('id');
    
    const { status, remark, recoveredAt } = await c.req.json();
    
    // Get existing history record
    const existingHistory: any = await kv.get(`alert-history:${username}:${historyId}`);
    
    if (!existingHistory) {
      return c.json({ error: 'Alert history not found' }, 404);
    }
    
    const updatedHistory = {
      ...existingHistory,
      status: status !== undefined ? status : existingHistory.status,
      remark: remark !== undefined ? remark : existingHistory.remark,
      recoveredAt: recoveredAt !== undefined ? recoveredAt : existingHistory.recoveredAt,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated history
    await kv.set(`alert-history:${username}:${historyId}`, updatedHistory);
    
    console.log(`[Alert History] Updated history ${historyId}`);
    
    return c.json(updatedHistory);
  } catch (e: any) {
    console.error("Error updating alert history:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /alert-history/:id: Delete an alert history record
app.delete("/make-server-58cb0914/alert-history/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const historyId = c.req.param('id');
    
    // Delete history record from KV store
    await kv.del(`alert-history:${username}:${historyId}`);
    
    console.log(`[Alert History] Deleted history ${historyId}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting alert history:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DEBUG API: Get all data related to a specific device SN
app.get("/make-server-58cb0914/debug/device/:sn", authMiddleware, async (c) => {
  try {
    const deviceSn = c.req.param('sn');
    
    console.log(`[DEBUG] Searching for all data related to device ${deviceSn}`);
    
    // Search all devices with this SN
    const allDevices = await kv.getByPrefix('device:');
    const matchingDevices = allDevices.filter((d: any) => d.sn === deviceSn);
    
    // Search all alert rules with this SN
    const allAlerts = await kv.getByPrefix('alert:');
    const matchingAlerts = allAlerts.filter((a: any) => a.deviceSn === deviceSn);
    
    // Search all alert histories with this SN
    const allHistories = await kv.getByPrefix('alert-history:');
    const matchingHistories = allHistories.filter((h: any) => h.deviceSn === deviceSn);
    
    return c.json({
      deviceSn,
      devices: matchingDevices,
      alerts: matchingAlerts,
      histories: matchingHistories.slice(0, 10), // Limit to 10 most recent
      summary: {
        totalDevices: matchingDevices.length,
        totalAlerts: matchingAlerts.length,
        totalHistories: matchingHistories.length
      }
    });
  } catch (e: any) {
    console.error("Error in debug API:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Function to send Slack notification for offline device
async function sendDeviceOfflineNotification(device: any) {
  try {
    console.log(`[Offline Notification] === Starting offline notification check for device ${device.sn} ===`);
    console.log(`[Offline Notification] Device username: ${device.username}`);
    
    // ⚠️ 關鍵：雙重檢查機制 - 重新從 KV 讀取最新的設備狀態，防止並發請求同時觸發
    const deviceKey = `device:${device.username}:${device.sn}`;
    const latestDevice: any = await kv.get(deviceKey);
    
    if (!latestDevice) {
      console.log(`[Offline Notification] ❌ Device ${device.sn} not found in KV store`);
      return;
    }
    
    // 檢查最新設備是否仍然離線
    if (latestDevice.isOnline) {
      console.log(`[Offline Notification] ❌ Device ${device.sn} is already online (status changed), skipping notification`);
      return;
    }
    
    // Check if we already sent a notification for this offline period (雙重檢���最新狀態)
    if (latestDevice.offlineNotificationSent) {
      console.log(`[Offline Notification] ❌ Skipped for device ${device.sn}: notification already sent (double-check)`);
      return;
    }
    
    // ⚠️ 防止短時間內重複發送（檢查最後通知時間）
    if (latestDevice.lastOfflineNotificationTime) {
      const timeSinceLastNotification = Date.now() - new Date(latestDevice.lastOfflineNotificationTime).getTime();
      if (timeSinceLastNotification < 10000) { // 10 seconds
        console.log(`[Offline Notification] ⏱️ Skipped for device ${device.sn}: last notification was ${(timeSinceLastNotification/1000).toFixed(1)}s ago (too recent)`);
        return;
      }
    }
    
    // Get notification settings for this user
    const settings: any = await kv.get(`notification:${device.username}`);
    
    console.log(`[Offline Notification] Notification settings found: ${settings ? 'YES' : 'NO'}`);
    if (settings) {
      console.log(`[Offline Notification] Slack enabled: ${settings.slackEnabled}, Email enabled: ${settings.emailEnabled}`);
    }
    
    if (!settings || (!settings.slackEnabled && !settings.emailEnabled)) {
      console.log(`[Offline Notification] ❌ Skipped for device ${device.sn}: notifications not configured`);
      return;
    }
    
    // Check if any alert rule for this device has offline alert enabled
    const allAlerts = await kv.getByPrefix(`alert:${device.username}:`);
    console.log(`[Offline Notification] Found ${allAlerts.length} total alert rules for user ${device.username}`);
    
    const deviceAlertsWithOffline = allAlerts.filter((alert: any) => 
      alert.deviceSn === device.sn && alert.enabled && alert.offlineAlert
    );
    
    console.log(`[Offline Notification] Found ${deviceAlertsWithOffline.length} offline alert rules for device ${device.sn}`);
    
    if (deviceAlertsWithOffline.length === 0) {
      console.log(`[Offline Notification] ❌ Skipped for device ${device.sn}: no offline alerts enabled for this device`);
      return;
    }
    
    console.log(`[Offline Notification] ✅ All checks passed, sending offline notification for device ${device.sn} (${deviceAlertsWithOffline.length} alert rules)`);
    
    // ⚠️⚠️⚠️ 關鍵修復：在發送通報之前先標記設備，防止並發請求重複發送 ⚠️⚠️⚠️
    // 立即標記為已發送，並清除待確認狀態，阻止其他並發請求
    const markBeforeSend = {
      ...latestDevice,
      offlineNotificationSent: true,
      lastOfflineNotificationTime: new Date().toISOString(),
      pendingOfflineTime: null // 清除待確認狀態
    };
    await kv.set(deviceKey, markBeforeSend);
    console.log(`[Offline Notification] 🔒 Pre-marked device ${device.sn} as notification sent and cleared pending status (before actual sending)`);
    
    // ⚠️ 不記錄離線告警歷史 - 根據用戶需求，離線狀態不列入告警歷史記錄
    // Record offline alert history
    // const alertHistoryId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    // const alertHistoryData = {
    //   id: alertHistoryId,
    //   deviceSn: device.sn,
    //   deviceName: device.name,
    //   deviceUnit: device.unit || '',
    //   alertType: '設備離線',
    //   alertReason: `設備超過預期上傳週期 ${device.uploadCycle || 60} 秒未回應`,
    //   currentValue: device.lastValue || null,
    //   upperLimit: null,
    //   lowerLimit: null,
    //   occurredAt: device.offlineDetectedAt || new Date().toISOString(),
    //   recoveredAt: null,
    //   status: '處理中',
    //   remark: '',
    //   username: device.username
    // };
    
    // await kv.set(`alert-history:${device.username}:${alertHistoryId}`, alertHistoryData);
    // console.log(`[Alert History] Recorded offline alert ${alertHistoryId} for device ${device.sn}`);
    console.log(`[Alert History] 📝 離線告警不列入歷史記錄（根據用戶設定）`);
    
    // Check which alert rules have notifications enabled
    const emailAlerts = deviceAlertsWithOffline.filter((alert: any) => alert.emailNotification && alert.emailRecipients);
    const slackAlerts = deviceAlertsWithOffline.filter((alert: any) => alert.slackNotification);
    
    let notificationSent = false;
    
    // Send Slack notification if enabled
    if (settings.slackEnabled && settings.slackWebhookUrl && slackAlerts.length > 0) {
      try {
        // Prepare offline notification message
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
              text: `*設備名稱：*\n${device.name}`
            },
            {
              type: "mrkdwn",
              text: `*SN 號碼：*\n${device.sn}`
            },
            {
              type: "mrkdwn",
              text: `*離線時間：*\n${new Date(device.offlineDetectedAt || Date.now()).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "⚠️ 系統已偵測到設備超過預期上傳週期未回應，請儘速檢查設備狀態。"
          }
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `最後數值：${device.lastValue || '無'} ${device.unit || ''}`
            }
          ]
        }
      ]
    };
    
        const response = await fetch(settings.slackWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(offlineMessage)
        });
        
        if (response.ok) {
          console.log(`[Slack Notification] ✅ Offline notification sent successfully for device ${device.sn}`);
          notificationSent = true;
        } else {
          const errorText = await response.text();
          console.error(`[Slack Notification] Failed: ${response.status} - ${errorText}`);
        }
      } catch (e) {
        console.error(`[Slack Notification] Error:`, e);
      }
    }
    
    // Send Email notification if enabled
    if (settings.emailEnabled && emailAlerts.length > 0) {
      try {
        // Collect all unique email recipients from all alert rules
        const allRecipients = new Set<string>();
        emailAlerts.forEach((alert: any) => {
          const recipients = alert.emailRecipients.split(',').map((email: string) => email.trim()).filter(Boolean);
          recipients.forEach((email: string) => allRecipients.add(email));
        });
        
        if (allRecipients.size > 0) {
          const offlineTime = new Date(device.offlineDetectedAt || Date.now()).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
          
          const emailSent = await sendEmail({
            smtpHost: settings.smtpHost,
            smtpPort: parseInt(settings.smtpPort) || 587,
            smtpUser: settings.smtpUser,
            smtpPassword: settings.smtpPassword,
            senderEmail: settings.senderEmail,
            senderName: settings.senderName || 'PUYOUNG IoT 系統',
            to: Array.from(allRecipients).join(', '),
            subject: `🚨 設備離線通知：${device.name}`,
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <div style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                  <h1 style="color: white; margin: 0; font-size: 24px;">🚨 設備離線通知</h1>
                </div>
                <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                  <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                    <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.name}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.sn}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">離線時間</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${offlineTime}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">上傳週期</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.uploadCycle || 60} 秒</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; color: #64748b; font-weight: bold;">最後數值</td>
                        <td style="padding: 10px; color: #1e293b;">${device.lastValue || '無'} ${device.unit || ''}</td>
                      </tr>
                    </table>
                    <div style="margin-top: 20px; padding: 15px; background: #fef2f2; border-left: 4px solid #ef4444; border-radius: 4px;">
                      <p style="color: #991b1b; margin: 0; line-height: 1.6;">
                        ⚠️ 系統已偵測到設備超過預期上傳週期未回應，請儘速檢查設備狀態。
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            `
          });
          
          if (emailSent) {
            console.log(`[Email Notification] ✅ Offline notification sent to ${allRecipients.size} recipient(s) for device ${device.sn}`);
            notificationSent = true;
          }
        }
      } catch (e) {
        console.error(`[Email Notification] Error:`, e);
      }
    }
    
    // ⚠️ 已在發送前標記，此處僅記錄結果
    if (notificationSent) {
      console.log(`[Offline Notification] ✅ Successfully sent notification for device ${device.sn}`);
    } else {
      console.log(`[Offline Notification] ⚠️ No notification channels were successful for device ${device.sn}, but device is already marked as notified to prevent retries`);
    }
  } catch (e) {
    console.error(`[Offline Notification] ❌ Error in notification process for device ${device.sn}:`, e);
  }
}

// Function to send recovery notification for device coming back online
async function sendDeviceRecoveryNotification(device: any) {
  try {
    // ⚠️ 關鍵：雙重檢查機制 - 重新從 KV 讀取最新的設備狀態，防止並發請求同時觸發
    const deviceKey = `device:${device.username}:${device.sn}`;
    const latestDevice: any = await kv.get(deviceKey);
    
    if (!latestDevice) {
      console.log(`[Recovery Notification] ❌ Device ${device.sn} not found in KV store`);
      return;
    }
    
    // 檢查最新設備是否仍然在線
    if (!latestDevice.isOnline) {
      console.log(`[Recovery Notification] ❌ Device ${device.sn} is offline (status changed), skipping notification`);
      return;
    }
    
    // Check if we already sent a recovery notification (雙重檢查最新狀態)
    if (latestDevice.recoveryNotificationSent) {
      console.log(`[Recovery Notification] ❌ Skipped for device ${device.sn}: recovery notification already sent (double-check)`);
      return;
    }
    
    // ⚠️ 防止短時間內重複發送（檢查最後通知時間）
    if (latestDevice.lastRecoveryNotificationTime) {
      const timeSinceLastNotification = Date.now() - new Date(latestDevice.lastRecoveryNotificationTime).getTime();
      if (timeSinceLastNotification < 10000) { // 10 seconds
        console.log(`[Recovery Notification] ⏱️ Skipped for device ${device.sn}: last notification was ${(timeSinceLastNotification/1000).toFixed(1)}s ago (too recent)`);
        return;
      }
    }
    
    const settings: any = await kv.get(`notification:${device.username}`);
    
    if (!settings || !settings.slackEnabled || !settings.slackWebhookUrl) {
      return;
    }
    
    const allAlerts = await kv.getByPrefix(`alert:${device.username}:`);
    const deviceAlertsWithRecovery = allAlerts.filter((alert: any) => 
      alert.deviceSn === device.sn && alert.enabled && alert.recoveryAlert
    );
    
    if (deviceAlertsWithRecovery.length === 0) {
      return;
    }
    
    console.log(`[Recovery Notification] ✅ All checks passed, sending online notification for device ${device.sn}`);
    
    // ⚠️⚠️⚠️ 關鍵修復：在發送通報之前先標記設備，防止並發請求重複發送 ⚠️⚠️⚠️
    // 立即標記為已發送，並清除待確認狀態，阻止其他並發請求（使用已存在的 deviceKey 變量）
    const markBeforeSend = {
      ...latestDevice,
      recoveryNotificationSent: true,
      lastRecoveryNotificationTime: new Date().toISOString(),
      pendingOnlineTime: null // 清除待確認狀態
    };
    await kv.set(deviceKey, markBeforeSend);
    console.log(`[Recovery Notification] 🔒 Pre-marked device ${device.sn} as recovery notification sent and cleared pending status (before actual sending)`);
    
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
              text: `*設備名稱：*\n${device.name}`
            },
            {
              type: "mrkdwn",
              text: `*SN 號碼：*\n${device.sn}`
            },
            {
              type: "mrkdwn",
              text: `*上線時間：*\n${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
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
    
    const response = await fetch(settings.slackWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(recoveryMessage)
    });
    
    if (response.ok) {
      console.log(`[Recovery Notification] ✅ Slack notification sent successfully for device ${device.sn}`);
    } else {
      console.log(`[Recovery Notification] ⚠️ Slack notification failed for device ${device.sn}, but device is already marked as notified to prevent retries`);
    }
  } catch (e) {
    console.error(`[Recovery Notification] ❌ Error in notification process for device ${device.sn}:`, e);
  }
}

// Function to check alert rules and send notifications with delay logic and recovery alerts
async function checkAlertRules(username: string, deviceSn: string, value: number, deviceInfo: any) {
  try {
    // Get all alert rules for this user
    const allAlerts = await kv.getByPrefix(`alert:${username}:`);
    
    // Filter alerts for this specific device that are enabled
    const deviceAlerts = allAlerts.filter((alert: any) => 
      alert.deviceSn === deviceSn && alert.enabled
    );
    
    if (deviceAlerts.length === 0) {
      return; // No alerts configured for this device
    }
    
    // Get notification settings
    const notifSettings: any = await kv.get(`notification:${username}`);
    
    // Update device last value for offline notification display
    const updatedDeviceInfo = {
      ...deviceInfo,
      lastValue: value,
      lastDataTime: new Date().toISOString()
    };
    await kv.set(`device:${username}:${deviceSn}`, updatedDeviceInfo);
    
    for (const alert of deviceAlerts) {
      const alertStateKey = `alert-state:${username}:${alert.id}`;
      let alertState: any = await kv.get(alertStateKey);
      
      // Initialize alert state if not exists
      if (!alertState) {
        alertState = {
          alertId: alert.id,
          deviceSn: alert.deviceSn,
          isAbnormal: false,
          abnormalStartTime: null,
          notificationSent: false,
          lastAlertHistoryId: null
        };
      }
      
      // Check if current value triggers the alert
      let isCurrentlyAbnormal = false;
      let alertMessage = '';
      let alertType = '';
      
      // Check upper limit
      if (alert.upperLimit !== null && value > alert.upperLimit) {
        isCurrentlyAbnormal = true;
        alertType = '數據超過上限';
        alertMessage = `溫度超過上限！當前值：${value}${deviceInfo.unit || '°C'}，上限：${alert.upperLimit}${deviceInfo.unit || '°C'}`;
      }
      
      // Check lower limit
      if (alert.lowerLimit !== null && value < alert.lowerLimit) {
        isCurrentlyAbnormal = true;
        alertType = '數據低於下限';
        alertMessage = `溫度低於下限！當前值：${value}${deviceInfo.unit || '°C'}，下限：${alert.lowerLimit}${deviceInfo.unit || '°C'}`;
      }
      
      // Scenario 1: Value is normal (within limits)
      if (!isCurrentlyAbnormal) {
        // If it was abnormal before, send recovery notification
        if (alertState.isAbnormal) {
          console.log(`[Alert Recovery] Device ${deviceSn} value returned to normal: ${value}`);
          
          // Update alert history if exists
          if (alertState.lastAlertHistoryId) {
            try {
              const historyRecord: any = await kv.get(`alert-history:${username}:${alertState.lastAlertHistoryId}`);
              if (historyRecord && !historyRecord.recoveredAt) {
                const updatedHistory = {
                  ...historyRecord,
                  recoveredAt: new Date().toISOString(),
                  status: '已處理',
                  remark: (historyRecord.remark || '') + ' [數值已恢復正常]'
                };
                await kv.set(`alert-history:${username}:${alertState.lastAlertHistoryId}`, updatedHistory);
                console.log(`[Alert History] Marked alert ${alertState.lastAlertHistoryId} as recovered`);
              }
            } catch (e) {
              console.error(`[Alert Recovery] Error updating history:`, e);
            }
          }
          
          // Send Slack recovery notification if enabled
          if (alert.recoveryAlert && alert.slackNotification && notifSettings?.slackEnabled && notifSettings?.slackWebhookUrl) {
            try {
              const recoveryMessage = {
                text: `✅ 恢復通知：${deviceInfo.name}`,
                blocks: [
                  {
                    type: "header",
                    text: {
                      type: "plain_text",
                      text: "✅ 數值恢復正常",
                      emoji: true
                    }
                  },
                  {
                    type: "section",
                    fields: [
                      {
                        type: "mrkdwn",
                        text: `*設備名稱：*\${deviceInfo.name}`
                      },
                      {
                        type: "mrkdwn",
                        text: `*SN 號碼：*\n${deviceSn}`
                      },
                      {
                        type: "mrkdwn",
                        text: `*當前數值：*\n${value} ${deviceInfo.unit || '°C'}`
                      },
                      {
                        type: "mrkdwn",
                        text: `*恢復時間：*\n${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
                      }
                    ]
                  },
                  {
                    type: "section",
                    text: {
                      type: "mrkdwn",
                      text: "✨ 設備數值已恢復到正常範圍內。"
                    }
                  }
                ]
              };
              
              const response = await fetch(notifSettings.slackWebhookUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify(recoveryMessage)
              });
              
              if (response.ok) {
                console.log(`[Alert Recovery] ✅ Slack recovery notification sent for device ${deviceSn}`);
              }
            } catch (e) {
              console.error(`[Alert Recovery] ❌ Error sending Slack recovery notification:`, e);
            }
          }
          
          // Send Email recovery notification if enabled
          if (alert.recoveryAlert && alert.emailNotification && alert.emailRecipients && notifSettings?.emailEnabled) {
            try {
              const recipients = alert.emailRecipients.split(',').map((email: string) => email.trim()).filter(Boolean);
              
              if (recipients.length > 0) {
                const recoveryTime = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
                
                const emailSent = await sendEmail({
                  smtpHost: notifSettings.smtpHost,
                  smtpPort: parseInt(notifSettings.smtpPort) || 587,
                  smtpUser: notifSettings.smtpUser,
                  smtpPassword: notifSettings.smtpPassword,
                  senderEmail: notifSettings.senderEmail,
                  senderName: notifSettings.senderName || 'PUYOUNG IoT 系統',
                  to: recipients.join(', '),
                  subject: `✅ 恢復通知：${deviceInfo.name}`,
                  html: `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                        <h1 style="color: white; margin: 0; font-size: 24px;">✅ 數值恢復正常</h1>
                      </div>
                      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                        <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                          <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                          <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                            <tr>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceInfo.name}</td>
                            </tr>
                            <tr>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceSn}</td>
                            </tr>
                            <tr>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">當前數值</td>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 18px; font-weight: bold;">${value} ${deviceInfo.unit || '°C'}</td>
                            </tr>
                            <tr>
                              <td style="padding: 10px; color: #64748b; font-weight: bold;">恢復時間</td>
                              <td style="padding: 10px; color: #1e293b;">${recoveryTime}</td>
                            </tr>
                          </table>
                          <div style="margin-top: 20px; padding: 15px; background: #d1fae5; border-left: 4px solid #10b981; border-radius: 4px;">
                            <p style="color: #065f46; margin: 0; line-height: 1.6;">
                              ✨ 設備數值已恢復到正常範圍內。
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  `
                });
                
                if (emailSent) {
                  console.log(`[Alert Recovery] ✅ Email recovery notification sent to ${recipients.length} recipient(s) for device ${deviceSn}`);
                }
              }
            } catch (e) {
              console.error(`[Alert Recovery] ❌ Error sending Email recovery notification:`, e);
            }
          }
          
          // Reset alert state
          alertState = {
            alertId: alert.id,
            deviceSn: alert.deviceSn,
            isAbnormal: false,
            abnormalStartTime: null,
            notificationSent: false,
            lastAlertHistoryId: null
          };
          await kv.set(alertStateKey, alertState);
        }
        
        continue; // Move to next alert rule
      }
      
      // Scenario 2: Value is abnormal (exceeds limits)
      
      const notificationMode = alert.notificationMode || 'immediate'; // Default to immediate
      
      // Mode 1: Immediate Notification
      if (notificationMode === 'immediate') {
        // If first time detecting abnormality, send notification immediately
        if (!alertState.isAbnormal) {
          alertState.alertId = alert.id;
          alertState.deviceSn = alert.deviceSn;
          alertState.isAbnormal = true;
          alertState.abnormalStartTime = new Date().toISOString();
          alertState.notificationSent = false;
          alertState.lastNotificationTime = null;
          await kv.set(alertStateKey, alertState);
          console.log(`[Alert] Abnormality detected for device ${deviceSn}, sending immediate notification`);
          // Don't continue, proceed to send notification
        } else if (alertState.notificationSent) {
          // Check continuous alert
          if (alert.continuousAlert) {
            const lastNotificationTime = alertState.lastNotificationTime ? new Date(alertState.lastNotificationTime).getTime() : null;
            const continuousIntervalMs = (alert.continuousIntervalMinutes || 5) * 60 * 1000;
            
            if (!lastNotificationTime || (Date.now() - lastNotificationTime >= continuousIntervalMs)) {
              console.log(`[Alert] Continuous alert triggered for device ${deviceSn}, resending notification`);
              // Reset notification sent flag to allow resending
              alertState.notificationSent = false;
              alertState.continuousNotificationCount = (alertState.continuousNotificationCount || 0) + 1;
              await kv.set(alertStateKey, alertState);
              // Don't continue, proceed to send notification
            } else {
              const remainingMinutes = Math.ceil((continuousIntervalMs - (Date.now() - lastNotificationTime)) / 60000);
              console.log(`[Alert] Continuous alert waiting for device ${deviceSn}, next notification in ${remainingMinutes} minutes`);
              continue;
            }
          } else {
            // Already sent notification for this abnormal period, skip
            console.log(`[Alert] Abnormality continues for device ${deviceSn}, notification already sent`);
            continue;
          }
        }
        // If not sent yet, proceed to send notification below
      } 
      // Mode 2: Delayed Notification
      else {
        // If this is the first time detecting abnormality, record start time
        if (!alertState.isAbnormal) {
          alertState.alertId = alert.id;
          alertState.deviceSn = alert.deviceSn;
          alertState.isAbnormal = true;
          alertState.abnormalStartTime = new Date().toISOString();
          alertState.notificationSent = false;
          alertState.lastNotificationTime = null;
          await kv.set(alertStateKey, alertState);
          console.log(`[Alert] Abnormality detected for device ${deviceSn}, starting delay countdown (${alert.delayMinutes} minutes)`);
          continue; // Don't send notification yet, wait for delay period
        }
        
        // If still abnormal, check if delay period has passed
        const abnormalDurationMs = Date.now() - new Date(alertState.abnormalStartTime).getTime();
        const abnormalDurationMinutes = abnormalDurationMs / (1000 * 60);
        const delayMinutes = alert.delayMinutes !== undefined && alert.delayMinutes !== null ? alert.delayMinutes : 5;
        
        if (abnormalDurationMinutes < delayMinutes) {
          console.log(`[Alert] Abnormality persists for device ${deviceSn}: ${abnormalDurationMinutes.toFixed(1)}/${delayMinutes} minutes`);
          continue; // Still within delay period, don't send notification yet
        }
        
        // Check if already sent
        if (alertState.notificationSent) {
          // Check continuous alert
          if (alert.continuousAlert) {
            const lastNotificationTime = alertState.lastNotificationTime ? new Date(alertState.lastNotificationTime).getTime() : null;
            const continuousIntervalMs = (alert.continuousIntervalMinutes || 5) * 60 * 1000;
            
            if (!lastNotificationTime || (Date.now() - lastNotificationTime >= continuousIntervalMs)) {
              console.log(`[Alert] Continuous alert triggered for device ${deviceSn}, resending notification`);
              // Reset notification sent flag to allow resending
              alertState.notificationSent = false;
              alertState.continuousNotificationCount = (alertState.continuousNotificationCount || 0) + 1;
              await kv.set(alertStateKey, alertState);
              // Don't continue, proceed to send notification
            } else {
              const remainingMinutes = Math.ceil((continuousIntervalMs - (Date.now() - lastNotificationTime)) / 60000);
              console.log(`[Alert] Continuous alert waiting for device ${deviceSn}, next notification in ${remainingMinutes} minutes`);
              continue;
            }
          } else {
            console.log(`[Alert] Abnormality continues for device ${deviceSn}, notification already sent`);
            continue;
          }
        }
      }
      
      // Delay period has passed (or immediate mode) and notification not sent yet
      if (!alertState.notificationSent) {
        // ⚠️ 雙重檢查：重新讀取最新的 alertState，防止並發請求同時觸發
        const latestAlertState: any = await kv.get(alertStateKey);
        if (latestAlertState && latestAlertState.notificationSent) {
          console.log(`[Alert] ⚠️ Double-check: notification already sent by another request for device ${deviceSn}, skipping`);
          continue;
        }
        
        const modeText = notificationMode === 'immediate' ? 'immediate' : `delayed after ${((Date.now() - new Date(alertState.abnormalStartTime).getTime()) / (1000 * 60)).toFixed(1)} minutes`;
        console.log(`[Alert] Sending ${modeText} notification for device ${deviceSn}`);
        
        // Record alert history
        const alertHistoryId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const alertHistoryData = {
          id: alertHistoryId,
          deviceSn,
          deviceName: deviceInfo.name,
          deviceUnit: deviceInfo.unit || '°C',
          alertType,
          alertReason: alertMessage,
          currentValue: value,
          upperLimit: alert.upperLimit,
          lowerLimit: alert.lowerLimit,
          occurredAt: alertState.abnormalStartTime, // Use the time when abnormality first detected
          recoveredAt: null,
          status: '處理中',
          remark: alert.description || '',
          username
        };
        
        await kv.set(`alert-history:${username}:${alertHistoryId}`, alertHistoryData);
        console.log(`[Alert History] Recorded alert ${alertHistoryId} for device ${deviceSn}`);
        
        // Send Slack notification if enabled
        if (alert.slackNotification && notifSettings?.slackEnabled && notifSettings?.slackWebhookUrl) {
          try {
            const continuousCount = alertState.continuousNotificationCount || 0;
            const notificationTitle = continuousCount > 0 
              ? `⚠️ 溫度異常告警 [連續通報 #${continuousCount + 1}]`
              : "⚠️ 溫度異常告警";
            
            const slackMessage = {
              text: `⚠️ 異常告警：${deviceInfo.name}`,
              blocks: [
                {
                  type: "header",
                  text: {
                    type: "plain_text",
                    text: notificationTitle,
                    emoji: true
                  }
                },
                {
                  type: "section",
                  fields: [
                    {
                      type: "mrkdwn",
                      text: `*設備名稱：*\n${deviceInfo.name}`
                    },
                    {
                      type: "mrkdwn",
                      text: `*SN 號碼：*\n${deviceSn}`
                    },
                    {
                      type: "mrkdwn",
                      text: `*當前數值：*\n${value} ${deviceInfo.unit || '°C'}`
                    },
                    {
                      type: "mrkdwn",
                      text: `*觸發時間：*\n${new Date(alertState.abnormalStartTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
                    }
                  ]
                },
                {
                  type: "section",
                  text: {
                    type: "mrkdwn",
                    text: `*異常狀況：*\n${alertMessage}`
                  }
                },
                {
                  type: "section",
                  text: {
                    type: "mrkdwn",
                    text: alert.description ? `*備註：* ${alert.description}` : '請立即檢查設備狀態並採取適當措施。'
                  }
                },
                {
                  type: "context",
                  elements: [
                    {
                      type: "mrkdwn",
                      text: `上限：${alert.upperLimit !== null ? alert.upperLimit + (deviceInfo.unit || '��C') : '未設定'} | 下限：${alert.lowerLimit !== null ? alert.lowerLimit + (deviceInfo.unit || '°C') : '未設定'} | 模式：${notificationMode === 'immediate' ? '立即通報' : `延遲通報 (${alert.delayMinutes || 5} 分鐘)`}`
                    }
                  ]
                }
              ]
            };
            
            const response = await fetch(notifSettings.slackWebhookUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify(slackMessage)
            });
            
            if (response.ok) {
              console.log(`[Alert] ✅ Slack notification sent for device ${deviceSn}`);
            } else {
              console.error(`[Alert] ❌ Failed to send Slack notification: ${response.status}`);
            }
          } catch (e) {
            console.error(`[Alert] ❌ Error sending Slack notification:`, e);
          }
        }
        
        // Send Email notification if enabled
        if (alert.emailNotification && alert.emailRecipients && notifSettings?.emailEnabled) {
          try {
            const recipients = alert.emailRecipients.split(',').map((email: string) => email.trim()).filter(Boolean);
            
            if (recipients.length > 0) {
              const triggerTime = new Date(alertState.abnormalStartTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
              
              const emailSent = await sendEmail({
                smtpHost: notifSettings.smtpHost,
                smtpPort: parseInt(notifSettings.smtpPort) || 587,
                smtpUser: notifSettings.smtpUser,
                smtpPassword: notifSettings.smtpPassword,
                senderEmail: notifSettings.senderEmail,
                senderName: notifSettings.senderName || 'PUYOUNG IoT 系統',
                to: recipients.join(', '),
                subject: `⚠️ 溫度異常告警：${deviceInfo.name}`,
                html: `
                  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                    <div style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                      <h1 style="color: white; margin: 0; font-size: 24px;">⚠️ 溫度異常告警</h1>
                    </div>
                    <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                      <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                        <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                        <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceInfo.name}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceSn}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">當前數值</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 18px; font-weight: bold;">${value} ${deviceInfo.unit || '°C'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">觸發時間</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${triggerTime}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">上限</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${alert.upperLimit !== null ? alert.upperLimit + (deviceInfo.unit || '°C') : '未設定'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; color: #64748b; font-weight: bold;">下限</td>
                            <td style="padding: 10px; color: #1e293b;">${alert.lowerLimit !== null ? alert.lowerLimit + (deviceInfo.unit || '°C') : '未設定'}</td>
                          </tr>
                        </table>
                        <div style="margin-top: 20px; padding: 15px; background: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 4px;">
                          <p style="color: #92400e; margin: 0; font-weight: bold;">異常狀況：</p>
                          <p style="color: #92400e; margin: 5px 0 0 0; line-height: 1.6;">
                            ${alertMessage}
                          </p>
                        </div>
                        ${alert.description ? `
                        <div style="margin-top: 15px; padding: 15px; background: #f1f5f9; border-radius: 4px;">
                          <p style="color: #475569; margin: 0; font-size: 14px;">
                            <strong>備註：</strong> ${alert.description}
                          </p>
                        </div>
                        ` : `
                        <div style="margin-top: 15px; padding: 15px; background: #fef2f2; border-radius: 4px;">
                          <p style="color: #991b1b; margin: 0; line-height: 1.6;">
                            請立即檢查設備狀態並採取適當措施。
                          </p>
                        </div>
                        `}
                        <div style="margin-top: 20px; padding-top: 15px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8;">
                          <p style="margin: 0;">
                            通報模式：${notificationMode === 'immediate' ? '立即通報' : `延遲通報 (${alert.delayMinutes || 5} 分鐘)`}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                `
              });
              
              if (emailSent) {
                console.log(`[Alert] ✅ Email notification sent to ${recipients.length} recipient(s) for device ${deviceSn}`);
              }
            }
          } catch (e) {
            console.error(`[Alert] ❌ Error sending Email notification:`, e);
          }
        }
        
        // 標記通知已發送（在所有通知發送完成後標記）
        alertState.notificationSent = true;
        alertState.lastAlertHistoryId = alertHistoryId;
        alertState.lastNotificationTime = new Date().toISOString();
        await kv.set(alertStateKey, alertState);
        console.log(`[Alert] ✅ Marked alert state as sent for device ${deviceSn}`);
      }
    }
  } catch (e) {
    console.error(`[Alert] Error checking alert rules:`, e);
  }
}

// Background task to check device online status
// This runs every 30 seconds to update device online/offline status
async function checkDeviceStatus() {
  try {
    console.log('[Device Status Check] Running status check...');
    
    // Get all devices from KV store
    const allDeviceKeys = await kv.getByPrefix('device:');
    console.log(`[Device Status Check] Found ${allDeviceKeys.length} devices to check`);
    
    let deviceIndex = 0;
    for (const deviceKey of allDeviceKeys) {
      try {
        const device = deviceKey;
        const uploadCycle = device.uploadCycle || 60; // Default 60 seconds
        
        // Add a small delay between devices to avoid overwhelming KV store
        // Only add delay if we have many devices (>5)
        if (allDeviceKeys.length > 5 && deviceIndex > 0) {
          await new Promise(resolve => setTimeout(resolve, 100)); // 100ms delay between devices
        }
        deviceIndex++;
        
        console.log(`[Device Status Check] Checking device ${device.sn} (username: ${device.username}, uploadCycle: ${uploadCycle}s)`);

        
        // Get current date for history lookup
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const today = `${year}-${month}-${day}`;
        
        // Get today's history for this device
        const historyKey = `history:${device.sn}:${today}:${device.username || ''}`;
        let isOnline = true; // Default to online/waiting
        let lastUpdate: string | null = null;
        let hasEverReceivedData = false; // Track if device has ever sent data
        
        try {
          const historyData: any = await retryKVOperation(
            () => kv.get(historyKey),
            `Get history for ${device.sn}`,
            2, // 2 retries for history lookup
            500
          );
          
          if (historyData && Array.isArray(historyData) && historyData.length > 0) {
            // Device has sent data today
            hasEverReceivedData = true;
            
            // Get the latest timestamp
            const latestRecord = historyData[historyData.length - 1];
            lastUpdate = latestRecord.timestamp;
            
            // Calculate time difference
            const lastUpdateTime = new Date(lastUpdate).getTime();
            const currentTime = Date.now();
            const timeDiffSeconds = (currentTime - lastUpdateTime) / 1000;
            
            // Device is online if within uploadCycle + 10 second buffer
            isOnline = timeDiffSeconds <= (uploadCycle + 10);
            
            console.log(`[Device Status Check] Device ${device.sn}: Last update ${timeDiffSeconds.toFixed(1)}s ago, threshold ${uploadCycle + 10}s, status: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
          } else {
            // No data today - check if device has ever sent data before
            // by checking if there's any data in device object
            if (device.lastValue !== undefined && device.lastValue !== null) {
              // Device has sent data before but not today - it's offline
              hasEverReceivedData = true;
              isOnline = false;
              console.log(`[Device Status Check] Device ${device.sn}: No data today but has lastValue, marking as OFFLINE`);
            } else {
              // Device never sent data - waiting state (still consider "online" to avoid false offline alert)
              isOnline = true;
              console.log(`[Device Status Check] Device ${device.sn}: No data yet, keeping as WAITING (online)`);
            }
          }
        } catch (historyError: any) {
          // Log error but don't fail the entire check
          // Enhanced error logging with more context
          let errorMsg = 'Unknown error';
          if (historyError?.message) {
            errorMsg = historyError.message;
          } else if (typeof historyError === 'string') {
            errorMsg = historyError;
          } else if (historyError) {
            try {
              errorMsg = JSON.stringify(historyError);
            } catch {
              errorMsg = String(historyError);
            }
          }
          
          // Check if it's a 502 Bad Gateway error
          if (errorMsg.includes('502') || errorMsg.includes('Bad gateway')) {
            console.error(`[Device Status Check] Supabase 502 error while checking history for ${device.sn}, will retry next cycle`);
          } else {
            // Truncate error message to avoid logging huge HTML responses
            console.error(`[Device Status Check] Error checking history for ${device.sn}:`, errorMsg.substring(0, 300));
          }
          
          // If we can't get history, keep the current status
          isOnline = device.isOnline !== undefined ? device.isOnline : true;
          continue; // Skip to next device
        }
        
        // Initialize device.isOnline if it doesn't exist (for old devices)
        const previousOnlineStatus = device.isOnline !== undefined ? device.isOnline : true;
        
        // Update device's isOnline status if it changed
        if (previousOnlineStatus !== isOnline) {
          try {
            const now = new Date().toISOString();
            const updatedDevice = {
              ...device,
              isOnline,
              lastStatusCheck: now,
              lastValue: lastUpdate ? device.lastValue : device.lastValue, // Preserve last value
              // Record when device went offline (only if it has ever received data)
              offlineDetectedAt: !isOnline && hasEverReceivedData ? (device.offlineDetectedAt || now) : null,
              // ⚠️ 延遲確認機制：記錄待確認時間，不立即發送通報
              pendingOfflineTime: !isOnline && hasEverReceivedData && !device.pendingOfflineTime ? now : (isOnline ? null : device.pendingOfflineTime),
              pendingOnlineTime: isOnline && previousOnlineStatus === false && !device.pendingOnlineTime ? now : (!isOnline ? null : device.pendingOnlineTime),
              // Reset offline notification flag ONLY when device comes back online
              offlineNotificationSent: isOnline ? false : (device.offlineNotificationSent || false),
              // Reset recovery notification flag when device goes offline (準備下次上線時再發送恢復通知)
              recoveryNotificationSent: !isOnline ? false : (device.recoveryNotificationSent || false)
            };
            
            // Save updated device back to KV store with retry logic
            const deviceStorageKey = `device:${device.username}:${device.sn}`;
            await retryKVOperation(
              () => kv.set(deviceStorageKey, updatedDevice),
              `Update device status for ${device.sn}`,
              3, // 3 retries for critical status updates
              1000
            );
            
            console.log(`[Device Status Check] Updated ${device.sn}: ${previousOnlineStatus ? 'ONLINE' : 'OFFLINE'} -> ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
            
            // ⚠️ 新邏輯：不在狀態變化時立即發送通報，而是標記待確認時間
            if (!isOnline && hasEverReceivedData) {
              if (updatedDevice.pendingOfflineTime && !updatedDevice.offlineNotificationSent) {
                console.log(`[Device Status Check] Device ${device.sn} marked as pending offline at ${updatedDevice.pendingOfflineTime}, will check after 3 seconds`);
              }
            } else if (isOnline && previousOnlineStatus === false) {
              if (updatedDevice.pendingOnlineTime && !updatedDevice.recoveryNotificationSent) {
                console.log(`[Device Status Check] Device ${device.sn} marked as pending online at ${updatedDevice.pendingOnlineTime}, will check after 3 seconds`);
              }
              
              // ⚠️ 離線告警不列入記錄，因此不需要處理恢復邏輯
              // Device came back online - update any open offline alerts
              // console.log(`[Device Status Check] Device ${device.sn} came back online, updating alert history...`);
              // 
              // try {
              //   const allHistory = await kv.getByPrefix(`alert-history:${device.username}:`);
              //   const openOfflineAlerts = allHistory.filter((alert: any) => 
              //     alert.deviceSn === device.sn && 
              //     alert.alertType === '設備離線' && 
              //     alert.status === '處理中' &&
              //     !alert.recoveredAt
              //   );
              //   
              //   // Mark them as recovered
              //   for (const alert of openOfflineAlerts) {
              //     const updatedAlert = {
              //       ...alert,
              //       recoveredAt: new Date().toISOString(),
              //       status: '已處理',
              //       remark: (alert.remark || '') + ' [自動恢復]'
              //     };
              //     await kv.set(`alert-history:${device.username}:${alert.id}`, updatedAlert);
              //     console.log(`[Alert History] Auto-recovered offline alert ${alert.id} for device ${device.sn}`);
              //   }
              // } catch (e) {
              //   console.error(`[Alert History] Error updating recovered alerts for ${device.sn}:`, e);
              // }
              console.log(`[Alert History] 設備恢復上線，離線記錄不列入歷史（根據用戶設定）`);
            }
          } catch (updateError: any) {
            // Enhanced error logging with more context
            let errorMsg = 'Unknown error';
            if (updateError?.message) {
              errorMsg = updateError.message;
            } else if (typeof updateError === 'string') {
              errorMsg = updateError;
            } else if (updateError) {
              try {
                errorMsg = JSON.stringify(updateError);
              } catch {
                errorMsg = String(updateError);
              }
            }
            
            // Check if it's a 502 Bad Gateway error
            if (errorMsg.includes('502') || errorMsg.includes('Bad gateway')) {
              console.error(`[Device Status Check] Supabase 502 error while updating device ${device.sn}, will retry next cycle`);
            } else {
              // Truncate error message to avoid logging huge HTML responses
              console.error(`[Device Status Check] Error updating device ${device.sn}:`, errorMsg.substring(0, 300));
            }
          }
        } else {
          // Status hasn't changed - no need to update anything
          // Avoid unnecessary KV writes to reduce load on the database
          // The lastStatusCheck will be updated when status actually changes
        }
      } catch (e) {
        console.error('[Device Status Check] Error processing device:', e);
      }
    }
    
    // ⚠️⚠️⚠️ 延遲確認機制：檢查所有待確認的設備（10秒後確認） ⚠️⚠️⚠️
    console.log('[Device Status Check] Checking for pending offline/online notifications (10-second delay)...');
    const currentTime = Date.now();
    const CONFIRMATION_DELAY_MS = 10000; // 10 seconds - increased for better stability
    
    for (const deviceKey of allDeviceKeys) {
      try {
        const device = deviceKey;
        
        // 檢查離線待確認
        if (device.pendingOfflineTime && !device.offlineNotificationSent && !device.isOnline) {
          const pendingTime = new Date(device.pendingOfflineTime).getTime();
          const elapsedTime = currentTime - pendingTime;
          
          console.log(`[Delayed Notification] Device ${device.sn} pending offline: ${(elapsedTime/1000).toFixed(1)}s elapsed (need ${CONFIRMATION_DELAY_MS/1000}s)`);
          
          if (elapsedTime >= CONFIRMATION_DELAY_MS) {
            console.log(`[Delayed Notification] ⏰ Device ${device.sn} has been offline for ${(elapsedTime/1000).toFixed(1)}s, confirming and sending notification...`);
            
            // 再次確認設備仍然離線
            const deviceStorageKey = `device:${device.username}:${device.sn}`;
            const latestDevice: any = await kv.get(deviceStorageKey);
            
            console.log(`[Delayed Notification] Latest device state - isOnline: ${latestDevice?.isOnline}, offlineNotificationSent: ${latestDevice?.offlineNotificationSent}, pendingOfflineTime: ${latestDevice?.pendingOfflineTime}`);
            
            // ⚠️ 更嚴格的檢查：必須同時滿足所有條件
            if (latestDevice && 
                !latestDevice.isOnline && 
                !latestDevice.offlineNotificationSent &&
                latestDevice.pendingOfflineTime) { // 確保 pending 狀態仍然存在
              
              // 檢查是否有離線告警設定
              const allAlerts = await kv.getByPrefix(`alert:${device.username}:`);
              const deviceAlertsWithOffline = allAlerts.filter((alert: any) => 
                alert.deviceSn === device.sn && alert.enabled && alert.offlineAlert
              );
              
              if (deviceAlertsWithOffline.length > 0) {
                console.log(`[Delayed Notification] ✅ All conditions met, sending notification for ${device.sn}`);
                await sendDeviceOfflineNotification(latestDevice);
              } else {
                console.log(`[Delayed Notification] Device ${device.sn} offline but no alerts configured, clearing pending`);
                // 清除待確認狀態但不發送通報
                await kv.set(deviceStorageKey, {
                  ...latestDevice,
                  pendingOfflineTime: null
                });
              }
            } else {
              console.log(`[Delayed Notification] Device ${device.sn} status changed before confirmation, skipping notification`);
            }
          }
        }
        
        // 檢查上線待確認
        if (device.pendingOnlineTime && !device.recoveryNotificationSent && device.isOnline) {
          const pendingTime = new Date(device.pendingOnlineTime).getTime();
          const elapsedTime = currentTime - pendingTime;
          
          console.log(`[Delayed Notification] Device ${device.sn} pending online: ${(elapsedTime/1000).toFixed(1)}s elapsed (need ${CONFIRMATION_DELAY_MS/1000}s)`);
          
          if (elapsedTime >= CONFIRMATION_DELAY_MS) {
            console.log(`[Delayed Notification] ⏰ Device ${device.sn} has been online for ${(elapsedTime/1000).toFixed(1)}s, confirming and sending recovery notification...`);
            
            // 再次確認設備仍然在線
            const deviceStorageKey = `device:${device.username}:${device.sn}`;
            const latestDevice: any = await kv.get(deviceStorageKey);
            
            console.log(`[Delayed Notification] Latest device state - isOnline: ${latestDevice?.isOnline}, recoveryNotificationSent: ${latestDevice?.recoveryNotificationSent}, pendingOnlineTime: ${latestDevice?.pendingOnlineTime}`);
            
            // ⚠️ 更嚴格的檢查：必須同時滿足所有條件
            if (latestDevice && 
                latestDevice.isOnline && 
                !latestDevice.recoveryNotificationSent &&
                latestDevice.pendingOnlineTime) { // 確保 pending 狀態仍然存在
              
              // 檢查是否有恢復告警設定
              const allAlerts = await kv.getByPrefix(`alert:${device.username}:`);
              const deviceAlertsWithRecovery = allAlerts.filter((alert: any) => 
                alert.deviceSn === device.sn && alert.enabled && alert.recoveryAlert
              );
              
              if (deviceAlertsWithRecovery.length > 0) {
                console.log(`[Delayed Notification] ✅ All conditions met, sending recovery notification for ${device.sn}`);
                await sendDeviceRecoveryNotification(latestDevice);
              } else {
                console.log(`[Delayed Notification] Device ${device.sn} online but no recovery alerts configured, clearing pending`);
                // 清除待確認狀態但不發送通報
                await kv.set(deviceStorageKey, {
                  ...latestDevice,
                  pendingOnlineTime: null
                });
              }
            } else {
              console.log(`[Delayed Notification] Device ${device.sn} status changed before confirmation, skipping recovery notification`);
            }
          }
        }
      } catch (e) {
        console.error('[Delayed Notification] Error processing pending notification:', e);
      }
    }
    
    console.log('[Device Status Check] Status check completed');
  } catch (e) {
    console.error('[Device Status Check] Fatal error during status check:', e);
  }
}

// Start background task - check every 10 seconds for quicker delayed confirmation
// Need faster intervals for the 3-second delay mechanism to work properly
console.log('[Server] Starting device status checker (interval: 10 seconds)');
setInterval(checkDeviceStatus, 10000);

// Run initial check after 10 seconds (give server time to start)
setTimeout(checkDeviceStatus, 10000);

// Temperature Inspection Routes

// POST /inspection/submit: Submit a new inspection record
app.post("/make-server-58cb0914/inspection/submit", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();
    
    const { id, timestamp, staffId, temperature, humidity, status, deviceSn, deviceName } = body;
    
    // Validate required fields
    if (!staffId || temperature === undefined || humidity === undefined || !status) {
      return c.json({ error: 'Missing required fields' }, 400);
    }
    
    // Store inspection record in KV store
    const recordId = id || `inspection_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const inspectionKey = `inspection:${username}:${recordId}`;
    
    const inspectionRecord = {
      id: recordId,
      timestamp: timestamp || new Date().toISOString(),
      staffId,
      temperature,
      humidity,
      status,
      deviceSn: deviceSn || 'SHT31_001',
      deviceName: deviceName || deviceSn || '未知設備',
      createdBy: username,
      createdAt: new Date().toISOString()
    };
    
    await retryKVOperation(
      () => kv.set(inspectionKey, inspectionRecord),
      `Submit inspection record ${recordId}`
    );
    
    console.log(`[Inspection] Submitted record ${recordId} for device ${deviceName || deviceSn} by staff ${staffId}`);
    
    return c.json({ success: true, record: inspectionRecord });
  } catch (e: any) {
    console.error("Error submitting inspection record:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /inspection/records: Get all inspection records for the authenticated user
app.get("/make-server-58cb0914/inspection/records", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all inspection records from KV store
    const records = await retryKVOperation(
      () => kv.getByPrefix(`inspection:${username}:`),
      'Fetch inspection records'
    );
    
    if (!records) {
      return c.json({ records: [] });
    }
    
    // Sort by timestamp (newest first)
    const sortedRecords = records.sort((a: any, b: any) => {
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
    
    console.log(`[Inspection] Retrieved ${sortedRecords.length} records for ${username}`);
    
    return c.json({ records: sortedRecords });
  } catch (e: any) {
    console.error("Error fetching inspection records:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /inspection/batch-submit: Submit a batch inspection record (all devices at once)
app.post("/make-server-58cb0914/inspection/batch-submit", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();
    
    const { id, timestamp, staffId, devices, totalDevices, successCount, status } = body;
    
    // Validate required fields
    if (!staffId || !devices || !Array.isArray(devices) || devices.length === 0) {
      return c.json({ error: 'Missing required fields or empty devices array' }, 400);
    }
    
    // Store batch inspection record in KV store
    const recordId = id || `batch_inspection_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const inspectionKey = `batch_inspection:${username}:${recordId}`;
    
    const batchRecord = {
      id: recordId,
      timestamp: timestamp || new Date().toISOString(),
      staffId,
      devices,
      totalDevices: totalDevices || devices.length,
      successCount: successCount || devices.length,
      status: status || 'completed',
      createdBy: username,
      createdAt: new Date().toISOString()
    };
    
    await retryKVOperation(
      () => kv.set(inspectionKey, batchRecord),
      `Submit batch inspection record ${recordId}`
    );
    
    console.log(`[Batch Inspection] Submitted record ${recordId} with ${devices.length} devices by staff ${staffId}`);
    
    return c.json({ success: true, record: batchRecord });
  } catch (e: any) {
    console.error("Error submitting batch inspection record:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /inspection/batch-records: Get all batch inspection records for the authenticated user
app.get("/make-server-58cb0914/inspection/batch-records", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all batch inspection records from KV store
    const records = await retryKVOperation(
      () => kv.getByPrefix(`batch_inspection:${username}:`),
      'Fetch batch inspection records'
    );
    
    if (!records) {
      return c.json({ records: [] });
    }
    
    // Sort by timestamp (newest first)
    const sortedRecords = records.sort((a: any, b: any) => {
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
    
    console.log(`[Batch Inspection] Retrieved ${sortedRecords.length} batch records for ${username}`);
    
    return c.json({ records: sortedRecords });
  } catch (e: any) {
    console.error("Error fetching batch inspection records:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /inspection/batch-records/:recordId: Delete a batch inspection record
app.delete("/make-server-58cb0914/inspection/batch-records/:recordId", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const recordId = c.req.param('recordId');
    
    if (!recordId) {
      return c.json({ error: 'Record ID is required' }, 400);
    }
    
    const inspectionKey = `batch_inspection:${username}:${recordId}`;
    
    await retryKVOperation(
      () => kv.del(inspectionKey),
      `Delete batch inspection record ${recordId}`
    );
    
    console.log(`[Batch Inspection] Deleted record ${recordId} for ${username}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting batch inspection record:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /devices/:deviceSn/latest: Get latest device sensor data with temperature and humidity
app.get("/make-server-58cb0914/devices/:deviceSn/latest", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('deviceSn');
    
    if (!deviceSn) {
      return c.json({ error: 'Device SN is required' }, 400);
    }
    
    // Get UTC+8 Taiwan time
    const now = new Date();
    const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const today = utc8Time.toISOString().split('T')[0];
    
    // Try to get the latest data from history
    const historyKey = `history:${deviceSn}:${today}:${username}`;
    
    console.log(`[Device Data] Fetching latest data for device ${deviceSn} from ${historyKey}`);
    
    try {
      const historyData = await retryKVOperation(
        () => kv.get(historyKey),
        `Fetch ${deviceSn} latest data`
      );
      
      if (historyData && Array.isArray(historyData) && historyData.length > 0) {
        const latestData = historyData[historyData.length - 1];
        
        console.log(`[Device Data] Raw latest data for ${deviceSn}:`, JSON.stringify(latestData));
        
        // Parse the value - could be a single number or JSON object
        let temperature: number | undefined;
        let humidity: number | undefined;
        
        try {
          // Check if latestData directly has temperature and humidity (new format)
          if (latestData.temperature !== undefined) {
            temperature = parseFloat(latestData.temperature);
            humidity = parseFloat(latestData.humidity || 60);
            console.log(`[Device Data] Found direct temperature/humidity: temp=${temperature}, humidity=${humidity}`);
          } 
          // Otherwise check for 'value' field (old format)
          else if (latestData.value !== undefined) {
            let parsedValue = latestData.value;
            
            // If value is a string, try to parse it
            if (typeof parsedValue === 'string') {
              try {
                parsedValue = JSON.parse(parsedValue);
                console.log(`[Device Data] Parsed string value:`, parsedValue);
              } catch (e) {
                // Maybe it's just a plain number string
                const numValue = parseFloat(parsedValue);
                if (!isNaN(numValue)) {
                  temperature = numValue;
                  humidity = 60.0; // Default humidity value
                  console.log(`[Device Data] Parsed as plain number: ${numValue}`);
                }
              }
            }
            
            // If parsedValue is a number directly
            if (typeof parsedValue === 'number') {
              temperature = parsedValue;
              humidity = 60.0; // Default humidity value
              console.log(`[Device Data] Value is direct number: ${parsedValue}`);
            }
            // If parsedValue is now an object, extract temp and humidity
            else if (typeof parsedValue === 'object' && parsedValue !== null) {
              temperature = parsedValue.temperature || parsedValue.temp || parsedValue.t || parsedValue.Temperature;
              humidity = parsedValue.humidity || parsedValue.hum || parsedValue.h || parsedValue.Humidity || 60.0;
              console.log(`[Device Data] Extracted from object - temp: ${temperature}, humidity: ${humidity}`);
            }
          }
        } catch (error) {
          console.error(`[Device Data] Error parsing value for ${deviceSn}:`, error);
          // Try as plain number
          const numValue = parseFloat(latestData.value);
          if (!isNaN(numValue)) {
            // Assume it's temperature, estimate humidity
            temperature = numValue;
            humidity = 60.0; // Default humidity value
            console.log(`[Device Data] Fallback to plain number: ${numValue}`);
          }
        }
        
        if (temperature !== undefined && humidity !== undefined) {
          console.log(`[Device Data] Found data for ${deviceSn}: temp=${temperature}, humidity=${humidity}`);
          
          return c.json({
            temperature: temperature,
            humidity: humidity,
            timestamp: latestData.timestamp,
            status: 'online',
            deviceName: deviceSn,
            deviceSn: deviceSn
          });
        } else {
          console.log(`[Device Data] Data found but missing temp/humidity for ${deviceSn}. Raw data:`, latestData);
          return c.json({ error: '設備數據不包含溫濕度資訊' }, 404);
        }
      } else {
        console.log(`[Device Data] No history data found for ${deviceSn} on ${today}, trying fallback methods...`);
        
        // Fallback 1: Try to get data from device config (device:username:sn)
        const deviceKey = `device:${username}:${deviceSn}`;
        console.log(`[Device Data] Trying device config key: ${deviceKey}`);
        
        try {
          const deviceConfig = await retryKVOperation(
            () => kv.get(deviceKey),
            `Fetch ${deviceSn} device config`
          );
          
          if (deviceConfig) {
            console.log(`[Device Data] Found device config:`, JSON.stringify(deviceConfig));
            
            // Try to extract data from device config
            let temperature: number | undefined;
            let humidity: number | undefined;
            
            // Check if deviceConfig has a data array
            if (deviceConfig.data && Array.isArray(deviceConfig.data) && deviceConfig.data.length > 0) {
              const latestData = deviceConfig.data[deviceConfig.data.length - 1];
              
              // Check if latestData directly has temperature and humidity
              if (latestData.temperature !== undefined) {
                temperature = parseFloat(latestData.temperature);
                humidity = parseFloat(latestData.humidity || 60);
              } else {
                // Parse similar to history data
                let parsedValue = latestData.value || latestData;
                
                if (typeof parsedValue === 'string') {
                  try {
                    parsedValue = JSON.parse(parsedValue);
                  } catch (e) {
                    const numValue = parseFloat(parsedValue);
                    if (!isNaN(numValue)) {
                      temperature = numValue;
                      humidity = 60.0;
                    }
                  }
                }
                
                if (typeof parsedValue === 'number') {
                  temperature = parsedValue;
                  humidity = 60.0;
                } else if (typeof parsedValue === 'object' && parsedValue !== null) {
                  temperature = parsedValue.temperature || parsedValue.temp || parsedValue.t || parsedValue.Temperature;
                  humidity = parsedValue.humidity || parsedValue.hum || parsedValue.h || parsedValue.Humidity || 60.0;
                }
              }
              
              if (temperature !== undefined && humidity !== undefined) {
                console.log(`[Device Data] Found data from device config: temp=${temperature}, humidity=${humidity}`);
                
                return c.json({
                  temperature: temperature,
                  humidity: humidity,
                  timestamp: latestData.timestamp || new Date().toISOString(),
                  status: 'online',
                  deviceName: deviceConfig.name || deviceSn,
                  deviceSn: deviceSn
                });
              }
            }
          }
        } catch (error) {
          console.log(`[Device Data] Device config not found or error:`, error);
        }
        
        // Fallback 2: Try to search for any history data with this device SN
        console.log(`[Device Data] Searching for any history data for ${deviceSn}...`);
        
        try {
          const allHistory = await retryKVOperation(
            () => kv.getByPrefix(`history:${deviceSn}:`),
            `Search history for ${deviceSn}`
          );
          
          if (allHistory && allHistory.length > 0) {
            console.log(`[Device Data] Found ${allHistory.length} history entries for ${deviceSn}`);
            
            // Get the most recent entry
            const mostRecentEntry = allHistory[allHistory.length - 1];
            
            if (Array.isArray(mostRecentEntry) && mostRecentEntry.length > 0) {
              const latestData = mostRecentEntry[mostRecentEntry.length - 1];
              
              let temperature: number | undefined;
              let humidity: number | undefined;
              
              // Check if latestData directly has temperature and humidity
              if (latestData.temperature !== undefined) {
                temperature = parseFloat(latestData.temperature);
                humidity = parseFloat(latestData.humidity || 60);
              } else if (latestData.value !== undefined) {
                let parsedValue = latestData.value;
                
                if (typeof parsedValue === 'string') {
                  try {
                    parsedValue = JSON.parse(parsedValue);
                  } catch (e) {
                    const numValue = parseFloat(parsedValue);
                    if (!isNaN(numValue)) {
                      temperature = numValue;
                      humidity = 60.0;
                    }
                  }
                }
                
                if (typeof parsedValue === 'number') {
                  temperature = parsedValue;
                  humidity = 60.0;
                } else if (typeof parsedValue === 'object' && parsedValue !== null) {
                  temperature = parsedValue.temperature || parsedValue.temp || parsedValue.t || parsedValue.Temperature;
                  humidity = parsedValue.humidity || parsedValue.hum || parsedValue.h || parsedValue.Humidity || 60.0;
                }
              }
              
              if (temperature !== undefined && humidity !== undefined) {
                console.log(`[Device Data] Found data from old history: temp=${temperature}, humidity=${humidity}`);
                
                return c.json({
                  temperature: temperature,
                  humidity: humidity,
                  timestamp: latestData.timestamp,
                  status: 'online',
                  deviceName: deviceSn,
                  deviceSn: deviceSn
                });
              }
            }
          }
        } catch (error) {
          console.log(`[Device Data] Error searching history:`, error);
        }
        
        // All fallbacks failed
        console.log(`[Device Data] All fallback methods failed for ${deviceSn}`);
        return c.json({ error: '尚無設備數據，請確認設備是否已上傳數據' }, 404);
      }
    } catch (error: any) {
      console.error(`[Device Data] Error fetching data for ${deviceSn}:`, error.message || error);
      return c.json({ error: '讀取設備數據失敗' }, 500);
    }
  } catch (e: any) {
    console.error("Error fetching device data:", e);
    return c.json({ error: e.message || '讀取設備數據失敗' }, 500);
  }
});

// POST /devices/:deviceSn/init-data: Initialize test data for a device
app.post("/make-server-58cb0914/devices/:deviceSn/init-data", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('deviceSn');
    
    if (!deviceSn) {
      return c.json({ error: 'Device SN is required' }, 400);
    }
    
    // Get UTC+8 Taiwan time
    const now = new Date();
    const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const today = utc8Time.toISOString().split('T')[0];
    
    // Generate realistic test data (temperature: 23-26°C, humidity: 50-65%)
    const temperature = (23 + Math.random() * 3).toFixed(1);
    const humidity = (50 + Math.random() * 15).toFixed(1);
    
    const testData = [{
      value: JSON.stringify({ temperature: parseFloat(temperature), humidity: parseFloat(humidity) }),
      timestamp: utc8Time.toISOString()
    }];
    
    // Store in history
    const historyKey = `history:${deviceSn}:${today}:${username}`;
    
    await retryKVOperation(
      () => kv.set(historyKey, testData),
      `Initialize test data for ${deviceSn}`
    );
    
    console.log(`[Device Init] Created test data for ${deviceSn}: temp=${temperature}°C, humidity=${humidity}%`);
    
    return c.json({ 
      success: true, 
      message: '測試數據已初始化',
      data: {
        temperature: parseFloat(temperature),
        humidity: parseFloat(humidity),
        timestamp: utc8Time.toISOString()
      }
    });
  } catch (e: any) {
    console.error("Error initializing device data:", e);
    return c.json({ error: e.message || '初始化數據失敗' }, 500);
  }
});

// POST /alert/status-change: Handle device online/offline status change notifications
// This endpoint is called by the frontend BackgroundMonitor component
// Implements防重複機制 to prevent duplicate notifications
app.post("/make-server-58cb0914/alert/status-change", async (c) => {
  try {
    const { deviceSN, deviceName, isOnline, timestamp, username } = await c.req.json();
    
    if (!deviceSN || !username) {
      return c.json({ error: 'Device SN and username are required' }, 400);
    }
    
    console.log(`[Status Change API] Received ${isOnline ? 'ONLINE' : 'OFFLINE'} notification for device ${deviceSN}`);
    
    // Get device info
    const deviceKey = `device:${username}:${deviceSN}`;
    const device: any = await kv.get(deviceKey);
    
    if (!device) {
      console.error(`[Status Change API] Device ${deviceSN} not found`);
      return c.json({ error: 'Device not found' }, 404);
    }
    
    // Create a lock key for this notification to prevent duplicates
    // Lock expires after 60 seconds
    const lockKey = `notification-lock:${username}:${deviceSN}:${isOnline ? 'online' : 'offline'}`;
    const existingLock: any = await kv.get(lockKey);
    
    if (existingLock) {
      const lockAge = Date.now() - new Date(existingLock.timestamp).getTime();
      if (lockAge < 60000) {
        console.log(`[Status Change API] Notification already in progress for ${deviceSN}, skipping duplicate (lock age: ${lockAge}ms)`);
        return c.json({ success: true, message: 'Notification already in progress' });
      }
    }
    
    // Set lock
    await kv.set(lockKey, {
      timestamp: new Date().toISOString(),
      deviceSN,
      isOnline
    });
    
    try {
      // 重新讀取設備最新狀態（雙重檢查）
      const latestDevice: any = await kv.get(deviceKey);
      
      if (!latestDevice) {
        console.error(`[Status Change API] Device ${deviceSN} not found after lock check`);
        return c.json({ error: 'Device not found' }, 404);
      }
      
      if (!isOnline) {
        // Device went offline - mark as pending instead of sending immediately
        if (latestDevice.offlineNotificationSent) {
          console.log(`[Status Change API] Offline notification already sent for ${deviceSN}, skipping (double-check)`);
          return c.json({ success: true, message: 'Notification already sent' });
        }
        
        // ⚠️ 新邏輯：只標記待確認狀態，不立即發送通報
        // 後端定時檢查會在3秒後確認並發送
        if (latestDevice.pendingOfflineTime) {
          console.log(`[Status Change API] Device ${deviceSN} already marked as pending offline, skipping`);
          return c.json({ success: true, message: 'Already pending offline confirmation' });
        }
        
        // Update device status and mark as pending offline
        const updatedDevice = {
          ...latestDevice,
          isOnline: false,
          offlineDetectedAt: latestDevice.offlineDetectedAt || new Date().toISOString(),
          lastStatusCheck: new Date().toISOString(),
          pendingOfflineTime: new Date().toISOString() // 標記待確認，不立即發送
        };
        await kv.set(deviceKey, updatedDevice);
        
        console.log(`[Status Change API] Marked device ${deviceSN} as pending offline, will confirm after 3 seconds`);
        return c.json({ success: true, message: 'Marked as pending offline, will notify after confirmation' });
        
      } else {
        // Device came back online - mark as pending instead of sending immediately
        const wasOffline = latestDevice.isOnline === false;
        
        if (!wasOffline) {
          console.log(`[Status Change API] Device ${deviceSN} was not offline, skipping online notification`);
          return c.json({ success: true, message: 'Device was not offline' });
        }
        
        // 檢查是否已發送過上線通報（雙重檢查）
        if (latestDevice.recoveryNotificationSent) {
          console.log(`[Status Change API] Recovery notification already sent for ${deviceSN}, skipping (double-check)`);
          return c.json({ success: true, message: 'Recovery notification already sent' });
        }
        
        // ⚠️ 新邏輯：只標記待確認狀態，不立即發送通報
        // 後端定時���查會在3秒後確認並發送
        if (latestDevice.pendingOnlineTime) {
          console.log(`[Status Change API] Device ${deviceSN} already marked as pending online, skipping`);
          return c.json({ success: true, message: 'Already pending online confirmation' });
        }
        
        // Update device status and mark as pending online
        const updatedDevice = {
          ...latestDevice,
          isOnline: true,
          offlineDetectedAt: null,
          lastStatusCheck: new Date().toISOString(),
          offlineNotificationSent: false, // Reset offline notification flag
          pendingOnlineTime: new Date().toISOString(), // 標記待確認，不立即發送
          pendingOfflineTime: null // 清除離線待確認（���果有）
        };
        await kv.set(deviceKey, updatedDevice);
        
        console.log(`[Status Change API] Marked device ${deviceSN} as pending online, will confirm after 3 seconds`);
        return c.json({ success: true, message: 'Marked as pending online, will notify after confirmation' });
      }
      
      return c.json({ success: true });
      
    } finally {
      // Remove lock after 5 seconds (keep it for a bit to prevent rapid duplicates)
      setTimeout(async () => {
        try {
          await kv.del(lockKey);
        } catch (e) {
          console.error(`[Status Change API] Error removing lock:`, e);
        }
      }, 5000);
    }
    
  } catch (e: any) {
    console.error("[Status Change API] Error:", e);
    return c.json({ error: e.message }, 500);
  }
});

// ==================== Sub Account Management Routes ====================
const MAX_SUB_ACCOUNTS_PER_PARENT = 3;

// GET /subaccounts: Get all sub accounts for current user
app.get("/make-server-58cb0914/subaccounts", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot manage other sub accounts' }, 403);
    }
    
    // Get all sub accounts from KV store
    const subAccountsData = await kv.getByPrefix(`subaccount:${username}:`);
    
    // Transform to frontend format
    const subAccounts = subAccountsData.map((account: any) => ({
      id: account.id,
      username: account.username,
      email: account.email,
      allowedMenus: account.allowedMenus || [],
      enabled: account.enabled !== false,
      createdAt: account.createdAt,
      parentUsername: account.parentUsername
    }));
    
    return c.json(subAccounts);
  } catch (e: any) {
    console.error("Error fetching sub accounts:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /subaccounts: Create a new sub account
app.post("/make-server-58cb0914/subaccounts", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const parentUsername = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot create other sub accounts' }, 403);
    }
    
    const { username, password, enabled, allowedMenus } = await c.req.json();
    
    // Auto-generate email based on username
    const email = `${username}@puyoung.local`;
    
    console.log(`[Sub Account] Creating sub account - username: ${username}, email: ${email}, hasPassword: ${!!password}, passwordLength: ${password?.length || 0}`);
    
    if (!username || !password) {
      console.error('[Sub Account] Missing required fields:', { username: !!username, password: !!password });
      return c.json({ error: 'Username and password are required' }, 400);
    }
    
    if (password.length < 6) {
      console.error('[Sub Account] Password too short:', password.length);
      return c.json({ error: 'Password must be at least 6 characters' }, 400);
    }
    
    if (!allowedMenus || allowedMenus.length === 0) {
      return c.json({ error: 'At least one menu must be allowed' }, 400);
    }

    // Enforce sub account quota per parent account
    const existingSubAccountsForParent = await kv.getByPrefix(`subaccount:${parentUsername}:`);
    if (existingSubAccountsForParent.length >= MAX_SUB_ACCOUNTS_PER_PARENT) {
      return c.json({ error: `每個主帳號最多只能建立 ${MAX_SUB_ACCOUNTS_PER_PARENT} 位子帳號` }, 400);
    }
    
    // Create user in Supabase Auth
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    console.log(`[Sub Account] Calling Supabase Auth to create user with auto-generated email: ${email}`);
    
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: email,
      password: password,
      email_confirm: true,
      user_metadata: {
        username: username,
        role: '子帳號',
        isSubAccount: true,
        parentUsername: parentUsername,
        allowedMenus: allowedMenus
      }
    });
    
    if (authError) {
      console.error('[Sub Account] Error creating auth user:', authError);
      return c.json({ error: authError.message }, 400);
    }
    
    console.log(`[Sub Account] Successfully created auth user with ID: ${authData.user.id}`);
    
    // Generate unique ID
    const subAccountId = authData.user.id;
    
    const subAccountData = {
      id: subAccountId,
      username,
      email,
      allowedMenus,
      enabled: enabled !== false,
      createdAt: new Date().toISOString(),
      parentUsername
    };
    
    // Save to KV store
    await kv.set(`subaccount:${parentUsername}:${subAccountId}`, subAccountData);
    
    console.log(`[Sub Account] Created sub account ${username} for parent ${parentUsername} - Auth ID: ${subAccountId}`);
    
    return c.json(subAccountData);
  } catch (e: any) {
    console.error("Error creating sub account:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /subaccounts/:id: Update a sub account
app.put("/make-server-58cb0914/subaccounts/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const parentUsername = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const subAccountId = c.req.param('id');
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot update other sub accounts' }, 403);
    }
    
    const { password, enabled, allowedMenus } = await c.req.json();
    
    // Get existing sub account
    const existingAccount: any = await kv.get(`subaccount:${parentUsername}:${subAccountId}`);
    
    if (!existingAccount) {
      return c.json({ error: 'Sub account not found' }, 404);
    }
    
    // Update Supabase Auth user
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    const updateData: any = {
      user_metadata: {
        username: existingAccount.username,
        role: '子帳號',
        isSubAccount: true,
        parentUsername: parentUsername,
        allowedMenus: allowedMenus || existingAccount.allowedMenus
      }
    };
    
    if (password) {
      updateData.password = password;
    }
    
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
      subAccountId,
      updateData
    );
    
    if (authError) {
      console.error('[Sub Account] Error updating auth user:', authError);
      return c.json({ error: authError.message }, 400);
    }
    
    const updatedAccount = {
      ...existingAccount,
      allowedMenus: allowedMenus || existingAccount.allowedMenus,
      enabled: enabled !== undefined ? enabled : existingAccount.enabled,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated sub account
    await kv.set(`subaccount:${parentUsername}:${subAccountId}`, updatedAccount);
    
    console.log(`[Sub Account] Updated sub account ${subAccountId}`);
    
    return c.json(updatedAccount);
  } catch (e: any) {
    console.error("Error updating sub account:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /subaccounts/:id: Delete a sub account
app.delete("/make-server-58cb0914/subaccounts/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const parentUsername = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const subAccountId = c.req.param('id');
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot delete other sub accounts' }, 403);
    }
    
    // Delete from Supabase Auth
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(subAccountId);
    
    if (authError) {
      console.error('[Sub Account] Error deleting auth user:', authError);
      return c.json({ error: authError.message }, 400);
    }
    
    // Delete from KV store
    await kv.del(`subaccount:${parentUsername}:${subAccountId}`);
    
    console.log(`[Sub Account] Deleted sub account ${subAccountId}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting sub account:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /import-history: Import historical data from CSV file
app.post("/make-server-58cb0914/import-history", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Parse multipart form data
    const formData = await c.req.formData();
    const file = formData.get('file');
    const sn = formData.get('sn');
    
    if (!file || typeof file === 'string') {
      return c.json({ error: 'CSV文���是必填的' }, 400);
    }
    
    if (!sn || typeof sn !== 'string') {
      return c.json({ error: '設備SN是必填的' }, 400);
    }
    
    // Read file content
    const text = await file.text();
    const lines = text.split('\n').map(line => line.trim()).filter(line => line);
    
    if (lines.length < 2) {
      return c.json({ error: 'CSV檔案格式錯誤：至少需要標題行和一筆數據' }, 400);
    }
    
    // Parse header
    const header = lines[0].split(',').map(h => h.trim().toLowerCase());
    const valueIndex = header.indexOf('value');
    const timestampIndex = header.indexOf('timestamp');
    
    if (valueIndex === -1 || timestampIndex === -1) {
      return c.json({ 
        error: 'CSV檔案格式錯誤：必須包含 timestamp, value 欄位',
        receivedHeaders: header
      }, 400);
    }
    
    console.log(`[Import History] Starting import for user ${username}, device ${sn}, ${lines.length - 1} rows`);
    
    // Group data by date and device
    const dataByDateAndDevice: { [key: string]: any[] } = {};
    let successCount = 0;
    let errorCount = 0;
    const errors: string[] = [];
    
    for (let i = 1; i < lines.length; i++) {
      try {
        const values = lines[i].split(',').map(v => v.trim());
        
        if (values.length < 2) {
          errors.push(`第${i + 1}行：欄位數量不足`);
          errorCount++;
          continue;
        }
        
        const value = parseFloat(values[valueIndex]);
        const timestamp = values[timestampIndex];
        
        if (isNaN(value) || !timestamp) {
          errors.push(`第${i + 1}行：數據格式錯誤 (value=${values[valueIndex]}, timestamp=${timestamp})`);
          errorCount++;
          continue;
        }
        
        // Parse timestamp and convert to UTC+8
        const dt = new Date(timestamp);
        if (isNaN(dt.getTime())) {
          errors.push(`第${i + 1}行：時間格式錯誤 (${timestamp})`);
          errorCount++;
          continue;
        }
        
        // Format date as YYYY-MM-DD in UTC+8
        const utc8Time = new Date(dt.getTime() + (8 * 60 * 60 * 1000));
        const year = utc8Time.getUTCFullYear();
        const month = String(utc8Time.getUTCMonth() + 1).padStart(2, '0');
        const day = String(utc8Time.getUTCDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        
        // Create history key
        const historyKey = `history:${sn}:${dateStr}:${username}`;
        
        // Group by key
        if (!dataByDateAndDevice[historyKey]) {
          dataByDateAndDevice[historyKey] = [];
        }
        
        // Add data point (simple format: [timestamp, value])
        dataByDateAndDevice[historyKey].push([
          dt.toISOString(),
          value
        ]);
        
        successCount++;
      } catch (rowError: any) {
        errors.push(`第${i + 1}行：處理錯誤 - ${rowError.message}`);
        errorCount++;
      }
    }
    
    console.log(`[Import History] Parsed ${successCount} records, ${errorCount} errors`);
    console.log(`[Import History] Writing to ${Object.keys(dataByDateAndDevice).length} history keys`);
    
    // Write data to KV store
    let keysWritten = 0;
    let keysUpdated = 0;
    
    for (const [historyKey, newData] of Object.entries(dataByDateAndDevice)) {
      try {
        // Get existing data for this key
        const existingData: any = await retryKVOperation(
          () => kv.get(historyKey),
          `Get existing history ${historyKey}`,
          2,
          500
        );
        
        let mergedData = newData;
        
        if (existingData && Array.isArray(existingData)) {
          // Merge with existing data
          console.log(`[Import History] Merging ${newData.length} new records with ${existingData.length} existing records for ${historyKey}`);
          
          // Combine and sort by timestamp
          mergedData = [...existingData, ...newData].sort((a, b) => {
            return new Date(a[0]).getTime() - new Date(b[0]).getTime();
          });
          
          // Remove duplicates (same timestamp)
          const uniqueData: any[] = [];
          const seenTimestamps = new Set();
          
          for (const record of mergedData) {
            if (!seenTimestamps.has(record[0])) {
              seenTimestamps.add(record[0]);
              uniqueData.push(record);
            }
          }
          
          mergedData = uniqueData;
          keysUpdated++;
        } else {
          // Sort new data by timestamp
          mergedData.sort((a, b) => {
            return new Date(a[0]).getTime() - new Date(b[0]).getTime();
          });
          keysWritten++;
        }
        
        // Save to KV store
        await retryKVOperation(
          () => kv.set(historyKey, mergedData),
          `Save history ${historyKey}`,
          3,
          1000
        );
        
        console.log(`[Import History] Saved ${mergedData.length} records to ${historyKey}`);
      } catch (keyError: any) {
        console.error(`[Import History] Error writing ${historyKey}:`, keyError);
        errors.push(`寫入 ${historyKey} 失敗：${keyError.message}`);
        errorCount++;
      }
    }
    
    console.log(`[Import History] Import complete: ${successCount} records imported, ${keysWritten} new keys, ${keysUpdated} keys updated, ${errorCount} errors`);
    
    const response: any = {
      success: true,
      recordsImported: successCount,
      recordsFailed: errorCount,
      historyKeysWritten: keysWritten,
      historyKeysUpdated: keysUpdated,
      totalHistoryKeys: Object.keys(dataByDateAndDevice).length
    };
    
    if (errors.length > 0) {
      response.errors = errors.slice(0, 10); // Only return first 10 errors to avoid huge response
      if (errors.length > 10) {
        response.moreErrors = errors.length - 10;
      }
    }
    
    return c.json(response);
  } catch (e: any) {
    console.error("Error importing history data:", e);
    return c.json({ error: '匯入失敗：' + e.message }, 500);
  }
});

// 🆕 POST /mqtt/send-ack: 發送 MQTT ACK 確認訊息到 EMQX（使用 REST API）
app.post("/make-server-58cb0914/mqtt/send-ack", async (c) => {
  try {
    const { device_sn, msg_id, status, timestamp } = await c.req.json();
    
    console.log('[MQTT ACK] 📤 準備發送 ACK 確認');
    console.log('[MQTT ACK]    設備 SN:', device_sn);
    console.log('[MQTT ACK]    訊息 ID:', msg_id);
    console.log('[MQTT ACK]    狀態:', status);
    
    if (!device_sn || !msg_id) {
      return c.json({ error: 'device_sn and msg_id are required' }, 400);
    }
    
    // 從環境變數獲取 EMQX 配置
    const emqxBroker = Deno.env.get('EMQX_BROKER');
    const emqxUsername = Deno.env.get('EMQX_USERNAME');
    const emqxPassword = Deno.env.get('EMQX_PASSWORD');
    
    if (!emqxBroker || !emqxUsername || !emqxPassword) {
      console.error('[MQTT ACK] ❌ EMQX 環境變數未設定');
      console.error('[MQTT ACK]    需要設定: EMQX_BROKER, EMQX_USERNAME, EMQX_PASSWORD');
      return c.json({ 
        error: 'EMQX configuration not set',
        message: '請在 Supabase Dashboard 設定 EMQX 環境變數'
      }, 500);
    }
    
    // 🔥 使用 EMQX REST API 發送 ACK（更可靠）
    try {
      const ackTopic = `devices/${device_sn}/ack`;
      const ackPayload = {
        msg_id,
        status: status || 'ok',
        timestamp: timestamp || new Date().toISOString(),
        source: 'supabase'
      };
      
      console.log('[MQTT ACK] 📨 發布到 Topic:', ackTopic);
      console.log('[MQTT ACK] 📨 Payload:', JSON.stringify(ackPayload));
      
      // EMQX Cloud REST API 端點
      const emqxApiUrl = `https://${emqxBroker}:8443/api/v5/publish`;
      
      console.log('[MQTT ACK] 🔗 EMQX API URL:', emqxApiUrl);
      
      // 使用 Basic Auth
      const authHeader = 'Basic ' + btoa(`${emqxUsername}:${emqxPassword}`);
      
      const response = await fetch(emqxApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader
        },
        body: JSON.stringify({
          topic: ackTopic,
          payload: JSON.stringify(ackPayload),
          qos: 1,
          retain: false
        })
      });
      
      const responseText = await response.text();
      
      if (response.ok) {
        console.log('[MQTT ACK] ✅ ACK 已成功發送（通過 REST API）');
        console.log('[MQTT ACK] 📊 EMQX 回應:', responseText);
        
        return c.json({
          success: true,
          message: 'ACK sent successfully via EMQX REST API',
          device_sn,
          msg_id,
          emqx_response: responseText
        });
      } else {
        console.error('[MQTT ACK] ❌ EMQX API 回應失敗:', response.status, responseText);
        
        return c.json({ 
          error: 'EMQX API request failed',
          status: response.status,
          details: responseText
        }, 500);
      }
      
    } catch (apiError: any) {
      console.error('[MQTT ACK] ❌ EMQX API 請求失敗:', apiError);
      return c.json({ 
        error: 'Failed to send ACK via EMQX API',
        details: apiError.message 
      }, 500);
    }
    
  } catch (e: any) {
    console.error('[MQTT ACK] ❌ 處理錯誤:', e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

Deno.serve(app.fetch);
