import React, { useRef } from 'react'
import { useDrag, useDrop } from 'react-dnd'
import type { Identifier, XYCoord } from 'dnd-core'
import { motion } from 'motion/react'
import { 
  Wifi, 
  WifiOff, 
  Clock, 
  MoreVertical, 
  Cpu,
  GripVertical
} from 'lucide-react'

interface Device {
  id: string
  name: string
  sn: string
  unit: string
  uploadInterval: number
  uploadCycle?: number
  group: string
  storageMode: 'realtime' | 'interval'
  created_at: string
  value?: string
  lastUpdate?: string
  isOnline?: boolean
}

interface DragItem {
  index: number
  id: string
  type: string
}

interface DraggableDeviceCardProps {
  device: Device
  index: number
  isOnline: boolean
  isWaiting: boolean
  isAbnormal: boolean
  formatTimestamp: (timestamp: string | null) => string
  handleDeviceDoubleClick: (device: Device) => void
  handleDeviceKeyDown: (e: React.KeyboardEvent, device: Device) => void
  handleUpdateDeviceName: (device: Device) => void
  handleOpenChart: (device: Device, e: React.MouseEvent) => void
  editingDeviceId: string | null
  editingDeviceName: string
  setEditingDeviceName: (name: string) => void
  deviceNameInputRef: React.RefObject<HTMLInputElement>
  moveCard: (dragIndex: number, hoverIndex: number) => void
}

const ItemType = 'DEVICE_CARD'

