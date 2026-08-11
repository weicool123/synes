
import React, { useState, useRef } from 'react';
import { Scene, SceneStatus } from '../types';
import { Plus, Trash, GripHorizontal, Loader2, AlertCircle, CheckCircle, Copy, Layers } from 'lucide-react';
import { SmartImage } from './SmartImage';

interface TimelineProps {
  scenes: Scene[];
  activeSceneId: string | null;
  onSceneSelect: (id: string) => void;
  onAddScene: () => void;
  onDeleteScene?: () => void;
  onDuplicateScene?: () => void;
  onReorderScenes?: (fromIndex: number, toIndex: number) => void; 
}

const Timeline: React.FC<TimelineProps> = ({ 
    scenes, 
    activeSceneId, 
    onSceneSelect, 
    onAddScene, 
    onDeleteScene, 
    onDuplicateScene, 
    onReorderScenes,
}) => {
  // foldedToIndex represents the index of the LAST scene included in the fold stack.
  // -1 means no fold. 
  // If foldedToIndex is 2, scenes 0, 1, 2 are folded. Scene 3+ are visible.
  const [foldedToIndex, setFoldedToIndex] = useState<number>(-1);
  const longPressTimer = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  
  const activeSceneIndex = scenes.findIndex(s => s.id === activeSceneId);
  // Disable duplicate/delete if the selected scene is currently hidden in the stack
  const isSelectionHidden = activeSceneIndex !== -1 && activeSceneIndex <= foldedToIndex;

  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.setData("sceneIndex", index.toString());
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault(); // Necessary for drop to work
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const fromIndex = parseInt(e.dataTransfer.getData("sceneIndex"));
    if (!isNaN(fromIndex) && fromIndex !== targetIndex && onReorderScenes) {
        onReorderScenes(fromIndex, targetIndex);
    }
  };

  const handleLongPressStart = (index: number) => {
      longPressTimer.current = window.setTimeout(() => {
          setFoldedToIndex(index);
          if (navigator.vibrate) navigator.vibrate(50);
      }, 800);
  };

  const handleLongPressEnd = () => {
      if (longPressTimer.current) {
          clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
      }
  };

  const handleWheel = (e: React.WheelEvent) => {
      // If hardware supports native horizontal scroll (e.g. trackpad), let it happen.
      // Otherwise map vertical wheel to horizontal scroll.
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollLeft += e.deltaY;
      }
  };

  const renderStatusOverlay = (status: SceneStatus) => {
    switch (status) {
      case SceneStatus.GENERATING_VIDEO:
      case SceneStatus.GENERATING_AUDIO:
      case SceneStatus.GENERATING_IMAGE:
      case SceneStatus.ANALYZING:
        return (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px] flex flex-col items-center justify-center z-20">
            <Loader2 size={20} className="text-accent-400 animate-spin mb-1" />
            <span className="text-[10px] font-medium text-white tracking-wide">Generating</span>
          </div>
        );
      case SceneStatus.ERROR:
        return (
          <div className="absolute top-1 right-1 bg-red-500/90 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm flex items-center gap-1 z-20">
            <AlertCircle size={10} /> Error
          </div>
        );
      case SceneStatus.COMPLETED:
        return (
          <div className="absolute top-1 right-1 bg-black/60 backdrop-blur-sm text-white text-[10px] font-medium px-1.5 py-0.5 rounded border border-white/10 shadow-sm flex items-center gap-1 z-20">
            <CheckCircle size={10} className="text-green-400" /> Done
          </div>
        );
      default:
        return null;
    }
  };

  const renderSceneCard = (scene: Scene, idx: number) => {
      // Allow folding on any card except the first one (index 0)
      const canFold = idx > 0;
      // Only allow drag if not hidden (though hidden ones aren't rendered, this prop helps logic if needed)
      const isVisible = idx > foldedToIndex;

      if (!isVisible) return null;

      return (
          <div 
            key={scene.id}
            draggable={true}
            onDragStart={(e) => handleDragStart(e, idx)}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, idx)}
            onClick={() => onSceneSelect(scene.id)}
            onMouseDown={canFold ? () => handleLongPressStart(idx) : undefined}
            onMouseUp={canFold ? handleLongPressEnd : undefined}
            onMouseLeave={canFold ? handleLongPressEnd : undefined}
            onTouchStart={canFold ? () => handleLongPressStart(idx) : undefined}
            onTouchEnd={canFold ? handleLongPressEnd : undefined}
            className={`
                group relative w-40 h-28 rounded-lg border-2 cursor-pointer flex-shrink-0 overflow-hidden transition-all duration-200 select-none animate-in fade-in zoom-in-95
                ${activeSceneId === scene.id 
                    ? 'border-indigo-500 ring-2 ring-indigo-500 shadow-[0_0_15px_rgba(99,102,241,0.5)] scale-105 z-10' 
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-500 bg-gray-100 dark:bg-gray-800'}
            `}
          >
             {/* Tooltip for foldable cards */}
             {canFold && (
                 <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-black/80 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-50 shadow-sm animate-in fade-in slide-in-from-bottom-1 delay-500">
                     Long press to fold previous
                     <div className="absolute bottom-[-4px] left-1/2 -translate-x-1/2 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[4px] border-t-black/80"></div>
                 </div>
             )}

             {/* Drag Handle Overlay (Hover) */}
             <div className="absolute top-0 left-0 w-full h-6 bg-black/30 opacity-0 group-hover:opacity-100 z-30 flex items-center justify-center cursor-grab active:cursor-grabbing">
                <GripHorizontal size={14} className="text-white" />
             </div>

             {/* Thumbnail */}
             {scene.thumbnailUrl ? (
                 <SmartImage src={scene.thumbnailUrl} className="w-full h-full object-cover pointer-events-none" />
             ) : scene.referenceImageUrl ? (
                 <div className="w-full h-full relative">
                    <SmartImage src={scene.referenceImageUrl} className="w-full h-full object-cover opacity-50 pointer-events-none" />
                    <div className="absolute inset-0 flex items-center justify-center">
                        <span className="text-[10px] bg-black/50 px-1 rounded text-white">IMG REF</span>
                    </div>
                 </div>
             ) : (
                 <div className="w-full h-full flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-600 text-xs p-2 text-center pointer-events-none">
                    {scene.scriptText ? scene.scriptText.substring(0, 20) + (scene.scriptText.length > 20 ? '...' : '') : 'Empty Scene'}
                 </div>
             )}

             {/* Status Overlay */}
             {renderStatusOverlay(scene.status)}

             {/* Bottom Progress Bar for Generating States */}
             {(scene.status === SceneStatus.GENERATING_VIDEO || scene.status === SceneStatus.GENERATING_IMAGE || scene.status === SceneStatus.ANALYZING) && (
                 <div className="absolute bottom-0 left-0 w-full h-1 bg-gray-700 z-40">
                      <div className="h-full bg-indigo-500 animate-pulse w-full origin-left"></div>
                 </div>
             )}

             {/* Number Badge */}
             <div className="absolute bottom-0 left-0 w-full h-6 bg-white/90 dark:bg-black/70 backdrop-blur-sm flex items-center justify-between px-2 pointer-events-none z-20">
                <span className="text-indigo-700 dark:text-indigo-400 text-xs font-bold">{idx + 1}</span>
                <span className="text-[10px] text-gray-600 dark:text-gray-400">{scene.duration}s</span>
             </div>
          </div>
      );
  };

  return (
    <div className="h-48 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 flex flex-col transition-colors duration-200">
      
      {/* Timeline Toolbar */}
      <div className="h-10 bg-gray-50 dark:bg-gray-850 border-b border-gray-200 dark:border-gray-800 flex items-center px-4 gap-2 justify-between">
        <div className="flex items-center gap-2">
            <button 
                onClick={onAddScene}
                className="text-xs px-3 py-1.5 rounded flex items-center gap-1 transition bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm hover:shadow-md"
            >
                <Plus size={14} /> Add Shot
            </button>
            <div className="w-px h-4 bg-gray-300 dark:bg-gray-700 mx-1"></div>
             <button 
                onClick={onDuplicateScene}
                disabled={!activeSceneId || isSelectionHidden}
                className={`
                    text-xs px-3 py-1.5 rounded flex items-center gap-1 transition border
                    ${!activeSceneId || isSelectionHidden
                        ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 border-transparent cursor-not-allowed' 
                        : 'bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'}
                `}
                title="Duplicate Selected Scene"
            >
                <Copy size={14} /> Duplicate
            </button>
            <button 
                onClick={onDeleteScene}
                disabled={!activeSceneId || isSelectionHidden}
                className={`
                    text-xs px-3 py-1.5 rounded flex items-center gap-1 transition border
                    ${!activeSceneId || isSelectionHidden
                        ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600 border-transparent cursor-not-allowed' 
                        : 'bg-gray-200 dark:bg-gray-700 hover:bg-red-100 dark:hover:bg-red-900/50 text-gray-700 dark:text-gray-300 hover:text-red-600 dark:hover:text-red-400 border-gray-300 dark:border-gray-600 hover:border-red-200 dark:hover:border-red-800'}
                `}
            >
                <Trash size={14} /> Delete
            </button>
        </div>
        
        <div className="flex items-center gap-3">
             <span className="text-xs text-gray-400 hidden md:inline border-l border-gray-300 dark:border-gray-700 pl-3">Drag to reorder scenes</span>
        </div>
      </div>

      {/* Scrubber / Cards Area */}
      <div 
        ref={scrollContainerRef}
        onWheel={handleWheel}
        className="flex-1 overflow-x-auto p-4 flex gap-3 items-center transition-all duration-500"
      >
        
        {/* Render Stack Card if scenes are folded */}
        {foldedToIndex > -1 && (
            <div className="flex items-center gap-3 animate-in fade-in duration-300">
                {/* Collapsed Stack Card */}
                <div
                    onClick={() => setFoldedToIndex(-1)}
                    className="w-40 h-28 rounded-lg border-2 border-gray-300 dark:border-gray-700 bg-gray-200 dark:bg-gray-800 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-300 dark:hover:bg-gray-700 transition-all relative group shadow-[4px_4px_0px_0px_rgba(0,0,0,0.15)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,0.1)] active:shadow-none active:translate-x-[2px] active:translate-y-[2px]"
                >
                    {/* Visual stack effect using pseudo-elements manually simulated with divs for cleaner control */}
                    <div className="absolute inset-0 border-2 border-gray-300 dark:border-gray-700 rounded-lg transform translate-x-1 translate-y-1 -z-10 bg-gray-100 dark:bg-gray-800"></div>
                    <div className="absolute inset-0 border-2 border-gray-300 dark:border-gray-700 rounded-lg transform translate-x-2 translate-y-2 -z-20 bg-gray-100 dark:bg-gray-800"></div>
                    
                    <Layers size={24} className="text-gray-500 mb-2 group-hover:scale-110 transition-transform" />
                    {/* Shows count of hidden scenes */}
                    <span className="text-xs font-bold text-gray-600 dark:text-gray-300">{foldedToIndex + 1} Scenes</span>
                    <span className="text-[10px] text-gray-400 mt-1">Tap to Expand</span>
                </div>
            </div>
        )}

        {/* Empty State */}
        {scenes.length === 0 && (
            <div className="text-gray-500 dark:text-gray-600 text-sm italic ml-4">No scenes. Analyze a script or click Add Shot to begin.</div>
        )}
        
        {/* Render Visible Scenes */}
        {scenes.map((scene, idx) => renderSceneCard(scene, idx))}
        
        {/* Ghost card for adding - ALWAYS VISIBLE */}
        <div 
            onClick={onAddScene}
            className="w-40 h-28 rounded-lg border-2 border-gray-300 dark:border-gray-800 border-dashed flex items-center justify-center text-gray-400 dark:text-gray-600 hover:text-gray-600 dark:hover:text-gray-400 hover:border-gray-400 dark:hover:border-gray-600 cursor-pointer transition flex-shrink-0 animate-in fade-in"
            title="Add new shot"
        >
            <Plus size={24} />
        </div>

      </div>
    </div>
  );
};

export default Timeline;
