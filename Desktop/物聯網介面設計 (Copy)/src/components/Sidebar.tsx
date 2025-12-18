import { useState, useEffect } from 'react';
import { 
  Video, 
  Users, 
  Eye, 
  BarChart3, 
  Database, 
  Activity,
  ChevronDown,
  ChevronRight,
  Settings,
  Shield,
  UserCog,
  Boxes,
  Image,
  Sliders,
  User,
  ShieldCheck,
  Zap,
  LayoutDashboard,
  FileText,
  X,
  Bell,
  Brain
} from 'lucide-react';
import * as api from '../utils/api';

interface SidebarProps {
  collapsed: boolean;
  selectedMenu: string;
  onMenuSelect: (menu: string) => void;
  currentUser?: any;
  platformTitle?: string;
  logoUrl?: string;
  onOpenLogoSettings?: () => void;
}

const allMenuItems = [
  { id: '數據監控', label: '數據監控', icon: BarChart3, hasSubmenu: false },
  { id: '歷史數據', label: '歷史數據', icon: Database, hasSubmenu: false },
  { id: '統計監視', label: '統計監視', icon: Activity, hasSubmenu: false },
  { id: 'AI預測', label: 'AI預測', icon: Brain, hasSubmenu: false },
  { id: '異常通報', label: '異常通報', icon: Bell, hasSubmenu: false },
  { 
    id: '平台管理', 
    label: '平台管理', 
    icon: Settings, 
    hasSubmenu: true,
    submenuItems: [
      { id: '用戶管理', label: '用戶管理', icon: UserCog },
      { id: '角色管理', label: '角色管理', icon: ShieldCheck },
      { id: '平台設備', label: '平台設備', icon: Boxes },
      { id: '圖標管理', label: '圖標管理', icon: Image },
      { id: '平台設置', label: '平台設置', icon: Sliders },
    ]
  },
];

