# 🔐 子帳號用戶名重複檢查功能

## 功能說明

在創建子帳號時，系統現在會檢查用戶名是否與現有的主帳號或其他子帳號重複，防止用戶名衝突。

---

## ✅ 修復內容

### 問題
之前創建子帳號時，沒有檢查用戶名是否已經被使用，可能導致：
- 子帳號用戶名與主帳號相同
- 子帳號用戶名與其他子帳號相同
- 登入時產生混淆和權限問題

### 解決方案
在後端創建子帳號之前，添加兩層檢查：

#### 1. 檢查是否與主帳號重複
```typescript
// Check if username already exists in main accounts
const existingMainAccount = await kv.get(`user:${username}`);
if (existingMainAccount) {
  console.error(`[Sub Account] Username ${username} already exists as a main account`);
  return c.json({ error: '此用戶名已被主帳號使用，請選擇其他用戶名' }, 400);
}
```

#### 2. 檢查是否與其他子帳號重複
```typescript
// Check if username already exists in other sub accounts
const allSubAccounts = await kv.getByPrefix('subaccount:');
const duplicateSubAccount = allSubAccounts.find((account: any) => 
  account.username === username
);
if (duplicateSubAccount) {
  console.error(`[Sub Account] Username ${username} already exists as a sub account`);
  return c.json({ error: '此用戶名已被其他子帳號使用，請選擇其他用戶名' }, 400);
}
```

---

## 🎯 使用流程

### Before（❌ 修復前）
1. 管理員創建子帳號「test」
2. 系統允許創建，但發現主帳號已有「test」
3. 產生用戶名衝突
4. 登入時可能混淆身份

### After（✅ 修復後）
1. 管理員嘗試創建子帳號「test」
2. **系統檢查 KV 存儲**
   - 檢查 `user:test` (主帳號)
   - 檢查所有 `subaccount:*` (子帳號)
3. **發現重複**
   - 顯示錯誤訊息：「此用戶名已被主帳號使用，請選擇其他用戶名」
   - 或：「此用戶名已被其他子帳號使用，請選擇其他用戶名」
4. 管理員選擇其他用戶名重新創建

---

## 📊 測試場景

### 場景 1：與主帳號重複
```
主帳號: admin, user1, manager
嘗試創建子帳號: user1
結果: ❌ 錯誤 - "此用戶名已被主帳號使用，請選擇其他用戶名"
```

### 場景 2：與其他子帳號重複
```
現有子帳號: staff1, staff2, viewer1
嘗試創建子帳號: staff1
結果: ❌ 錯誤 - "此用戶名已被其他子帳號使用，請選擇其他用戶名"
```

### 場景 3：用戶名可用
```
主帳號: admin, user1
現有子帳號: staff1, staff2
嘗試創建子帳號: staff3
結果: ✅ 成功 - "子帳號已新增"
```

---

## 🔍 檢查範圍

### 主帳號檢查
- **數據源**: KV Store `user:${username}`
- **檢查對象**: 所有主帳號用戶
- **Key 格式**: `user:admin`, `user:manager` 等

### 子帳號檢查
- **數據源**: KV Store `subaccount:*`
- **檢查對象**: 所有現有子帳號
- **Key 格式**: `subaccount:parent_username:user_id`
- **檢查欄位**: `username` 欄位

---

## 🎨 前端顯示

創建子帳號時，如果用戶名重複：

```
🔴 錯誤提示
此用戶名已被主帳號使用，請選擇其他用戶名
```

或

```
🔴 錯誤提示
此用戶名已被其他子帳號使用，請選擇其他用戶名
```

前端已有錯誤處理機制：
```typescript
if (!response.ok) {
  const error = await response.json()
  throw new Error(error.error || 'Failed to save sub account')
}
// ...
} catch (error: any) {
  toast.error(error.message || '儲存失敗')
}
```

---

## 📝 代碼位置

### 後端檢查邏輯
- **文件**: `/supabase/functions/server/index.tsx`
- **路由**: `POST /make-server-58cb0914/subaccounts`
- **位置**: 第 4136-4152 行

### 前端錯誤處理
- **文件**: `/src/app/components/SubAccountManagement.tsx`
- **函數**: `handleSave`
- **位置**: 第 202-212 行

---

## ⚠️ 重要注意事項

### 1. 用戶名區分大小寫
當前檢查是**完全匹配**（區分大小寫）：
- `Admin` 和 `admin` 被視為不同用戶名
- 如需不區分大小寫，可以修改為 `username.toLowerCase()`

### 2. 檢查順序
系統按以下順序檢查：
1. ✅ 驗證必填欄位
2. ✅ 驗證密碼長度
3. ✅ 驗證權限菜單
4. ✅ **檢查主帳號重複** ← 新增
5. ✅ **檢查子帳號重複** ← 新增
6. ✅ 創建 Supabase Auth 用戶
7. ✅ 保存到 KV Store

### 3. 性能考慮
- 主帳號檢查：單次 KV `get` 操作，非常快速
- 子帳號檢查：使用 `getByPrefix` 獲取所有子帳號，然後在內存中過濾
- 如果子帳號數量很大（>1000），可以考慮優化為直接查詢

---

## 🚀 未來優化建議

### 1. 不區分大小寫檢查
```typescript
const usernameToCheck = username.toLowerCase();
const existingMainAccount = await kv.get(`user:${usernameToCheck}`);
```

### 2. 實時前端驗證
在前端輸入時檢查用戶名是否可用：
```typescript
const checkUsernameAvailable = async (username: string) => {
  const response = await fetch(`${API_URL}/check-username/${username}`);
  // 返回是否可用
}
```

### 3. 用戶名建議
當用戶名重複時，提供替代建議：
```
❌ "user1" 已被使用
💡 建議: user1_sub, user1_2, user1_staff
```

---

## ✅ 驗證清單

測試以下情況確保功能正常：

- [ ] ✅ 創建子帳號時，用戶名與主帳號相同 → 顯示錯誤訊息
- [ ] ✅ 創建子帳號時，用戶名與其他子帳號相同 → 顯示錯誤訊息  
- [ ] ✅ 創建子帳號時，用戶名唯一 → 成功創建
- [ ] ✅ 錯誤訊息正確顯示在前端 Toast
- [ ] ✅ Console 記錄詳細的重複檢查日誌
- [ ] ✅ 主帳號創建不受影響

---

## 📋 測試步驟

### 測試 1: 與主帳號重複
1. 登入主帳號（例如 `admin`）
2. 進入「子帳號管理」
3. 點擊「新增子帳號」
4. 輸入用戶名：`admin`（與當前主帳號相同）
5. 填寫其他必填欄位
6. 點擊「儲存」
7. **預期結果**: 顯示錯誤「此用戶名已被主帳號使用，請選擇其他用戶名」

### 測試 2: 與其他子帳號重複
1. 先創建一個子帳號 `staff1`
2. 嘗試再次創建子帳號 `staff1`
3. **預期結果**: 顯示錯誤「此用戶名已被其他子帳號使用，請選擇其他用戶名」

### 測試 3: 用戶名可用
1. 嘗試創建子帳號 `newuser123`（確保該用戶名未被使用）
2. **預期結果**: 成功創建，顯示「子帳號已新增」

---

## 🎉 總結

此修復確保了：
- ✅ **防止用戶名衝突** - 不會有重複的用戶名
- ✅ **清晰的錯誤提示** - 用戶知道為什麼創建失敗
- ✅ **數據完整性** - 保證每個用戶名唯一
- ✅ **更好的用戶體驗** - 在創建前就發現問題，而不是之後才出錯

系統現在更加健壯和用戶友好！🚀
