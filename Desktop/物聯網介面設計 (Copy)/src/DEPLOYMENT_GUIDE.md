# 🚀 部署指南 (Deployment Guide)

本物聯網監控系統可以輕鬆部署到多個平台。以下是詳細的部署步驟。

## 📋 目錄
- [在 Figma Make 中分享](#在-figma-make-中分享)
- [部署到 Vercel](#部署到-vercel-推薦)
- [部署到 Netlify](#部署到-netlify)
- [環境變數設定](#環境變數設定)
- [Supabase 設定](#supabase-設定)

---

## 🎨 在 Figma Make 中分享

如果您正在使用 Figma Make：

1. **獲取分享連結**
   - 在 Figma Make 界面頂部找到「Share」或「分享」按鈕
   - 點擊後會生成一個公開預覽連結
   - 複製連結即可分享給其他人

2. **訪問權限**
   - 任何擁有連結的人都可以查看您的應用
   - 即時更新：您的修改會自動反映在分享連結中

---

## 🚀 部署到 Vercel (推薦)

### 為什麼選擇 Vercel？
- ✅ 完全免費（個人項目）
- ✅ 自動 HTTPS
- ✅ 全球 CDN
- ✅ 自動部署（Git 推送後）
- ✅ 支援自定義域名

### 部署步驟

#### 方式一：通過 Vercel Dashboard（最簡單）

1. **準備代碼**
   ```bash
   # 如果還沒有 Git 倉庫，初始化一個
   git init
   git add .
   git commit -m "Initial commit"
   ```

2. **推送到 GitHub/GitLab**
   ```bash
   # 創建 GitHub 倉庫後
   git remote add origin https://github.com/你的用戶名/你的倉庫名.git
   git branch -M main
   git push -u origin main
   ```

3. **在 Vercel 部署**
   - 訪問 [vercel.com](https://vercel.com)
   - 點擊「New Project」
   - 選擇您的 GitHub 倉庫
   - Vercel 會自動檢測 Vite 項目
   - 點擊「Deploy」

4. **設定環境變數**（在 Vercel Dashboard）
   - 進入 Project Settings → Environment Variables
   - 添加以下變數：
     ```
     SUPABASE_URL=你的Supabase項目URL
     SUPABASE_ANON_KEY=你的Supabase匿名密鑰
     SUPABASE_SERVICE_ROLE_KEY=你的Supabase服務角色密鑰
     SUPABASE_DB_URL=你的Supabase數據庫URL
     ```

#### 方式二：使用 Vercel CLI

```bash
# 安裝 Vercel CLI
npm install -g vercel

# 登入 Vercel
vercel login

# 部署（在項目根目錄執行）
vercel

# 部署到生產環境
vercel --prod
```

### 部署後
- Vercel 會提供一個 `.vercel.app` 域名
- 例如：`https://your-project.vercel.app`
- 可以在 Settings 中添加自定義域名

---

## 🌐 部署到 Netlify

### 為什麼選擇 Netlify？
- ✅ 免費且易用
- ✅ 拖放部署
- ✅ 自動 HTTPS
- ✅ 表單處理
- ✅ 無伺服器函數

### 部署步驟

#### 方式一：拖放部署

1. **構建項目**
   ```bash
   npm install
   npm run build
   ```

2. **拖放部署**
   - 訪問 [netlify.com](https://netlify.com)
   - 登入後，找到「Sites」
   - 將 `dist` 文件夾拖放到部署區域

3. **設定環境變數**
   - Site Settings → Environment Variables
   - 添加 Supabase 相關變數（同上）

#### 方式二：通過 Git

1. **連接 Git 倉庫**
   - 在 Netlify 點擊「New site from Git」
   - 選擇 GitHub/GitLab
   - 選擇您的倉庫

2. **構建設定**
   - Build command: `npm run build`
   - Publish directory: `dist`
   - 點擊「Deploy site」

3. **設定環境變數**（同方式一）

#### 方式三：使用 Netlify CLI

```bash
# 安裝 Netlify CLI
npm install -g netlify-cli

# 登入
netlify login

# 初始化
netlify init

# 部署
netlify deploy

# 部署到生產環境
netlify deploy --prod
```

---

## 🔐 環境變數設定

### 必需的環境變數

```env
SUPABASE_URL=https://你的項目.supabase.co
SUPABASE_ANON_KEY=你的匿名密鑰
SUPABASE_SERVICE_ROLE_KEY=你的服務角色密鑰
SUPABASE_DB_URL=postgresql://postgres:[密碼]@db.[項目].supabase.co:5432/postgres
```

### 如何獲取 Supabase 憑證

1. **登入 Supabase Dashboard**
   - 訪問 [supabase.com](https://supabase.com)
   - 選擇您的項目

2. **獲取 API 密鑰**
   - 進入 Settings → API
   - 複製以下值：
     - `Project URL` → SUPABASE_URL
     - `anon public` → SUPABASE_ANON_KEY
     - `service_role` → SUPABASE_SERVICE_ROLE_KEY

3. **獲取數據庫 URL**
   - 進入 Settings → Database
   - 找到 `Connection string`
   - 複製 URI 格式 → SUPABASE_DB_URL

### ⚠️ 安全提示

- **永遠不要** 將 `SERVICE_ROLE_KEY` 暴露給前端
- **不要** 將環境變數提交到 Git
- 使用 `.gitignore` 忽略 `.env` 文件

---

## 🗄️ Supabase 設定

### Edge Functions 部署

本應用使用 Supabase Edge Functions 作為後端 API。

#### 1. 安裝 Supabase CLI

```bash
# macOS/Linux
brew install supabase/tap/supabase

# Windows
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase
```

#### 2. 登入 Supabase

```bash
supabase login
```

#### 3. 關聯項目

```bash
supabase link --project-ref 你的項目ID
```

#### 4. 部署 Edge Functions

```bash
# 部署所有函數
supabase functions deploy

# 或者單獨部署
supabase functions deploy make-server-4ead94cd
```

#### 5. 設定 Secrets

```bash
supabase secrets set SUPABASE_URL=你的URL
supabase secrets set SUPABASE_ANON_KEY=你的密鑰
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=你的服務角色密鑰
supabase secrets set SUPABASE_DB_URL=你的數據庫URL
```

---

## 📱 測試部署

部署完成後，測試以下功能：

### ✅ 前端功能
- [ ] 頁面正常加載
- [ ] 登入功能
- [ ] 設備卡片顯示
- [ ] 即時數據更新

### ✅ 後端功能
- [ ] API 端點響應
- [ ] MQTT 數據接收
- [ ] 數據庫讀寫
- [ ] 歷史數據查詢

### 測試方法

```bash
# 測試 API 端點
curl https://你的項目.supabase.co/functions/v1/make-server-4ead94cd/health

# 測試 MQTT 接收（使用內建測試工具）
1. 打開應用
2. 點擊 "MQTT 測試工具"
3. 發送測試數據
4. 檢查是否保存成功
```

---

## 🔧 故障排除

### 常見問題

#### 1. 環境變數未生效
**解決方案：**
- 重新部署應用
- 確認變數名稱正確
- 檢查是否有前綴要求（如 `VITE_`）

#### 2. API 請求失敗（CORS 錯誤）
**解決方案：**
- 檢查 Supabase Edge Function CORS 設定
- 確認前端請求 URL 正確
- 查看瀏覽器控制台錯誤信息

#### 3. 數據庫連接失敗
**解決方案：**
- 驗證數據庫 URL 格式
- 確認密碼正確（特殊字符需編碼）
- 檢查 Supabase 項目狀態

#### 4. Edge Function 超時
**解決方案：**
- Supabase Edge Functions 有 2 分鐘超時限制
- 優化長時間運行的操作
- 考慮使用異步處理

---

## 📊 性能優化建議

### 1. 啟用緩存
```javascript
// 在 API 響應中添加緩存頭
headers: {
  'Cache-Control': 'public, max-age=3600'
}
```

### 2. 圖片優化
- 使用 WebP 格式
- 壓縮圖片
- 使用 CDN

### 3. 代碼分割
- 已使用 React lazy loading
- 確保異步組件正常工作

### 4. 數據庫索引
```sql
-- 為常用查詢添加索引
CREATE INDEX idx_devices_name ON kv_store_4ead94cd(key) WHERE key LIKE 'device:%';
```

---

## 🎯 自定義域名

### Vercel

1. 進入 Project Settings → Domains
2. 輸入您的域名
3. 按照說明配置 DNS 記錄
4. 等待驗證完成

### Netlify

1. 進入 Site Settings → Domain Management
2. 點擊「Add custom domain」
3. 輸入域名並驗證所有權
4. 配置 DNS 記錄

---

## 📞 需要幫助？

- **Vercel 文檔**: https://vercel.com/docs
- **Netlify 文檔**: https://docs.netlify.com
- **Supabase 文檔**: https://supabase.com/docs

---

## 🎉 快速開始檢查清單

- [ ] 選擇部署平台（Vercel/Netlify）
- [ ] 準備 Supabase 憑證
- [ ] 設定環境變數
- [ ] 部署 Edge Functions
- [ ] 推送代碼到 Git
- [ ] 連接倉庫到部署平台
- [ ] 配置環境變數
- [ ] 觸發部署
- [ ] 測試所有功能
- [ ] （可選）設定自定義域名

---

祝您部署順利！🚀