export function DraggableDeviceCard({
  device,
  index,
  isOnline,
  isWaiting,
  isAbnormal,
  formatTimestamp,
  handleDeviceDoubleClick,
  handleDeviceKeyDown,
  handleUpdateDeviceName,
  handleOpenChart,
  editingDeviceId,
  editingDeviceName,
  setEditingDeviceName,
  deviceNameInputRef,
  moveCard
}: DraggableDeviceCardProps) {
  const ref = useRef<HTMLDivElement>(null)

  const [{ handlerId }, drop] = useDrop<
    DragItem,
    void,
    { handlerId: Identifier | null }
  >({
    accept: ItemType,
    collect(monitor) {
      return {
        handlerId: monitor.getHandlerId(),
      }
    },
    hover(item: DragItem, monitor) {
      if (!ref.current) {
        return
      }
      const dragIndex = item.index
      const hoverIndex = index

      // Don't replace items with themselves
      if (dragIndex === hoverIndex) {
        return
      }

      // Determine rectangle on screen
      const hoverBoundingRect = ref.current?.getBoundingClientRect()

      // Get vertical middle
      const hoverMiddleY =
        (hoverBoundingRect.bottom - hoverBoundingRect.top) / 2

      // Determine mouse position
      const clientOffset = monitor.getClientOffset()

      // Get pixels to the top
      const hoverClientY = (clientOffset as XYCoord).y - hoverBoundingRect.top

      // Only perform the move when the mouse has crossed half of the items height
      // When dragging downwards, only move when the cursor is below 50%
      // When dragging upwards, only move when the cursor is above 50%

      // Dragging downwards
      if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) {
        return
      }

      // Dragging upwards
      if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) {
        return
      }

      // Time to actually perform the action
      moveCard(dragIndex, hoverIndex)

      // Note: we're mutating the monitor item here!
      // Generally it's better to avoid mutations,
      // but it's good here for the sake of performance
      // to avoid expensive index searches.
      item.index = hoverIndex
    },
  })

  const [{ isDragging }, drag, preview] = useDrag({
    type: ItemType,
    item: () => {
      return { id: device.id, index }
    },
    collect: (monitor: any) => ({
      isDragging: monitor.isDragging(),
    }),
  })

  preview(drop(ref))

  return (
    <motion.div
      ref={ref}
      data-handler-id={handlerId}
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ 
        opacity: isDragging ? 0.5 : 1, 
        scale: isDragging ? 1.05 : 1, 
        y: 0 
      }}
      transition={{ 
        duration: 0.3, 
        type: "spring",
        stiffness: 100
      }}
      whileHover={{ 
        scale: isDragging ? 1.05 : 1.02, 
        y: isDragging ? 0 : -8,
        transition: { duration: 0.2 }
      }}
      className={`rounded-2xl p-4 shadow-sm border relative group transition-all duration-300 cursor-move ${ 
        isAbnormal
          ? 'bg-gradient-to-br from-red-50 via-white to-red-50 border-red-300 shadow-red-200/50 hover:shadow-red-300/60 hover:shadow-xl'
          : 'bg-white border-slate-100 shadow-slate-200/50 hover:shadow-slate-300/70 hover:shadow-xl'
      }`}
    >
      {/* Drag Handle */}
      <div 
        ref={drag}
        className="absolute top-2 left-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="w-4 h-4 text-slate-300 hover:text-teal-500" />
      </div>

      {/* Status Badge with Animation */}
      <motion.div 
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="absolute top-3 right-3"
      >
        <motion.span 
          animate={isOnline && !isWaiting ? {
            boxShadow: [
              '0 0 0 0 rgba(16, 185, 129, 0.4)',
              '0 0 0 8px rgba(16, 185, 129, 0)',
            ]
          } : {}}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            repeatType: "loop"
          }}
          className={`flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border shadow-sm ${
            isWaiting
              ? 'bg-slate-50 text-slate-400 border-slate-200'
              : isOnline 
                ? 'bg-emerald-50 text-emerald-600 border-emerald-100 shadow-emerald-100/50'
                : 'bg-red-50 text-red-600 border-red-100 shadow-red-100/50'
          }`}>
          <motion.div
            animate={{ rotate: isOnline && !isWaiting ? 360 : 0 }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          >
            {isWaiting ? (
              <WifiOff className="w-3 h-3" />
            ) : isOnline ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
          </motion.div>
          {isWaiting ? '等待中' : isOnline ? 'ONLINE' : 'OFFLINE'}
        </motion.span>
      </motion.div>

      {/* Device Icon with Pulse Animation */}
      <div className="flex items-center gap-3 mb-4">
        <motion.div 
          whileHover={{ rotate: [0, -10, 10, -10, 0] }}
          transition={{ duration: 0.5 }}
          className={`relative w-11 h-11 rounded-xl flex items-center justify-center shadow-lg transition-all duration-300 ${
            isWaiting
              ? 'bg-gradient-to-br from-slate-400 via-slate-500 to-slate-600 shadow-slate-500/30 group-hover:shadow-slate-500/40'
              : isOnline
                ? 'bg-gradient-to-br from-teal-500 via-teal-600 to-emerald-600 shadow-teal-500/30 group-hover:shadow-xl group-hover:shadow-teal-500/40'
                : 'bg-gradient-to-br from-red-400 via-red-500 to-red-600 shadow-red-500/30 group-hover:shadow-red-500/40'
          }`}>
          <div className="absolute inset-0 bg-white/10 rounded-xl"></div>
          <motion.div
            animate={isOnline && !isWaiting ? {
              scale: [1, 1.1, 1],
            } : {}}
            transition={{
              duration: 2,
              repeat: Infinity,
              repeatType: "loop"
            }}
          >
            <Cpu className="w-6 h-6 text-white relative z-10" />
          </motion.div>
          <motion.div 
            animate={isOnline && !isWaiting ? {
              scale: [1, 1.2, 1],
              opacity: [1, 0.8, 1]
            } : {}}
            transition={{
              duration: 1.5,
              repeat: Infinity,
              repeatType: "loop"
            }}
            className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-white shadow-sm ${
              isWaiting ? 'bg-slate-400' : isOnline ? 'bg-emerald-400' : 'bg-red-400'
            }`}
          />
        </motion.div>
        <div className="flex-1">
          {editingDeviceId === device.id ? (
            <input
              ref={deviceNameInputRef}
              type="text"
              value={editingDeviceName}
              onChange={(e) => setEditingDeviceName(e.target.value)}
              onBlur={() => handleUpdateDeviceName(device)}
              onKeyDown={(e) => handleDeviceKeyDown(e, device)}
              className="font-bold text-slate-800 text-base leading-tight w-full px-2 py-1 border-2 border-teal-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-300"
            />
          ) : (
            <motion.h3 
              whileHover={{ x: 5 }}
              onDoubleClick={() => handleDeviceDoubleClick(device)}
              className="font-bold text-slate-800 text-base leading-tight group-hover:text-teal-600 transition-colors cursor-pointer"
            >
              {device.name}
            </motion.h3>
          )}
          <div className="text-xs text-slate-400 mt-0.5 font-mono">SN: {device.sn}</div>
        </div>
      </div>

      {/* Value Display with Animation */}
      <motion.div 
        className="flex items-baseline gap-1 mb-4 pl-0.5"
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
      >
        <motion.span 
          key={device.value}
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className={`text-4xl font-bold tracking-tighter ${
            isWaiting ? 'text-slate-300' : isOnline ? 'text-slate-800' : 'text-red-400'
          }`}>
          {isWaiting ? '--' : device.value}
        </motion.span>
        <span className="text-lg text-slate-400 font-medium">{device.unit}</span>
      </motion.div>

      {/* Footer with Timestamp */}
      <div className="flex items-center justify-between pt-3 border-t border-slate-50">
        <div className="flex items-center gap-2 text-xs text-slate-400 font-medium font-mono">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
          >
            <Clock className="w-3.5 h-3.5" />
          </motion.div>
          {formatTimestamp(device.lastUpdate)}
        </div>
        <motion.button 
          whileHover={{ scale: 1.2, rotate: 90 }}
          whileTap={{ scale: 0.9 }}
          onClick={(e) => handleOpenChart(device, e)}
          className="p-1.5 text-slate-300 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
          title="查看數據曲線"
        >
          <MoreVertical className="w-4 h-4" />
        </motion.button>
      </div>
    </motion.div>
  )
}