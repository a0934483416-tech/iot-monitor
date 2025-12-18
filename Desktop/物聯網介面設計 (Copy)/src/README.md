# 🌐 物聯網監控平台 (IoT Monitoring Platform)

一個功能完整的物聯網設備監控系統，支援 MQTT 實時數據接收、歷史數據分析、用戶權限管理等功能。

![Platform](https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1200&h=400&fit=crop)

## ✨ 主要功能

### 📊 數據監控
- 即時設備數據顯示
- 動態卡片式佈局
- 支援拖放排序
- 雙擊編輯設備名稱
- 懸停顯示刪除按鈕

### 📡 MQTT 整合
- 支援 MQTT 協議接收數據
- 內建 MQTT 測試工具
- 自動數據存儲到 PostgreSQL
- 支援多種設備協議（ModBus RTU、MQTT 等）

### 📈 歷史數據分析
- 時間區間選擇查詢
- 互動式折線圖視覺化
- CSV 數據匯出
- PDF 報表生成
- 多設備數據對比

### 👥 用戶管理
- 角色權限系統
- 用戶註冊/登入
- 菜單權限控制
- 多角色支援（管理員、操作員、訪客等）

### 🎨 現代化介面
- 響應式設計
- 深綠色漸變側邊欄
- 動態菜單效果（懸停、點擊、選中動畫）
- 圓角白色高亮設計
- 流暢的動畫過渡

## 🚀 快速開始

### 前置需求

- Node.js 18+
- npm 或 yarn
- Supabase 帳號

### 安裝

```bash
# 克隆倉庫
git clone https://github.com/你的用戶名/iot-monitoring-platform.git

# 進入目錄
cd iot-monitoring-platform

# 安裝依賴
npm install

# 啟動開發服務器
npm run dev
```

### 環境變數設定

創建 `.env` 文件：

```env
SUPABASE_URL=https://你的項目.supabase.co
SUPABASE_ANON_KEY=你的匿名密鑰
SUPABASE_SERVICE_ROLE_KEY=你的服務角色密鑰
SUPABASE_DB_URL=postgresql://postgres:[密碼]@db.[項目].supabase.co:5432/postgres
```

詳細設定請參考 [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)

## 📖 使用指南

### MQTT 數據接收

1. **添加設備**
   - 點擊「+ 新增設備」按鈕
   - 填寫設備信息（名稱、設備號、協議等）
   - 配置 MQTT 主題和參數

2. **發送 MQTT 數據**
   ```bash
   # 使用 mosquitto_pub
   mosquitto_pub -h broker.hivemq.com -t "iot/device001/temperature" -m "25.5"
   ```

3. **使用內建測試工具**
   - 打開「MQTT 測試工具」
   - 選擇設備和數據欄位
   - 點擊「發送測試數據」

詳細說明：[MQTT_INTEGRATION_GUIDE.md](./MQTT_INTEGRATION_GUIDE.md)

### 角色權限管理

1. **創建角色**
   - 進入「平台管理」→「角色管理」
   - 點擊「新增角色」
   - 選擇菜單權限

2. **分配用戶角色**
   - 進入「用戶管理」
   - 編輯用戶
   - 選擇角色

詳細說明：[ROLE_MANAGEMENT_GUIDE.md](./ROLE_MANAGEMENT_GUIDE.md)

### 歷史數據查詢

1. 選擇「歷史數據」菜單
2. 選擇設備
3. 設定時間區間
4. 點擊「查詢」
5. 可選：匯出 CSV 或 PDF

## 🏗️ 技術架構

### 前端
- **框架**: React 18 + TypeScript
- **樣式**: Tailwind CSS v4.0
- **圖表**: Recharts
- **UI 組件**: Radix UI
- **狀態管理**: React Hooks
- **動畫**: CSS Transitions + Custom Keyframes

### 後端
- **運行時**: Deno (Supabase Edge Functions)
- **框架**: Hono
- **數據庫**: PostgreSQL (Supabase)
- **API**: RESTful API

### 部署
- **前端託管**: Vercel / Netlify
- **後端**: Supabase Edge Functions
- **數據庫**: Supabase PostgreSQL
- **CDN**: 全球 CDN 加速

## 📁 項目結構

