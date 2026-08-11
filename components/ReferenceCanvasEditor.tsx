
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
    X, Check, Move, Type, Image as ImageIcon, Layers, Eye, EyeOff, Lock, Unlock, 
    Trash2, ZoomIn, ZoomOut, RotateCcw, MousePointer, 
    ArrowUp, ArrowDown, Grid, Smartphone, Monitor, Undo2, Redo2
} from 'lucide-react';
import { CanvasElement, Character, SceneLocation } from '../types';
import { SmartImage } from './SmartImage';
import { cloudService } from '../services/cloudService';

interface ReferenceCanvasEditorProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (dataUrl: string) => void;
    characters: Character[];
    locations: SceneLocation[];
    involvedCharacterIds: string[]; // IDs of characters in this scene
    locationIds: string[]; // IDs of locations in this scene
    initialImage?: string; // Existing reference image
    aspectRatio: string;
    language?: 'en' | 'zh';
    onUpdateCharacter?: (id: string, updates: any) => void;
}

const ReferenceCanvasEditor: React.FC<ReferenceCanvasEditorProps> = ({
    isOpen,
    onClose,
    onSave,
    characters,
    locations,
    involvedCharacterIds,
    locationIds,
    initialImage,
    aspectRatio,
    language = 'en',
    onUpdateCharacter
}) => {
    // --- Canvas State ---
    const [elements, setElements] = useState<CanvasElement[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [zoom, setZoom] = useState(0.5);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [canvasSize, setCanvasSize] = useState({ width: 1920, height: 1080 }); // Default 16:9
    const [currentRatio, setCurrentRatio] = useState(aspectRatio); // Track active ratio
    const [tool, setTool] = useState<'select' | 'hand' | 'text'>('select');
    
    // --- History State (Undo/Redo) ---
    const [history, setHistory] = useState<CanvasElement[][]>([]);
    const [historyIndex, setHistoryIndex] = useState(-1);

    // Layer Dragging State
    const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
    
    // Initialization State
    const [isViewInitialized, setIsViewInitialized] = useState(false);

    // Canvas Refs
    const containerRef = useRef<HTMLDivElement>(null);
    const panStart = useRef<{ x: number, y: number } | null>(null);
    const dragStart = useRef<{ x: number, y: number } | null>(null);
    const elementStart = useRef<{ x: number, y: number, w: number, h: number } | null>(null);
    
    const [isDraggingElement, setIsDraggingElement] = useState(false);
    const [isResizing, setIsResizing] = useState<string | null>(null); // Handle ID (e.g. 'se', 'nw')

    // --- History Operations ---
    const pushHistory = (newElements: CanvasElement[]) => {
        const newHistory = history.slice(0, historyIndex + 1);
        newHistory.push(JSON.parse(JSON.stringify(newElements))); // Deep copy
        setHistory(newHistory);
        setHistoryIndex(newHistory.length - 1);
    };

    const handleUndo = () => {
        if (historyIndex > 0) {
            const newIndex = historyIndex - 1;
            setHistoryIndex(newIndex);
            setElements(JSON.parse(JSON.stringify(history[newIndex])));
        }
    };

    const handleRedo = () => {
        if (historyIndex < history.length - 1) {
            const newIndex = historyIndex + 1;
            setHistoryIndex(newIndex);
            setElements(JSON.parse(JSON.stringify(history[newIndex])));
        }
    };

    // Helper: Update elements AND push to history (for discrete actions)
    const updateAndSave = (newElements: CanvasElement[]) => {
        setElements(newElements);
        pushHistory(newElements);
    };

    // --- Init Logic (Data) ---
    useEffect(() => {
        if (isOpen) {
            setIsViewInitialized(false); // Reset view init

            // 1. Calculate Canvas Size based on Aspect Ratio
            let w = 1920, h = 1080;
            if (aspectRatio === '9:16') { w = 1080; h = 1920; }
            else if (aspectRatio === '1:1') { w = 1080; h = 1080; }
            else if (aspectRatio === '4:3') { w = 1440; h = 1080; }
            setCanvasSize({ width: w, height: h });
            setCurrentRatio(aspectRatio);
            
            // 2. Auto-Layout Logic (Collage)
            const newElements: CanvasElement[] = [];
            let zCounter = 1;

            // Background (White)
            newElements.push({
                id: 'bg-white',
                type: 'image',
                x: 0, y: 0, width: w, height: h,
                content: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', // White pixel placeholder
                opacity: 1, visible: true, locked: true, zIndex: 0, label: language === 'zh' ? '白色背景' : 'White Background',
                style: { backgroundColor: '#ffffff' }
            });

            // Layout Constants
            const margin = 40;
            const topHeight = h * 0.55;
            
            // A. Location (Top Section)
            const activeLocs = locations.filter(l => locationIds.includes(l.id) && l.imageUrl);
            
            if (activeLocs.length > 0) {
                const locCount = activeLocs.length;
                
                const totalMargin = margin * (locCount + 1);
                const availableWidth = w - totalMargin;
                const locW = availableWidth / locCount;
                const locH = topHeight - margin * 2; // Keep some padding

                activeLocs.forEach((loc, index) => {
                    const xPos = margin + index * (locW + margin);
                    const yPos = margin;

                    // Image
                    newElements.push({
                        id: `loc-img-${loc.id}`,
                        type: 'image',
                        x: xPos, 
                        y: yPos,
                        width: locW, 
                        height: locH,
                        content: loc.imageUrl!,
                        opacity: 1, visible: true, locked: false, zIndex: zCounter++,
                        label: loc.name
                    });

                    // Label
                    newElements.push({
                        id: `loc-txt-${loc.id}`,
                        type: 'text',
                        x: xPos,
                        y: yPos + locH + 10,
                        width: locW,
                        height: 40,
                        content: `${loc.name} ${language === 'zh' ? '场景参考' : 'Location Ref'}`,
                        opacity: 1, visible: true, locked: false, zIndex: zCounter++,
                        label: `${loc.name} Label`,
                        style: { color: '#000000', fontSize: locCount > 1 ? 24 : 32, fontWeight: 'bold', textAlign: 'center' }
                    });
                });
            } else if (initialImage) {
                 // Fallback to existing ref image if no structured data
                 newElements.push({
                    id: `bg-init-${Date.now()}`,
                    type: 'image',
                    x: 0, y: 0, width: w, height: h,
                    content: initialImage,
                    opacity: 1, visible: true, locked: true, zIndex: 0,
                    label: 'Initial Reference'
                });
            }

            // B. Characters (Bottom Row)
            const activeChars = characters.filter(c => involvedCharacterIds.includes(c.id) && c.imageUrl);
            
            if (activeChars.length > 0) {
                // Strict 1/4 Width Logic
                const charW = w / 4; 
                // Maintain 16:9 aspect ratio
                const charH = charW * (9 / 16); 
                
                // Position at the bottom with margin
                const startY = h - charH - margin - 60; // Extra space for labels

                // Center the group horizontally
                const totalGroupWidth = activeChars.length * charW + (activeChars.length - 1) * margin;
                const startX = (w - totalGroupWidth) / 2;

                activeChars.forEach((char, idx) => {
                    const currentX = startX + (idx * (charW + margin));
                    
                    // Image
                    newElements.push({
                        id: `char-img-${char.id}`, // Use character ID for persistent reference
                        type: 'image',
                        x: currentX,
                        y: startY,
                        width: charW,
                        height: charH,
                        content: char.imageUrl!,
                        opacity: 1, visible: true, locked: false, zIndex: zCounter++,
                        label: char.name,
                        style: { 
                            backgroundColor: '#f3f4f6', // Light gray bg for full body part
                            headshotAlignY: char.headshotSettings?.alignY ?? 18, // Default 18% (Better for full body shots than 25%)
                            headshotZoom: char.headshotSettings?.zoom ?? 2.0   // Default 2.0x
                        } 
                    });

                    // Label
                    newElements.push({
                        id: `char-txt-${idx}`,
                        type: 'text',
                        x: currentX,
                        y: startY + charH + 10,
                        width: charW,
                        height: 40,
                        content: `${char.name} ${language === 'zh' ? '人物参考' : 'Character Ref'}`,
                        opacity: 1, visible: true, locked: false, zIndex: zCounter++,
                        label: `${char.name} Label`,
                        style: { color: '#000000', fontSize: 24, fontWeight: 'bold', textAlign: 'center' }
                    });
                });
            }

            setElements(newElements);
            // Initialize History
            setHistory([JSON.parse(JSON.stringify(newElements))]);
            setHistoryIndex(0);
        }
    }, [isOpen]); 

    // --- Auto Fit Logic ---
    const fitToScreen = useCallback(() => {
        if (containerRef.current) {
            const cw = containerRef.current.clientWidth;
            const ch = containerRef.current.clientHeight;
            const padding = 120;
            if (cw > 0 && ch > 0) {
                const fitZoom = Math.min((cw - padding) / canvasSize.width, (ch - padding) / canvasSize.height);
                setZoom(Math.max(0.05, fitZoom));
                setPan({ x: 0, y: 0 }); // Reset Pan to center
            }
        }
    }, [canvasSize]);

    // --- Init Logic (View Fit) ---
    useEffect(() => {
        if (!isOpen || !containerRef.current) return;

        // Force fit on open or when canvas size changes
        if (!isViewInitialized) {
            // Small timeout to ensure container is laid out
            const timer = setTimeout(() => {
                fitToScreen();
                setIsViewInitialized(true);
            }, 50);
            return () => clearTimeout(timer);
        }

        const ro = new ResizeObserver(() => {
            // Optional: Re-fit on window resize? Or just leave it?
            // For now, let's only auto-fit on init to avoid jarring jumps during resize
        });

        ro.observe(containerRef.current);
        return () => ro.disconnect();
    }, [isOpen, isViewInitialized, canvasSize, fitToScreen]);

    // --- Resize Handler ---
    const handleRatioChange = (newRatio: string) => {
        let w = 1920, h = 1080;
        if (newRatio === '9:16') { w = 1080; h = 1920; }
        else if (newRatio === '1:1') { w = 1080; h = 1080; }
        else if (newRatio === '4:3') { w = 1440; h = 1080; }
        
        setCanvasSize({ width: w, height: h });
        setCurrentRatio(newRatio);
        
        // Trigger auto-fit next cycle
        setIsViewInitialized(false);
        
        // Update background layer
        const updatedElements = elements.map(el => {
            if (el.id === 'bg-white') {
                return { ...el, width: w, height: h };
            }
            return el;
        });
        updateAndSave(updatedElements);
    };

    // --- Mouse Interaction Handlers ---

    // 1. Container Mouse Down (Pan Start or Deselect)
    const handleContainerMouseDown = (e: React.MouseEvent) => {
        // Middle click or Hand tool -> Pan
        if (tool === 'hand' || e.button === 1) {
            e.preventDefault();
            panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
            return;
        }
        // Click on empty space -> Deselect
        if (e.target === e.currentTarget) {
            setSelectedId(null);
        }
    };

    // 2. Element Mouse Down (Select/Drag Start)
    const handleElementMouseDown = (e: React.MouseEvent, elId: string, handle?: string) => {
        e.stopPropagation(); // Stop propagation to container
        
        // If holding space or hand tool, pass to container logic (Pan)
        if (tool === 'hand') {
            panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
            return;
        }

        setSelectedId(elId);
        const el = elements.find(item => item.id === elId);
        if (!el || el.locked) return;

        dragStart.current = { x: e.clientX, y: e.clientY };
        elementStart.current = { x: el.x, y: el.y, w: el.width, h: el.height };
        
        if (handle) {
            setIsResizing(handle);
        } else {
            setIsDraggingElement(true);
        }
    };

    // 3. Global Mouse Move (Handle both Pan and Drag)
    const handleGlobalMouseMove = (e: React.MouseEvent) => {
        // Case A: Panning
        if (panStart.current) {
            e.preventDefault();
            setPan({
                x: e.clientX - panStart.current.x,
                y: e.clientY - panStart.current.y
            });
            return;
        }

        // Case B: Element Manipulation
        if ((!isDraggingElement && !isResizing) || !dragStart.current || !elementStart.current || !selectedId) return;
        
        // Calculate delta taking zoom into account
        const dx = (e.clientX - dragStart.current.x) / zoom;
        const dy = (e.clientY - dragStart.current.y) / zoom;
        
        const currentStart = elementStart.current;

        // Visual update only, do not save to history on move
        setElements(prev => prev.map(el => {
            if (el.id !== selectedId) return el;

            if (isDraggingElement) {
                return { ...el, x: currentStart.x + dx, y: currentStart.y + dy };
            } else if (isResizing) {
                const s = currentStart;
                let newW = s.w;
                let newH = s.h;
                let newX = s.x;
                let newY = s.y;

                if (isResizing.includes('e')) newW = Math.max(20, s.w + dx);
                if (isResizing.includes('s')) newH = Math.max(20, s.h + dy);
                if (isResizing.includes('w')) { 
                    const deltaW = Math.min(s.w - 20, dx); 
                    newX = s.x + deltaW; 
                    newW = s.w - deltaW; 
                }
                if (isResizing.includes('n')) {
                    const deltaH = Math.min(s.h - 20, dy);
                    newY = s.y + deltaH;
                    newH = s.h - deltaH;
                }

                return { ...el, x: newX, y: newY, width: newW, height: newH };
            }
            return el;
        }));
    };

    // 4. Global Mouse Up
    const handleGlobalMouseUp = () => {
        if (panStart.current) {
            panStart.current = null;
            return;
        }

        // Commit history after Drag or Resize is complete
        if (isDraggingElement || isResizing) {
            pushHistory(elements); // Save the final state after drag/resize
        }

        setIsDraggingElement(false);
        setIsResizing(null);
        dragStart.current = null;
        elementStart.current = null;
    };

    // 5. Wheel Zoom
    const handleWheel = (e: React.WheelEvent) => {
        const delta = e.deltaY * -0.001; 
        const newZoom = Math.min(Math.max(zoom + delta, 0.05), 5); // 5% to 500%
        setZoom(newZoom);
    };

    // --- Helper Operations (wrapped with history save) ---
    const toggleVisible = (id: string) => { 
        const newElements = elements.map(el => el.id === id ? { ...el, visible: !el.visible } : el);
        updateAndSave(newElements);
    };
    const toggleLock = (id: string) => { 
        const newElements = elements.map(el => el.id === id ? { ...el, locked: !el.locked } : el);
        updateAndSave(newElements);
    };
    const updateOpacity = (id: string, val: number) => { 
        setElements(prev => prev.map(el => el.id === id ? { ...el, opacity: val } : el)); 
    };
    const deleteElement = (id: string) => { 
        const newElements = elements.filter(el => el.id !== id);
        updateAndSave(newElements);
        if (selectedId === id) setSelectedId(null); 
    };
    const moveLayer = (id: string, direction: 'up' | 'down') => {
        const index = elements.findIndex(el => el.id === id);
        if (index === -1) return;
        const newElements = [...elements];
        if (direction === 'up' && index < newElements.length - 1) {
            const tempZ = newElements[index].zIndex;
            newElements[index].zIndex = newElements[index + 1].zIndex;
            newElements[index + 1].zIndex = tempZ;
            [newElements[index], newElements[index+1]] = [newElements[index+1], newElements[index]];
        } else if (direction === 'down' && index > 0) {
            const tempZ = newElements[index].zIndex;
            newElements[index].zIndex = newElements[index - 1].zIndex;
            newElements[index - 1].zIndex = tempZ;
            [newElements[index], newElements[index-1]] = [newElements[index-1], newElements[index]];
        }
        updateAndSave(newElements);
    };

    const handleAddText = () => {
        const newEl: CanvasElement = {
            id: `txt-${Date.now()}`,
            type: 'text',
            x: canvasSize.width/2 - 150, y: canvasSize.height/2,
            width: 300, height: 60,
            content: 'TEXT',
            opacity: 1, visible: true, locked: false, zIndex: elements.length + 1,
            label: 'Text Layer',
            style: { color: '#000000', fontSize: 48, fontWeight: 'bold', textAlign: 'center' }
        };
        const newElements = [...elements, newEl];
        updateAndSave(newElements);
        setTool('select');
        setSelectedId(newEl.id);
    };

    // --- Layer Drag and Drop ---
    const handleLayerDragStart = (e: React.DragEvent, id: string) => {
        setDraggingLayerId(id);
        e.dataTransfer.effectAllowed = "move";
    };

    const handleLayerDragOver = (e: React.DragEvent) => {
        e.preventDefault(); 
        e.dataTransfer.dropEffect = "move";
    };

    const handleLayerDrop = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        if (!draggingLayerId || draggingLayerId === targetId) return;

        const sorted = [...elements].sort((a, b) => b.zIndex - a.zIndex);
        const fromIndex = sorted.findIndex(el => el.id === draggingLayerId);
        const toIndex = sorted.findIndex(el => el.id === targetId);
        
        if (fromIndex === -1 || toIndex === -1) return;

        const [movedItem] = sorted.splice(fromIndex, 1);
        sorted.splice(toIndex, 0, movedItem);

        const maxZ = sorted.length;
        const newElements = sorted.map((el, index) => ({
            ...el,
            zIndex: maxZ - index
        }));

        updateAndSave(newElements);
        setDraggingLayerId(null);
    };

    // --- Persist Character Settings ---
    const handleHeadshotCommit = (elId: string) => {
        pushHistory(elements);
        
        if (!onUpdateCharacter) return;
        
        // Extract charId from element ID
        // Format: char-img-{ID}
        const prefix = 'char-img-';
        if (elId.startsWith(prefix)) {
            const charId = elId.substring(prefix.length);
            const el = elements.find(e => e.id === elId);
            if (el && el.style) {
                onUpdateCharacter(charId, {
                    headshotSettings: {
                        alignY: el.style.headshotAlignY ?? 18,
                        zoom: el.style.headshotZoom ?? 2.0
                    }
                });
            }
        }
    };
    
    // --- Export ---
    const handleExport = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvasSize.width;
        canvas.height = canvasSize.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const sorted = [...elements].sort((a, b) => a.zIndex - b.zIndex);

        for (const el of sorted) {
            if (!el.visible) continue;
            ctx.globalAlpha = el.opacity;
            
            if (el.type === 'image') {
                if (el.id === 'bg-white') {
                    ctx.fillStyle = el.style?.backgroundColor || '#ffffff';
                    ctx.fillRect(el.x, el.y, el.width, el.height);
                    continue;
                }
                const isDataUri = el.content.startsWith('data:');
                try {
                    // Resolve asset URL first if it's a cloud key
                    const resolvedUrl = await cloudService.resolveAssetUrl(el.content);
                    
                    await new Promise<void>((resolve, reject) => {
                        const img = new Image();
                        if (!isDataUri) img.crossOrigin = 'anonymous';
                        img.onload = () => { 
                            // Special handling for Character Split View
                            if (el.id.startsWith('char-img-')) {
                                const halfW = el.width / 2;
                                
                                // 1. Draw Left: Contain (Full Body)
                                const imgRatio = img.width / img.height;
                                const targetRatio = halfW / el.height;
                                let renderW, renderH, renderX, renderY;
                                
                                // Contain logic
                                if (imgRatio > targetRatio) {
                                    renderW = halfW;
                                    renderH = halfW / imgRatio;
                                    renderX = el.x;
                                    renderY = el.y + (el.height - renderH) / 2;
                                } else {
                                    renderH = el.height;
                                    renderW = el.height * imgRatio;
                                    renderX = el.x + (halfW - renderW) / 2;
                                    renderY = el.y;
                                }
                                // Background for left side
                                ctx.fillStyle = '#f3f4f6';
                                ctx.fillRect(el.x, el.y, halfW, el.height);
                                ctx.drawImage(img, renderX, renderY, renderW, renderH);

                                // 2. Draw Right: Headshot (Cover Top Logic + Dynamic Scale + Dynamic Align)
                                const rightX = el.x + halfW;
                                const regionRatio = halfW / el.height;
                                let sX, sY, sW, sH;
                                
                                // DYNAMIC ALIGNMENT & SCALE
                                const alignPercent = el.style?.headshotAlignY ?? 18; // Default 18%
                                const scaleVal = el.style?.headshotZoom ?? 2.0;
                                
                                const ALIGN_X = 0.5; // Center horizontally
                                const ALIGN_Y = alignPercent / 100;
                                const SCALE = scaleVal;

                                // Step A: Calculate Base Cover Rect (matches object-position)
                                if (imgRatio > regionRatio) {
                                    // Image is wider: Height matches, crop width
                                    sH = img.height;
                                    sW = img.height * regionRatio;
                                    sY = 0; // Height fits perfectly
                                    sX = (img.width - sW) * ALIGN_X; // Center horizontally
                                } else {
                                    // Image is taller: Width matches, crop height
                                    sW = img.width;
                                    sH = img.width / regionRatio;
                                    sX = 0; // Width fits perfectly
                                    sY = (img.height - sH) * ALIGN_Y; // Align vertically to User %
                                }
                                
                                // Step B: Apply Zoom relative to anchor point (transform-origin)
                                const finalW = sW / SCALE;
                                const finalH = sH / SCALE;
                                
                                // Pivot Point P in source image coordinates
                                const pivotX = sX + sW * ALIGN_X;
                                const pivotY = sY + sH * ALIGN_Y;
                                
                                // Calculate top-left of the zoomed crop
                                let sourceX = pivotX - finalW * ALIGN_X;
                                let sourceY = pivotY - finalH * ALIGN_Y;
                                
                                // Clamp to image bounds
                                sourceX = Math.max(0, Math.min(img.width - finalW, sourceX));
                                sourceY = Math.max(0, Math.min(img.height - finalH, sourceY));

                                ctx.drawImage(img, sourceX, sourceY, finalW, finalH, rightX, el.y, halfW, el.height);
                                
                                // Separator line
                                ctx.strokeStyle = 'rgba(0,0,0,0.1)';
                                ctx.lineWidth = 1;
                                ctx.beginPath();
                                ctx.moveTo(rightX, el.y);
                                ctx.lineTo(rightX, el.y + el.height);
                                ctx.stroke();

                            } else {
                                // Standard Draw
                                ctx.drawImage(img, el.x, el.y, el.width, el.height); 
                            }
                            resolve(); 
                        };
                        img.onerror = () => reject();
                        img.src = resolvedUrl;
                    });
                } catch (e) {
                    console.warn(`Export load failed for ${el.id}`);
                }
            } else if (el.type === 'text') {
                const s = el.style || {};
                ctx.font = `${s.fontWeight || 'normal'} ${s.fontSize || 24}px ${s.fontFamily || 'Arial'}`;
                ctx.fillStyle = s.color || '#000';
                ctx.textBaseline = 'top';
                ctx.textAlign = s.textAlign as CanvasTextAlign || 'left';
                let tx = el.x;
                if (s.textAlign === 'center') tx = el.x + el.width / 2;
                if (s.textAlign === 'right') tx = el.x + el.width;
                ctx.fillText(el.content, tx, el.y);
            }
        }

        try {
            const dataUrl = canvas.toDataURL('image/png', 0.9);
            onSave(dataUrl);
            onClose();
        } catch (e) {
            alert(language === 'zh' ? '导出失败 (CORS 限制)' : "Export failed (CORS)");
        }
    };

    if (!isOpen) return null;

    // Ordered layers for sidebar (reverse z-index for UI: Top is highest)
    const reversedElements = [...elements].sort((a, b) => b.zIndex - a.zIndex);

    return (
        <div className="fixed inset-0 z-[100] bg-white dark:bg-[#0d1117] flex flex-col text-gray-900 dark:text-white overflow-hidden animate-in fade-in duration-200 font-sans">
            {/* TOP BAR */}
            <div className="h-14 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-4 bg-white dark:bg-[#161b22] select-none z-20">
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold">
                        <div className="bg-indigo-500/20 p-1.5 rounded-lg"><ImageIcon size={18} /></div>
                        <span>{language === 'zh' ? '绘图板 (参考图合成)' : 'Reference Canvas'}</span>
                    </div>
                    <div className="h-6 w-px bg-gray-300 dark:bg-gray-700"></div>
                    
                    {/* Dimension & Ratio Switcher */}
                    <div className="flex items-center gap-3">
                        <div className="text-xs text-gray-500 dark:text-gray-400 font-mono border-r border-gray-200 dark:border-gray-700 pr-3">
                            {canvasSize.width} x {canvasSize.height}
                        </div>
                        <div className="flex bg-gray-100 dark:bg-gray-800 rounded p-0.5 border border-gray-200 dark:border-gray-700">
                            <button 
                                onClick={() => handleRatioChange('16:9')}
                                className={`p-1.5 rounded flex items-center gap-1.5 transition ${currentRatio === '16:9' ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-white dark:hover:bg-gray-700'}`}
                                title="Landscape (16:9)"
                            >
                                <Monitor size={14} />
                                <span className="text-[10px] font-bold">16:9</span>
                            </button>
                            <button 
                                onClick={() => handleRatioChange('9:16')}
                                className={`p-1.5 rounded flex items-center gap-1.5 transition ${currentRatio === '9:16' ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-white dark:hover:bg-gray-700'}`}
                                title="Portrait (9:16)"
                            >
                                <Smartphone size={14} />
                                <span className="text-[10px] font-bold">9:16</span>
                            </button>
                        </div>
                    </div>
                </div>
                
                <div className="flex items-center gap-2">
                    {/* Undo/Redo Controls */}
                    <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-lg p-1 border border-gray-200 dark:border-gray-700 mr-2">
                        <button 
                            onClick={handleUndo} 
                            disabled={historyIndex <= 0}
                            className={`p-1.5 rounded transition ${historyIndex > 0 ? 'text-gray-500 dark:text-gray-400 hover:bg-white dark:hover:bg-gray-700' : 'text-gray-300 dark:text-gray-600 cursor-not-allowed'}`}
                            title={language === 'zh' ? '撤销 (Undo)' : 'Undo'}
                        >
                            <Undo2 size={16}/>
                        </button>
                        <div className="w-px h-4 bg-gray-300 dark:bg-gray-700 mx-1"></div>
                        <button 
                            onClick={handleRedo} 
                            disabled={historyIndex >= history.length - 1}
                            className={`p-1.5 rounded transition ${historyIndex < history.length - 1 ? 'text-gray-500 dark:text-gray-400 hover:bg-white dark:hover:bg-gray-700' : 'text-gray-300 dark:text-gray-600 cursor-not-allowed'}`}
                            title={language === 'zh' ? '重做 (Redo)' : 'Redo'}
                        >
                            <Redo2 size={16}/>
                        </button>
                    </div>

                    <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-lg p-1 mr-4 border border-gray-200 dark:border-gray-700">
                        <button onClick={() => setZoom(z => Math.max(0.05, z - 0.1))} className="p-1.5 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400 transition"><ZoomOut size={16}/></button>
                        <span className="text-xs w-12 text-center font-mono text-gray-600 dark:text-gray-300">{Math.round(zoom * 100)}%</span>
                        <button onClick={() => setZoom(z => Math.min(5, z + 0.1))} className="p-1.5 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400 transition"><ZoomIn size={16}/></button>
                        <div className="w-px h-4 bg-gray-300 dark:bg-gray-700 mx-1"></div>
                        <button onClick={fitToScreen} className="p-1.5 hover:bg-white dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400 transition" title={language === 'zh' ? '重置视图 (自动居中)' : 'Reset View (Auto Fit)'}><RotateCcw size={16}/></button>
                    </div>
                    
                    <button onClick={onClose} className="px-4 py-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-xs font-bold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition">
                        {language === 'zh' ? '取消' : 'Cancel'}
                    </button>
                    <button 
                        onClick={handleExport}
                        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 rounded text-xs font-bold flex items-center gap-2 text-white shadow-lg shadow-indigo-900/20 transition transform active:scale-95"
                    >
                        <Check size={16} /> {language === 'zh' ? '完成并使用' : 'Done & Use'}
                    </button>
                </div>
            </div>

            <div className="flex-1 flex overflow-hidden">
                {/* LEFT TOOLBAR */}
                <div className="w-14 bg-white dark:bg-[#161b22] border-r border-gray-200 dark:border-gray-800 flex flex-col items-center py-4 gap-3 z-20">
                    <button 
                        onClick={() => setTool('select')}
                        className={`p-2.5 rounded-lg transition ${tool === 'select' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white'}`}
                        title={language === 'zh' ? '选择工具 (V)' : 'Select (V)'}
                    >
                        <MousePointer size={20} />
                    </button>
                    <button 
                        onClick={() => setTool('hand')}
                        className={`p-2.5 rounded-lg transition ${tool === 'hand' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white'}`}
                        title={language === 'zh' ? '抓手工具 (H)' : 'Hand (H)'}
                    >
                        <Move size={20} />
                    </button>
                    <div className="w-8 h-px bg-gray-300 dark:bg-gray-800 my-1"></div>
                    <button 
                        className="p-2.5 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white transition"
                        title={language === 'zh' ? '添加文本' : 'Add Text'}
                        onClick={handleAddText}
                    >
                        <Type size={20} />
                    </button>
                </div>

                {/* CENTER CANVAS */}
                <div 
                    ref={containerRef}
                    className="flex-1 min-w-0 bg-gray-100 dark:bg-[#0d1117] relative overflow-hidden flex items-center justify-center select-none"
                    onMouseDown={handleContainerMouseDown}
                    onMouseMove={handleGlobalMouseMove}
                    onMouseUp={handleGlobalMouseUp}
                    onMouseLeave={handleGlobalMouseUp}
                    onWheel={handleWheel}
                    style={{ cursor: tool === 'hand' ? 'grab' : 'default' }}
                >
                    {/* Dark Dot Pattern Grid */}
                    <div 
                        className="absolute inset-0 opacity-20 pointer-events-none" 
                        style={{ 
                            backgroundImage: 'radial-gradient(#4b5563 1px, transparent 1px)', 
                            backgroundSize: '20px 20px',
                            transform: `translate(${pan.x % 20}px, ${pan.y % 20}px)` // Parallax effect for grid
                        }} 
                    />

                    {/* Canvas Wrapper - Applies Transformations */}
                    <div 
                        className="bg-white shadow-2xl origin-center transition-transform duration-75 will-change-transform shrink-0"
                        style={{ 
                            width: canvasSize.width, 
                            height: canvasSize.height,
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                            boxShadow: '0 0 50px rgba(0,0,0,0.5)' 
                        }}
                    >
                        {elements.map(el => {
                            if (!el.visible) return null;
                            const isSelected = selectedId === el.id;
                            
                            // DYNAMIC VALUES FOR RENDER
                            const alignVal = el.style?.headshotAlignY ?? 18;
                            const zoomVal = el.style?.headshotZoom ?? 2.0;

                            return (
                                <div
                                    key={el.id}
                                    onMouseDown={(e) => handleElementMouseDown(e, el.id)}
                                    className={`absolute group hover:outline hover:outline-1 hover:outline-indigo-500/50 ${isSelected ? 'outline outline-2 outline-indigo-500 z-[9999]' : ''}`}
                                    style={{
                                        left: el.x,
                                        top: el.y,
                                        width: el.width,
                                        height: el.height,
                                        zIndex: el.zIndex,
                                        opacity: el.opacity,
                                        cursor: tool === 'hand' ? 'grab' : (el.locked ? 'default' : 'move'),
                                        backgroundColor: el.style?.backgroundColor || 'transparent'
                                    }}
                                >
                                    {el.type === 'image' ? (
                                        // SPECIAL RENDER FOR CHARACTERS: SPLIT VIEW
                                        el.id.startsWith('char-img-') ? (
                                            <div className="w-full h-full flex bg-[#f3f4f6]">
                                                {/* Left: Full Body (Contain) */}
                                                <div className="w-1/2 h-full relative overflow-hidden border-r border-gray-200/20">
                                                     <SmartImage 
                                                        src={el.content} 
                                                        className="w-full h-full object-contain pointer-events-none select-none block" 
                                                        alt="" 
                                                        draggable={false}
                                                     />
                                                </div>
                                                {/* Right: Headshot (Cover + Dynamic Zoom + Dynamic Align) */}
                                                <div className="w-1/2 h-full relative overflow-hidden">
                                                     <SmartImage 
                                                        src={el.content} 
                                                        className="w-full h-full object-cover pointer-events-none select-none block" 
                                                        style={{ 
                                                            objectPosition: `center ${alignVal}%`, // Dynamic Alignment
                                                            transform: `scale(${zoomVal})`, // Dynamic Zoom
                                                            transformOrigin: `center ${alignVal}%` // Zoom around alignment
                                                        }}
                                                        alt="" 
                                                        draggable={false}
                                                     />
                                                     {/* Optional Badge */}
                                                     <div className="absolute bottom-1 right-1 bg-black/50 text-white text-[8px] px-1 rounded backdrop-blur-sm pointer-events-none">
                                                         Headshot
                                                     </div>
                                                </div>
                                            </div>
                                        ) : (
                                            // STANDARD IMAGE RENDER
                                            <SmartImage 
                                                src={el.content} 
                                                className="w-full h-full object-cover pointer-events-none select-none block" 
                                                alt="" 
                                                draggable={false}
                                            />
                                        )
                                    ) : (
                                        <div 
                                            className="w-full h-full flex items-center justify-center whitespace-pre-wrap leading-tight select-none pointer-events-none"
                                            style={{
                                                color: el.style?.color,
                                                fontSize: el.style?.fontSize,
                                                fontWeight: el.style?.fontWeight,
                                                fontFamily: el.style?.fontFamily,
                                                justifyContent: el.style?.textAlign === 'center' ? 'center' : (el.style?.textAlign === 'right' ? 'flex-end' : 'flex-start')
                                            }}
                                        >
                                            {el.content}
                                        </div>
                                    )}

                                    {/* Resize Handles (Only when selected and not locked) */}
                                    {isSelected && !el.locked && tool === 'select' && (
                                        <>
                                            <div className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border border-indigo-600 rounded-full cursor-nwse-resize z-50 shadow-sm" onMouseDown={(e) => handleElementMouseDown(e, el.id, 'nw')} />
                                            <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border border-indigo-600 rounded-full cursor-nesw-resize z-50 shadow-sm" onMouseDown={(e) => handleElementMouseDown(e, el.id, 'ne')} />
                                            <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border border-indigo-600 rounded-full cursor-nesw-resize z-50 shadow-sm" onMouseDown={(e) => handleElementMouseDown(e, el.id, 'sw')} />
                                            <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border border-indigo-600 rounded-full cursor-nwse-resize z-50 shadow-sm" onMouseDown={(e) => handleElementMouseDown(e, el.id, 'se')} />
                                        </>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* RIGHT SIDEBAR (Properties & Layers) */}
                <div className="w-80 bg-white dark:bg-[#161b22] border-l border-gray-200 dark:border-gray-800 flex flex-col z-20">
                    
                    {/* Properties Panel */}
                    <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-[#161b22]">
                        <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-4 tracking-wider">{language === 'zh' ? '属性' : 'Properties'}</h4>
                        {selectedId ? (
                            <div className="space-y-5 animate-in fade-in slide-in-from-right-2 duration-200">
                                {elements.find(e => e.id === selectedId)?.type === 'text' && (
                                    <>
                                        <div className="space-y-1.5">
                                            <label className="text-xs text-gray-500 font-medium">Text Content</label>
                                            <input 
                                                type="text" 
                                                value={elements.find(e => e.id === selectedId)?.content}
                                                onChange={(e) => setElements(prev => prev.map(el => el.id === selectedId ? { ...el, content: e.target.value } : el))}
                                                onBlur={() => pushHistory(elements)}
                                                className="w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-gray-200 outline-none focus:border-indigo-500 transition-colors"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <label className="text-xs text-gray-500 font-medium">Color</label>
                                                <div className="flex items-center gap-2 bg-gray-50 dark:bg-[#0d1117] border border-gray-300 dark:border-gray-700 rounded-md px-2 py-1.5">
                                                    <input 
                                                        type="color" 
                                                        value={elements.find(e => e.id === selectedId)?.style?.color || '#000000'}
                                                        onChange={(e) => setElements(prev => prev.map(el => el.id === selectedId ? { ...el, style: { ...el.style, color: e.target.value } } : el))}
                                                        onBlur={() => pushHistory(elements)}
                                                        className="w-6 h-6 bg-transparent cursor-pointer border-none p-0"
                                                    />
                                                    <span className="text-xs text-gray-600 dark:text-gray-400 font-mono">{elements.find(e => e.id === selectedId)?.style?.color}</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs text-gray-500 font-medium">Size (px)</label>
                                                <input 
                                                    type="number" 
                                                    value={elements.find(e => e.id === selectedId)?.style?.fontSize || 24}
                                                    onChange={(e) => setElements(prev => prev.map(el => el.id === selectedId ? { ...el, style: { ...el.style, fontSize: parseInt(e.target.value) } } : el))}
                                                    onBlur={() => pushHistory(elements)}
                                                    className="w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-300 dark:border-gray-700 rounded-md px-2 py-2 text-sm text-gray-900 dark:text-gray-200 outline-none focus:border-indigo-500 transition-colors"
                                                />
                                            </div>
                                        </div>
                                    </>
                                )}
                                <div className="space-y-2">
                                    <div className="flex justify-between text-xs text-gray-500">
                                        <span>Opacity</span>
                                        <span>{Math.round((elements.find(e => e.id === selectedId)?.opacity || 1) * 100)}%</span>
                                    </div>
                                    <input 
                                        type="range" min="0" max="1" step="0.05" 
                                        value={elements.find(e => e.id === selectedId)?.opacity}
                                        onChange={(e) => updateOpacity(selectedId, parseFloat(e.target.value))}
                                        onMouseUp={() => pushHistory(elements)}
                                        className="w-full h-1 bg-gray-300 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                                    />
                                </div>

                                {/* NEW: Headshot Adjustment Controls */}
                                {selectedId && selectedId.startsWith('char-img-') && (
                                    <div className="border-t border-gray-200 dark:border-gray-800 pt-4 mt-2">
                                        <h5 className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-3 uppercase tracking-wider">{language === 'zh' ? '头像特写调整' : 'Headshot Adjust'}</h5>
                                        
                                        <div className="space-y-4">
                                            <div className="space-y-1.5">
                                                <div className="flex justify-between text-xs text-gray-500">
                                                    <span>{language === 'zh' ? '垂直对齐' : 'Vertical Focus'} (0-100%)</span>
                                                    <span className="font-mono">{elements.find(e => e.id === selectedId)?.style?.headshotAlignY ?? 18}%</span>
                                                </div>
                                                <input 
                                                    type="range" min="0" max="100" step="1"
                                                    value={elements.find(e => e.id === selectedId)?.style?.headshotAlignY ?? 18}
                                                    onChange={(e) => setElements(prev => prev.map(el => el.id === selectedId ? { ...el, style: { ...el.style, headshotAlignY: parseInt(e.target.value) } } : el))}
                                                    onMouseUp={() => handleHeadshotCommit(selectedId)}
                                                    className="w-full h-1.5 bg-gray-300 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                                                />
                                                <div className="flex justify-between text-[9px] text-gray-600 dark:text-gray-400">
                                                    <span>Top</span>
                                                    <span>Bottom</span>
                                                </div>
                                            </div>
                                            
                                            <div className="space-y-1.5">
                                                <div className="flex justify-between text-xs text-gray-500">
                                                    <span>{language === 'zh' ? '缩放级别' : 'Zoom Level'}</span>
                                                    <span className="font-mono">{elements.find(e => e.id === selectedId)?.style?.headshotZoom ?? 2.0}x</span>
                                                </div>
                                                <input 
                                                    type="range" min="1" max="5" step="0.1"
                                                    value={elements.find(e => e.id === selectedId)?.style?.headshotZoom ?? 2.0}
                                                    onChange={(e) => setElements(prev => prev.map(el => el.id === selectedId ? { ...el, style: { ...el.style, headshotZoom: parseFloat(e.target.value) } } : el))}
                                                    onMouseUp={() => handleHeadshotCommit(selectedId)}
                                                    className="w-full h-1.5 bg-gray-300 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                                                />
                                                <div className="flex justify-between text-[9px] text-gray-600 dark:text-gray-400">
                                                    <span>1x</span>
                                                    <span>5x</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                                
                                <div className="grid grid-cols-2 gap-2 mt-4">
                                    <button onClick={() => moveLayer(selectedId, 'up')} className="py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition" title={language === 'zh' ? '上移一层' : 'Move Up'}>
                                        <ArrowUp size={12} /> {language === 'zh' ? '上移' : 'Up'}
                                    </button>
                                    <button onClick={() => moveLayer(selectedId, 'down')} className="py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition" title={language === 'zh' ? '下移一层' : 'Move Down'}>
                                        <ArrowDown size={12} /> {language === 'zh' ? '下移' : 'Down'}
                                    </button>
                                </div>

                                <div className="pt-2 border-t border-gray-200 dark:border-gray-800">
                                    <button onClick={() => deleteElement(selectedId)} className="w-full py-2 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 rounded-md text-xs font-bold flex items-center justify-center gap-2 transition">
                                        <Trash2 size={14} /> {language === 'zh' ? '删除图层' : 'Delete Layer'}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="text-xs text-gray-400 dark:text-gray-600 text-center py-8 italic flex flex-col items-center gap-2">
                                <Grid size={24} className="opacity-20" />
                                {language === 'zh' ? '未选择元素' : 'No element selected'}
                            </div>
                        )}
                    </div>

                    {/* Layers List */}
                    <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                        <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-3 flex items-center gap-2 tracking-wider">
                            <Layers size={14} /> {language === 'zh' ? '图层 (支持拖拽)' : 'Layers (Drag & Drop)'}
                        </h4>
                        <div className="space-y-1">
                            {reversedElements.map(el => (
                                <div 
                                    key={el.id}
                                    draggable
                                    onDragStart={(e) => handleLayerDragStart(e, el.id)}
                                    onDragOver={handleLayerDragOver}
                                    onDrop={(e) => handleLayerDrop(e, el.id)}
                                    onDragEnd={() => setDraggingLayerId(null)}
                                    onClick={() => setSelectedId(el.id)}
                                    className={`flex items-center justify-between p-2 rounded-lg cursor-pointer group transition-all select-none border 
                                        ${draggingLayerId === el.id 
                                            ? 'opacity-50 border-dashed border-gray-400 dark:border-gray-500 bg-gray-100 dark:bg-gray-800' 
                                            : (selectedId === el.id ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-500/50' : 'hover:bg-gray-50 dark:hover:bg-gray-800 border-transparent')
                                        }`}
                                >
                                    <div className="flex items-center gap-3 overflow-hidden pointer-events-none">
                                        <div className={`p-1.5 rounded-md ${el.type === 'image' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' : 'bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400'}`}>
                                            {el.type === 'image' ? <ImageIcon size={12} /> : <Type size={12} />}
                                        </div>
                                        <span className={`text-xs truncate max-w-[120px] ${selectedId === el.id ? 'text-indigo-700 dark:text-white font-medium' : 'text-gray-600 dark:text-gray-400'}`}>{el.label || el.id}</span>
                                    </div>
                                    <div className="flex items-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                                        <button onClick={(e) => { e.stopPropagation(); toggleLock(el.id); }} className="p-1 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400">
                                            {el.locked ? <Lock size={10} className="text-yellow-500"/> : <Unlock size={10} />}
                                        </button>
                                        <button onClick={(e) => { e.stopPropagation(); toggleVisible(el.id); }} className="p-1 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400">
                                            {el.visible ? <Eye size={10} /> : <EyeOff size={10} />}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ReferenceCanvasEditor;
