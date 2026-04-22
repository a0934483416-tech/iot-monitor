# 🔍 權限系統診斷步驟

## 當前問題
登入其他帳號後，側邊欄還是顯示所有菜單，權限過濾功能沒有正常運作。

---

## 📋 診斷檢查清單

### ✅ 步驟 1: 強制刷新頁面
**操作：** 按 `Ctrl + Shift + R` (Windows) 或 `Cmd + Shift + R` (Mac)

**目的：** 清除瀏覽器緩存，確保使用最新代碼

---

### ✅ 步驟 2: 打開瀏覽器 Console
**操作：** 按 `F12` 打開開發者工具 → 切換到 `Console` 標籤

**目的：** 查看日誌輸出

---

### ✅ 步驟 3: 清空 Console 日誌
**操作：** 點擊 Console 左上角的 🚫 圖標

**目的：** 清除舊日誌，方便查看新日誌

---

### ✅ 步驟 4: 在 Console 中執行診斷腳本

**請複製以下代碼，粘貼到 Console 中並按 Enter：**

```javascript
// 權限診斷腳本
(async function() {
  console.log('========== 🔍 權限診斷開始 ==========');
  
  try {
    // 檢查 Supabase 客戶端
    if (typeof supabase === 'undefined') {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      window.supabase = createClient(
        'YOUR_SUPABASE_URL',
        'YOUR_SUPABASE_ANON_KEY'
      );
    }
    
    // 獲取當前用戶
    const { data: { user }, error } = await window.supabase?.auth?.getUser();
    
    if (error || !user) {
      console.error('❌ 錯誤：未登入或無法獲取用戶信息', error);
      return;
    }
    
    console.log('✅ 步驟 1: 成功獲取用戶信息');
    console.log('用戶 ID:', user.id);
    console.log('用戶 Email:', user.email);
    console.log('用戶 Metadata:', user.user_metadata);
    
    // 檢查權限
    const permissions = user.user_metadata?.permissions;
    const role = user.user_metadata?.role;
    
    console.log('\n📋 步驟 2: 檢查權限配置');
    console.log('角色名稱:', role);
    console.log('權限數組:', permissions);
    console.log('權限類型:', typeof permissions);
    console.log('是否為數組:', Array.isArray(permissions));
    console.log('權限數量:', permissions?.length || 0);
    
    if (permissions && Array.isArray(permissions) && permissions.length > 0) {
      console.log('✅ 用戶有明確的權限設定');
      console.log('允許的菜單:', permissions);
      console.log('\n🎯 預期結果: 側邊欄應該只顯示', permissions.length, '個菜單');
      console.log('如果實際顯示了 12 個菜單，說明 Sidebar 組件沒有正確讀取權限');
    } else {
      console.log('⚠️ 用戶沒有權限設定');
      console.log('🎯 預期結果: 側邊欄會顯示所有 12 個菜單（這是正常的）');
    }
    
    // 檢查 Sidebar 狀態
    console.log('\n🔍 步驟 3: 檢查 Sidebar 狀態');
    console.log('請在側邊欄看到的菜單數量:', '_____ 個');
    
    console.log('\n========== ✅ 診斷完成 ==========');
    console.log('\n💡 下一步:');
    console.log('1. 如果「權限數組」有值但側邊欄顯示 12 個菜單 → Sidebar 組件有問題');
    console.log('2. 如果「權限數組」是 null/undefined → 用戶創建時沒有保存權限');
    console.log('3. 請截圖 Console 的完整輸出發給開發者');
    
  } catch (err) {
    console.error('❌ 診斷腳本執行錯誤:', err);
  }
})();
```

---

### ✅ 步驟 5: 檢查創建用戶時的日誌

**操作：** 
1. 前往「用戶管理」
2. 點擊「新增使用者」
3. 選擇一個角色
4. 觀察 Console 日誌

**預期日誌：**
```
[AddUserModal] Fetched global roles: [...]
[AddUserModal] Role selected: 監控員
[AddUserModal] Found role with permissions: ["項目監控", "歷史查詢"]
```

**如果沒有這些日誌：** 說明角色選擇監聽沒有工作

---

### ✅ 步驟 6: 檢查提交用戶時的日誌

**操作：** 填寫表單並點擊「新增使用者」

**預期日誌：**
```
[AddUserModal] Submitting with permissions: {
  username: "testuser",
  password: "test123",
  role: "監控員",
  note: "",
  permissions: ["項目監控", "歷史查詢"]
}
```

**如果沒有這個日誌：** 說明提交邏輯有問題

---

### ✅ 步驟 7: 檢查後端保存日誌

**操作：** 提交後查看 Console

**預期日誌：**
```
[Users API] Creating user with permissions: ["項目監控", "歷史查詢"]
```

**注意：** 這個日誌在後端，您看不到。但我們可以通過其他方式驗證。

---

### ✅ 步驟 8: 驗證用戶權限是否保存成功

**操作：** 創建用戶後，立即在 Console 執行以下代碼：