```
iot-monitoring-platform/
├── components/              # React 組件
│   ├── AddDeviceModal.tsx  # 新增設備對話框
│   ├── DataCard.tsx        # 設備卡片
│   ├── DeviceDetailPanel.tsx # 設備詳情面板
│   ├── HistoryChartModal.tsx # 歷史圖表
│   ├── HistoryDataView.tsx  # 歷史數據視圖
│   ├── LoginPage.tsx       # 登入頁面
│   ├── MQTTTestPanel.tsx   # MQTT 測試工具
│   ├── RoleManagement.tsx  # 角色管理
│   ├── Sidebar.tsx         # 側邊欄
│   ├── TopBar.tsx          # 頂部欄
│   ├── UserManagement.tsx  # 用戶管理
│   └── ui/                 # UI 基礎組件
├── supabase/
│   └── functions/
│       └── server/         # Edge Functions
│           ├── index.tsx   # API 路由
│           └── kv_store.tsx # KV 存儲工具
├── utils/
│   ├── api.ts             # API 工具函數
│   └── supabase/
│       └── info.tsx       # Supabase 配置
├── styles/
│   └── globals.css        # 全局樣式 + 動畫
├── App.tsx                # 主應用組件
├── vercel.json            # Vercel 配置
├── netlify.toml           # Netlify 配置
└── DEPLOYMENT_GUIDE.md    # 部署指南
```

## 🎨 設計特色

### 側邊欄動態效果
- ✨ 漸入動畫（slideIn）
- 🌊 懸停波浪效果
- 🔄 圖標旋轉動畫
- 💫 選中發光效果
- 📍 左側指示線
- 🎯 多層級動畫

### 設備卡片
- 🎴 圓角現代化設計
- 🖱️ 懸停顯示操作按鈕
- ✏️ 雙擊編輯名稱
- 🗑️ 滑動刪除
- 📊 實時數據更新

### 數據視覺化
- 📈 互動式折線圖
- 🎨 多色彩主題
- 📱 響應式佈局
- 🔍 數據點懸停提示

## 🔐 安全性

- ✅ 用戶認證（Supabase Auth）
- ✅ 角色權限控制
- ✅ API 端點保護
- ✅ 環境變數隔離
- ✅ HTTPS 加密傳輸
- ⚠️ SERVICE_ROLE_KEY 僅用於後端

## 📊 API 端點

### 設備管理
- `POST /make-server-4ead94cd/devices` - 創建設備
- `GET /make-server-4ead94cd/devices` - 獲取所有設備
- `PUT /make-server-4ead94cd/devices/:id` - 更新設備
- `DELETE /make-server-4ead94cd/devices/:id` - 刪除設備

### 數據接收
- `POST /make-server-4ead94cd/mqtt/data` - 接收 MQTT 數據
- `GET /make-server-4ead94cd/devices/:id/data` - 獲取設備數據

### 歷史數據
- `GET /make-server-4ead94cd/history/:deviceId` - 查詢歷史數據
- `GET /make-server-4ead94cd/history/:deviceId/export` - 匯出數據

### 用戶管理
- `POST /make-server-4ead94cd/signup` - 用戶註冊
- `GET /make-server-4ead94cd/users` - 獲取用戶列表
- `PUT /make-server-4ead94cd/users/:id` - 更新用戶

### 角色管理
- `GET /make-server-4ead94cd/roles` - 獲取角色列表
- `POST /make-server-4ead94cd/roles` - 創建角色
- `PUT /make-server-4ead94cd/roles/:id` - 更新角色

## 🧪 測試

```bash
# 運行測試（如果有）
npm test

# 構建生產版本
npm run build

# 預覽生產構建
npm run preview
```

## 📝 待辦事項

- [ ] 添加設備批量導入功能
- [ ] 支援更多圖表類型（柱狀圖、餅圖）
- [ ] 添加告警功能（閾值監控）
- [ ] 郵件通知系統
- [ ] 移動端 APP
- [ ] WebSocket 實時推送
- [ ] 數據儀表板自定義

## 🤝 貢獻

歡迎提交 Pull Requests！對於重大更改，請先開啟 Issue 討論。

## 📄 許可證

MIT License

## 👨‍💻 作者

**PUYOUNG Control Team**

## 🙏 致謝

- [Supabase](https://supabase.com) - 後端即服務
- [Tailwind CSS](https://tailwindcss.com) - CSS 框架
- [Recharts](https://recharts.org) - 圖表庫
- [Radix UI](https://www.radix-ui.com) - UI 組件
- [Lucide](https://lucide.dev) - 圖標庫

## 📞 聯繫我們

- 📧 Email: support@puyoung.com
- 🌐 Website: https://puyoung.com
- 💬 Discord: [加入我們的社群](https://discord.gg/puyoung)

---

**建議的分享連結**：
- 如果您在 Figma Make：使用分享功能獲取預覽連結
- 如果要獨立部署：參考 [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)

⭐ 如果這個項目對您有幫助，請給我們一個 Star！
