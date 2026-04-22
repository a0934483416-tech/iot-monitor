# 🚀 MQTT Broker 替代方案指南

支持 1883 端口的 MQTT Broker 部署選項

---

## 📋 方案總覽

| 方案 | 難度 | 成本 | 1883支持 | 8883支持 | 推薦場景 |
|------|------|------|---------|---------|---------|
| **HiveMQ Cloud** | ⭐ 簡單 | 免費/付費 | ✅ | ✅ | 快速測試 |
| **Mosquitto (Docker)** | ⭐⭐ 中等 | VPS費用 | ✅ | ✅ | 完全控制 |
| **本地 Mosquitto** | ⭐ 簡單 | 免費 | ✅ | ❌ | 本地開發 |
| **AWS IoT Core** | ⭐⭐⭐ 複雜 | 按量計費 | ❌ | ✅ | 企業級 |
| **Azure IoT Hub** | ⭐⭐⭐ 複雜 | 按量計費 | ❌ | ✅ | 企業級 |

---

## 🎯 方案一：HiveMQ Cloud（推薦）

**優點**：
- ✅ 免費方案支持 100 個連接
- ✅ **支持 1883 和 8883 端口**
- ✅ Web UI 管理界面
- ✅ 內建 Webhook 功能
- ✅ 設定簡單，5分鐘完成

**缺點**：
- ⚠️ 免費方案有連接數限制
- ⚠️ 數據保留期短

### 設定步驟

#### 1. 註冊帳號
```
網址: https://console.hivemq.cloud/
註冊: 使用 Email 或 Google 帳號
```

#### 2. 創建集群
1. 點擊 "Create new cluster"
2. 選擇 "Serverless" 免費方案
3. 集群名稱：`puyoung-mqtt`
4. 區域：選擇 Singapore（新加坡）
5. 點擊 "Create"

#### 3. 獲取連接資訊
創建完成後，您會看到：
```
Cluster URL: xxxxxxxx.s1.eu.hivemq.cloud
Port: 8883 (TLS)
Port: 1883 (TCP) ✅ 支持！
WebSocket: 8884 (TLS)
```

#### 4. 創建認證
1. 進入 "Access Management"
2. 點擊 "Add Credentials"
3. Username: `puyoung_device`
4. Password: 設定強密碼
5. 點擊 "Add"

#### 5. 配置 Webhook

**方法 A：使用 HTTP Extension（推薦）**

1. 進入 "Extensions" → "HTTP"
2. 點擊 "Add Extension"
3. 設定：
   ```yaml
   Name: Supabase Webhook
   URL: https://你的項目.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook
   Method: POST
   Topic Filter: devices/+/data
   ```

**方法 B：使用外部服務轉發**
- 由於 HiveMQ Cloud 免費版功能有限，可以使用 Node-RED 或自建轉發服務

#### 6. 測試連接

使用 MQTT.fx 或命令行測試：
```bash
# 使用 mosquitto_pub 測試
mosquitto_pub -h xxxxxxxx.s1.eu.hivemq.cloud \
  -p 1883 \
  -u puyoung_device \
  -P 你的密碼 \
  -t "devices/12345/data" \
  -m '{"temperature":25.5}'
```

---

## 🐳 方案二：自建 Mosquitto Broker (Docker)

**優點**：
- ✅ 完全控制
- ✅ 支持 1883 和 8883
- ✅ 免費開源
- ✅ 自訂 Webhook 邏輯

**缺點**：
- ⚠️ 需要自己管理 VPS
- ⚠️ 需要配置防火牆和安全

### 快速部署（10分鐘）

#### 1. 準備 VPS
推薦服務商：
- DigitalOcean ($6/月)
- Vultr ($3.5/月)
- AWS EC2 (免費一年)
- Google Cloud (免費額度)

最低配置：
- 1 CPU
- 1GB RAM
- Ubuntu 22.04

#### 2. 安裝 Docker

SSH 連接到 VPS 後執行：
```bash
# 安裝 Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# 啟動 Docker
sudo systemctl start docker
sudo systemctl enable docker

# 安裝 Docker Compose
sudo apt install docker-compose -y
```

#### 3. 創建 Mosquitto 配置

建立目錄結構：
```bash
mkdir -p ~/mqtt-broker/{config,data,log}
cd ~/mqtt-broker
```

創建 `docker-compose.yml`：
```yaml
version: '3.8'

services:
  mosquitto:
    image: eclipse-mosquitto:latest
    container_name: mqtt-broker
    restart: unless-stopped
    ports:
      - "1883:1883"    # MQTT 非加密
      - "8883:8883"    # MQTT TLS（可選）
      - "9001:9001"    # WebSocket
    volumes:
      - ./config:/mosquitto/config
      - ./data:/mosquitto/data
      - ./log:/mosquitto/log
    environment:
      - TZ=Asia/Taipei
```

