📋 場景範例說明
場景一：表格數據（告警歷史）
告警歷史的PDF匯出更簡單，因為不需要克隆DOM，只需要：

const exportToPDF = () => {
  const printWindow = window.open('', '_blank');
  
  // 構建HTML（直接在模板字串中嵌入數據）
  const reportHTML = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>/* CSS樣式 */</style>
    </head>
    <body>
      <h1>告警歷史報表</h1>
      
      <!-- 統計數據 -->
      <div class="stats">
        <div>總計: ${totalAlerts} 筆</div>
        <div>進行中: ${activeAlerts} 筆</div>
        <div>已恢復: ${recoveredAlerts} 筆</div>
      </div>
      
      <!-- 表格 -->
      <table>
        <thead>
          <tr>
            <th>設備名稱</th>
            <th>告警時間</th>
            <th>告警內容</th>
            <th>狀態</th>
          </tr>
        </thead>
        <tbody>
          ${filteredAlerts.map(alert => `
            <tr>
              <td>${alert.deviceName}</td>
              <td>${alert.time}</td>
              <td>${alert.message}</td>
              <td>${alert.status}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      
      <script>
        setTimeout(() => window.print(), 500);
      </script>
    </body>
    </html>
  `;
  
  printWindow.document.write(reportHTML);
  printWindow.document.close();
};
重點：

使用 .map() 遍歷陣列生成表格行
直接在模板字串中嵌入所有數據
不需要 postMessage，直接在 <script> 中呼叫 window.print()
場景二：溫控巡檢報表（可以這樣做）
const exportInspectionPDF = () => {
  const printWindow = window.open('', '_blank');
  
  const reportHTML = `
    <!DOCTYPE html>
    <html lang="zh-TW">
    <head>
      <meta charset="UTF-8">
      <title>溫控巡檢報表 - ${deviceCard.name}</title>
      <style>
        /* 基礎樣式 */
        body {
          font-family: "Microsoft JhengHei", Arial, sans-serif;
          padding: 20px;
        }
        
        h1 {
          text-align: center;
          border-bottom: 3px solid #0d9488;
          padding-bottom: 10px;
        }
        
        .inspection-info {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 15px;
          margin: 20px 0;
        }
        
        .info-item {
          background: #f9fafb;
          padding: 12px;
          border-radius: 6px;
          border-left: 3px solid #0d9488;
        }
        
        .info-item strong {
          color: #0d9488;
          display: block;
          margin-bottom: 5px;
        }
        
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 20px;
        }
        
        th, td {
          border: 1px solid #ddd;
          padding: 10px;
          text-align: left;
        }
        
        th {
          background: #0d9488;
          color: white;
        }
        
        tr:nth-child(even) {
          background: #f9fafb;
        }
        
        /* 狀態標記 */
        .status-normal { color: #22c55e; font-weight: bold; }
        .status-warning { color: #f97316; font-weight: bold; }
        .status-danger { color: #ef4444; font-weight: bold; }
        
        /* 列印樣式 */
        @media print {
          @page {
            size: A4 portrait;
            margin: 15mm;
          }
          
          table {
            page-break-inside: auto;
          }
          
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
        }
      </style>
    </head>
    <body>
      <h1>🔍 溫控巡檢報表</h1>
      
      <!-- 巡檢基本資訊 -->
      <div class="inspection-info">
        <div class="info-item">
          <strong>設備名稱</strong>
          ${deviceCard.name}
        </div>
        <div class="info-item">
          <strong>設備序號</strong>
          ${deviceCard.sn}
        </div>
        <div class="info-item">
          <strong>巡檢時間</strong>
          ${new Date().toLocaleString('zh-TW')}
        </div>
        <div class="info-item">
          <strong>巡檢人員職編</strong>
          ${employeeId || '未填寫'}
        </div>
        <div class="info-item">
          <strong>當前溫度</strong>
          ${currentTemp}°C
        </div>
        <div class="info-item">
          <strong>溫度狀態</strong>
          <span class="status-${tempStatus}">${tempStatusText}</span>
        </div>
      </div>
      
      <!-- 歷史巡檢記錄表格 -->
      <h2>歷史巡檢記錄</h2>
      <table>
        <thead>
          <tr>
            <th>編號</th>
            <th>巡檢時間</th>
            <th>溫度值 (°C)</th>
            <th>狀態</th>
            <th>巡檢人員</th>
            <th>備註</th>
          </tr>
        </thead>
        <tbody>
          ${inspectionRecords.map((record, index) => `
            <tr>
              <td>${index + 1}</td>
              <td>${record.timestamp}</td>
              <td>${record.temperature}</td>
              <td class="status-${record.status}">${record.statusText}</td>
              <td>${record.employeeId || '-'}</td>
              <td>${record.note || '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      
      <!-- 統計摘要 -->
      <div style="margin-top: 30px; padding: 15px; background: #f9fafb; border-radius: 6px;">
        <h3>統計摘要</h3>
        <p>總巡檢次數: ${inspectionRecords.length} 次</p>
        <p>正常次數: ${normalCount} 次</p>
        <p>異常次數: ${abnormalCount} 次</p>
        <p>異常率: ${(abnormalCount / inspectionRecords.length * 100).toFixed(1)}%</p>
      </div>
      
      <div style="margin-top: 20px; text-align: center; color: #999; font-size: 11px; border-top: 1px solid #ddd; padding-top: 10px;">
        由 MQTT 數據平台自動生成 | ${new Date().getFullYear()}
      </div>
      
      <script>
        setTimeout(() => window.print(), 800);
      </script>
    </body>
    </html>
  `;
  
  printWindow.document.write(reportHTML);
  printWindow.document.close();
};
場景三：帶有圖片的報表（如果Google Maps地圖要匯出）
const exportMapReportPDF = async () => {
  const printWindow = window.open('', '_blank');
  
  // 如果需要將地圖轉成圖片
  // Google Maps 提供 Static Maps API 可以取得靜態地圖圖片
  const mapImageUrl = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=15&size=600x400&markers=${devices.map(d => `${d.lat},${d.lng}`).join('|')}&key=${GOOGLE_MAPS_API_KEY}`;
  
  const reportHTML = `
    <!DOCTYPE html>
    <html lang="zh-TW">
    <head>
      <meta charset="UTF-8">
      <title>設備地理分布報表</title>
      <style>
        /* 樣式... */
        .map-container {
          text-align: center;
          margin: 20px 0;
        }
        
        .map-container img {
          max-width: 100%;
          border: 2px solid #ddd;
          border-radius: 8px;
        }
      </style>
    </head>
    <body>
      <h1>📍 設備地理分布報表</h1>
      
      <!-- 地圖圖片 -->
      <div class="map-container">
        <img src="${mapImageUrl}" alt="設備地圖" />
      </div>
      
      <!-- 設備列表 -->
      <table>
        <thead>
          <tr>
            <th>設備名稱</th>
            <th>位置</th>
            <th>經緯度</th>
            <th>狀態</th>
          </tr>
        </thead>
        <tbody>
          ${devices.map(device => `
            <tr>
              <td>${device.name}</td>
              <td>${device.location.address}</td>
              <td>${device.location.lat}, ${device.location.lng}</td>
              <td>${device.status}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      
      <script>
        setTimeout(() => window.print(), 1000);
      </script>
    </body>
    </html>
  `;
  
  printWindow.document.write(reportHTML);
  printWindow.document.close();
};
🎯 關鍵技術總結
1. 模板字串嵌入數據
`<div>設備名稱: ${deviceName}</div>`
`<div>溫度: ${temperature}°C</div>`
2. 陣列轉換為HTML
${arrayData.map(item => `
  <tr>
    <td>${item.name}</td>
    <td>${item.value}</td>
  </tr>
`).join('')}  // join('') 移除逗號
3. 條件渲染
${condition ? `<div>顯示這個</div>` : ''}

${enableStats ? `
  <div class="stats">
    統計數據...
  </div>
` : ''}
4. DOM克隆（圖表、複雜元素）
const clone = originalElement.cloneNode(true);
newWindow.document.getElementById('placeholder').appendChild(clone);
5. 跨視窗通訊
// 父視窗發送
newWindow.postMessage('ready', '*');

// 子視窗接收
window.addEventListener('message', (event) => {
  if (event.data === 'ready') {
    window.print();
  }
});
6. CSS列印優化
@media print {
  @page {
    size: A4 landscape;  /* 紙張大小和方向 */
    margin: 10mm;        /* 邊距 */
  }
  
  .no-break {
    page-break-inside: avoid;  /* 不要在元素內分頁 */
  }
  
  .page-break {
    page-break-after: always;  /* 強制在此處分頁 */
  }
}
⚡ 效能優化建議
1. 延遲載入
setTimeout(() => {
  // 插入圖表或重元素
}, 500);  // 給瀏覽器時間渲染基礎HTML
2. 清理不必要的元素
const clone = element.cloneNode(true);
clone.querySelectorAll('button, .interactive').forEach(el => el.remove());
3. 圖片預載入
const img = new Image();
img.onload = () => {
  // 圖片載入完成後再觸發列印
  window.print();
};
img.src = imageUrl;
🔍 除錯技巧
1. 不要立即關閉新視窗
// 開發時先不要自動列印，手動檢查HTML
// setTimeout(() => window.print(), 500);

// 改成在console顯示
console.log('報表HTML已生成，請手動檢查視窗');
2. 在新視窗中打開開發者工具
在彈出的視窗按 F12
檢查HTML結構和CSS樣式
查看console錯誤訊息
3. 測試列印預覽
不要直接存PDF，先點「列印預覽」
檢查分頁位置是否正確
檢查樣式是否正常
📌 常見問題與解決方案
問題1：彈出視窗被阻擋
const printWindow = window.open('', '_blank');
if (!printWindow) {
  alert('請允許彈出視窗以匯出PDF');
  return;
}
問題2：中文字體無法顯示
body {
  font-family: "Microsoft JhengHei", "微軟正黑體", "STHeiti", "SimHei", Arial, sans-serif;
}
問題3：圖表/圖片顯示不完整
// 增加延遲時間
setTimeout(() => {
  window.print();
}, 1000);  // 從500增加到1000
問題4：表格跨頁斷裂
table {
  page-break-inside: auto;
}

tr {
  page-break-inside: avoid;
  page-break-after: auto;
}

thead {
  display: table-header-group;  /* 每頁都顯示表頭 */
}
🎉 總結
這個PDF生成方案的核心優勢：

✅ 零依賴：不需要任何第三方庫
✅ 高品質：支援向量圖形（SVG）
✅ 靈活：完全使用HTML+CSS控制排版
✅ 穩定：利用瀏覽器原生功能
✅ 中文友善：自動支援中文字體
✅ 用戶友善：可預覽、可調整
適用場景：

✅ 報表匯出（表格數據）
✅ 圖表匯出（Recharts、Chart.js等）
✅ 統計報表
✅ 巡檢記錄
✅ 任何需要「列印」的內容