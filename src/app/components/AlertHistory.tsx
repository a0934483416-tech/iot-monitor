import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { 
  Clock, 
  CheckCircle, 
  XCircle, 
  AlertTriangle,
  Search,
  Filter,
  Calendar,
  Download,
  Eye,
  Edit2,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight
} from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { toast } from 'sonner'
import { projectId } from '../../../utils/supabase/info'

interface AlertHistoryItem {
  id: string
  deviceSn: string
  deviceName: string
  deviceUnit: string
  alertType: string
  alertReason: string
  currentValue: number | null
  upperLimit: number | null
  lowerLimit: number | null
  occurredAt: string
  recoveredAt: string | null
  status: '處理中' | '已處理' | '已關閉'
  remark: string
  username: string
}

export function AlertHistory() {
  const [alerts, setAlerts] = useState<AlertHistoryItem[]>([])
  const [filteredAlerts, setFilteredAlerts] = useState<AlertHistoryItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedAlert, setSelectedAlert] = useState<AlertHistoryItem | null>(null)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [editingRemark, setEditingRemark] = useState('')
  const [editingStatus, setEditingStatus] = useState<string>('')
  
  // 分頁狀態
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50

  const ALERT_HISTORY_URL = `https://${projectId}.supabase.co/functions/v1/make-server-58cb0914/alert-history`

  const getAuthHeader = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : null
  }

  const fetchAlertHistory = async () => {
    try {
      setIsLoading(true)
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(ALERT_HISTORY_URL, {
        method: 'GET',
        headers: headers
      })

      if (response.status === 401) {
        await supabase.auth.signOut()
        window.location.reload()
        return
      }

      if (!response.ok) {
        throw new Error('Failed to fetch alert history')
      }

      const data = await response.json()
      setAlerts(data)
      setFilteredAlerts(data)
    } catch (error: any) {
      console.error('Error fetching alert history:', error)
      toast.error('獲取告警歷史失敗')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchAlertHistory()
  }, [])

  // Filter alerts based on search query and status filter
  useEffect(() => {
    let filtered = alerts

    // Filter by status
    if (statusFilter !== 'all') {
      filtered = filtered.filter(alert => alert.status === statusFilter)
    }

    // Filter by search query
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(alert =>
        alert.deviceName.toLowerCase().includes(query) ||
        alert.deviceSn.toLowerCase().includes(query) ||
        alert.alertType.toLowerCase().includes(query) ||
        alert.alertReason.toLowerCase().includes(query)
      )
    }

    setFilteredAlerts(filtered)
    setCurrentPage(1) // 重置到第一頁
  }, [searchQuery, statusFilter, alerts])

  // 計算分頁數據
  const totalPages = Math.ceil(filteredAlerts.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const currentAlerts = filteredAlerts.slice(startIndex, endIndex)

  // Calculate statistics
  const stats = {
    processing: alerts.filter(a => a.status === '處理中').length,
    handled: alerts.filter(a => a.status === '已處理').length,
    closed: alerts.filter(a => a.status === '已關閉').length,
    total: alerts.length
  }

  const handleUpdateAlert = async (id: string, updates: Partial<AlertHistoryItem>) => {
    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${ALERT_HISTORY_URL}/${id}`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(updates)
      })

      if (!response.ok) {
        throw new Error('Failed to update alert')
      }

      toast.success('更新成功')
      fetchAlertHistory()
      setShowDetailModal(false)
    } catch (error: any) {
      console.error('Error updating alert:', error)
      toast.error('更新失敗')
    }
  }

  const handleDeleteAlert = async (id: string) => {
    if (!confirm('確定要刪除此告警記錄嗎？')) return

    try {
      const headers = await getAuthHeader()
      if (!headers) return

      const response = await fetch(`${ALERT_HISTORY_URL}/${id}`, {
        method: 'DELETE',
        headers: headers
      })

      if (!response.ok) {
        throw new Error('Failed to delete alert')
      }

      toast.success('刪除成功')
      fetchAlertHistory()
    } catch (error: any) {
      console.error('Error deleting alert:', error)
      toast.error('刪除失敗')
    }
  }

  const getStatusBadge = (status: string) => {
    const badges = {
      '處理中': { bg: 'bg-orange-100', text: 'text-orange-700', label: '處理中' },
      '已處理': { bg: 'bg-green-100', text: 'text-green-700', label: '已處理' },
      '已關閉': { bg: 'bg-gray-100', text: 'text-gray-700', label: '已關閉' }
    }
    const badge = badges[status as keyof typeof badges] || badges['處理中']
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-medium ${badge.bg} ${badge.text}`}>
        {badge.label}
      </span>
    )
  }

  const formatDuration = (occurredAt: string, recoveredAt: string | null) => {
    const start = new Date(occurredAt).getTime()
    const end = recoveredAt ? new Date(recoveredAt).getTime() : Date.now()
    const diffMs = end - start
    
    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
    const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
    
    if (days > 0) {
      return `${days}天 ${hours}小時`
    } else if (hours > 0) {
      return `${hours}小時 ${minutes}分鐘`
    } else {
      return `${minutes}分鐘`
    }
  }

  const formatDateTime = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  const handleExportPDF = () => {
    if (filteredAlerts.length === 0) {
      toast.error('無告���記錄可匯出')
      return
    }

    const printWindow = window.open('', '_blank')
    
    if (!printWindow) {
      toast.error('請允許彈出視窗以匯出 PDF')
      return
    }

    // 構建 HTML（直接在模板字串中嵌入數據）
    const reportHTML = `
      <!DOCTYPE html>
      <html lang="zh-TW">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>告警歷史報表 - PUYOUNG IoT 管理系統</title>
        <style>
          /* 基礎樣式 */
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          
          body {
            font-family: "Microsoft JhengHei", "微軟正黑體", "STHeiti", "SimHei", Arial, sans-serif;
            padding: 30px 40px;
            color: #1f2937;
            background: #ffffff;
            width: 100%;
          }
          
          .header {
            text-align: center;
            margin-bottom: 25px;
            border-bottom: 3px solid #3b82f6;
            padding-bottom: 15px;
          }
          
          h1 {
            font-size: 32px;
            color: #1f2937;
            margin-bottom: 8px;
            font-weight: bold;
          }
          
          .subtitle {
            color: #6b7280;
            font-size: 15px;
            margin-bottom: 5px;
          }
          
          .report-info {
            background: #f9fafb;
            padding: 12px 15px;
            border-radius: 8px;
            margin-bottom: 20px;
            border-left: 4px solid #3b82f6;
            display: flex;
            justify-content: space-between;
            flex-wrap: wrap;
          }
          
          .report-info p {
            margin: 3px 0;
            font-size: 12px;
            color: #4b5563;
            flex: 0 0 48%;
          }
          
          .report-info strong {
            color: #1f2937;
          }
          
          /* 統計數據 - 橫向排列 */
          .stats {
            display: flex;
            gap: 15px;
            margin-bottom: 25px;
            justify-content: space-between;
          }
          
          .stat-card {
            background: #f9fafb;
            padding: 15px 20px;
            border-radius: 8px;
            text-align: center;
            border: 2px solid #e5e7eb;
            flex: 1;
          }
          
          .stat-card.processing {
            border-color: #f97316;
            background: #fff7ed;
          }
          
          .stat-card.handled {
            border-color: #10b981;
            background: #f0fdf4;
          }
          
          .stat-card.closed {
            border-color: #6b7280;
            background: #f9fafb;
          }
          
          .stat-card.total {
            border-color: #3b82f6;
            background: #eff6ff;
          }
          
          .stat-label {
            font-size: 12px;
            color: #6b7280;
            margin-bottom: 6px;
            font-weight: bold;
          }
          
          .stat-value {
            font-size: 28px;
            font-weight: bold;
            color: #1f2937;
          }
          
          .stat-card.processing .stat-value {
            color: #f97316;
          }
          
          .stat-card.handled .stat-value {
            color: #10b981;
          }
          
          .stat-card.closed .stat-value {
            color: #6b7280;
          }
          
          .stat-card.total .stat-value {
            color: #3b82f6;
          }
          
          /* 表格樣式 - 優化橫式佈局 */
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
            font-size: 11px;
          }
          
          thead {
            display: table-header-group; /* 每頁都顯示表頭 */
          }
          
          th {
            background: #3b82f6;
            color: white;
            padding: 10px 6px;
            text-align: left;
            font-weight: bold;
            border: 1px solid #2563eb;
            font-size: 11px;
          }
          
          td {
            border: 1px solid #e5e7eb;
            padding: 8px 6px;
            text-align: left;
          }
          
          tr:nth-child(even) {
            background: #f9fafb;
          }
          
          tr:hover {
            background: #f3f4f6;
          }
          
          /* 狀態標記 */
          .status-badge {
            display: inline-block;
            padding: 3px 10px;
            border-radius: 12px;
            font-size: 10px;
            font-weight: bold;
          }
          
          .status-processing {
            background: #fff7ed;
            color: #f97316;
            border: 1px solid #f97316;
          }
          
          .status-handled {
            background: #f0fdf4;
            color: #10b981;
            border: 1px solid #10b981;
          }
          
          .status-closed {
            background: #f9fafb;
            color: #6b7280;
            border: 1px solid #6b7280;
          }
          
          /* 告警類型標記 */
          .alert-type {
            font-weight: bold;
            color: #dc2626;
          }
          
          /* 頁尾 */
          .footer {
            margin-top: 30px;
            padding-top: 15px;
            border-top: 2px solid #e5e7eb;
            text-align: center;
            color: #9ca3af;
            font-size: 10px;
          }

          /* 列印按鈕（列印時隱藏） */
          .print-button-container {
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 1000;
          }

          .print-button {
            background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
            color: white;
            padding: 12px 24px;
            border: none;
            border-radius: 8px;
            font-size: 14px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            display: flex;
            align-items: center;
            gap: 8px;
            transition: all 0.3s;
          }

          .print-button:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 12px rgba(0, 0, 0, 0.15);
          }

          .print-button:active {
            transform: translateY(0);
          }
          
          /* 統計摘要 - 橫向佈局 */
          .summary-grid {
            display: flex;
            justify-content: space-between;
            gap: 20px;
            font-size: 12px;
            flex-wrap: wrap;
          }
          
          .summary-grid > div {
            flex: 0 0 30%;
          }
          
          /* 列印樣式 - 強制橫向 */
          @media print {
            @page {
              size: A4 landscape; /* 強制橫向列印 */
              margin: 10mm 12mm;
            }
            
            body {
              padding: 0;
              width: 100%;
            }
            
            table {
              page-break-inside: auto;
            }
            
            tr {
              page-break-inside: avoid;
              page-break-after: auto;
            }
            
            thead {
              display: table-header-group;
            }
            
            /* 避免統計卡片被分頁 */
            .stats {
              page-break-inside: avoid;
            }
            
            .header {
              page-break-after: avoid;
            }
            
            .report-info {
              page-break-inside: avoid;
            }

            /* 列印時隱藏列印按鈕 */
            .print-button-container {
              display: none;
            }
          }
          
          /* 螢幕顯示時的提示 */
          @media screen {
            body::before {
              content: '💡 提示：此報表已優化為橫向列印格式（A4 橫式）';
              display: block;
              background: #eff6ff;
              color: #1e40af;
              padding: 10px 15px;
              margin-bottom: 15px;
              border-radius: 6px;
              border-left: 4px solid #3b82f6;
              font-size: 13px;
              text-align: center;
            }
          }
        </style>
      </head>
      <body>
        <!-- 列印按鈕 -->
        <div class="print-button-container">
          <button class="print-button" onclick="window.print()">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 9V2h12v7"></path>
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
              <rect x="6" y="14" width="12" height="8"></rect>
            </svg>
            列印 / 另存 PDF
          </button>
        </div>

        <!-- 標題 -->
        <div class="header">
          <h1>🚨 告警歷史報表</h1>
          <div class="subtitle">PUYOUNG IoT 管理系統 - 設備告警記錄統計分析</div>
        </div>
        
        <!-- 報表資訊 -->
        <div class="report-info">
          <p><strong>報表生成時間：</strong>${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</p>
          <p><strong>資料範圍：</strong>${statusFilter === 'all' ? '全部狀態' : statusFilter}</p>
          <p><strong>搜尋條件：</strong>${searchQuery || '無'}</p>
          <p><strong>顯示筆數：</strong>${filteredAlerts.length} 筆（總計：${alerts.length} 筆）</p>
        </div>
        
        <!-- 統計數據 -->
        <div class="stats">
          <div class="stat-card processing">
            <div class="stat-label">處理中告警</div>
            <div class="stat-value">${stats.processing}</div>
          </div>
          <div class="stat-card handled">
            <div class="stat-label">已處理告警</div>
            <div class="stat-value">${stats.handled}</div>
          </div>
          <div class="stat-card closed">
            <div class="stat-label">已關閉告警</div>
            <div class="stat-value">${stats.closed}</div>
          </div>
          <div class="stat-card total">
            <div class="stat-label">總告警數</div>
            <div class="stat-value">${stats.total}</div>
          </div>
        </div>
        
        <!-- 告警記錄表格 -->
        <h2 style="font-size: 16px; margin-bottom: 12px; color: #1f2937; font-weight: bold;">📋 告警記錄明細</h2>
        <table>
          <thead>
            <tr>
              <th style="width: 4%;">編號</th>
              <th style="width: 11%;">設備名稱</th>
              <th style="width: 9%;">設備序號</th>
              <th style="width: 9%;">告警類型</th>
              <th style="width: 17%;">告警原因</th>
              <th style="width: 11%;">發生時間</th>
              <th style="width: 11%;">恢復時間</th>
              <th style="width: 8%;">持續時間</th>
              <th style="width: 7%;">狀態</th>
              <th style="width: 13%;">備註</th>
            </tr>
          </thead>
          <tbody>
            ${filteredAlerts.map((alert, index) => `
              <tr>
                <td style="text-align: center;">${index + 1}</td>
                <td>${alert.deviceName}</td>
                <td style="font-family: monospace; font-size: 10px;">${alert.deviceSn}</td>
                <td class="alert-type">${alert.alertType}</td>
                <td style="font-size: 10px;">${alert.alertReason}</td>
                <td style="font-size: 9px;">${formatDateTime(alert.occurredAt)}</td>
                <td style="font-size: 9px;">${alert.recoveredAt ? formatDateTime(alert.recoveredAt) : '-'}</td>
                <td style="font-size: 10px;">${formatDuration(alert.occurredAt, alert.recoveredAt)}</td>
                <td>
                  <span class="status-badge status-${
                    alert.status === '處理中' ? 'processing' : 
                    alert.status === '已處理' ? 'handled' : 'closed'
                  }">${alert.status}</span>
                </td>
                <td style="font-size: 10px;">${alert.remark || '-'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        
        <!-- 統計摘要 -->
        <div style="background: #f9fafb; padding: 15px 20px; border-radius: 8px; border-left: 4px solid #3b82f6;">
          <h3 style="font-size: 14px; margin-bottom: 12px; color: #1f2937; font-weight: bold;">📊 統計摘要</h3>
          <div class="summary-grid">
            <div>
              <strong>總告警筆數：</strong>${filteredAlerts.length} 筆
            </div>
            <div>
              <strong>處理中告警：</strong><span style="color: #f97316; font-weight: bold;">${stats.processing}</span> 筆
            </div>
            <div>
              <strong>已處理告警：</strong><span style="color: #10b981; font-weight: bold;">${stats.handled}</span> 筆
            </div>
            <div>
              <strong>處理率：</strong>${stats.total > 0 ? ((stats.handled + stats.closed) / stats.total * 100).toFixed(1) : '0'}%
            </div>
            <div>
              <strong>待處理比例：</strong>${stats.total > 0 ? (stats.processing / stats.total * 100).toFixed(1) : '0'}%
            </div>
            <div>
              <strong>已關閉告警：</strong><span style="color: #6b7280; font-weight: bold;">${stats.closed}</span> 筆
            </div>
          </div>
        </div>
        
        <!-- 頁尾 -->
        <div class="footer">
          <p>本報表由 PUYOUNG IoT 管理系統自動生成 | ${new Date().getFullYear()} © All Rights Reserved</p>
          <p>如有問題請聯繫系統管理員</p>
        </div>
        
        <script>
          // 頁面完全載入後才執行列印
          window.addEventListener('load', function() {
            console.log('報表頁面已完全載入，準備列印（A4 橫式）');
            // 延遲 1 秒以確保所有樣式和內容都已渲染
            setTimeout(function() {
              window.print();
            }, 1000);
          });

          // 監聽列印對話框關閉事件
          window.onafterprint = function() {
            console.log('列印對話框已關閉');
          };
        </script>
      </body>
      </html>
    `
    
    printWindow.document.write(reportHTML)
    printWindow.document.close()
    
    toast.success('PDF 報表頁面已開啟��請稍候...')
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">告警歷史</h1>
          <p className="text-sm text-gray-500 mt-1">查看和管理設備告警記錄與處理狀態</p>
        </div>
        <button
          onClick={handleExportPDF}
          className="flex items-center gap-2 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
        >
          <Download className="w-4 h-4" />
          匯出 PDF
        </button>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-xl p-5 shadow-sm border border-gray-100"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 mb-1">處理中告警</p>
              <p className="text-3xl font-bold text-orange-600">{stats.processing}</p>
            </div>
            <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center">
              <Clock className="w-6 h-6 text-orange-600" />
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-white rounded-xl p-5 shadow-sm border border-gray-100"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 mb-1">已處理告警</p>
              <p className="text-3xl font-bold text-green-600">{stats.handled}</p>
            </div>
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
              <CheckCircle className="w-6 h-6 text-green-600" />
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white rounded-xl p-5 shadow-sm border border-gray-100"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 mb-1">已關閉告警</p>
              <p className="text-3xl font-bold text-gray-600">{stats.closed}</p>
            </div>
            <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center">
              <XCircle className="w-6 h-6 text-gray-600" />
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-white rounded-xl p-5 shadow-sm border border-gray-100"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 mb-1">總告警數</p>
              <p className="text-3xl font-bold text-blue-600">{stats.total}</p>
            </div>
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-blue-600" />
            </div>
          </div>
        </motion.div>
      </div>

      {/* Search and Filter Bar */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-6">
        <div className="flex flex-col md:flex-row gap-4">
          {/* Search */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="搜尋告警編號、名稱性質..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Status Filter */}
          <div className="flex gap-2">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                statusFilter === 'all'
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              全部狀態
            </button>
            <button
              onClick={() => setStatusFilter('處理中')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                statusFilter === '處理中'
                  ? 'bg-orange-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              處理中
            </button>
            <button
              onClick={() => setStatusFilter('已處理')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                statusFilter === '已處理'
                  ? 'bg-green-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              已處理
            </button>
            <button
              onClick={() => setStatusFilter('已關閉')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                statusFilter === '已關閉'
                  ? 'bg-gray-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              已關閉
            </button>
          </div>
        </div>
      </div>

      {/* Alert History Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  狀態
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  記錄編號
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  告警原因
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  發生時刻
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  恢復時間
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  持續時間
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  備註
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  操作
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-gray-500">
                    載入中...
                  </td>
                </tr>
              ) : currentAlerts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-gray-500">
                    暫無告警記錄
                  </td>
                </tr>
              ) : (
                currentAlerts.map((alert) => (
                  <motion.tr
                    key={alert.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="hover:bg-gray-50 transition-colors"
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(alert.status)}
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm font-medium text-gray-900">{alert.deviceName}</div>
                      <div className="text-sm text-gray-500">{alert.deviceSn}</div>
                      <div className="text-xs text-gray-400">{alert.alertType}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900">{alert.alertType}</div>
                      <div className="text-xs text-gray-500">{alert.alertReason}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{formatDateTime(alert.occurredAt)}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">
                        {alert.recoveredAt ? formatDateTime(alert.recoveredAt) : '尚未恢復'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">
                        {formatDuration(alert.occurredAt, alert.recoveredAt)}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-500 max-w-xs truncate">
                        {alert.remark || '請處理'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setSelectedAlert(alert)
                            setEditingRemark(alert.remark)
                            setEditingStatus(alert.status)
                            setShowDetailModal(true)
                          }}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="查看詳情"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteAlert(alert.id)}
                          className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="刪除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Info */}
        {filteredAlerts.length > 0 && (
          <div className="px-6 py-4 border-t border-gray-200 text-sm text-gray-500 text-center">
            顯示 {currentAlerts.length} 筆記錄，共 {filteredAlerts.length} 筆
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-center gap-4">
            <button
              onClick={() => setCurrentPage(currentPage - 1)}
              disabled={currentPage === 1}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                currentPage === 1
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-blue-500 text-white hover:bg-blue-600'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
              上一頁
            </button>
            <span className="text-sm text-gray-600 font-medium">
              第 {currentPage} 頁 / 共 {totalPages} 頁 （每頁 {itemsPerPage} 筆）
            </span>
            <button
              onClick={() => setCurrentPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                currentPage === totalPages
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-blue-500 text-white hover:bg-blue-600'
              }`}
            >
              下一頁
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <AnimatePresence>
        {showDetailModal && selectedAlert && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
            >
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-bold text-gray-800">告警詳情</h2>
                  <button
                    onClick={() => setShowDetailModal(false)}
                    className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4">
                  {/* Device Info */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-gray-500">設備名稱</label>
                      <p className="text-gray-900 mt-1">{selectedAlert.deviceName}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">SN 號碼</label>
                      <p className="text-gray-900 mt-1">{selectedAlert.deviceSn}</p>
                    </div>
                  </div>

                  {/* Alert Info */}
                  <div>
                    <label className="text-sm font-medium text-gray-500">告警類型</label>
                    <p className="text-gray-900 mt-1">{selectedAlert.alertType}</p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-gray-500">告警原因</label>
                    <p className="text-gray-900 mt-1">{selectedAlert.alertReason}</p>
                  </div>

                  {/* Value Info */}
                  {selectedAlert.currentValue !== null && (
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="text-sm font-medium text-gray-500">當前數值</label>
                        <p className="text-gray-900 mt-1">
                          {selectedAlert.currentValue} {selectedAlert.deviceUnit}
                        </p>
                      </div>
                      {selectedAlert.upperLimit !== null && (
                        <div>
                          <label className="text-sm font-medium text-gray-500">上限</label>
                          <p className="text-gray-900 mt-1">
                            {selectedAlert.upperLimit} {selectedAlert.deviceUnit}
                          </p>
                        </div>
                      )}
                      {selectedAlert.lowerLimit !== null && (
                        <div>
                          <label className="text-sm font-medium text-gray-500">下限</label>
                          <p className="text-gray-900 mt-1">
                            {selectedAlert.lowerLimit} {selectedAlert.deviceUnit}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Time Info */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-gray-500">發生時間</label>
                      <p className="text-gray-900 mt-1">{formatDateTime(selectedAlert.occurredAt)}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-gray-500">恢復時間</label>
                      <p className="text-gray-900 mt-1">
                        {selectedAlert.recoveredAt ? formatDateTime(selectedAlert.recoveredAt) : '尚未恢復'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-gray-500">持續時間</label>
                    <p className="text-gray-900 mt-1">
                      {formatDuration(selectedAlert.occurredAt, selectedAlert.recoveredAt)}
                    </p>
                  </div>

                  {/* Status */}
                  <div>
                    <label className="text-sm font-medium text-gray-500 block mb-2">狀態</label>
                    <select
                      value={editingStatus}
                      onChange={(e) => setEditingStatus(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="處理中">處理中</option>
                      <option value="已處理">已處理</option>
                      <option value="已關閉">已關閉</option>
                    </select>
                  </div>

                  {/* Remark */}
                  <div>
                    <label className="text-sm font-medium text-gray-500 block mb-2">備註</label>
                    <textarea
                      value={editingRemark}
                      onChange={(e) => setEditingRemark(e.target.value)}
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="輸入備註..."
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="flex gap-3 pt-4">
                    <button
                      onClick={() => {
                        const updates: Partial<AlertHistoryItem> = {
                          status: editingStatus as any,
                          remark: editingRemark
                        }
                        if (editingStatus === '已處理' && !selectedAlert.recoveredAt) {
                          updates.recoveredAt = new Date().toISOString()
                        }
                        handleUpdateAlert(selectedAlert.id, updates)
                      }}
                      className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
                    >
                      儲存變更
                    </button>
                    <button
                      onClick={() => setShowDetailModal(false)}
                      className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
                    >
                      取消
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}