創建 `config/mosquitto.conf`：
```conf
# Mosquitto 配置文件

# 監聽端口
listener 1883
protocol mqtt
allow_anonymous false

# 持久化設定
persistence true
persistence_location /mosquitto/data/

# 日誌設定
log_dest file /mosquitto/log/mosquitto.log
log_type all
log_timestamp true

# 密碼文件
password_file /mosquitto/config/passwd
```

#### 4. 創建用戶密碼

```bash
# 進入容器創建用戶
docker run -it --rm -v $(pwd)/config:/mosquitto/config eclipse-mosquitto \
  mosquitto_passwd -c /mosquitto/config/passwd puyoung_device

# 輸入密碼兩次
```

#### 5. 啟動 Broker

```bash
docker-compose up -d

# 查看日誌
docker-compose logs -f
```

#### 6. 配置防火牆

```bash
# 開放 1883 端口
sudo ufw allow 1883/tcp
sudo ufw allow 8883/tcp
sudo ufw enable
```

#### 7. 測試連接

```bash
# 從本地測試（替換 YOUR_VPS_IP）
mosquitto_pub -h YOUR_VPS_IP \
  -p 1883 \
  -u puyoung_device \
  -P 你的密碼 \
  -t "devices/12345/data" \
  -m '{"temperature":25.5}'
```

#### 8. 配置 Webhook 轉發

**方法 A：使用 Node.js 腳本**

在 VPS 上創建 `webhook-forwarder.js`：
```javascript
const mqtt = require('mqtt');
const axios = require('axios');

const BROKER = 'mqtt://localhost:1883';
const USERNAME = 'puyoung_device';
const PASSWORD = '你的密碼';
const WEBHOOK_URL = 'https://你的項目.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook';

const client = mqtt.connect(BROKER, {
  username: USERNAME,
  password: PASSWORD
});

client.on('connect', () => {
  console.log('✅ 已連接到 Mosquitto');
  client.subscribe('devices/+/data', (err) => {
    if (!err) {
      console.log('✅ 已訂閱 Topic: devices/+/data');
    }
  });
});

client.on('message', async (topic, message) => {
  console.log(`📥 收到訊息 [${topic}]: ${message.toString()}`);
  
  try {
    const payload = JSON.parse(message.toString());
    
    // 轉發到 Supabase
    await axios.post(WEBHOOK_URL, {
      topic: topic,
      payload: payload,
      timestamp: Date.now()
    });
    
    console.log('✅ 已轉發到 Supabase');
  } catch (error) {
    console.error('❌ 轉發失敗:', error.message);
  }
});

console.log('🚀 Webhook 轉發器已啟動...');
```

安裝依賴並運行：
```bash
npm install mqtt axios
node webhook-forwarder.js
```

**方法 B：使用 PM2 保持運行**

```bash
# 安裝 PM2
npm install -g pm2

# 啟動轉發器
pm2 start webhook-forwarder.js --name mqtt-forwarder

# 設定開機自啟
pm2 startup
pm2 save
```

---

## 💻 方案三：本地 Mosquitto（開發測試用）

**適用場景**：本地開發、內網測試

### Windows 安裝

1. 下載安裝包：
   ```
   https://mosquitto.org/download/
   選擇 Windows 64-bit installer
   ```

2. 安裝後，編輯 `C:\Program Files\mosquitto\mosquitto.conf`：
   ```conf
   listener 1883
   allow_anonymous true
   ```

3. 啟動服務：
   ```cmd
   net start mosquitto
   ```

### macOS 安裝

```bash
# 使用 Homebrew
brew install mosquitto

# 啟動服務
brew services start mosquitto

# 或手動啟動
mosquitto -c /usr/local/etc/mosquitto/mosquitto.conf
```

### Linux 安裝

```bash
# Ubuntu/Debian
sudo apt update
sudo apt install mosquitto mosquitto-clients -y

# 啟動服務
sudo systemctl start mosquitto
sudo systemctl enable mosquitto
```

### 測試

```bash
# 訂閱（終端 1）
mosquitto_sub -h localhost -t "test/topic"

# 發布（終端 2）
mosquitto_pub -h localhost -t "test/topic" -m "Hello MQTT"
```

---

## 🌐 方案四：使用公共 MQTT Broker（僅測試用）

**⚠️ 警告**：公共 Broker 不安全，僅用於快速測試！

