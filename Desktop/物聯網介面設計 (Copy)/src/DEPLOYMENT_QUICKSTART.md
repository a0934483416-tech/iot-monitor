# ⚡ 5 分鐘快速部署指南

> 最快速的部署方式，適合急著上線的您！

---

## 🎯 方案選擇

```
想要最快部署？ → 選擇方案 A（Vercel + GitHub）
沒有 Git？     → 選擇方案 B（Netlify 拖放）
```

---

## 📦 方案 A：Vercel（推薦）

### 1️⃣ 推送到 GitHub（2 分鐘）

```bash
# 在項目根目錄執行
git init
git add .
git commit -m "部署到 Vercel"

# 在 GitHub 創建新倉庫，然後：
git remote add origin https://github.com/您的用戶名/iot-monitor.git
git push -u origin main
```

### 2️⃣ 部署到 Vercel（1 分鐘）

```
1. 訪問 vercel.com
2. 用 GitHub 帳號登入
3. 點擊「New Project」
4. 選擇剛才的倉庫
5. 點擊「Deploy」
```

### 3️⃣ 配置環境變數（2 分鐘）

在 Vercel 項目頁面：

```
Settings → Environment Variables → 添加 4 個變數：

SUPABASE_URL=https://您的項目.supabase.co
SUPABASE_ANON_KEY=eyJhbGci...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGci...
SUPABASE_DB_URL=postgresql://postgres:...
```

**在哪裡找到這些值？**
- 登入 supabase.com
- 選擇您的項目
- Settings → API（前 3 個）
- Settings → Database → Connection string（最後 1 個）

### 4️⃣ 重新部署（30 秒）

```
Deployments → 點擊最新部署 → ⋯ → Redeploy
```

### ✅ 完成！

訪問 `https://your-project.vercel.app`

---

## 📦 方案 B：Netlify（無需 Git）

### 1️⃣ 構建項目（1 分鐘）

```bash
npm install
npm run build
```

### 2️⃣ 拖放部署（1 分鐘）

```
1. 訪問 app.netlify.com
2. 註冊/登入
3. 將 dist 文件夾拖放到網頁上
```

### 3️⃣ 配置環境變數（2 分鐘）

```
Site settings → Environment variables → Add a variable
（添加同樣的 4 個變數）
```

### 4️⃣ 重新部署（30 秒）

```
Deploys → Trigger deploy → Deploy site
```

### ✅ 完成！

訪問 `https://random-name.netlify.app`

---

## 🔧 Supabase 後端部署

### 安裝 CLI

```bash
# Mac/Linux
brew install supabase/tap/supabase

# Windows
npm install -g supabase

# 或任何系統
npm install -g supabase
```

### 部署 Edge Functions

```bash
# 登入
supabase login

# 關聯項目（項目ID在 Supabase Settings → General）
supabase link --project-ref 您的項目ID

# 部署
supabase functions deploy

# 設定環境變數
supabase secrets set SUPABASE_URL="https://您的項目.supabase.co"
supabase secrets set SUPABASE_ANON_KEY="您的密鑰"
supabase secrets set SUPABASE_SERVICE_ROLE_KEY="您的服務密鑰"
supabase secrets set SUPABASE_DB_URL="您的數據庫URL"
```

---

## ✅ 測試檢查

訪問您的部署網址，確認：

```
✅ 頁面能打開
✅ 能登入（admin / admin123）
✅ 能新增卡片
✅ MQTT 測試工具能用
```

---

## 🆘 遇到問題？

### 頁面空白
```
→ 檢查環境變數是否都設定了
→ 重新部署
```

### 登入失敗
```
→ 確認 Supabase Edge Functions 已部署
→ 測試：curl https://您的項目.supabase.co/functions/v1/server/health
```

### MQTT 數據無法保存
```
→ 確認 Supabase Secrets 已設定
→ 執行：supabase secrets list
```

---

## 📞 需要詳細教學？

查看 **CLOUD_DEPLOYMENT_TUTORIAL.md** 獲取完整步驟說明！

---

## 🎉 快速參考

```
Vercel Dashboard:    https://vercel.com/dashboard
Netlify Dashboard:   https://app.netlify.com
Supabase Dashboard:  https://app.supabase.com
```

---

**祝您部署順利！** 🚀
