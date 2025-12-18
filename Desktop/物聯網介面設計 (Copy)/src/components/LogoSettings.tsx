import { useState, useRef } from 'react';
import { X, Upload, RotateCcw, Image as ImageIcon, Check } from 'lucide-react';

interface LogoSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveLogo: (logoUrl: string, platformName: string) => void;
  currentLogo?: string;
  currentPlatformName?: string;
}

export function LogoSettings({ 
  isOpen, 
  onClose, 
  onSaveLogo, 
  currentLogo = '',
  currentPlatformName = 'PUYOUNG平台'
}: LogoSettingsProps) {
  const [logoPreview, setLogoPreview] = useState<string>(currentLogo);
  const [platformName, setPlatformName] = useState<string>(currentPlatformName);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (file: File) => {
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        setLogoPreview(result);
      };
      reader.readAsDataURL(file);
    } else {
      alert('請上傳圖片檔案（JPG、PNG、GIF 等）');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileSelect(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const file = e.dataTransfer.files[0];
    if (file) {
      handleFileSelect(file);
    }
  };

  const handleReset = () => {
    // 恢復預設 Logo
    const defaultLogo = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8Y2lyY2xlIGN4PSIzMiIgY3k9IjMyIiByPSIzMiIgZmlsbD0idXJsKCNncmFkaWVudDApIi8+CiAgPHBhdGggZD0iTTMyIDEyTDI0IDMySDMyTDI4IDUyTDQwIDI4SDMyTDM2IDEySDMyWiIgZmlsbD0id2hpdGUiLz4KICA8ZGVmcz4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iZ3JhZGllbnQwIiB4MT0iMCIgeTE9IjAiIHgyPSI2NCIgeTI9IjY0IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CiAgICAgIDxzdG9wIG9mZnNldD0iMCIgc3RvcC1jb2xvcj0iIzE0YjhhNiIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwZDk0ODgiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgPC9kZWZzPgo8L3N2Zz4=';
    setLogoPreview(defaultLogo);
    setPlatformName('PUYOUNG平台');
  };

  const handleSave = () => {
    onSaveLogo(logoPreview, platformName);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-purple-600 text-white p-6 rounded-t-2xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur">
              <ImageIcon size={24} />
            </div>
            <div>
              <h2 className="text-2xl">Logo 與平台設定</h2>
              <p className="text-sm opacity-90">自訂您的平台外觀</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/20 rounded-lg transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Platform Name */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              平台名稱
            </label>
            <input
              type="text"
              value={platformName}
              onChange={(e) => setPlatformName(e.target.value)}
              placeholder="輸入平台名稱"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          {/* Logo Preview */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Logo 預覽
            </label>
            <div className="flex items-center gap-6 p-6 bg-gray-50 rounded-lg border border-gray-200">
              {/* Preview */}
              <div className="flex-shrink-0">
                <div className="w-24 h-24 bg-white rounded-xl shadow-lg flex items-center justify-center overflow-hidden border-2 border-gray-300">
                  {logoPreview ? (
                    <img 
                      src={logoPreview} 
                      alt="Logo" 
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <ImageIcon size={48} className="text-gray-400" />
                  )}
                </div>
              </div>

              {/* Info */}
              <div className="flex-1">
                <h3 className="font-semibold text-lg mb-1">{platformName || '平台名稱'}</h3>
                <p className="text-sm text-gray-500">這是您的 Logo 在系統中的顯示效果</p>
                <div className="mt-3 flex items-center gap-2">
                  <div className="px-3 py-1 bg-blue-100 text-blue-700 text-xs rounded-full">
                    側邊欄顯示
                  </div>
                  <div className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">
                    頂部欄顯示
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Upload Area */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              上傳 Logo
            </label>
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all ${
                isDragging 
                  ? 'border-blue-500 bg-blue-50' 
                  : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'
              }`}
            >
              <Upload size={48} className="mx-auto mb-4 text-gray-400" />
              <p className="text-gray-700 mb-2">
                <span className="font-semibold text-blue-600">點擊上傳</span> 或拖曳圖片到此處
              </p>
              <p className="text-sm text-gray-500">
                支援 JPG、PNG、GIF、SVG 格式，建議大小 200×200 px
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileInputChange}
                className="hidden"
              />
            </div>
          </div>

          {/* Tips */}
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <h4 className="font-semibold text-yellow-800 mb-2 flex items-center gap-2">
              <span>💡</span> Logo 設計建議
            </h4>
            <ul className="text-sm text-yellow-700 space-y-1 ml-6">
              <li>• 使用正方形或圓形設計</li>
              <li>• 背景建議使用透明或純色</li>
              <li>• 圖案簡潔明瞭，避免過於複雜</li>
              <li>• 建議尺寸：200×200 px 至 512×512 px</li>
              <li>• 檔案大小建議不超過 500KB</li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-gray-50 border-t border-gray-200 p-4 rounded-b-2xl flex items-center justify-between">
          <button
            onClick={handleReset}
            className="flex items-center gap-2 px-4 py-2 text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <RotateCcw size={18} />
            恢復預設
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:shadow-lg transition-all"
            >
              <Check size={18} />
              儲存設定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}