export function Sidebar({ collapsed, selectedMenu, onMenuSelect, currentUser, platformTitle, logoUrl, onOpenLogoSettings }: SidebarProps) {
  const [expandedMenus, setExpandedMenus] = useState<string[]>(['平台管理']);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [loadingPermissions, setLoadingPermissions] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [hoveredMenu, setHoveredMenu] = useState<string | null>(null);
  const [clickedMenu, setClickedMenu] = useState<string | null>(null);

  // Load user permissions based on their role
  useEffect(() => {
    const loadUserPermissions = async () => {
      if (!currentUser?.role) {
        setLoadingPermissions(false);
        // If no role, show all menus (default behavior)
        setUserPermissions([]);
        return;
      }

      try {
        // Get all roles
        const roles = await api.fetchRoles();
        
        // Find the role that matches the user's role
        const userRole = roles.find(role => role.name === currentUser.role);
        
        if (userRole && userRole.permissions && userRole.permissions.length > 0) {
          // User has a role with specific permissions
          setUserPermissions(userRole.permissions);
        } else {
          // No matching role found or no permissions set, show all menus
          setUserPermissions([]);
        }
      } catch (error) {
        console.error('Failed to load user permissions:', error);
        // On error, show all menus
        setUserPermissions([]);
      } finally {
        setLoadingPermissions(false);
      }
    };

    loadUserPermissions();
  }, [currentUser]);

  // Filter menu items based on permissions
  const getFilteredMenuItems = () => {
    // If no permissions set or still loading, show all menus
    if (loadingPermissions || userPermissions.length === 0) {
      return allMenuItems;
    }

    // Filter top-level menu items
    return allMenuItems.map(item => {
      if (item.hasSubmenu && item.submenuItems) {
        // Filter submenu items
        const filteredSubmenuItems = item.submenuItems.filter(subItem => 
          userPermissions.includes(subItem.id)
        );

        // Only show parent menu if it has visible submenu items
        if (filteredSubmenuItems.length > 0) {
          return {
            ...item,
            submenuItems: filteredSubmenuItems
          };
        }
        return null;
      } else {
        // Check if user has permission for this menu
        return userPermissions.includes(item.id) ? item : null;
      }
    }).filter(Boolean); // Remove null items
  };

  const menuItems = getFilteredMenuItems();

  const handleMenuClick = (menuId: string) => {
    const menuItem = menuItems.find(item => item.id === menuId);
    
    if (menuItem?.hasSubmenu) {
      // Toggle submenu expansion
      if (expandedMenus.includes(menuId)) {
        setExpandedMenus(expandedMenus.filter(id => id !== menuId));
      } else {
        setExpandedMenus([...expandedMenus, menuId]);
      }
    } else {
      // Select menu item
      onMenuSelect(menuId);
    }
  };

  const toggleSubmenu = (menuId: string) => {
    if (expandedMenus.includes(menuId)) {
      setExpandedMenus(expandedMenus.filter(id => id !== menuId));
    } else {
      setExpandedMenus([...expandedMenus, menuId]);
    }
  };

  // Check if a submenu item is selected, auto-expand its parent
  const isSubmenuItemSelected = (item: any) => {
    if (!item.submenuItems) return false;
    return item.submenuItems.some((subItem: any) => subItem.id === selectedMenu);
  };

  // Extract title and subtitle from platformTitle
  const getDisplayTitle = () => {
    // If platformTitle contains "平台", use it, otherwise use "PUYOUNG Control"
    if (platformTitle && platformTitle.trim()) {
      // Replace common patterns
      const title = platformTitle.replace(/平台$/, '').trim();
      return title || platformTitle;
    }
    return 'PUYOUNG';
  };

  const displayTitle = getDisplayTitle();

  return (
    <>
      {/* Collapsed state - only icons */}
      {collapsed && !isExpanded && (
        <div className="w-20 bg-gradient-to-b from-teal-700 via-teal-800 to-teal-900 text-white flex flex-col shadow-2xl relative">
          {/* Icon Stack */}
          <div className="flex-1 py-8 flex flex-col items-center gap-4">
            {menuItems.slice(0, 5).map((item, index) => (
              <button
                key={item.id}
                onClick={() => {
                  if (item.hasSubmenu) {
                    setIsExpanded(true);
                  } else {
                    onMenuSelect(item.id);
                  }
                }}
                className={`
                  w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300
                  ${selectedMenu === item.id || isSubmenuItemSelected(item)
                    ? 'bg-teal-400 shadow-lg scale-110' 
                    : 'bg-teal-600/50 hover:bg-teal-500 hover:scale-110'
                  }
                `}
                title={item.label}
              >
                <item.icon size={20} />
              </button>
            ))}
          </div>

          {/* User Icon at bottom */}
          <div className="p-4 flex justify-center">
            <button
              onClick={() => setIsExpanded(true)}
              className="w-12 h-12 bg-gradient-to-br from-green-400 to-teal-500 rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform duration-300"
            >
              <span className="text-white text-sm">
                {currentUser?.username?.charAt(0)?.toUpperCase() || 'U'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Expanded state - full sidebar */}
      {(!collapsed || isExpanded) && (
        <div className={`
          ${collapsed ? 'absolute left-0 top-0 bottom-0 z-50' : 'relative'}
          w-64 bg-gradient-to-b from-teal-700 via-teal-800 to-teal-900 text-white transition-all duration-300 flex flex-col shadow-2xl
        `}>
          {/* Header with close button */}
          <div className="p-6 border-b border-teal-600/30 relative">
            {collapsed && isExpanded && (
              <button
                onClick={() => setIsExpanded(false)}
                className="absolute top-4 right-4 p-1 hover:bg-teal-600/50 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            )}
            
            <div className="flex flex-col items-center gap-3">
              <div 
                className="w-16 h-16 bg-gradient-to-br from-teal-400 to-teal-500 rounded-full flex items-center justify-center shadow-lg cursor-pointer hover:scale-110 transition-transform duration-300"
                onClick={onOpenLogoSettings}
                title="點擊設定 Logo"
              >
                {logoUrl ? (
                  <img src={logoUrl} alt="Logo" className="w-full h-full object-contain rounded-full" />
                ) : (
                  <Zap size={32} className="text-white" />
                )}
              </div>
              <div className="text-center">
                <h2 className="text-lg">{displayTitle}</h2>
                <p className="text-xs text-teal-300">物聯網管理平台</p>
              </div>
            </div>
          </div>

          {/* Dashboard Button */}
          <div className="px-4 py-4">
            <button
              onClick={() => {
                onMenuSelect('數據監控');
                if (collapsed) setIsExpanded(false);
              }}
              className={`
                w-full px-4 py-3 rounded-xl flex items-center gap-3 transition-all duration-200
                ${selectedMenu === '數據監控'
                  ? 'bg-teal-400/30 text-white shadow-lg border-2 border-teal-400'
                  : 'bg-teal-600/30 text-teal-200 hover:bg-teal-500/40'
                }
              `}
            >
              <LayoutDashboard size={20} />
              <div className="text-left flex-1">
                <div className="text-sm">Dashboard</div>
                <div className="text-xs text-teal-300">設備監控</div>
              </div>
            </button>
          </div>

          {/* Menu Items */}
          <nav className="flex-1 py-2 px-4 overflow-y-auto">
            {menuItems.map((item, index) => {
              // Skip Dashboard in the list since it's shown separately
              if (item.id === '數據監控') return null;
              
              const isSelected = selectedMenu === item.id || isSubmenuItemSelected(item);
              const isHovered = hoveredMenu === item.id;
              
              return (
                <div 
                  key={item.id} 
                  className="mb-2"
                  style={{
                    animation: `slideIn 0.3s ease-out ${index * 0.1}s both`
                  }}
                >
                  <button
                    onClick={() => {
                      setClickedMenu(item.id);
                      setTimeout(() => setClickedMenu(null), 300);
                      handleMenuClick(item.id);
                      if (!item.hasSubmenu && collapsed) {
                        setIsExpanded(false);
                      }
                    }}
                    onMouseEnter={() => setHoveredMenu(item.id)}
                    onMouseLeave={() => setHoveredMenu(null)}
                    className={`
                      group relative w-full px-4 py-3 rounded-2xl flex items-center gap-3 
                      transition-all duration-300 ease-out overflow-hidden
                      ${isSelected
                        ? 'bg-white/95 text-teal-800 shadow-lg transform scale-105' 
                        : 'text-teal-100 hover:bg-teal-700/40 hover:text-white hover:scale-102 hover:translate-x-1'
                      }
                      ${clickedMenu === item.id ? 'scale-95' : ''}
                    `}
                  >
                    {/* Animated gradient background on hover */}
                    {!isSelected && (
                      <div className={`
                        absolute inset-0 bg-gradient-to-r from-teal-500/0 via-teal-400/20 to-teal-500/0
                        transition-transform duration-500
                        ${isHovered ? 'translate-x-0' : '-translate-x-full'}
                      `} />
                    )}
                    
                    {/* Icon with rotation animation */}
                    <div className={`
                      relative z-10 transition-all duration-300
                      ${isSelected ? 'rotate-[360deg]' : ''}
                      ${isHovered && !isSelected ? 'scale-110 rotate-12' : ''}
                    `}>
                      <item.icon size={20} className="flex-shrink-0" />
                    </div>
                    
                    {/* Text with slide animation */}
                    <span className={`
                      relative z-10 flex-1 text-left text-sm transition-all duration-300
                      ${isHovered && !isSelected ? 'translate-x-1' : ''}
                    `}>
                      {item.label}
                    </span>
                    
                    {/* Chevron with bounce animation */}
                    {item.hasSubmenu && (
                      <ChevronDown 
                        size={16} 
                        className={`
                          relative z-10 transition-all duration-300
                          ${expandedMenus.includes(item.id) ? 'rotate-180' : ''}
                          ${isHovered ? 'animate-bounce' : ''}
                        `}
                      />
                    )}
                    
                    {/* Active indicator line */}
                    {isSelected && (
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-teal-600 rounded-r-full animate-pulse" />
                    )}
                  </button>

                  {/* Submenu with slide-down animation */}
                  {item.hasSubmenu && expandedMenus.includes(item.id) && (
                    <div className="mt-1 ml-2 space-y-1 animate-slideDown">
                      {item.submenuItems.map((subitem, subIndex) => {
                        const isSubSelected = selectedMenu === subitem.id;
                        const isSubHovered = hoveredMenu === subitem.id;
                        
                        return (
                          <button
                            key={subitem.id}
                            onClick={() => {
                              setClickedMenu(subitem.id);
                              setTimeout(() => setClickedMenu(null), 300);
                              onMenuSelect(subitem.id);
                              if (collapsed) setIsExpanded(false);
                            }}
                            onMouseEnter={() => setHoveredMenu(subitem.id)}
                            onMouseLeave={() => setHoveredMenu(null)}
                            style={{
                              animation: `slideIn 0.3s ease-out ${subIndex * 0.05}s both`
                            }}
                            className={`
                              group relative w-full px-4 py-2.5 pl-11 rounded-xl text-left text-sm 
                              transition-all duration-300 flex items-center gap-2 overflow-hidden
                              ${isSubSelected 
                                ? 'bg-white/95 text-teal-800 shadow-md transform translate-x-1' 
                                : 'text-teal-100 hover:bg-teal-700/30 hover:text-white hover:translate-x-2'
                              }
                              ${clickedMenu === subitem.id ? 'scale-95' : ''}
                            `}
                          >
                            {/* Shimmer effect on hover */}
                            {!isSubSelected && (
                              <div className={`
                                absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent
                                transition-transform duration-700
                                ${isSubHovered ? 'translate-x-full' : '-translate-x-full'}
                              `} />
                            )}
                            
                            {/* Animated dot */}
                            <div className={`
                              relative z-10 w-1.5 h-1.5 rounded-full transition-all duration-300
                              ${isSubSelected 
                                ? 'bg-teal-600 scale-150 animate-pulse' 
                                : 'bg-teal-400/50'
                              }
                              ${isSubHovered && !isSubSelected ? 'bg-teal-300 scale-125' : ''}
                            `} />
                            
                            <span className="relative z-10">{subitem.label}</span>
                            
                            {/* Glow effect for selected item */}
                            {isSubSelected && (
                              <div className="absolute right-2 w-2 h-2 bg-teal-400 rounded-full blur-sm animate-pulse" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* User Info */}
          <div className="p-4 border-t border-teal-600/30">
            <div className="flex items-center gap-3 px-2">
              <div className="w-10 h-10 bg-gradient-to-br from-green-400 to-teal-500 rounded-full flex items-center justify-center shadow-lg">
                <span className="text-white">
                  {currentUser?.username?.charAt(0)?.toUpperCase() || 'U'}
                </span>
              </div>
              <div className="flex-1">
                <p className="text-sm text-white">{currentUser?.username || '用戶'}</p>
                <p className="text-xs text-teal-300">{currentUser?.role || '系統管理員'}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}