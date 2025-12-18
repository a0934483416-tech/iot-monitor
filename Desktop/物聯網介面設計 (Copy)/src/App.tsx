import { useState, useEffect, useRef, useCallback } from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DataCard } from './components/DataCard';
import { ImageUploadCard } from './components/ImageUploadCard';
import { DraggableCard } from './components/DraggableCard';
import { ImageAnalysisPanel } from './components/ImageAnalysisPanel';
import { WaterQualityPanel } from './components/WaterQualityPanel';
import { LogoSettings } from './components/LogoSettings';
import { AddDeviceModal, DeviceFormData } from './components/AddDeviceModal';
import { DeviceDetailPanel } from './components/DeviceDetailPanel';
import { HistoryChartModal } from './components/HistoryChartModal';
import { MQTTTestPanel } from './components/MQTTTestPanel';
import { UserManagement } from './components/UserManagement';
import { RoleManagement } from './components/RoleManagement';
import { HistoryDataView } from './components/HistoryDataView';
import { LoginPage } from './components/LoginPage';
import { AlertManagement } from './components/AlertManagement';
import { AIPrediction } from './components/AIPrediction';
import { ChevronLeft, ChevronRight, RefreshCw, Plus, TestTube, LogOut, Camera, Droplet } from 'lucide-react';
import * as api from './utils/api';
import { projectId, publicAnonKey } from './utils/supabase/info';

interface SensorData {
  id: string;
  title: string;
  value: string;
  timestamp: string;
  unit?: string;
  deviceData?: DeviceFormData;
  type?: 'sensor' | 'image';
  imageUrl?: string;
}

