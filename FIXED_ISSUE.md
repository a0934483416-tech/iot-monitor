# 🐛 問題已修復：權限沒有保存

## 🔍 問題診斷

從您的截圖可以看到：
- 用戶名：123
- 角色：高產能生產者
- **⚠️ 權限過濾未啟用**
- 顯示菜單數量：12 / 12（應該是 3 / 12）
- 允許的菜單：無限制

**根本原因：** UserManagement 組件在提交用戶數據時，沒有將 `permissions` 字段包含在 API 請求中！

---

## ✅ 已修復的問題

### 修復 1：UserManagement.tsx
**文件：** `/src/app/components/UserManagement.tsx`

**Before (❌ 錯誤):**
```typescript
const body: any = {
  role: data.role,
  note: data.note,
  username: modalMode === 'create' ? data.username.trim() : editingUser?.user_metadata?.username
  // ❌ 缺少 permissions
}
```

**After (✅ 正確):**
```typescript
const body: any = {
  role: data.role,
  note: data.note,
  username: modalMode === 'create' ? data.username.trim() : editingUser?.user_metadata?.username,
  permissions: data.permissions || [] // ✅ 新增：包含權限數組
}

console.log('[UserManagement] Submitting to API with permissions:', body.permissions)
```

### 修復 2：AddUserModal.tsx
**文件：** `/src/app/components/AddUserModal.tsx`

**新增：** 詳細的提交日誌
```typescript
const onSubmit = (data: any) => {
  const submitData = {
    ...data,
    permissions: selectedRolePermissions
  }
  
  console.log('[AddUserModal] ========== 提交用戶 ==========')
  console.log('[AddUserModal] 表單數據:', data)
  console.log('[AddUserModal] 選中的角色:', data.role)
  console.log('[AddUserModal] 當前角色列表:', roles)
  console.log('[AddUserModal] 選中角色的權限:', selectedRolePermissions)
  console.log('[AddUserModal] 最終提交數據:', submitData)
  console.log('[AddUserModal] =====================================')
  
  onConfirm(submitData)
  if (mode === 'create') reset()
}
```

### 修復 3：Sidebar.tsx
**文件：** `/src/app/components/Sidebar.tsx`

**新增：** 將調試狀態暴露到全局
```typescript
useEffect(() => {
  console.log('[Sidebar] Filter state:', { 
    shouldFilterMenus, 
    allowedMenus, 
    filteredCount: filteredMenuItems.length,
    totalCount: menuItems.length 
  })
  
  // 在頁面上顯示調試信息（臨時）
  if (typeof window !== 'undefined') {
    (window as any).__DEBUG_SIDEBAR_STATE__ = {
      shouldFilterMenus,
      allowedMenus,
      filteredCount: filteredMenuItems.length,
      totalCount: menuItems.length,
      userProfile
    }
  }
}, [shouldFilterMenus, allowedMenus, filteredMenuItems.length])
```

---

## 🧪 測試步驟

### 步驟 1：強制刷新
**按 `Ctrl + Shift + R`** 清除瀏覽器緩存

### 步驟 2：刪除舊的測試用戶
1. 前往「用戶管理」
2. 刪除之前創建的測試用戶（例如 "123"）
3. 這是必要的，因為舊用戶沒有權限數據

### 步驟 3：重新創建測試用戶
1. 點擊「新增使用者」
2. 填寫信息：
   - 帳號：testuser2
   - 密碼：test123
   - 角色：選擇「高產能生產者」（或任何有限制權限的角色）
3. **查看 Console 日誌：**
   ```
   [AddUserModal] Role selected: 高產能生產者
   [AddUserModal] Found role with permissions: ["項目監控", "設備管理", "歷史查詢"]
   ```
4. **觀察藍色權限預覽框** - 應該顯示 3 個權限
5. 點擊「新增使用者」
6. **查看 Console 日誌：**
   ```
   [AddUserModal] ========== 提交用戶 ==========
   [AddUserModal] 選中角色的權限: ["項目監控", "設備管理", "歷史查詢"]
   [AddUserModal] 最終提交數據: { ..., permissions: [...] }
   [AddUserModal] =====================================
   
   [UserManagement] Submitting to API with permissions: ["項目監控", "設備管理", "歷史查詢"]
   ```

