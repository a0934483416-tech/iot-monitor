import { useState, useRef, useEffect } from 'react';
import { X, Trash2, Clock } from 'lucide-react';

interface DataCardProps {
  id: string;
  title: string;
  value: string;
  unit?: string;
  timestamp: string;
  onUpdateTitle: (id: string, newTitle: string) => void;
  onUpdateUnit?: (id: string, newUnit: string) => void;
  onDelete: (id: string) => void;
  onClick?: () => void;
  isSelected?: boolean;
}

export function DataCard({ 
  id, 
  title, 
  value, 
  unit, 
  timestamp, 
  onUpdateTitle, 
  onUpdateUnit,
  onDelete, 
  onClick,
  isSelected 
}: DataCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState(title);
  const [isEditingUnit, setIsEditingUnit] = useState(false);
  const [editedUnit, setEditedUnit] = useState(unit || '');
  const inputRef = useRef<HTMLInputElement>(null);
  const unitInputRef = useRef<HTMLInputElement>(null);
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  useEffect(() => {
    if (isEditingUnit && unitInputRef.current) {
      unitInputRef.current.focus();
      unitInputRef.current.select();
    }
  }, [isEditingUnit]);

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsEditing(true);
  };

  const handleBlur = () => {
    setIsEditing(false);
    if (editedTitle.trim() !== '') {
      onUpdateTitle(id, editedTitle.trim());
    } else {
      setEditedTitle(title);
    }
  };

  const handleUnitBlur = () => {
    setIsEditingUnit(false);
    if (onUpdateUnit) {
      onUpdateUnit(id, editedUnit.trim());
    }
  };

  const handleUnitDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onUpdateUnit) {
      setIsEditingUnit(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleBlur();
    } else if (e.key === 'Escape') {
      setEditedTitle(title);
      setIsEditing(false);
    }
  };

  const handleCardClick = () => {
    if (!isEditing && onClick) {
      onClick();
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete(id);
  };

  return (
    <div
      className={`
        relative p-6 bg-white rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-300 cursor-pointer 
        border-2 group
        ${isSelected ? 'border-blue-500 ring-4 ring-blue-100' : 'border-transparent hover:border-blue-300'}
        transform hover:-translate-y-1
      `}
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Delete Button */}
      {isHovered && (
        <button
          onClick={handleDelete}
          className="absolute top-3 right-3 p-2 bg-red-500 text-white rounded-xl hover:bg-red-600 transition-all duration-200 transform hover:scale-110 shadow-lg"
        >
          <Trash2 size={16} />
        </button>
      )}

      {/* Title */}
      {isEditing ? (
        <input
          ref={inputRef}
          type="text"
          value={editedTitle}
          onChange={(e) => setEditedTitle(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleBlur();
            if (e.key === 'Escape') setIsEditing(false);
          }}
          className="w-full mb-4 px-3 py-2 border-2 border-blue-500 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-300"
        />
      ) : (
        <h3
          className="mb-4 text-gray-700 group-hover:text-blue-600 transition-colors duration-200"
          onDoubleClick={() => setIsEditing(true)}
        >
          {title}
        </h3>
      )}

      {/* Value Display */}
      <div className="flex items-baseline gap-2 mb-4">
        <span className="text-4xl bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
          {value}
        </span>
        {isEditingUnit ? (
          <input
            ref={unitInputRef}
            type="text"
            value={editedUnit}
            onChange={(e) => setEditedUnit(e.target.value)}
            onBlur={handleUnitBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleUnitBlur();
              if (e.key === 'Escape') {
                setEditedUnit(unit || '');
                setIsEditingUnit(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-20 px-2 py-1 text-xl border-2 border-purple-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-300"
            placeholder="單位"
          />
        ) : (
          unit && (
            <span 
              className="text-xl text-gray-500 hover:text-purple-600 transition-colors cursor-pointer relative group/unit"
              onDoubleClick={handleUnitDoubleClick}
              title="雙擊編輯單位"
            >
              {unit}
              {onUpdateUnit && (
                <span className="absolute -top-1 -right-1 w-2 h-2 bg-purple-400 rounded-full opacity-0 group-hover/unit:opacity-100 transition-opacity"></span>
              )}
            </span>
          )
        )}
      </div>

      {/* Timestamp */}
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Clock size={14} />
        <span>{timestamp}</span>
      </div>

      {/* Decorative gradient bar */}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 to-purple-500 rounded-b-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
    </div>
  );
}