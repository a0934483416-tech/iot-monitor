# 🎉 權限架構升級 - 從角色匹配到直接存儲

## 📊 架構對比

### ❌ 舊架構（已棄用）
```
創建用戶 → 設置角色名稱 → 保存到 user_metadata.role
登入 → 讀取角色名稱 → 調用 /roles API → 查找匹配的角色 → 獲取權限 → 過濾菜單
```

**問題：**
- 需要額外的 API 請求
- 角色名稱必須完全匹配
- 如果角色被刪除，用戶權限會失效
- 複雜且容易出錯

---

### ✅ 新架構（已實現）
```
創建用戶 → 選擇角色 → 自動獲取該角色的權限數組 → 保存到 user_metadata.permissions
登入 → 直接讀取 user_metadata.permissions → 過濾菜單
```

**優點：**
- ✅ 更直接：權限直接存在用戶數據中
- ✅ 更快速：不需要額外的 API 請求
- ✅ 更穩定：即使角色被刪除，用戶權限依然有效
- ✅ 更靈活：未來可以為每個用戶自定義權限
- ✅ 更清晰：一眼就能看到用戶有哪些權限

---

## 🔄 數據流程

### 1️⃣ 創建用戶流程

```
管理員 → 用戶管理 → 新增使用者
  ↓
選擇角色（例如：監控員）
  ↓
前端自動從角色 API 獲取該角色的權限數組
例如：["項目監控", "歷史查詢"]
  ↓
顯示權限預覽（讓管理員知道選了什麼）
  ↓
提交時將權限數組一起發送
  ↓
後端保存到 user_metadata.permissions
```

### 2️⃣ 登入後權限檢查流程

```
用戶登入
  ↓
Sidebar 組件載入
  ↓
從 user.user_metadata.permissions 讀取權限數組
  ↓
檢查是否有權限設定：
  
  ✅ 有權限數組且長度 > 0
     → setShouldFilterMenus(true)
     → setAllowedMenus(permissions)
     → 只顯示允許的菜單項目
  
  ❌ 沒有權限數組或長度為 0
     → setShouldFilterMenus(false)
     → 顯示所有 12 個菜單項目（管理員或舊用戶）
```

---

## 🛠️ 已修改的文件

### 後端 (`/supabase/functions/server/index.tsx`)

**POST /users** - 創建用戶
```typescript
const { email, password, role, note, username, permissions } = await c.req.json();

const userMetadata = { role, note, username };

if (permissions && Array.isArray(permissions)) {
  userMetadata.permissions = permissions;
  console.log(`[Users API] Creating user with permissions:`, permissions);
}

await supabaseAdmin.auth.admin.createUser({
  email,
  password,
  user_metadata: userMetadata,
  email_confirm: true
});
```

**PUT /users/:id** - 更新用戶
```typescript
const { email, password, role, note, username, permissions } = await c.req.json();

const userMetadata = { role, note, username };

if (permissions && Array.isArray(permissions)) {
  userMetadata.permissions = permissions;
  console.log(`[Users API] Updating user with permissions:`, permissions);
}
```

### 前端組件

**`/src/app/components/AddUserModal.tsx`**

1. 添加狀態追蹤選中角色的權限：
```typescript
const [selectedRolePermissions, setSelectedRolePermissions] = useState<string[]>([])
```

2. 監聽角色選擇變化：
```typescript
useEffect(() => {
  const selectedRole = watch('role')
  const role = roles.find(r => r.name === selectedRole)
  if (role) {
    setSelectedRolePermissions(role.permissions)
  } else {
    setSelectedRolePermissions([])
  }
}, [watch, roles])
```

3. 顯示權限預覽：
```tsx
{selectedRolePermissions.length > 0 && (
  <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
    <p className="text-xs font-semibold text-blue-900 mb-1.5">
      📋 此角色擁有的權限 ({selectedRolePermissions.length} 個)：
    </p>
    <div className="flex flex-wrap gap-1">
      {selectedRolePermissions.map((permission) => (
        <span key={permission} className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded">
          {permission}
        </span>
      ))}
    </div>
  </div>
)}
```

4. 提交時附加權限：
```typescript
const onSubmit = (data: any) => {
  const submitData = {
    ...data,
    permissions: selectedRolePermissions
  }
  onConfirm(submitData)
}
```

**`/src/app/components/Sidebar.tsx`**

簡化權限檢查邏輯：
```typescript
useEffect(() => {
  const fetchUserProfileAndPermissions = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const permissions = user.user_metadata?.permissions || []
      
      if (permissions && Array.isArray(permissions) && permissions.length > 0) {
        // 有明確權限 - 過濾菜單
        setShouldFilterMenus(true)
        setAllowedMenus(permissions)
      } else if (user.user_metadata?.isSubAccount) {
        // Legacy 子帳號
        setShouldFilterMenus(true)
        setAllowedMenus(user.user_metadata?.allowedMenus || [])
      } else {
        // 無權限限制 - 顯示所有菜單
        setShouldFilterMenus(false)
        setAllowedMenus([])
      }
    }
  }
  fetchUserProfileAndPermissions()
}, [])
```