### 步驟 4：測試登入
1. **登出當前帳號**
2. 使用 testuser2 / test123 登入
3. **立即點擊右下角橙色蟲子按鈕** 🐛
4. **查看調試信息：**

**預期結果：**
```
當前用戶: testuser2 (高產能生產者)
✅ 權限過濾已啟用
顯示菜單數量: 3 / 12
允許的菜單: [項目監控] [設備管理] [歷史查詢]
```

5. **檢查側邊欄** - 應該只顯示 3 個菜單項目

### 步驟 5：查看 Console 日誌
在 Console 過濾框輸入：`Sidebar`

**預期日誌：**
```
[Sidebar] User logged in: {
  username: "testuser2",
  role: "高產能生產者",
  permissions: ["項目監控", "設備管理", "歷史查詢"],
  isSubAccount: undefined
}
[Sidebar] User has explicit permissions: ["項目監控", "設備管理", "歷史查詢"]
[Sidebar] Filter state: {
  shouldFilterMenus: true,
  allowedMenus: ["項目監控", "設備管理", "歷史查詢"],
  filteredCount: 3,
  totalCount: 12
}
```

---

## 🎯 檢查清單

請確認以下所有項目：

- [ ] **步驟 1：** 按 Ctrl + Shift + R 強制刷新頁面
- [ ] **步驟 2：** 刪除舊的測試用戶（123）
- [ ] **步驟 3：** 創建新用戶時，看到藍色權限預覽框
- [ ] **步驟 4：** Console 顯示 `[UserManagement] Submitting to API with permissions:`
- [ ] **步驟 5：** 使用新用戶登入
- [ ] **步驟 6：** 點擊橙色蟲子按鈕，顯示「✅ 權限過濾已啟用」
- [ ] **步驟 7：** 側邊欄只顯示 3 個菜單（不是 12 個）
- [ ] **步驟 8：** Console 顯示正確的 [Sidebar] 日誌

---

## 📊 完整數據流程（現在應該正常工作）

```
1. 前端：AddUserModal
   - 用戶選擇角色「高產能生產者」
   - 觸發 watch 監聽器
   - 從角色列表中找到該角色
   - setSelectedRolePermissions(["項目監控", "設備管理", "歷史查詢"])
   - 顯示藍色權限預覽框
   ✅ Console: [AddUserModal] Found role with permissions: [...]

2. 前端：提交表單
   - onSubmit 被調用
   - 創建 submitData = { ...data, permissions: selectedRolePermissions }
   ✅ Console: [AddUserModal] 最終提交數據: { ..., permissions: [...] }

3. 前端：UserManagement
   - handleAddUser 接收到 submitData
   - 創建 body = { ..., permissions: data.permissions || [] }
   ✅ Console: [UserManagement] Submitting to API with permissions: [...]
   - 發送 POST 請求到後端

4. 後端：/users API
   - 接收到 permissions 字段
   - 創建 userMetadata = { role, note, username, permissions }
   ✅ Console: [Users API] Creating user with permissions: [...]
   - 保存到 Supabase Auth user_metadata

5. 前端：登入後 Sidebar
   - 讀取 user.user_metadata.permissions
   - 檢查到有權限數組
   - setShouldFilterMenus(true)
   - setAllowedMenus(permissions)
   ✅ Console: [Sidebar] User has explicit permissions: [...]
   - 過濾菜單，只顯示允許的項目
```

---

## 🎉 預期結果

完成以上步驟後：

1. **橙色調試按鈕** 應顯示：
   - ✅ 權限過濾已啟用
   - 顯示菜單數量：3 / 12

2. **側邊欄** 應該只顯示 3 個菜單：
   - 項目監控
   - 設備管理
   - 歷史查詢

3. **其他 9 個菜單** 應該被隱藏（不顯示）

---

## 🚨 如果仍然有問題

請截圖以下內容：

1. **創建用戶時的 Console 完整日誌**（從打開對話框到提交成功）
2. **橙色調試按鈕的內容**
3. **側邊欄顯示的菜單列表**
4. **Console 中過濾 "Sidebar" 的日誌**

這樣我就能進一步診斷問題！
