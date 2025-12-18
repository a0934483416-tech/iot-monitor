import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";
const app = new Hono();

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-4ead94cd/health", (c) => {
  return c.json({ status: "ok" });
});

// Get all devices
app.get("/make-server-4ead94cd/devices", async (c) => {
  try {
    // Get username from query parameter
    const username = c.req.query('username');
    
    if (!username) {
      return c.json({ success: false, error: 'Username is required' }, 400);
    }

    // Fetch all devices
    const allDevices = await kv.getByPrefix("device:");
    
    // Filter devices by owner
    const userDevices = allDevices.filter(device => device.owner === username);
    
    return c.json({ success: true, devices: userDevices });
  } catch (error) {
    console.log("Error fetching devices:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get single device
app.get("/make-server-4ead94cd/devices/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const device = await kv.get(`device:${id}`);
    
    if (!device) {
      return c.json({ success: false, error: "Device not found" }, 404);
    }
    
    return c.json({ success: true, device });
  } catch (error) {
    console.log("Error fetching device:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create new device
app.post("/make-server-4ead94cd/devices", async (c) => {
  try {
    const deviceData = await c.req.json();
    const id = deviceData.id || Date.now().toString();
    
    const device = {
      ...deviceData,
      id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`device:${id}`, device);
    
    return c.json({ success: true, device });
  } catch (error) {
    console.log("Error creating device:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update device
app.put("/make-server-4ead94cd/devices/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const updateData = await c.req.json();
    
    const existingDevice = await kv.get(`device:${id}`);
    
    if (!existingDevice) {
      return c.json({ success: false, error: "Device not found" }, 404);
    }
    
    // Preserve owner field - cannot be changed via update
    const device = {
      ...existingDevice,
      ...updateData,
      id,
      owner: existingDevice.owner, // Preserve owner
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`device:${id}`, device);
    
    return c.json({ success: true, device });
  } catch (error) {
    console.log("Error updating device:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete device
app.delete("/make-server-4ead94cd/devices/:id", async (c) => {
  try {
    const id = c.req.param("id");
    await kv.del(`device:${id}`);
    
    return c.json({ success: true, message: "Device deleted" });
  } catch (error) {
    console.log("Error deleting device:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update device value (for real-time sensor data)
app.patch("/make-server-4ead94cd/devices/:id/value", async (c) => {
  try {
    const id = c.req.param("id");
    const { value, timestamp } = await c.req.json();
    
    const existingDevice = await kv.get(`device:${id}`);
    
    if (!existingDevice) {
      return c.json({ success: false, error: "Device not found" }, 404);
    }
    
    const device = {
      ...existingDevice,
      value,
      timestamp: timestamp || new Date().toISOString().slice(0, 19).replace('T', ' '),
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`device:${id}`, device);
    
    return c.json({ success: true, device });
  } catch (error) {
    console.log("Error updating device value:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// MQTT data ingestion endpoint - receives data from MQTT broker
app.post("/make-server-4ead94cd/mqtt/ingest", async (c) => {
  try {
    const { deviceSN, value, unit, timestamp } = await c.req.json();
    
    if (!deviceSN) {
      return c.json({ success: false, error: "deviceSN is required" }, 400);
    }
    
    // Find device by SN
    const allDevices = await kv.getByPrefix("device:");
    const device = allDevices.find((d: any) => d.deviceData?.deviceSN === deviceSN);
    
    if (!device) {
      console.log(`Device with SN ${deviceSN} not found`);
      return c.json({ success: false, error: "Device not found" }, 404);
    }
    
    const recordTimestamp = timestamp || new Date().toISOString().slice(0, 19).replace('T', ' ');
    
    // Update device current value
    const updatedDevice = {
      ...device,
      value: String(value),
      timestamp: recordTimestamp,
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`device:${device.id}`, updatedDevice);
    
    // Save to history
    const historyKey = `history:${device.id}:${Date.now()}`;
    const historyRecord = {
      deviceId: device.id,
      deviceSN,
      value: String(value),
      unit: unit || device.unit,
      timestamp: recordTimestamp,
    };
    await kv.set(historyKey, historyRecord);
    
    console.log(`MQTT data saved for device ${deviceSN}: ${value}`);
    return c.json({ success: true, device: updatedDevice });
  } catch (error) {
    console.log("Error processing MQTT data:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get device history data
app.get("/make-server-4ead94cd/devices/:id/history", async (c) => {
  try {
    const id = c.req.param("id");
    const startDate = c.req.query("startDate");
    const endDate = c.req.query("endDate");
    
    // Get all history records for this device
    const allHistory = await kv.getByPrefix(`history:${id}:`);
    
    // Filter by date range if provided
    let filteredHistory = allHistory;
    if (startDate || endDate) {
      filteredHistory = allHistory.filter((record: any) => {
        const recordDate = new Date(record.timestamp);
        if (startDate && recordDate < new Date(startDate)) return false;
        if (endDate && recordDate > new Date(endDate + ' 23:59:59')) return false;
        return true;
      });
    }
    
    // Sort by timestamp
    filteredHistory.sort((a: any, b: any) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    
    return c.json({ success: true, history: filteredHistory });
  } catch (error) {
    console.log("Error fetching device history:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete device history (for cleanup)
app.delete("/make-server-4ead94cd/devices/:id/history", async (c) => {
  try {
    const id = c.req.param("id");
    const allHistory = await kv.getByPrefix(`history:${id}:`);
    
    // Delete all history records
    const keys = allHistory.map((_: any, index: number) => `history:${id}:${index}`);
    if (keys.length > 0) {
      await kv.mdel(keys);
    }
    
    return c.json({ success: true, message: "History cleared" });
  } catch (error) {
    console.log("Error clearing device history:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ========== User Management API ==========

// User login
app.post("/make-server-4ead94cd/auth/login", async (c) => {
  try {
    const { username, password } = await c.req.json();
    
    if (!username || !password) {
      return c.json({ success: false, error: "用戶名和密碼不能為空" }, 400);
    }
    
    // Get user by username
    const user = await kv.get(`user:${username}`);
    
    if (!user) {
      return c.json({ success: false, error: "用戶名或密碼錯誤" }, 401);
    }
    
    // Check password (in production, use bcrypt or similar)
    if (user.password !== password) {
      return c.json({ success: false, error: "用戶名或密碼錯誤" }, 401);
    }
    
    // Check if user is active
    if (user.status !== 'active') {
      return c.json({ success: false, error: "該帳號已被停用" }, 403);
    }
    
    // Update last login time
    const updatedUser = {
      ...user,
      lastLoginAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    await kv.set(`user:${username}`, updatedUser);
    
    // Return user data without password
    const { password: _, ...userWithoutPassword } = updatedUser;
    
    return c.json({ 
      success: true, 
      user: userWithoutPassword,
      message: "登入成功"
    });
  } catch (error) {
    console.log("Error during login:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get all users
app.get("/make-server-4ead94cd/users", async (c) => {
  try {
    const users = await kv.getByPrefix("user:");
    
    // Remove passwords from response
    const usersWithoutPasswords = users.map((user: any) => {
      const { password, ...userWithoutPassword } = user;
      return userWithoutPassword;
    });
    
    return c.json({ success: true, users: usersWithoutPasswords });
  } catch (error) {
    console.log("Error fetching users:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get single user
app.get("/make-server-4ead94cd/users/:username", async (c) => {
  try {
    const username = c.req.param("username");
    const user = await kv.get(`user:${username}`);
    
    if (!user) {
      return c.json({ success: false, error: "用戶不存在" }, 404);
    }
    
    const { password, ...userWithoutPassword } = user;
    return c.json({ success: true, user: userWithoutPassword });
  } catch (error) {
    console.log("Error fetching user:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create new user
app.post("/make-server-4ead94cd/users", async (c) => {
  try {
    const userData = await c.req.json();
    
    if (!userData.username || !userData.password) {
      return c.json({ success: false, error: "用戶名和密碼不能為空" }, 400);
    }
    
    // Check if user already exists
    const existingUser = await kv.get(`user:${userData.username}`);
    if (existingUser) {
      return c.json({ success: false, error: "用戶名已存在" }, 400);
    }
    
    const user = {
      id: Date.now().toString(),
      username: userData.username,
      password: userData.password, // In production, hash this!
      phone: userData.phone || '',
      email: userData.email || '',
      role: userData.role || '正常',
      area: userData.area || '',
      remarks: userData.remarks || '',
      status: userData.status || 'active',
      errorCount: 0,
      lineCount: 0,
      registeredAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      lastLoginAt: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`user:${userData.username}`, user);
    
    const { password, ...userWithoutPassword } = user;
    return c.json({ success: true, user: userWithoutPassword });
  } catch (error) {
    console.log("Error creating user:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update user
app.put("/make-server-4ead94cd/users/:username", async (c) => {
  try {
    const username = c.req.param("username");
    const updateData = await c.req.json();
    
    const existingUser = await kv.get(`user:${username}`);
    
    if (!existingUser) {
      return c.json({ success: false, error: "用戶不存在" }, 404);
    }
    
    const user = {
      ...existingUser,
      ...updateData,
      username, // Username cannot be changed
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`user:${username}`, user);
    
    const { password, ...userWithoutPassword } = user;
    return c.json({ success: true, user: userWithoutPassword });
  } catch (error) {
    console.log("Error updating user:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete user
app.delete("/make-server-4ead94cd/users/:username", async (c) => {
  try {
    const username = c.req.param("username");
    await kv.del(`user:${username}`);
    
    return c.json({ success: true, message: "用戶已刪除" });
  } catch (error) {
    console.log("Error deleting user:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Initialize default admin user if not exists
app.post("/make-server-4ead94cd/auth/init", async (c) => {
  try {
    const adminUser = await kv.get("user:admin");
    
    if (!adminUser) {
      const admin = {
        id: "1",
        username: "admin",
        password: "admin123", // Default password
        phone: "",
        email: "admin@puyoung.com",
        role: "管理員",
        area: "系統",
        remarks: "系統預設管理員",
        status: "active",
        errorCount: 0,
        lineCount: 0,
        registeredAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        lastLoginAt: "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      
      await kv.set("user:admin", admin);
      
      return c.json({ 
        success: true, 
        message: "預設管理員已創建（用戶名: admin, 密碼: admin123）" 
      });
    }
    
    return c.json({ success: true, message: "管理員已存在" });
  } catch (error) {
    console.log("Error initializing admin:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ========== Role Management API ==========

// Get all roles
app.get("/make-server-4ead94cd/roles", async (c) => {
  try {
    const roles = await kv.getByPrefix("role:");
    return c.json({ success: true, roles });
  } catch (error) {
    console.log("Error fetching roles:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get single role
app.get("/make-server-4ead94cd/roles/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const role = await kv.get(`role:${id}`);
    
    if (!role) {
      return c.json({ success: false, error: "角色不存在" }, 404);
    }
    
    return c.json({ success: true, role });
  } catch (error) {
    console.log("Error fetching role:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create new role
app.post("/make-server-4ead94cd/roles", async (c) => {
  try {
    const roleData = await c.req.json();
    
    if (!roleData.name) {
      return c.json({ success: false, error: "角色名稱不能為空" }, 400);
    }
    
    const id = roleData.id || Date.now().toString();
    
    const role = {
      id,
      name: roleData.name,
      description: roleData.description || '',
      permissions: roleData.permissions || [],
      createdAt: roleData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`role:${id}`, role);
    
    return c.json({ success: true, role });
  } catch (error) {
    console.log("Error creating role:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update role
app.put("/make-server-4ead94cd/roles/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const updateData = await c.req.json();
    
    const existingRole = await kv.get(`role:${id}`);
    
    if (!existingRole) {
      return c.json({ success: false, error: "角色不存在" }, 404);
    }
    
    const role = {
      ...existingRole,
      name: updateData.name || existingRole.name,
      description: updateData.description !== undefined ? updateData.description : existingRole.description,
      permissions: updateData.permissions || existingRole.permissions,
      updatedAt: new Date().toISOString(),
    };
    
    await kv.set(`role:${id}`, role);
    
    return c.json({ success: true, role });
  } catch (error) {
    console.log("Error updating role:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete role
app.delete("/make-server-4ead94cd/roles/:id", async (c) => {
  try {
    const id = c.req.param("id");
    await kv.del(`role:${id}`);
    
    return c.json({ success: true, message: "角色已刪除" });
  } catch (error) {
    console.log("Error deleting role:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ===== Alert Rules Endpoints =====

// Get all alert rules
app.get("/make-server-4ead94cd/alerts", async (c) => {
  try {
    const rules = await kv.getByPrefix("alert:");
    return c.json({ success: true, data: rules });
  } catch (error) {
    console.log("Error fetching alert rules:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get single alert rule
app.get("/make-server-4ead94cd/alerts/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const rule = await kv.get(`alert:${id}`);
    
    if (!rule) {
      return c.json({ success: false, error: "Alert rule not found" }, 404);
    }
    
    return c.json({ success: true, data: rule });
  } catch (error) {
    console.log("Error fetching alert rule:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create new alert rule
app.post("/make-server-4ead94cd/alerts", async (c) => {
  try {
    const body = await c.req.json();
    const id = `alert_${Date.now()}`;
    
    // Find device name
    const device = await kv.get(`device:${body.deviceId}`);
    const deviceName = device?.title || body.deviceId;
    
    const alertRule = {
      id,
      deviceId: body.deviceId,
      deviceName,
      field: body.field,
      condition: body.condition,
      threshold: body.threshold,
      enabled: body.enabled !== undefined ? body.enabled : true,
      notificationMethods: body.notificationMethods || {
        line: false,
        email: false,
        voice: false
      },
      recipients: body.recipients || {},
      createdAt: new Date().toISOString(),
      lastTriggered: null
    };
    
    await kv.set(`alert:${id}`, alertRule);
    
    return c.json({ success: true, data: alertRule });
  } catch (error) {
    console.log("Error creating alert rule:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update alert rule
app.put("/make-server-4ead94cd/alerts/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const body = await c.req.json();
    
    const existingRule = await kv.get(`alert:${id}`);
    if (!existingRule) {
      return c.json({ success: false, error: "Alert rule not found" }, 404);
    }
    
    // Update device name if device ID changed
    let deviceName = existingRule.deviceName;
    if (body.deviceId && body.deviceId !== existingRule.deviceId) {
      const device = await kv.get(`device:${body.deviceId}`);
      deviceName = device?.title || body.deviceId;
    }
    
    const updatedRule = {
      ...existingRule,
      ...body,
      deviceName,
      id, // Ensure ID doesn't change
    };
    
    await kv.set(`alert:${id}`, updatedRule);
    
    return c.json({ success: true, data: updatedRule });
  } catch (error) {
    console.log("Error updating alert rule:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete alert rule
app.delete("/make-server-4ead94cd/alerts/:id", async (c) => {
  try {
    const id = c.req.param("id");
    await kv.del(`alert:${id}`);
    
    return c.json({ success: true, message: "Alert rule deleted" });
  } catch (error) {
    console.log("Error deleting alert rule:", error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Check alerts when data is received (called internally)
async function checkAlerts(deviceId: string, field: string, value: number) {
  try {
    const allRules = await kv.getByPrefix("alert:");
    const deviceRules = allRules.filter(rule => 
      rule.deviceId === deviceId && 
      rule.field === field && 
      rule.enabled
    );
    
    for (const rule of deviceRules) {
      let triggered = false;
      
      switch (rule.condition) {
        case 'greater':
          triggered = value > rule.threshold;
          break;
        case 'less':
          triggered = value < rule.threshold;
          break;
        case 'equal':
          triggered = value === rule.threshold;
          break;
        case 'not_equal':
          triggered = value !== rule.threshold;
          break;
      }
      
      if (triggered) {
        console.log(`🚨 Alert triggered for rule ${rule.id}: ${field} ${rule.condition} ${rule.threshold}, current value: ${value}`);
        
        // Update last triggered time
        await kv.set(`alert:${rule.id}`, {
          ...rule,
          lastTriggered: new Date().toISOString()
        });
        
        // Send notifications
        await sendNotifications(rule, deviceId, field, value);
      }
    }
  } catch (error) {
    console.error("Error checking alerts:", error);
  }
}

// Send notifications
async function sendNotifications(rule: any, deviceId: string, field: string, value: number) {
  const message = `⚠️ 異常通報\n設備: ${rule.deviceName}\n監控項: ${field}\n當前值: ${value}\n條件: ${rule.condition} ${rule.threshold}\n時間: ${new Date().toLocaleString('zh-TW')}`;
  
  // LINE notification
  if (rule.notificationMethods.line && rule.recipients.line?.length > 0) {
    console.log(`📱 Sending LINE notification to:`, rule.recipients.line);
    // TODO: Implement LINE Notify API integration
    // Example: await sendLineNotify(rule.recipients.line, message);
  }
  
  // Email notification
  if (rule.notificationMethods.email && rule.recipients.email?.length > 0) {
    console.log(`📧 Sending email notification to:`, rule.recipients.email);
    // TODO: Implement email sending
    // Example: await sendEmail(rule.recipients.email, '異常通報', message);
  }
  
  // Voice notification
  if (rule.notificationMethods.voice && rule.recipients.phone?.length > 0) {
    console.log(`📞 Sending voice notification to:`, rule.recipients.phone);
    // TODO: Implement voice call API integration
    // Example: await sendVoiceCall(rule.recipients.phone, message);
  }
}

Deno.serve(app.fetch);