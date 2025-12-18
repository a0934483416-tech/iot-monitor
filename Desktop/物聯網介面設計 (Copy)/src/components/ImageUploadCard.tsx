import { useState, useRef } from 'react';
import { Camera, Upload, X, Trash2, ZoomIn, Image as ImageIcon, Download, Brain, Droplet } from 'lucide-react';

interface ImageUploadCardProps {
  id: string;
  title: string;
  imageUrl?: string;
  timestamp: string;
  onUpdateTitle: (id: string, newTitle: string) => void;
  onUpdateImage: (id: string, imageUrl: string) => void;
  onDelete: (id: string) => void;
  onClick?: () => void;
  onAnalyze?: (id: string, imageUrl: string) => void;
  onWaterQualityAnalyze?: (id: string, imageUrl: string) => void;
  isSelected?: boolean;
}

export function ImageUploadCard({
  id,
  title,
  imageUrl,
  timestamp,
  onUpdateTitle,
  onUpdateImage,
  onDelete,
  onClick,
  onAnalyze,
  onWaterQualityAnalyze,
  isSelected
}: ImageUploadCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState(title);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleTitleDoubleClick = () => {
    setIsEditing(true);
  };

  const handleTitleBlur = () => {
    setIsEditing(false);
    if (editedTitle.trim() !== '' && editedTitle !== title) {
      onUpdateTitle(id, editedTitle.trim());
    } else {
      setEditedTitle(title);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleTitleBlur();
    } else if (e.key === 'Escape') {
      setEditedTitle(title);
      setIsEditing(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageFile(file);
    }
  };

  const handleImageFile = (file: File) => {
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const imageData = e.target?.result as string;
        onUpdateImage(id, imageData);
      };
      reader.readAsDataURL(file);
    } else {
      alert('請上傳圖片檔案（JPG, PNG, GIF）');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleImageFile(file);
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleDownload = () => {
    if (imageUrl) {
      const link = document.createElement('a');
      link.href = imageUrl;
      link.download = `${title}_${new Date().getTime()}.jpg`;
      link.click();
    }
  };

  const handleAnalyze = () => {
    if (imageUrl && onAnalyze) {
      onAnalyze(id, imageUrl);
    }
  };

  const handleWaterQualityAnalyze = () => {
    if (imageUrl && onWaterQualityAnalyze) {
      onWaterQualityAnalyze(id, imageUrl);
    }
  };

  return (
    <div
      className={`
        bg-white rounded-2xl shadow-lg overflow-hidden transition-all duration-300
        ${isSelected ? 'ring-4 ring-blue-400 scale-105' : 'hover:shadow-xl'}
        ${isDragging ? 'ring-4 ring-purple-400 scale-105' : ''}
      `}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
    >
      {/* Header */}
      <div className="bg-gradient-to-r from-purple-500 to-pink-500 text-white p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 flex-1">
            <Camera size={20} />
            {isEditing ? (
              <input
                ref={inputRef}
                type="text"
                value={editedTitle}
                onChange={(e) => setEditedTitle(e.target.value)}
                onBlur={handleTitleBlur}
                onKeyDown={handleTitleKeyDown}
                className="bg-white/20 text-white px-2 py-1 rounded border-2 border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-400 backdrop-blur flex-1"
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <h3
                className="flex-1 cursor-pointer hover:bg-white/10 px-2 py-1 rounded transition-colors relative group"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  handleTitleDoubleClick();
                }}
                title="雙擊編輯標題"
              >
                {title}
                <span className="absolute -top-1 -right-1 w-2 h-2 bg-blue-300 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></span>
              </h3>
            )}
          </div>
          {isHovered && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(id);
              }}
              className="p-1 hover:bg-white/20 rounded transition-colors"
              title="刪除卡片"
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Image Area */}
      <div
        className={`
          relative aspect-video bg-gradient-to-br from-gray-100 to-gray-200 
          ${!imageUrl ? 'cursor-pointer' : ''}
        `}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {imageUrl ? (
          <>
            <img
              src={imageUrl}
              alt={title}
              className="w-full h-full object-cover"
            />
            {/* Image Overlay Controls */}
            {isHovered && (
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center gap-3">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleUploadClick();
                  }}
                  className="p-3 bg-white rounded-full hover:bg-gray-100 transition-colors shadow-lg"
                  title="更換圖片"
                >
                  <Upload size={20} className="text-purple-600" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownload();
                  }}
                  className="p-3 bg-white rounded-full hover:bg-gray-100 transition-colors shadow-lg"
                  title="下載圖片"
                >
                  <Download size={20} className="text-blue-600" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAnalyze();
                  }}
                  className="p-3 bg-white rounded-full hover:bg-gray-100 transition-colors shadow-lg"
                  title="AI 圖像分析"
                >
                  <Brain size={20} className="text-green-600" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleWaterQualityAnalyze();
                  }}
                  className="p-3 bg-white rounded-full hover:bg-gray-100 transition-colors shadow-lg"
                  title="水質分析"
                >
                  <Droplet size={20} className="text-blue-600" />
                </button>
              </div>
            )}
          </>
        ) : (
          <div
            onClick={(e) => {
              e.stopPropagation();
              handleUploadClick();
            }}
            className="absolute inset-0 flex flex-col items-center justify-center text-gray-400 hover:text-purple-600 transition-colors"
          >
            <ImageIcon size={48} className="mb-3" />
            <p className="text-sm mb-1">點擊或拖曳上傳圖片</p>
            <p className="text-xs">支援 JPG, PNG, GIF</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 bg-gray-50 border-t border-gray-200">
        <div className="flex items-center justify-between text-sm text-gray-600">
          <div className="flex items-center gap-2">
            <Upload size={14} />
            <span>{imageUrl ? '已上傳' : '待上傳'}</span>
          </div>
          <span className="text-xs">{new Date(timestamp).toLocaleString('zh-TW')}</span>
        </div>
        {imageUrl && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleUploadClick();
            }}
            className="mt-3 w-full px-3 py-2 bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-lg hover:shadow-lg transition-all text-sm"
          >
            <div className="flex items-center justify-center gap-2">
              <Upload size={16} />
              更換圖片
            </div>
          </button>
        )}
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );
}