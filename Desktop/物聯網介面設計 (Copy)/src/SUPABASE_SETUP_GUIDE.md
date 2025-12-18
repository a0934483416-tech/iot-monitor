# 🗄️ Supabase 完整設定指南

> 本指南將幫助您完成 Supabase 後端的完整配置

---

## 📋 目錄

1. [創建 Supabase 項目](#1-創建-supabase-項目)
2. [獲取 API 憑證](#2-獲取-api-憑證)
3. [設定數據庫](#3-設定數據庫)
4. [部署 Edge Functions](#4-部署-edge-functions)
5. [配置 Storage](#5-配置-storage)
6. [安全性設定](#6-安全性設定)

---

## 1. 創建 Supabase 項目

### 步驟 1：註冊帳號

```
1. 訪問 https://supabase.com
2. 點擊「Start your project」
3. 使用 GitHub 帳號登入（推薦）或註冊新帳號
```

### 步驟 2：創建新項目

```
1. 點擊「New project」
2. 填寫項目資訊：
   - Organization: 選擇或創建組織
   - Name: iot-monitor（或您喜歡的名稱）
   - Database Password: 設定強密碼（請記住！）
   - Region: 選擇離您最近的區域
     - 台灣/香港 → Southeast Asia (Singapore)
     - 中國 → Southeast Asia (Singapore) 或 Northeast Asia (Tokyo)
     - 美國 → West US (North California)
   - Pricing Plan: Free（免費版已足夠）
3. 點擊「Create new project」
4. 等待 1-2 分鐘，項目初始化完成
```

---

## 2. 獲取 API 憑證

### 📍 位置：Settings → API

```
1. 左側選單點擊「Settings」（齒輪圖標）
2. 選擇「API」
```

### 🔑 需要複製的值

#### ① Project URL
```
位置：Configuration → Project URL
範例：https://abcdefghijklmn.supabase.co
用途：SUPABASE_URL
```

#### ② API Keys

##### anon public（公開金鑰）
```
位置：Project API keys → anon public
範例：eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6...
用途：SUPABASE_ANON_KEY
說明：可以安全地暴露在前端
```

##### service_role（服務角色金鑰）
```
位置：Project API keys → service_role
範例：eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6...
用途：SUPABASE_SERVICE_ROLE_KEY
⚠️  警告：絕不可暴露在前端！僅用於後端
```

### 🔌 獲取數據庫 URL

```
1. Settings → Database
2. 找到「Connection string」區域
3. 選擇「URI」標籤
4. 複製連接字串，例如：
   postgresql://postgres:[YOUR-PASSWORD]@db.abcdefghijklmn.supabase.co:5432/postgres
5. 將 [YOUR-PASSWORD] 替換成您設定的數據庫密碼
6. 用途：SUPABASE_DB_URL
```

### 💾 保存憑證

創建一個本地文件保存（不要提交到 Git！）：

```bash
# 創建 .env.local
cat > .env.local << EOF
SUPABASE_URL=https://您的項目.supabase.co
SUPABASE_ANON_KEY=您的anon密鑰
SUPABASE_SERVICE_ROLE_KEY=您的service_role密鑰
SUPABASE_DB_URL=postgresql://postgres:您的密碼@db.您的項目.supabase.co:5432/postgres
EOF

# 確保 .gitignore 包含：
echo ".env.local" >> .gitignore
```

---

## 3. 設定數據庫

### 選項 A：自動初始化（推薦）

應用會在首次運行時自動創建所需的表格。只需：

```
1. 確保環境變數正確設定
2. 部署並運行應用
3. 嘗試登入或添加設備
4. 表格會自動創建
```

### 選項 B：手動創建表格

如果需要手動創建，在 Supabase SQL Editor 執行：

```sql
-- 創建 Key-Value 存儲表
CREATE TABLE IF NOT EXISTS kv_store_4ead94cd (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- 創建索引以提升查詢性能
CREATE INDEX IF NOT EXISTS idx_kv_created_at 
ON kv_store_4ead94cd(created_at);

CREATE INDEX IF NOT EXISTS idx_kv_updated_at 
ON kv_store_4ead94cd(updated_at);

-- 設備數據索引
CREATE INDEX IF NOT EXISTS idx_devices 
ON kv_store_4ead94cd(key) 
WHERE key LIKE 'device:%';

-- 歷史數據索引
CREATE INDEX IF NOT EXISTS idx_history 
ON kv_store_4ead94cd(key) 
WHERE key LIKE 'history:%';

-- 用戶數據索引
CREATE INDEX IF NOT EXISTS idx_users 
ON kv_store_4ead94cd(key) 
WHERE key LIKE 'user:%';
```

### 驗證表格創建

```sql
-- 檢查表格是否存在
SELECT tablename 
FROM pg_tables 
WHERE schemaname = 'public' 
AND tablename = 'kv_store_4ead94cd';

-- 應該返回：
-- kv_store_4ead94cd
```

---

## 4. 部署 Edge Functions

### 安裝 Supabase CLI

#### macOS
```bash
brew install supabase/tap/supabase
```

#### Windows（使用 Scoop）
```bash
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase
```

#### 任何系統（使用 npm）
```bash
npm install -g supabase
```

### 登入 Supabase

```bash
supabase login
```

瀏覽器會打開登入頁面，登入後返回終端機。

### 獲取項目 Reference ID

```
1. Supabase Dashboard
2. Settings → General
3. 複製「Reference ID」
   範例：abcdefghijklmn
```

### 關聯項目

```bash
supabase link --project-ref 您的項目ID

# 例如：
# supabase link --project-ref abcdefghijklmn
```

### 部署 Edge Functions

```bash
# 檢查 functions 目錄
ls supabase/functions/

# 應該看到：
# server/

# 部署所有函數
supabase functions deploy

# 或單獨部署
supabase functions deploy server

# 部署成功會看到：
# ✅ Deployed Function server
# URL: https://您的項目.supabase.co/functions/v1/server
```

### 設定 Secrets（環境變數）

```bash
# 設定後端 API 需要的環境變數
supabase secrets set SUPABASE_URL="https://您的項目.supabase.co"
supabase secrets set SUPABASE_ANON_KEY="您的anon密鑰"
supabase secrets set SUPABASE_SERVICE_ROLE_KEY="您的service_role密鑰"
supabase secrets set SUPABASE_DB_URL="postgresql://postgres:密碼@db.您的項目.supabase.co:5432/postgres"

# 驗證 secrets
supabase secrets list

# 應該看到 4 個 secrets：
# SUPABASE_URL
# SUPABASE_ANON_KEY
# SUPABASE_SERVICE_ROLE_KEY
# SUPABASE_DB_URL
```

### 測試 Edge Function

```bash
# 測試健康檢查端點
curl https://您的項目.supabase.co/functions/v1/server/health

# 應該返回：
# {"status":"ok","message":"Server is running"}

# 如果返回錯誤，檢查：
# 1. Edge Function 是否部署成功
# 2. Secrets 是否正確設定
# 3. 查看日誌：Supabase Dashboard → Logs → Edge Functions
```

---

## 5. 配置 Storage

### 創建 Storage Bucket

```
1. Supabase Dashboard
2. 左側選單點擊「Storage」
3. 點擊「Create a new bucket」
4. 填寫：
   - Name: images
   - Public bucket: ✅ 勾選（允許公開訪問）
5. 點擊「Create bucket」
```

### 設定存取政策

#### 允許公開上傳

```sql
-- 在 SQL Editor 執行：
CREATE POLICY "Allow public uploads"
ON storage.objects FOR INSERT
TO public
WITH CHECK (bucket_id = 'images');
```

#### 允許公開讀取

```sql
CREATE POLICY "Allow public downloads"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'images');
```

#### 允許公開刪除

```sql
CREATE POLICY "Allow public deletes"
ON storage.objects FOR DELETE
TO public
USING (bucket_id = 'images');
```

### 驗證 Storage 設定

```
1. Storage → images
2. 嘗試上傳一張測試圖片
3. 上傳成功後，複製 Public URL
4. 在瀏覽器打開該 URL
5. 如果能看到圖片，代表設定成功 ✅
```

---

## 6. 安全性設定

### Row Level Security (RLS)

預設情況下，我們的應用使用 `service_role` 密鑰，可繞過 RLS。

如果需要啟用 RLS（進階用戶）：

```sql
-- 啟用 RLS
ALTER TABLE kv_store_4ead94cd ENABLE ROW LEVEL SECURITY;

-- 創建政策：允許所有操作（適合內部系統）
CREATE POLICY "Allow all operations"
ON kv_store_4ead94cd
FOR ALL
USING (true)
WITH CHECK (true);

-- 或創建更嚴格的政策：
-- 只允許已認證用戶
CREATE POLICY "Allow authenticated users"
ON kv_store_4ead94cd
FOR ALL
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');
```

### API 限流

Supabase 免費版限制：

```
- API 請求：無限制（但有速率限制）
- 數據庫連接：最多 60 個同時連接
- Storage：1 GB
- Edge Functions：500,000 次調用/月
```

如果超過限制，考慮升級到 Pro 版（$25/月）。

### 備份建議

```
1. Supabase 每天自動備份（保留 7 天）
2. 如需手動備份：
   Database → Backups → Create backup
3. 下載備份：
   Database → Backups → Download
```

---

## 🧪 完整測試流程

### 1. 測試數據庫連接

```bash
# 使用 psql 連接
psql "postgresql://postgres:密碼@db.您的項目.supabase.co:5432/postgres"

# 測試查詢
SELECT version();
```

### 2. 測試 Edge Function

```bash
# 健康檢查
curl https://您的項目.supabase.co/functions/v1/server/health

# 創建設備測試
curl -X POST https://您的項目.supabase.co/functions/v1/server/api/devices \
  -H "Content-Type: application/json" \
  -d '{"id":"test1","title":"測試設備","value":"25","unit":"°C"}'
```

### 3. 測試 Storage

```bash
# 上傳圖片
curl -X POST https://您的項目.supabase.co/storage/v1/object/images/test.jpg \
  -H "Authorization: Bearer 您的anon密鑰" \
  -F "file=@/path/to/image.jpg"
```

---

## 🆘 常見問題

### Q: 忘記數據庫密碼怎麼辦？

A: 重置密碼：
```
1. Settings → Database
2. Database Password → Reset database password
3. 輸入新密碼
4. 更新所有使用該密碼的地方（環境變數、連接字串等）
```

### Q: Edge Function 部署失敗

A: 檢查清單：
```
✅ Supabase CLI 已登入（supabase login）
✅ 項目已關聯（supabase link）
✅ 代碼無語法錯誤
✅ 查看詳細錯誤：supabase functions deploy server --debug
```

### Q: API 請求返回 401 Unauthorized

A: 可能原因：
```
1. API 金鑰錯誤 → 重新複製正確的金鑰
2. 金鑰未設定在環境變數 → 檢查 Settings → Environment Variables
3. RLS 阻擋 → 檢查 Table Editor → Policies
```

### Q: Storage 上傳失敗

A: 檢查：
```
1. Bucket 是否存在
2. 是否設定為 Public
3. 是否有正確的 Storage Policies
4. 檔案大小是否超過限制（免費版 50MB/檔）
```

---

## 📊 監控與日誌

### 查看 Edge Function 日誌

```
1. Supabase Dashboard
2. Logs → Edge Functions
3. 選擇函數：server
4. 查看請求、錯誤、執行時間
```

### 查看數據庫活動

```
1. Supabase Dashboard
2. Logs → Postgres Logs
3. 查看查詢、錯誤
```

### 設定告警（Pro 版）

```
1. Settings → Alerts
2. 設定告警條件：
   - 數據庫連接數過高
   - API 錯誤率過高
   - Storage 使用率
```

---

## ✅ 設定完成檢查清單

- [ ] Supabase 項目已創建
- [ ] 獲取並保存所有 API 憑證（4 個）
- [ ] 數據庫表格已創建
- [ ] Edge Functions 已部署
- [ ] Secrets 已設定
- [ ] Storage Bucket 已創建
- [ ] Storage Policies 已設定
- [ ] 測試 Edge Function 正常
- [ ] 測試 Storage 上傳正常
- [ ] 環境變數已設定到部署平台

---

## 🎉 完成！

您的 Supabase 後端已完全設定好！

**接下來：**
1. 返回部署指南繼續前端部署
2. 或直接測試應用

**有用的連結：**
- Supabase Dashboard: https://app.supabase.com
- 官方文檔: https://supabase.com/docs
- Discord 社群: https://discord.supabase.com

---

祝您使用愉快！🚀
