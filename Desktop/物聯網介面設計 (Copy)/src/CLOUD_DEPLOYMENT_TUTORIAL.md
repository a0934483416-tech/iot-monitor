# ☁️ 雲端部署完整教學 - 物聯網監控系統

> 這是一份零基礎也能看懂的部署教學，讓您的物聯網監控系統快速上線！

---

## 📋 目錄

1. [部署前準備](#1-部署前準備)
2. [選擇部署方案](#2-選擇部署方案)
3. [Vercel 部署（推薦 ⭐）](#3-vercel-部署推薦-)
4. [Netlify 部署](#4-netlify-部署)
5. [Supabase 後端設定](#5-supabase-後端設定)
6. [測試與驗證](#6-測試與驗證)
7. [常見問題排除](#7-常見問題排除)

---

## 1. 部署前準備

### ✅ 必備條件

```
☑️ 已安裝 Node.js（v16 或更高版本）
☑️ 已安裝 Git
☑️ 有 GitHub、GitLab 或 Bitbucket 帳號
☑️ 有 Supabase 帳號並創建好項目
☑️ 準備好 Supabase 憑證
```

### 📦 檢查項目完整性

在項目根目錄執行：

```bash
# 安裝依賴
npm install

# 本地測試
npm run dev

# 構建測試（確保能成功構建）
npm run build
```

如果以上步驟都成功，您就可以開始部署了！✅

---

## 2. 選擇部署方案

### 🎯 推薦方案對比

| 平台 | 優點 | 缺點 | 適合對象 |
|------|------|------|----------|
| **Vercel** ⭐ | 速度快、零配置、自動部署 | 需要綁定 Git | 推薦所有用戶 |
| **Netlify** | 免費、拖放部署、簡單 | 配置稍複雜 | 初學者友好 |
| **自架伺服器** | 完全控制、無限制 | 需要維護、成本高 | 進階用戶 |

### 💡 我的建議

```
新手 → 使用 Vercel（最簡單）
有 Git 倉庫 → 使用 Vercel（自動部署）
需要拖放部署 → 使用 Netlify
需要完全控制 → 自架伺服器（Docker）
```

---

## 3. Vercel 部署（推薦 ⭐）

### 📝 步驟 1：準備 Git 倉庫

#### 選項 A：已有 Git 倉庫
```bash
# 直接推送到 GitHub
git add .
git commit -m "準備部署到 Vercel"
git push origin main
```

#### 選項 B：還沒有 Git 倉庫

```bash
# 1. 初始化 Git
git init

# 2. 添加所有文件
git add .

# 3. 提交
git commit -m "Initial commit"

# 4. 在 GitHub 創建新倉庫
# 訪問：https://github.com/new
# 創建後會看到類似以下指令：

# 5. 連接到 GitHub 倉庫
git remote add origin https://github.com/您的用戶名/您的倉庫名.git

# 6. 推送到 GitHub
git branch -M main
git push -u origin main
```

### 📝 步驟 2：部署到 Vercel

#### 🌐 通過網頁部署（最簡單）

```
1. 訪問 https://vercel.com
2. 點擊「Sign Up」註冊（可用 GitHub 快速登入）
3. 登入後點擊「Add New...」→「Project」
4. 選擇「Import Git Repository」
5. 授權 Vercel 訪問您的 GitHub
6. 選擇剛才推送的倉庫
7. 點擊「Import」
```

**Vercel 會自動偵測：**
```
✅ Framework: Vite
✅ Build Command: npm run build
✅ Output Directory: dist
✅ Install Command: npm install
```

**直接點擊「Deploy」即可！** 🚀

### 📝 步驟 3：配置環境變數

部署開始後，需要設定 Supabase 憑證：

```
1. 在 Vercel 項目頁面，點擊「Settings」
2. 左側選單選擇「Environment Variables」
3. 添加以下變數：
```

#### 🔑 必需的環境變數

| 變數名稱 | 說明 | 在哪裡找到 |
|----------|------|------------|
| `SUPABASE_URL` | Supabase 項目 URL | Supabase → Settings → API → Project URL |
| `SUPABASE_ANON_KEY` | 匿名密鑰（公開用） | Supabase → Settings → API → anon public |
| `SUPABASE_SERVICE_ROLE_KEY` | 服務角色密鑰（後端用） | Supabase → Settings → API → service_role |
| `SUPABASE_DB_URL` | 數據庫連接字串 | Supabase → Settings → Database → Connection string (URI) |

#### 💡 詳細填寫示例

```env
# 範例值（請替換成您自己的）
SUPABASE_URL=https://abcdefghijklmn.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOi...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOi...
SUPABASE_DB_URL=postgresql://postgres:[密碼]@db.abcdefghijklmn.supabase.co:5432/postgres
```

### 📝 步驟 4：觸發重新部署

```
1. 配置完環境變數後
2. 回到「Deployments」頁面
3. 點擊最新的部署
4. 點擊右上角的「⋯」→「Redeploy」
5. 選擇「Redeploy」確認
```

### 🎉 完成！

部署完成後，Vercel 會提供一個網址：
```
https://your-project-name.vercel.app
```

點擊訪問，您的物聯網監控系統就上線了！✨

---

## 4. Netlify 部署

### 方式一：拖放部署（最快速）

#### 📝 步驟 1：構建項目

```bash
# 在項目根目錄執行
npm install
npm run build
```

構建完成後會生成 `dist` 文件夾。

#### 📝 步驟 2：拖放部署

```
1. 訪問 https://app.netlify.com
2. 註冊/登入帳號
3. 在首頁找到「Sites」頁籤
4. 將整個 dist 文件夾拖放到網頁上
   （會看到一個虛線框，顯示「Drop to upload」）
5. 上傳完成後，Netlify 會自動部署
6. 幾秒鐘後會得到一個網址，例如：
   https://random-name-123456.netlify.app
```

#### 📝 步驟 3：配置環境變數

```
1. 點擊您的網站
2. 進入「Site settings」
3. 左側選單選擇「Environment variables」
4. 點擊「Add a variable」
5. 添加 Supabase 憑證（同 Vercel 步驟 3）
6. 添加完後，點擊「Deploys」→「Trigger deploy」→「Deploy site」
```

### 方式二：通過 Git 自動部署

```
1. 訪問 https://app.netlify.com
2. 點擊「Add new site」→「Import an existing project」
3. 選擇「GitHub」（或 GitLab、Bitbucket）
4. 授權 Netlify 訪問您的倉庫
5. 選擇項目倉庫
6. 配置構建設定：
   - Build command: npm run build
   - Publish directory: dist
7. 點擊「Deploy site」
8. 配置環境變數（同上）
9. 重新部署
```

---

## 5. Supabase 後端設定

### 📝 步驟 1：安裝 Supabase CLI

#### macOS / Linux
```bash
brew install supabase/tap/supabase
```

#### Windows
```bash
# 使用 Scoop
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase
```

#### 或使用 npm（跨平台）
```bash
npm install -g supabase
```

### 📝 步驟 2：登入 Supabase

```bash
# 登入
supabase login

# 瀏覽器會打開登入頁面
# 登入後回到終端機
```

### 📝 步驟 3：關聯項目

```bash
# 關聯到您的 Supabase 項目
supabase link --project-ref 您的項目ID

# 項目ID 在哪裡找？
# Supabase Dashboard → Settings → General → Reference ID
```

### 📝 步驟 4：部署 Edge Functions

```bash
# 檢查 functions 目錄
ls supabase/functions/

# 部署所有函數
supabase functions deploy

# 或單獨部署
supabase functions deploy server
```

### 📝 步驟 5：設定 Secrets（環境變數）

```bash
# 設定後端 API 需要的環境變數
supabase secrets set SUPABASE_URL="https://您的項目.supabase.co"
supabase secrets set SUPABASE_ANON_KEY="您的匿名密鑰"
supabase secrets set SUPABASE_SERVICE_ROLE_KEY="您的服務角色密鑰"
supabase secrets set SUPABASE_DB_URL="postgresql://postgres:[密碼]@db.您的項目.supabase.co:5432/postgres"

# 驗證 secrets
supabase secrets list
```

### 📝 步驟 6：測試 Edge Function

```bash
# 測試 API 是否正常運行
curl https://您的項目.supabase.co/functions/v1/server/health

# 應該返回類似：
# {"status":"ok","message":"Server is running"}
```

---

## 6. 測試與驗證

### ✅ 前端測試清單

訪問您的部署網址，測試以下功能：

```
☑️ 頁面能正常打開
☑️ 登入功能正常
   - 用戶名：admin
   - 密碼：admin123
☑️ 能看到數據監控卡片
☑️ 能新增設備卡片
☑️ 能新增圖片卡片
☑️ Logo 設定功能正常
☑️ 卡片拖移功能正常
```

### ✅ 後端測試清單

```
☑️ MQTT 測試工具能發送數據
☑️ 數據能保存到 Supabase
☑️ 歷史數據能正常查詢
☑️ 圖表能正常顯示
☑️ PDF 匯出功能正常
☑️ AI 分析功能正常
```

### 🧪 完整測試流程

```
1. 登入系統
2. 點擊「新增卡片」，創建一個測試設備
3. 點擊「測試 MQTT」，發送測試數據
4. 檢查卡片是否更新數據
5. 點擊卡片，查看詳細資訊
6. 點擊「歷史數據」，查看圖表
7. 測試 PDF 匯出
8. 新增圖片卡片，上傳測試圖片
9. 測試 AI 圖像分析
10. 測試水質分析功能
```

如果以上都正常，恭喜您部署成功！🎉

---

## 7. 常見問題排除

### ❌ 問題 1：部署成功但頁面空白

**可能原因：**
- 環境變數未正確設定
- 路由配置問題

**解決方案：**
```bash
# 1. 檢查環境變數
# Vercel: Settings → Environment Variables
# Netlify: Site settings → Environment variables

# 2. 確認以下變數都已設定：
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
SUPABASE_DB_URL

# 3. 重新部署
# Vercel: Deployments → Redeploy
# Netlify: Deploys → Trigger deploy
```

### ❌ 問題 2：登入失敗

**可能原因：**
- 數據庫未初始化
- 用戶表不存在

**解決方案：**
```sql
-- 在 Supabase SQL Editor 執行：

-- 檢查是否有 kv_store 表
SELECT tablename FROM pg_tables WHERE schemaname = 'public';

-- 如果沒有，需要通過應用初始化
-- 或手動創建表（參考 utils/api.ts）
```

### ❌ 問題 3：MQTT 數據無法保存

**可能原因：**
- Edge Function 未部署
- Secrets 未設定

**解決方案：**
```bash
# 1. 檢查 Edge Function 狀態
supabase functions list

# 2. 重新部署
supabase functions deploy server

# 3. 檢查 secrets
supabase secrets list

# 4. 測試 API
curl https://您的項目.supabase.co/functions/v1/server/health
```

### ❌ 問題 4：圖片無法上傳

**可能原因：**
- 儲存空間未配置
- CORS 問題

**解決方案：**
```
1. 在 Supabase Dashboard：
2. Storage → Policies
3. 確保有允許上傳的政策：

CREATE POLICY "Allow public uploads"
ON storage.objects FOR INSERT
TO public
WITH CHECK (bucket_id = 'images');

4. 確保 bucket 存在：
Storage → Create bucket → Name: images
```

### ❌ 問題 5：CORS 錯誤

**錯誤訊息：**
```
Access to fetch at '...' from origin '...' has been blocked by CORS policy
```

**解決方案：**

檢查 `supabase/functions/server/index.tsx` 是否包含 CORS 頭：

```typescript
// 應該包含：
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// 在所有響應中使用：
return new Response(JSON.stringify(data), {
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
```

### ❌ 問題 6：構建失敗

**錯誤訊息：**
```
Error: Build failed
```

**解決方案：**
```bash
# 1. 本地測試構建
npm run build

# 2. 如果本地成功，檢查部署平台的 Node.js 版本
# Vercel: Settings → General → Node.js Version
# Netlify: netlify.toml 中設定

# 3. 清除緩存後重新部署
# Vercel: Deployments → ... → Redeploy (勾選 Clear cache)
# Netlify: Deploys → Options → Clear cache and deploy site
```

---

## 🎯 進階配置

### 自定義域名

#### Vercel
```
1. Settings → Domains
2. 輸入您的域名（例如：monitor.yourdomain.com）
3. 添加 DNS 記錄（在您的域名提供商）：
   - Type: CNAME
   - Name: monitor
   - Value: cname.vercel-dns.com
4. 等待驗證完成（通常幾分鐘）
```

#### Netlify
```
1. Site settings → Domain management
2. 點擊「Add custom domain」
3. 輸入域名
4. 添加 DNS 記錄：
   - Type: CNAME  
   - Name: monitor
   - Value: your-site.netlify.app
5. 等待 DNS 傳播
```

### 啟用 HTTPS（自動）

兩個平台都會自動啟用 Let's Encrypt SSL 憑證，無需手動配置！✅

---

## 📊 監控與分析

### Vercel Analytics

```
1. 在 Vercel 項目頁面
2. 點擊「Analytics」
3. 查看訪問量、性能等數據
```

### Supabase Logs

```
1. Supabase Dashboard
2. Logs → Edge Functions
3. 查看 API 請求日誌、錯誤信息
```

---

## 🚀 自動部署工作流

設定完成後，每次推送代碼都會自動部署：

```bash
# 修改代碼後
git add .
git commit -m "更新功能"
git push

# Vercel/Netlify 會自動：
# 1. 檢測到新提交
# 2. 拉取代碼
# 3. 執行構建
# 4. 部署到生產環境
# 5. 發送通知
```

---

## 📞 需要幫助？

### 官方文檔
- **Vercel**: https://vercel.com/docs
- **Netlify**: https://docs.netlify.com
- **Supabase**: https://supabase.com/docs

### 常見資源
- **Vercel 社群**: https://github.com/vercel/vercel/discussions
- **Netlify 論壇**: https://answers.netlify.com
- **Supabase Discord**: https://discord.supabase.com

---

## ✅ 快速部署檢查清單

打印這個清單，逐項完成：

### 準備階段
- [ ] 安裝 Node.js、Git
- [ ] 創建 Supabase 項目
- [ ] 獲取 Supabase 憑證
- [ ] 本地測試成功（`npm run dev`）
- [ ] 構建測試成功（`npm run build`）

### Git 準備
- [ ] 初始化 Git 倉庫
- [ ] 推送到 GitHub/GitLab

### Vercel 部署
- [ ] 註冊 Vercel 帳號
- [ ] 導入 Git 倉庫
- [ ] 配置環境變數（4 個）
- [ ] 首次部署成功
- [ ] 重新部署（使環境變數生效）

### Supabase 後端
- [ ] 安裝 Supabase CLI
- [ ] 登入 Supabase
- [ ] 關聯項目
- [ ] 部署 Edge Functions
- [ ] 設定 Secrets
- [ ] 測試 API 端點

### 測試驗證
- [ ] 前端頁面正常
- [ ] 登入功能正常
- [ ] 新增設備功能正常
- [ ] MQTT 測試工具正常
- [ ] 歷史數據正常
- [ ] 圖片上傳正常
- [ ] AI 分析正常

### 可選配置
- [ ] 設定自定義域名
- [ ] 啟用 Analytics
- [ ] 配置自動部署

---

## 🎉 恭喜完成部署！

您的物聯網監控系統已經成功部署到雲端！

**下一步建議：**
1. 分享部署網址給團隊成員
2. 設定自定義域名（更專業）
3. 配置監控和告警
4. 定期備份數據
5. 持續優化性能

**部署網址範例：**
```
Vercel: https://iot-monitor.vercel.app
Netlify: https://iot-monitor.netlify.app
自定義: https://monitor.yourdomain.com
```

祝您使用愉快！🚀✨