```javascript
// 驗證用戶權限
(async function() {
  const { data: { session } } = await window.supabase.auth.getSession();
  const response = await fetch(
    'https://YOUR_PROJECT_ID.supabase.co/functions/v1/make-server-58cb0914/users',
    {
      headers: {
        'Authorization': `Bearer ${session.access_token}`
      }
    }
  );
  const users = await response.json();
  const testUser = users.find(u => u.user_metadata.username === 'testuser');
  console.log('測試用戶的權限:', testUser?.user_metadata?.permissions);
})();
```

---

### ✅ 步驟 9: 使用診斷面板

**操作：**
1. 使用測試帳號登入
2. 點擊左下角用戶頭像（會看到橙色 🐛 圖標）
3. 打開診斷面板
4. 截圖整個診斷面板

---

### ✅ 步驟 10: 查看 Sidebar 日誌

**操作：**
1. 登入測試帳號後
2. 在 Console 過濾框輸入：`Sidebar`
3. 查看日誌輸出

**預期日誌：**
```
[Sidebar] User logged in: { 
  username: "testuser", 
  role: "監控員", 
  permissions: ["項目監控", "歷史查詢"], 
  isSubAccount: undefined 
}
[Sidebar] User has explicit permissions: ["項目監控", "歷史查詢"]
[Sidebar] Filter state: { 
  shouldFilterMenus: true, 
  allowedMenus: ["項目監控", "歷史查詢"], 
  filteredCount: 2, 
  totalCount: 12 
}
```

**如果日誌顯示：**
```
[Sidebar] User logged in: { 
  username: "testuser", 
  role: "監控員", 
  permissions: undefined,  // ❌ 問題在這裡
  isSubAccount: undefined 
}
```

說明用戶創建時權限沒有保存成功。

---

## 🎯 問題判斷流程圖

```
創建用戶時選擇角色
   ↓
Console 有 "Role selected" 日誌？
   ├─ 有 → 前端監聽正常
   └─ 沒有 → ❌ 前端監聽有問題
   
   ↓
Console 有 "Submitting with permissions" 日誌？
   ├─ 有 → 前端提交正常
   └─ 沒有 → ❌ 提交邏輯有問題
   
   ↓
使用測試帳號登入
   ↓
Console 有 "[Sidebar] User logged in" 且 permissions 有值？
   ├─ 有 → 用戶保存成功
   │   ↓
   │   側邊欄顯示幾個菜單？
   │   ├─ 2 個 → ✅ 完全正常！
   │   └─ 12 個 → ❌ Sidebar 過濾邏輯有問題
   │
   └─ permissions 是 undefined
       ↓
       ❌ 後端沒有保存權限或前端沒有發送
```

---

## 📸 請截圖以下內容

1. **創建用戶時的 Console 日誌**（從打開新增用戶對話框到提交成功）
2. **選擇角色後的藍色權限預覽框**（如果有顯示）
3. **測試帳號登入後的 Sidebar 日誌**（過濾 "Sidebar"）
4. **診斷面板的完整內容**（點擊頭像打開）
5. **當前側邊欄顯示的菜單**（數量和名稱）

---

## 🔧 快速檢查命令

複製以下內容到 Console，一鍵執行所有檢查：

```javascript
console.clear();
console.log('%c========== 權限系統快速檢查 ==========', 'color: blue; font-size: 16px; font-weight: bold');

// 檢查 1: Supabase 客戶端
console.log('\n%c[檢查 1] Supabase 客戶端', 'color: green; font-weight: bold');
console.log('是否存在:', typeof window.supabase !== 'undefined' ? '✅' : '❌');

// 檢查 2: 獲取當前用戶
(async () => {
  try {
    if (!window.supabase) {
      console.error('❌ Supabase 客戶端不存在');
      return;
    }
    
    const { data: { user }, error } = await window.supabase.auth.getUser();
    
    console.log('\n%c[檢查 2] 當前用戶', 'color: green; font-weight: bold');
    if (error || !user) {
      console.error('❌ 未登入或獲取失敗');
      return;
    }
    
    console.log('✅ 用戶名:', user.user_metadata?.username);
    console.log('✅ 角色:', user.user_metadata?.role);
    console.log('✅ 權限:', user.user_metadata?.permissions);
    
    console.log('\n%c[檢查 3] 權限分析', 'color: green; font-weight: bold');
    const permissions = user.user_metadata?.permissions;
    if (permissions && Array.isArray(permissions) && permissions.length > 0) {
      console.log('✅ 有明確權限設定');
      console.log('✅ 權限數量:', permissions.length);
      console.log('✅ 權限列表:', permissions);
      console.log('%c🎯 側邊欄應該只顯示 ' + permissions.length + ' 個菜單', 'color: orange; font-weight: bold');
    } else {
      console.log('⚠️ 沒有權限設定');
      console.log('%c🎯 側邊欄會顯示所有 12 個菜單', 'color: orange; font-weight: bold');
    }
    
    console.log('\n%c[檢查 4] 請數一下側邊欄實際顯示幾個菜單', 'color: red; font-weight: bold; font-size: 14px');
    
  } catch (err) {
    console.error('❌ 檢查過程出錯:', err);
  }
})();
```

---

將這個檢查結果截圖發給我，我就能準確知道問題出在哪裡了！🎯