export default function App() {
  const [selectedMenu, setSelectedMenu] = useState('數據監控');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [sensorData, setSensorData] = useState<SensorData[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedDevice, setSelectedDevice] = useState<SensorData | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [showTestPanel, setShowTestPanel] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshInterval, setRefreshInterval] = useState(30);
  const [platformTitle, setPlatformTitle] = useState('PUYOUNG 平台');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedPlatformTitle, setEditedPlatformTitle] = useState('PUYOUNG 平台');
  const platformTitleInputRef = useRef<HTMLInputElement>(null);
  const [imageAnalysisPanel, setImageAnalysisPanel] = useState<{
    isOpen: boolean;
    imageUrl: string;
    imageName: string;
  }>({ isOpen: false, imageUrl: '', imageName: '' });
  const [waterQualityPanel, setWaterQualityPanel] = useState<{
    isOpen: boolean;
    imageUrl: string;
    imageName: string;
  }>({ isOpen: false, imageUrl: '', imageName: '' });
  const [logoSettingsOpen, setLogoSettingsOpen] = useState(false);
  const [customLogo, setCustomLogo] = useState<string>('');

  useEffect(() => {
    const savedUser = localStorage.getItem('currentUser');
    if (savedUser) {
      setCurrentUser(JSON.parse(savedUser));
      setIsLoggedIn(true);
    }
    
    // Load platform title from localStorage
    const savedTitle = localStorage.getItem('platformTitle');
    if (savedTitle) {
      setPlatformTitle(savedTitle);
      setEditedPlatformTitle(savedTitle);
    }
    
    // Load custom logo from localStorage
    const savedLogo = localStorage.getItem('customLogo');
    if (savedLogo) {
      setCustomLogo(savedLogo);
    }
  }, []);

  useEffect(() => {
    if (isEditingTitle && platformTitleInputRef.current) {
      platformTitleInputRef.current.focus();
      platformTitleInputRef.current.select();
    }
  }, [isEditingTitle]);

  useEffect(() => {
    if (isLoggedIn) {
      loadDevices();
    }
  }, [isLoggedIn]);

  useEffect(() => {
    if (!autoRefresh || !isLoggedIn) return;

    const intervalId = setInterval(() => {
      loadDevices(false); // Don't show loading on auto-refresh
    }, refreshInterval * 1000);

    return () => clearInterval(intervalId);
  }, [autoRefresh, refreshInterval, isLoggedIn]);

  const loadDevices = async (showLoading = true) => {
    if (showLoading) {
      setIsLoading(true);
    }
    try {
      const devices = await api.fetchDevices();
      setSensorData(devices);
      
      // Update selected device if it exists
      if (selectedDevice) {
        const updatedDevice = devices.find(d => d.id === selectedDevice.id);
        if (updatedDevice) {
          setSelectedDevice(updatedDevice);
        }
      }
    } catch (error) {
      console.error('Failed to load devices:', error);
      // Don't clear existing data on error, just log it
      if (showLoading) {
        console.warn('Unable to fetch devices from server. This may be normal during initial setup.');
      }
    } finally {
      if (showLoading) {
        setIsLoading(false);
      }
    }
  };

  const handleAddCard = () => {
    setIsModalOpen(true);
  };

  const handleSaveDevice = async (deviceData: DeviceFormData) => {
    const now = new Date();
    const timestamp = now.toISOString().slice(0, 19).replace('T', ' ');
    
    const newCard: SensorData = {
      id: Date.now().toString(),
      title: deviceData.deviceName,
      value: '0',
      unit: '°C',
      timestamp: timestamp,
      deviceData: deviceData,
    };
    
    console.log('新增設備資料:', deviceData);
    
    // Save to database
    const savedDevice = await api.createDevice(newCard);
    
    if (savedDevice) {
      // Update local state
      setSensorData([...sensorData, savedDevice]);
      setIsModalOpen(false);
    } else {
      alert('儲存設備失敗，請檢查資料庫連接');
    }
  };

  const handleUpdateTitle = async (id: string, newTitle: string) => {
    // Update in database
    const updatedDevice = await api.updateDevice(id, { title: newTitle });
    
    if (updatedDevice) {
      // Update local state
      setSensorData(sensorData.map(sensor => 
        sensor.id === id ? { ...sensor, title: newTitle } : sensor
      ));
      
      // Update selected device if it's the one being edited
      if (selectedDevice?.id === id) {
        setSelectedDevice({ ...selectedDevice, title: newTitle });
      }
    } else {
      alert('更新設備名稱失敗');
    }
  };

  const handleUpdateUnit = async (id: string, newUnit: string) => {
    // Update in database
    const updatedDevice = await api.updateDevice(id, { unit: newUnit });
    
    if (updatedDevice) {
      // Update local state
      setSensorData(sensorData.map(sensor => 
        sensor.id === id ? { ...sensor, unit: newUnit } : sensor
      ));
      
      // Update selected device if it's the one being edited
      if (selectedDevice?.id === id) {
        setSelectedDevice({ ...selectedDevice, unit: newUnit });
      }
    } else {
      alert('更新單位失敗');
    }
  };

  const handleDeleteCard = async (id: string) => {
    // Delete from database
    const success = await api.deleteDevice(id);
    
    if (success) {
      // Update local state
      setSensorData(sensorData.filter(sensor => sensor.id !== id));
      
      // Close detail panel if deleted device is selected
      if (selectedDevice?.id === id) {
        setSelectedDevice(null);
      }
    } else {
      alert('刪除設備失敗');
    }
  };

  const handleCardClick = (sensor: SensorData) => {
    setSelectedDevice(sensor);
  };

  const handleRefresh = () => {
    loadDevices();
  };

  const handleViewHistory = () => {
    setIsHistoryModalOpen(true);
  };

  const handleMQTTDataSent = () => {
    // Immediately refresh after MQTT data is sent
    loadDevices();
  };

  const handleLogin = (user: any) => {
    setCurrentUser(user);
    setIsLoggedIn(true);
    localStorage.setItem('currentUser', JSON.stringify(user));
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setIsLoggedIn(false);
    localStorage.removeItem('currentUser');
  };

  const handlePlatformTitleDoubleClick = () => {
    setIsEditingTitle(true);
  };

  const handlePlatformTitleBlur = () => {
    setIsEditingTitle(false);
    if (editedPlatformTitle.trim() !== '') {
      setPlatformTitle(editedPlatformTitle.trim());
      localStorage.setItem('platformTitle', editedPlatformTitle.trim());
    } else {
      setEditedPlatformTitle(platformTitle);
    }
  };

  const handlePlatformTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handlePlatformTitleBlur();
    } else if (e.key === 'Escape') {
      setEditedPlatformTitle(platformTitle);
      setIsEditingTitle(false);
    }
  };

  const handleAddImageCard = async () => {
    const now = new Date();
    const timestamp = now.toISOString().slice(0, 19).replace('T', ' ');
    
    const newCard: SensorData = {
      id: Date.now().toString(),
      title: '圖像監控 ' + (sensorData.filter(s => s.type === 'image').length + 1),
      value: '',
      timestamp: timestamp,
      type: 'image',
      imageUrl: '',
    };
    
    // Save to database
    const savedDevice = await api.createDevice(newCard);
    
    if (savedDevice) {
      setSensorData([...sensorData, savedDevice]);
    } else {
      alert('儲存圖像卡片失敗，請檢查資料庫連接');
    }
  };

  const handleUpdateImage = async (id: string, imageUrl: string) => {
    // Update in database
    const updatedDevice = await api.updateDevice(id, { imageUrl });
    
    if (updatedDevice) {
      // Update local state
      setSensorData(sensorData.map(sensor => 
        sensor.id === id ? { ...sensor, imageUrl } : sensor
      ));
      
      // Update selected device if it's the one being edited
      if (selectedDevice?.id === id) {
        setSelectedDevice({ ...selectedDevice, imageUrl });
      }
    } else {
      alert('更新圖像失敗');
    }
  };

  const handleImageAnalyze = (id: string, imageUrl: string) => {
    const device = sensorData.find(s => s.id === id);
    if (device && imageUrl) {
      setImageAnalysisPanel({
        isOpen: true,
        imageUrl: imageUrl,
        imageName: device.title
      });
    }
  };

  const handleWaterQualityAnalyze = (id: string, imageUrl: string) => {
    const device = sensorData.find(s => s.id === id);
    if (device && imageUrl) {
      setWaterQualityPanel({
        isOpen: true,
        imageUrl: imageUrl,
        imageName: device.title
      });
    }
  };

  const moveCard = useCallback((dragIndex: number, hoverIndex: number) => {
    setSensorData((prevData) => {
      const newData = [...prevData];
      const [removed] = newData.splice(dragIndex, 1);
      newData.splice(hoverIndex, 0, removed);
      
      // Save new order to database
      saveCardOrder(newData);
      
      return newData;
    });
  }, []);

  const saveCardOrder = async (orderedData: SensorData[]) => {
    // Save the order to localStorage or database
    const orderMap = orderedData.map((device, index) => ({
      id: device.id,
      order: index
    }));
    localStorage.setItem('cardOrder', JSON.stringify(orderMap));
  };

  const handleSaveLogo = (logoUrl: string, platformName: string) => {
    setCustomLogo(logoUrl);
    setPlatformTitle(platformName);
    setEditedPlatformTitle(platformName);
    localStorage.setItem('customLogo', logoUrl);
    localStorage.setItem('platformTitle', platformName);
  };

  // Show login page if not logged in
  if (!isLoggedIn) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <DndProvider backend={HTML5Backend}>
      <div className="flex h-screen bg-gradient-to-br from-gray-50 to-gray-100">
        {/* Sidebar */}
        <Sidebar 
          selectedMenu={selectedMenu} 
          onMenuSelect={setSelectedMenu}
          collapsed={sidebarCollapsed}
          currentUser={currentUser}
          platformTitle={platformTitle}
          logoUrl={customLogo}
          onOpenLogoSettings={() => setLogoSettingsOpen(true)}
        />

        {/* Main Content */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Top Bar with user info */}
          <div className="bg-white shadow-md px-6 py-4 flex items-center justify-between border-b border-gray-200">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="p-2 hover:bg-gray-100 rounded-xl transition-all duration-200"
              >
                {sidebarCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
              </button>
              {isEditingTitle ? (
                <input
                  ref={platformTitleInputRef}
                  type="text"
                  value={editedPlatformTitle}
                  onChange={(e) => setEditedPlatformTitle(e.target.value)}
                  onBlur={handlePlatformTitleBlur}
                  onKeyDown={handlePlatformTitleKeyDown}
                  className="text-2xl px-3 py-1 border-2 border-green-500 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-300 bg-gradient-to-r from-blue-600 to-blue-800 bg-clip-text text-transparent min-w-[200px]"
                  placeholder="平台名稱"
                />
              ) : (
                <h1 
                  className="text-2xl bg-gradient-to-r from-blue-600 to-blue-800 bg-clip-text text-transparent cursor-pointer hover:from-green-600 hover:to-green-800 transition-all relative group px-2 py-1 rounded-lg hover:bg-green-50"
                  onDoubleClick={handlePlatformTitleDoubleClick}
                  title="雙擊編輯平台名稱"
                >
                  {platformTitle}
                  <span className="absolute -top-1 -right-1 w-2 h-2 bg-green-400 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></span>
                </h1>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-sm">{currentUser?.username || '用戶'}</p>
                <p className="text-xs text-gray-500">{currentUser?.role || '正常'}</p>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-red-500 to-red-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
              >
                <LogOut size={16} />
                登出
              </button>
            </div>
          </div>

          {/* Navigation Bar */}
          {selectedMenu === '數據監控' && (
            <div className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-3">
                <button 
                  onClick={handleRefresh}
                  className="p-2 hover:bg-blue-50 rounded-xl text-gray-600 hover:text-blue-600 transition-all"
                  title="重新載入設備資料"
                >
                  <RefreshCw size={20} />
                </button>
                <button 
                  onClick={handleAddCard}
                  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
                >
                  <Plus size={18} />
                  新增卡片
                </button>
                <button 
                  onClick={handleAddImageCard}
                  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
                  title="新增圖像監控卡片"
                >
                  <Camera size={18} />
                  新增圖片
                </button>
                <button 
                  onClick={() => setShowTestPanel(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-yellow-500 to-orange-500 text-white rounded-xl hover:shadow-lg transform hover:scale-105 transition-all duration-200"
                  title="MQTT 數據測試工具"
                >
                  <TestTube size={18} />
                  測試 MQTT
                </button>
              </div>

              <div className="flex items-center gap-6">
                <button className="text-gray-600 hover:text-blue-600 transition-colors">遙測設定</button>
                <button className="text-gray-600 hover:text-blue-600 transition-colors">平台操作</button>
                <button className="text-gray-600 hover:text-blue-600 transition-colors">項目配置</button>
              </div>

              <div className="flex items-center gap-2 text-gray-400">
                <ChevronLeft size={20} className="hover:text-gray-600 cursor-pointer transition-colors" />
                <ChevronRight size={20} className="hover:text-gray-600 cursor-pointer transition-colors" />
              </div>
            </div>
          )}

          {/* Tab Navigation */}
          {selectedMenu === '數據監控' && (
            <div className="bg-white border-b border-gray-200 px-6 shadow-sm">
              <div className="flex gap-8">
                <button className="py-3 px-4 border-b-2 border-blue-500 text-blue-600 transition-all">
                  項目
                </button>
                <button className="py-3 px-4 text-gray-600 hover:text-blue-600 border-b-2 border-transparent hover:border-blue-300 transition-all">
                  空間站寫管理
                </button>
                <button className="py-3 px-4 text-gray-600 hover:text-blue-600 border-b-2 border-transparent hover:border-blue-300 transition-all">
                  設備
                </button>
                <button className="py-3 px-4 text-gray-600 hover:text-blue-600 border-b-2 border-transparent hover:border-blue-300 transition-all">
                  運維用功能
                </button>
              </div>
            </div>
          )}

          {/* Content Area with Detail Panel */}
          <div className="flex-1 flex overflow-hidden">
            {/* Device Detail Panel */}
            {selectedDevice && (
              <DeviceDetailPanel
                isOpen={!!selectedDevice}
                onClose={() => setSelectedDevice(null)}
                deviceName={selectedDevice.title}
                deviceData={selectedDevice.deviceData}
                value={selectedDevice.value}
                unit={selectedDevice.unit}
                timestamp={selectedDevice.timestamp}
                onViewHistory={handleViewHistory}
              />
            )}

            {/* Main Content Grid */}
            {selectedMenu === '用戶管理' ? (
              <UserManagement />
            ) : selectedMenu === '角色管理' ? (
              <RoleManagement />
            ) : selectedMenu === '歷史數據' ? (
              <HistoryDataView devices={sensorData} />
            ) : selectedMenu === '平台設備' ? (
              <div className="flex-1 overflow-auto bg-gray-50 p-6">
                <div className="bg-white rounded-lg shadow p-8 text-center">
                  <h2 className="text-xl mb-4">平台設備管理</h2>
                  <p className="text-gray-600">功能開發中...</p>
                </div>
              </div>
            ) : selectedMenu === '圖標管理' ? (
              <div className="flex-1 overflow-auto bg-gray-50 p-6">
                <div className="bg-white rounded-lg shadow p-8 text-center">
                  <h2 className="text-xl mb-4">圖標管理</h2>
                  <p className="text-gray-600">功能開發中...</p>
                </div>
              </div>
            ) : selectedMenu === '平台設置' ? (
              <div className="flex-1 overflow-auto bg-gray-50 p-6">
                <div className="bg-white rounded-lg shadow p-8 text-center">
                  <h2 className="text-xl mb-4">平台設置</h2>
                  <p className="text-gray-600">功能開發中...</p>
                </div>
              </div>
            ) : selectedMenu === '總管理員' ? (
              <div className="flex-1 overflow-auto bg-gray-50 p-6">
                <div className="bg-white rounded-lg shadow p-8 text-center">
                  <h2 className="text-xl mb-4">總管理員</h2>
                  <p className="text-gray-600">功能開發中...</p>
                </div>
              </div>
            ) : selectedMenu === '異常通報' ? (
              <div className="flex-1 overflow-auto bg-gray-50">
                <AlertManagement />
              </div>
            ) : selectedMenu === 'AI預測' ? (
              <div className="flex-1 overflow-auto bg-gray-50">
                <AIPrediction />
              </div>
            ) : (
              <div className="flex-1 overflow-auto bg-gray-50 p-6">
                {isLoading ? (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
                      <p className="text-gray-600">載入設備資料中...</p>
                    </div>
                  </div>
                ) : sensorData.length === 0 ? (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center">
                      <p className="text-gray-600 mb-4">尚未新增任何設備</p>
                      <button
                        onClick={handleAddCard}
                        className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                      >
                        新增第一個設備
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {sensorData.map((sensor, index) => (
                      <DraggableCard
                        key={sensor.id}
                        id={sensor.id}
                        index={index}
                        moveCard={moveCard}
                      >
                        {sensor.type === 'image' ? (
                          <ImageUploadCard
                            id={sensor.id}
                            title={sensor.title}
                            imageUrl={sensor.imageUrl}
                            timestamp={sensor.timestamp}
                            onUpdateTitle={handleUpdateTitle}
                            onUpdateImage={handleUpdateImage}
                            onDelete={handleDeleteCard}
                            onClick={() => handleCardClick(sensor)}
                            onAnalyze={handleImageAnalyze}
                            onWaterQualityAnalyze={handleWaterQualityAnalyze}
                            isSelected={selectedDevice?.id === sensor.id}
                          />
                        ) : (
                          <DataCard
                            id={sensor.id}
                            title={sensor.title}
                            value={sensor.value}
                            unit={sensor.unit}
                            timestamp={sensor.timestamp}
                            onUpdateTitle={handleUpdateTitle}
                            onUpdateUnit={handleUpdateUnit}
                            onDelete={handleDeleteCard}
                            onClick={() => handleCardClick(sensor)}
                            isSelected={selectedDevice?.id === sensor.id}
                          />
                        )}
                      </DraggableCard>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Add Device Modal */}
        <AddDeviceModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSave={handleSaveDevice}
        />

        {/* History Chart Modal */}
        {selectedDevice && (
          <HistoryChartModal
            isOpen={isHistoryModalOpen}
            onClose={() => setIsHistoryModalOpen(false)}
            deviceId={selectedDevice.id}
            deviceName={selectedDevice.title}
            unit={selectedDevice.unit}
          />
        )}

        {/* MQTT Test Panel */}
        <MQTTTestPanel
          isOpen={showTestPanel}
          onClose={() => setShowTestPanel(false)}
          devices={sensorData}
          onDataSent={handleMQTTDataSent}
        />

        {/* Image Analysis Panel */}
        {imageAnalysisPanel.isOpen && (
          <ImageAnalysisPanel
            isOpen={imageAnalysisPanel.isOpen}
            onClose={() => setImageAnalysisPanel({ isOpen: false, imageUrl: '', imageName: '' })}
            imageUrl={imageAnalysisPanel.imageUrl}
            imageName={imageAnalysisPanel.imageName}
          />
        )}

        {/* Water Quality Panel */}
        {waterQualityPanel.isOpen && (
          <WaterQualityPanel
            isOpen={waterQualityPanel.isOpen}
            onClose={() => setWaterQualityPanel({ isOpen: false, imageUrl: '', imageName: '' })}
            imageUrl={waterQualityPanel.imageUrl}
            imageName={waterQualityPanel.imageName}
          />
        )}
        
        {/* Logo Settings */}
        <LogoSettings
          isOpen={logoSettingsOpen}
          onClose={() => setLogoSettingsOpen(false)}
          onSaveLogo={handleSaveLogo}
          currentLogo={customLogo}
          currentPlatformName={platformTitle}
        />
      </div>
    </DndProvider>
  );
}