**`/src/app/components/DiagnosticPanel.tsx`**

新增診斷面板，可視化顯示：
- 用戶的完整 metadata
- 用戶的權限數組
- 系統中的所有角色（供參考）
- 診斷建議

---

## 🧪 測試步驟

### 步驟 1：創建角色
1. 使用管理員帳號登入
2. 前往「角色管理」
3. 點擊「新增角色」
4. 輸入：
   - 名稱：`監控員`
   - 描述：`只能查看監控數據`
   - 勾選權限：`項目監控`、`歷史查詢`
5. 儲存

### 步驟 2：創建測試用戶
1. 前往「用戶管理」
2. 點擊「新增使用者」
3. 輸入：
   - 帳號：`testuser`
   - 密碼：`test123`
   - 角色：選擇「監控員」
4. **觀察：** 會顯示藍色方框，列出「項目監控」和「歷史查詢」兩個權限
5. 儲存

### 步驟 3：測試權限過濾
1. 登出管理員帳號
2. 使用 `testuser` / `test123` 登入
3. **預期結果：** 側邊欄只顯示 2 個菜單項目：
   - 項目監控
   - 歷史查詢

### 步驟 4：使用診斷工具
1. 點擊左下角用戶頭像（會看到橙色 🐛 圖標）
2. 打開診斷面板
3. **檢查項目：**
   - ✅ 當前使用者資訊中有 `permissions: ["項目監控", "歷史查詢"]`
   - ✅ 權限狀態顯示「用戶有明確的權限設定」
   - ✅ 顯示「側邊欄應該只顯示這 2 個菜單項目」

### 步驟 5：查看控制台日誌
1. 按 F12 打開開發者工具
2. 切換到 Console 標籤
3. 在過濾框輸入：`Sidebar`
4. **預期日誌：**
```
[Sidebar] User logged in: { username: "testuser", role: "監控員", permissions: ["項目監控", "歷史查詢"], isSubAccount: undefined }
[Sidebar] User has explicit permissions: ["項目監控", "歷史查詢"]
[Sidebar] Filter state: { shouldFilterMenus: true, allowedMenus: ["項目監控", "歷史查詢"], filteredCount: 2, totalCount: 12 }
```

---

## 🔍 診斷工具使用

### 如何打開診斷面板
1. 登入任何帳號
2. 將鼠標懸停在左下角用戶頭像上
3. 會看到橙色 🐛 圖標出現
4. 點擊頭像打開診斷面板

### 診斷面板顯示內容
1. **當前使用者資訊** - 完整的 user metadata JSON
2. **權限狀態** - 是否有權限設定、有哪些權限
3. **系統中所有角色** - 供參考和對比
4. **診斷建議** - 根據當前狀態提供操作建議

---

## ⚡ 關鍵改進

### 效能提升
- **舊架構：** 每次載入 Sidebar 需要 2 次請求
  1. `getUser()` - 獲取用戶信息
  2. `GET /roles` - 獲取所有角色並匹配
  
- **新架構：** 只需 1 次請求
  1. `getUser()` - 獲取用戶信息（包含權限）

### 可靠性提升
- **舊架構：** 如果角色被刪除或重命名，用戶權限失效
- **新架構：** 權限已保存在用戶數據中，不受角色變更影響

### 可維護性提升
- **舊架構：** 需要維護角色名稱的一致性，容易因為拼寫錯誤導致問題
- **新架構：** 權限在創建時就已確定，不需要維護引用關係

---

## 🎯 下一步建議

### 1. 編輯用戶功能增強
當前編輯用戶時，需要重新實現權限顯示和更新邏輯。建議：
- 在編輯模態框中顯示當前用戶的權限
- 允許管理員重新選擇角色以更新權限
- 或提供自定義權限的選項

### 2. 批量更新舊用戶
如果系統中有舊用戶（只有 role 沒有 permissions），建議：
- 創建遷移腳本
- 或在編輯時自動補充權限數組

### 3. 權限審計日誌
未來可以添加：
- 記錄權限變更歷史
- 誰在何時修改了哪個用戶的權限

---

## 📝 總結

這次架構升級實現了：

✅ **更簡單的數據流** - 從「用戶 → 角色名稱 → 查詢角色 → 獲取權限」簡化為「用戶 → 權限」  
✅ **更好的性能** - 減少了 API 請求  
✅ **更高的可靠性** - 權限不再依賴外部角色數據  
✅ **更清晰的邏輯** - 權限直接存儲，一目了然  
✅ **完整的診斷工具** - 方便排查權限問題  

您提出的建議非常好！新架構確實比舊架構更清晰、更直接。🎉