### 可用的公共 Broker

| Broker | 地址 | 端口 | 備註 |
|--------|------|------|------|
| Eclipse | `mqtt.eclipseprojects.io` | 1883 | 最穩定 |
| HiveMQ | `broker.hivemq.com` | 1883 | 功能豐富 |
| Mosquitto | `test.mosquitto.org` | 1883 | 官方測試 |
| EMQX | `broker.emqx.io` | 1883 | 免費公開 |

### 使用範例（僅用於測試）

```python
import paho.mqtt.client as mqtt

# 使用公共 Broker
BROKER = "broker.hivemq.com"
PORT = 1883

client = mqtt.Client("test_device_12345")
client.connect(BROKER, PORT, 60)

# 發布測試訊息
client.publish("test/puyoung", '{"temperature":25.5}')
```

---

## 🔄 整合 PUYOUNG 系統

無論選擇哪個方案，您都需要：

### 1. 修改設備代碼

```cpp
// Arduino/ESP32 範例
const char* mqtt_server = "YOUR_BROKER_ADDRESS";  // 改為您的 Broker
const int mqtt_port = 1883;                        // 使用 1883
const char* mqtt_username = "puyoung_device";
const char* mqtt_password = "YOUR_PASSWORD";
```

### 2. 配置 Webhook（如果 Broker 不支持）

**選項 A：使用 Node.js 轉發器**（見方案二）

**選項 B：使用 Node-RED**
1. 安裝 Node-RED
2. 添加 MQTT In 節點
3. 添加 HTTP Request 節點
4. 連接到 Supabase Webhook

**選項 C：使用 Python 腳本**
```python
import paho.mqtt.client as mqtt
import requests
import json

WEBHOOK_URL = "https://你的項目.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook"

def on_message(client, userdata, msg):
    payload = json.loads(msg.payload.decode())
    
    # 轉發到 Supabase
    requests.post(WEBHOOK_URL, json={
        "topic": msg.topic,
        "payload": payload
    })
    print(f"已轉發: {payload}")

client = mqtt.Client()
client.on_message = on_message
client.connect("localhost", 1883, 60)
client.subscribe("devices/+/data")
client.loop_forever()
```

---

## 📊 方案對比建議

### 快速測試 → **HiveMQ Cloud**
- 5分鐘設定完成
- 支持 1883 和 8883
- 內建管理界面

### 長期使用 → **自建 Mosquitto (Docker)**
- 完全控制
- 無連接限制
- 成本可控（$3-6/月）

### 本地開發 → **本地 Mosquitto**
- 免費
- 快速迭代
- 無網路延遲

### 企業生產 → **繼續使用 EMQX Cloud (8883)**
- 最穩定可靠
- 企業級支持
- 安全性最高

---

## 🚀 推薦實施路線

### 階段一：開發測試（1-2週）
```
使用本地 Mosquitto (1883)
  ↓
測試設備連接
  ↓
驗證數據流程
```

### 階段二：雲端測試（1週）
```
部署 HiveMQ Cloud 或 VPS Mosquitto
  ↓
配置 Webhook 轉發
  ↓
測試穩定性
```

### 階段三：生產部署（長期）
```
選擇：
  A. 自建 Mosquitto (VPS) → 成本低、需維護
  B. EMQX Cloud (8883)     → 穩定、省心
  C. HiveMQ Cloud          → 中間方案
```

---

## 💡 常見問題

### Q1: 為什麼 EMQX Cloud 只提供 8883？
**A**: 雲端服務商為了安全考慮，通常只開放加密端口。這是業界標準做法。

### Q2: 1883 和 8883 的實際差異？
**A**: 
- 1883：明文傳輸，可被抓包
- 8883：TLS 加密，安全性高
- 性能差異：幾乎相同

### Q3: 生產環境應該用哪個？
**A**: **強烈建議使用 8883**，即使需要額外配置，安全性值得投資。

### Q4: 如何從 1883 遷移到 8883？
**A**: 只需修改設備代碼：
```cpp
// 修改端口
const int mqtt_port = 8883;

// 使用 SSL Client
WiFiClientSecure espClient;
espClient.setInsecure();
```

---

## 📞 需要幫助？

選擇建議：
1. **我只是想快速測試** → HiveMQ Cloud 免費版
2. **我需要長期穩定使用** → 自建 Mosquitto (VPS)
3. **我要企業級方案** → EMQX Cloud (8883)
4. **我在本地開發** → 本地 Mosquitto

如需具體實施指導，請告訴我您選擇的方案！

---

**文檔版本**: 1.0  
**最後更新**: 2026-03-15
