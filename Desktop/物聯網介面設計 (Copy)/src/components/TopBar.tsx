import { 
  Bell, 
  Download, 
  Maximize2,
  ChevronDown,
  Settings 
} from 'lucide-react';

interface TopBarProps {
  platformName?: string;
  logoUrl?: string;
  onOpenLogoSettings?: () => void;
}

export function TopBar({ 
  platformName = 'PUYOUNG平台', 
  logoUrl,
  onOpenLogoSettings 
}: TopBarProps) {
  return (
    <div className="bg-[#2c3e50] text-white px-6 py-3 flex items-center justify-between">
      {/* Left Section */}
      <div className="flex items-center gap-4">
        {logoUrl && (
          <div className="w-10 h-10 bg-white/10 rounded-lg flex items-center justify-center overflow-hidden backdrop-blur">
            <img src={logoUrl} alt="Logo" className="w-full h-full object-contain" />
          </div>
        )}
        <h1 
          className="text-lg cursor-pointer hover:text-blue-300 transition-colors flex items-center gap-2" 
          onClick={onOpenLogoSettings}
          title="點擊設定 Logo 和平台名稱"
        >
          {platformName}
          {onOpenLogoSettings && (
            <Settings size={16} className="opacity-0 group-hover:opacity-100 hover:opacity-100 transition-opacity" />
          )}
        </h1>
        <div className="flex items-center gap-2 ml-4">
          <button className="p-1 hover:bg-gray-700 rounded">
            <span className="text-sm">☰</span>
          </button>
          <button className="p-1 hover:bg-gray-700 rounded">
            <span className="text-sm">↻</span>
          </button>
          <button className="flex items-center gap-1 px-2 py-1 hover:bg-gray-700 rounded">
            <span className="text-sm">大樓</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {/* Right Section */}
      <div className="flex items-center gap-4">
        <button className="relative p-2 hover:bg-gray-700 rounded">
          <Bell size={20} />
          <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span>
        </button>
        <button className="p-2 hover:bg-gray-700 rounded">
          <Download size={20} />
        </button>
        <button className="p-2 hover:bg-gray-700 rounded">
          <Maximize2 size={20} />
        </button>
        <div className="flex items-center gap-2 ml-2">
          <span className="text-sm">轉換用戶</span>
          <button className="flex items-center gap-1 hover:bg-gray-700 px-2 py-1 rounded">
            <span className="text-sm">anderson81@gmail.com</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}