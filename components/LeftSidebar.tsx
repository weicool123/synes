
import React, { useState } from 'react';
import { Image, Video, FileText, Zap, Globe, Layout, Smartphone, Square, Sliders, Users, Settings, Plus, Trash2, Upload, History, MoreHorizontal, AlertTriangle, X, Sparkles, RefreshCw, Camera, Move, ArrowRight, Video as VideoIcon, Layers, CheckCircle, Pencil, User, Image as ImageIcon, MapPin, Star, Search } from 'lucide-react';
import { ProjectSettings, StoryContext, AppSettings, CharacterHistoryItem, SceneLocation, LocationHistoryItem, Asset } from '../types';
import { TRANSLATIONS } from '../utils/translations';
import { SmartImage } from './SmartImage';

interface LeftSidebarProps {
  settings: ProjectSettings;
  appSettings: AppSettings;
  storyContext?: StoryContext;
  onSettingsChange: (newSettings: ProjectSettings) => void;
  onContextChange: (newContext: StoryContext) => void;
  onGenerateCharacterImage?: (characterId: string) => Promise<void>;
  onGenerateLocationImage?: (locationId: string, prompt?: string, forceNew?: boolean) => Promise<void>; 
  onUploadCharacterImage?: (characterId: string, file: File) => Promise<void>;
  onUploadLocationImage?: (locationId: string, file: File) => Promise<void>; 
  onSelectCharacter?: (characterId: string, tab?: 'image' | 'cameo') => void; 
  onSelectLocation?: (locationId: string) => void; 
  onDeleteCharacter?: (characterId: string) => void;
  onDeleteLocation?: (locationId: string) => void; 
  activeCharacterId?: string | null;
  activeLocationId?: string | null; 
  activeSceneId?: string | null; 
  onSelectCharacterHistory?: (characterId: string, item: CharacterHistoryItem) => void;
  onSelectLocationHistory?: (locationId: string, item: LocationHistoryItem) => void; 
  language?: 'en' | 'zh';
  onApplyCameraStyle?: (sceneId: string, style: string) => Promise<void>;
  onApplyCameraToAll?: (style: string) => Promise<void>;
  favoriteAssets?: Asset[];
  onImportLocation?: (asset: Asset) => void; 
}

const ImportFromFavoritesModal = ({
    isOpen,
    onClose,
    assets,
    title,
    onSelect,
    language
}: {
    isOpen: boolean;
    onClose: () => void;
    assets: Asset[];
    title: string;
    onSelect: (asset: Asset) => void;
    language: string;
}) => {
    const [searchQuery, setSearchQuery] = useState('');

    if (!isOpen) return null;

    const filteredAssets = assets.filter(asset => {
        const query = searchQuery.toLowerCase();
        return (
            asset.name.toLowerCase().includes(query) ||
            asset.metadata?.description?.toLowerCase().includes(query) ||
            asset.metadata?.prompt?.toLowerCase().includes(query)
        );
    });

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-xl border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col max-h-[70vh] animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex flex-col gap-3 bg-gray-50 dark:bg-gray-850 rounded-t-xl">
                    <div className="flex justify-between items-center">
                        <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                            <Star size={16} className="text-yellow-500 fill-yellow-500" />
                            {title}
                        </h3>
                        <button onClick={onClose} className="text-gray-500 hover:text-gray-900 dark:hover:text-white"><X size={18} /></button>
                    </div>
                    <div className="relative">
                        <input
                            type="text"
                            placeholder={language === 'zh' ? '搜索收藏...' : 'Search favorites...'}
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg pl-9 pr-3 py-2 text-xs focus:border-indigo-500 outline-none"
                            autoFocus
                        />
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    </div>
                </div>
                <div className="p-4 grid grid-cols-3 sm:grid-cols-4 gap-3 overflow-y-auto custom-scrollbar bg-gray-100 dark:bg-black/20">
                    {filteredAssets.length === 0 && (
                        <div className="col-span-full py-8 text-center text-gray-400 text-sm flex flex-col items-center gap-2">
                            <Star size={24} className="text-gray-300 dark:text-gray-700" />
                            {language === 'zh' ? '暂无符合的收藏图片' : 'No matching favorite images found'}
                        </div>
                    )}
                    {filteredAssets.map(asset => (
                        <div 
                            key={asset.id} 
                            onClick={() => onSelect(asset)} 
                            className="cursor-pointer group relative aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 hover:border-indigo-500 hover:ring-2 ring-indigo-500/50 transition-all bg-gray-200 dark:bg-gray-800"
                        >
                            <SmartImage src={asset.url} className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2">
                                <span className="text-[10px] text-white font-medium truncate w-full">{asset.name}</span>
                            </div>
                            {/* Type Badge */}
                            <div className="absolute top-1 right-1 bg-black/50 backdrop-blur-md text-[8px] text-white px-1.5 py-0.5 rounded">
                                {asset.type === 'character_image' ? 'CHAR' : asset.type === 'location_image' ? 'LOC' : 'IMG'}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

const LeftSidebar: React.FC<LeftSidebarProps> = ({ 
    settings, 
    appSettings,
    storyContext, 
    onSettingsChange, 
    onContextChange, 
    onGenerateCharacterImage,
    onGenerateLocationImage,
    onUploadCharacterImage,
    onUploadLocationImage,
    onSelectCharacter,
    onSelectLocation,
    onDeleteCharacter,
    onDeleteLocation,
    activeCharacterId,
    activeLocationId,
    activeSceneId,
    onSelectCharacterHistory,
    onSelectLocationHistory, 
    language = 'en',
    onApplyCameraStyle,
    onApplyCameraToAll,
    favoriteAssets = [],
    onImportLocation
}) => {
  const t = TRANSLATIONS[language as 'en' | 'zh'].editor;
  const [activeTab, setActiveTab] = useState<'analysis' | 'locations' | 'image' | 'video'>('analysis');
  
  // Custom Modal States
  const [charToDelete, setCharToDelete] = useState<string | null>(null);
  const [locationToDelete, setLocationToDelete] = useState<string | null>(null);
  const [deleteAllMode, setDeleteAllMode] = useState<'character' | 'location' | null>(null); // NEW: Batch delete state

  const [showGenerateAllConfirm, setShowGenerateAllConfirm] = useState(false);
  const [isBatchGeneratingChars, setIsBatchGeneratingChars] = useState(false);
  const [isBatchGeneratingLocs, setIsBatchGeneratingLocs] = useState(false);
  
  // NEW: Import Modal State
  const [importMode, setImportMode] = useState<'character' | 'location' | null>(null);
  
  // Camera Tool State
  const [selectedCameraStyle, setSelectedCameraStyle] = useState('Auto Optimize');
  const [isApplyingCamera, setIsApplyingCamera] = useState(false);
  const [isApplyingCameraAll, setIsApplyingCameraAll] = useState(false);

  const handleChange = (key: keyof ProjectSettings, value: any) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const handleContextChange = (key: keyof StoryContext, value: any) => {
    if (storyContext) {
        onContextChange({ ...storyContext, [key]: value });
    }
  };

  const handleCharacterUpdate = (id: string, field: string, value: any) => {
    if (!storyContext) return;
    const newChars = storyContext.characters.map(c => c.id === id ? { ...c, [field]: value } : c);
    onContextChange({ ...storyContext, characters: newChars });
  };

  const handleLocationUpdate = (id: string, field: string, value: any) => {
    if (!storyContext) return;
    const newLocs = (storyContext.locations || []).map(l => l.id === id ? { ...l, [field]: value } : l);
    onContextChange({ ...storyContext, locations: newLocs });
  };

  const handleAddCharacter = () => {
      if (!storyContext) return;
      let nextIdNum = 1;
      if (storyContext.characters.length > 0) {
          const ids = storyContext.characters.map(c => {
              const match = c.id.match(/_(\d+)/);
              return match ? parseInt(match[1]) : 0;
          });
          const maxId = Math.max(...ids);
          nextIdNum = (maxId > 0 ? maxId : 0) + 1;
      }
      
      const newChar = {
          id: `char_${nextIdNum}`,
          name: language === 'zh' ? `角色 ${nextIdNum}` : `Character ${nextIdNum}`,
          description: language === 'zh' ? '这里填写外貌描述...' : 'Visual description...',
          imageUrl: ''
      };
      
      onContextChange({
          ...storyContext,
          characters: [...storyContext.characters, newChar]
      });
      if (onSelectCharacter) {
          setTimeout(() => onSelectCharacter(newChar.id), 100);
      }
  };

  const handleAddLocation = () => {
      if (!storyContext) return;
      const currentLocs = storyContext.locations || [];
      const newLoc: SceneLocation = {
          id: `loc_${Date.now()}`,
          name: language === 'zh' ? `场景 ${currentLocs.length + 1}` : `Location ${currentLocs.length + 1}`,
          description: language === 'zh' ? '这里填写环境描述...' : 'Environment description...',
          imageUrl: ''
      };
      onContextChange({
          ...storyContext,
          locations: [...currentLocs, newLoc]
      });
      if (onSelectLocation) {
          setTimeout(() => onSelectLocation(newLoc.id), 100);
      }
  };

  // --- NEW: Handle Import from Favorites ---
  const handleImportAsset = (asset: Asset) => {
      setImportMode(null);
      if (!storyContext) return;

      if (importMode === 'character') {
          // Import Character Logic
          const name = asset.name.replace(/\.[^/.]+$/, "").replace(/_portrait/i, "").replace(/_image/i, "");
          const newChar = {
              id: `char_imp_${Date.now()}`,
              name: name,
              description: asset.metadata?.description || asset.metadata?.prompt || 'Imported from favorites',
              imageUrl: asset.url
          };
          onContextChange({
              ...storyContext,
              characters: [...storyContext.characters, newChar]
          });
          onSelectCharacter?.(newChar.id);
      } else if (importMode === 'location') {
          // Import Location Logic - Delegate to parent if handler exists to manage scene linking
          if (onImportLocation) {
              onImportLocation(asset);
          } else {
              // Fallback local logic
              const name = asset.name.replace(/\.[^/.]+$/, "").replace(/_location/i, "").replace(/_image/i, "");
              const newLoc: SceneLocation = {
                  id: `loc_imp_${Date.now()}`,
                  name: name,
                  description: asset.metadata?.description || asset.metadata?.prompt || 'Imported from favorites',
                  imageUrl: asset.url
              };
              onContextChange({
                  ...storyContext,
                  locations: [...(storyContext.locations || []), newLoc]
              });
              onSelectLocation?.(newLoc.id);
          }
      }
  };

  const handleDeleteCharacterClick = (id: string, e: React.MouseEvent) => {
      e.stopPropagation(); 
      e.preventDefault();
      setCharToDelete(id);
  };

  const handleDeleteLocationClick = (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setLocationToDelete(id);
  };

  const handleCameoClick = (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      onSelectCharacter?.(id, 'cameo'); 
  };

  const confirmDelete = () => {
      if (charToDelete) {
          if (onDeleteCharacter) {
              onDeleteCharacter(charToDelete);
          } else {
              if (!storyContext) return;
              onContextChange({
                  ...storyContext,
                  characters: storyContext.characters.filter(c => c.id !== charToDelete)
              });
          }
          setCharToDelete(null);
      }
      if (locationToDelete) {
          if (onDeleteLocation) {
              onDeleteLocation(locationToDelete);
          } else {
              if (!storyContext) return;
              onContextChange({
                  ...storyContext,
                  locations: (storyContext.locations || []).filter(l => l.id !== locationToDelete)
              });
          }
          setLocationToDelete(null);
      }
  };

  // --- NEW: Batch Delete Functions ---
  const handleConfirmDeleteAll = () => {
      if (!storyContext) return;

      if (deleteAllMode === 'character') {
          // Clear all characters
          onContextChange({
              ...storyContext,
              characters: []
          });
          onSelectCharacter?.(''); // Deselect
      } else if (deleteAllMode === 'location') {
          // Archive all locations to removedLocations before clearing
          // This allows restoring IDs if they are re-imported by name later
          const currentLocs = storyContext.locations || [];
          const archivedLocs = currentLocs.map(l => ({ id: l.id, name: l.name }));
          
          onContextChange({
              ...storyContext,
              locations: [],
              removedLocations: [...(storyContext.removedLocations || []), ...archivedLocs]
          });
          onSelectLocation?.(''); // Deselect
      }
      setDeleteAllMode(null);
  };

  const handleGenerateAllCharacters = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!storyContext || !onGenerateCharacterImage) return;
      const charsToGen = storyContext.characters.filter(c => !c.imageUrl && c.description);
      if (charsToGen.length === 0) {
          alert(language === 'zh' ? "所有角色已有图片或缺少描述。" : "All characters already have images or lack descriptions.");
          return;
      }
      setShowGenerateAllConfirm(true);
  };

  const handleGenerateAllLocations = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!storyContext || !onGenerateLocationImage) return;
      const locsToGen = (storyContext.locations || []).filter(l => !l.imageUrl && l.description);
      if (locsToGen.length === 0) {
          alert(language === 'zh' ? "所有场景已有图片或缺少描述。" : "All locations already have images or lack descriptions.");
          return;
      }
      setIsBatchGeneratingLocs(true);
      for (const loc of locsToGen) {
          try {
              await onGenerateLocationImage(loc.id, undefined, false); 
          } catch (e) {
              console.error(`Error generating location ${loc.id}`, e);
          }
      }
      setIsBatchGeneratingLocs(false);
  };

  const confirmGenerateAll = async () => {
      setShowGenerateAllConfirm(false);
      if (!storyContext || !onGenerateCharacterImage) return;
      const charsToGen = storyContext.characters.filter(c => !c.imageUrl && c.description);
      setIsBatchGeneratingChars(true);
      for (const char of charsToGen) {
          try {
              await onGenerateCharacterImage(char.id);
          } catch (e) {
              console.error(`Error generating char ${char.id}`, e);
          }
      }
      setIsBatchGeneratingChars(false);
  };

  const executeApplyCamera = async () => {
      if (!activeSceneId || !onApplyCameraStyle) return;
      setIsApplyingCamera(true);
      try {
          await onApplyCameraStyle(activeSceneId, selectedCameraStyle);
      } finally {
          setIsApplyingCamera(false);
      }
  };

  const executeApplyCameraAll = async () => {
      if (!onApplyCameraToAll) return;
      setIsApplyingCameraAll(true);
      try {
          await onApplyCameraToAll(selectedCameraStyle);
      } finally {
          setIsApplyingCameraAll(false);
      }
  };

  const getScriptModels = () => {
      if (settings.scriptProvider === 'custom') {
          const customList = appSettings.customModels?.script || [];
          if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
          return customList.map(model => ({ value: model, label: model }));
      }
      return [
          { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (Preview)' },
          { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
          { value: 'gemini-3-pro-preview', label: 'Gemini 3 Pro (Preview)' }
      ];
  };

  const getImageModels = () => {
      if (settings.imageProvider === 'custom') {
          const customList = appSettings.customModels?.image || [];
          if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
          return customList.map(model => ({ value: model, label: model }));
      }
      if (settings.imageProvider === 'local-comfy') {
          const workflows = appSettings.comfyWorkflows?.txt2img || [];
          if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
          return workflows.map(wf => ({ value: wf.id, label: wf.name }));
      }
      return [
          { value: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro (HQ)' },
          { value: 'imagen-4.0-generate-001', label: 'Imagen 4.0 (High Quality)' },
          { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash (Fast)' }
      ];
  };

  const getLocationModels = () => {
      if (settings.locationImageProvider === 'custom') {
          const customList = appSettings.customModels?.image || [];
          if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
          return customList.map(model => ({ value: model, label: model }));
      }
      if (settings.locationImageProvider === 'local-comfy') {
          const workflows = appSettings.comfyWorkflows?.txt2img || [];
          if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
          return workflows.map(wf => ({ value: wf.id, label: wf.name }));
      }
      return [
          { value: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro (HQ)' },
          { value: 'imagen-4.0-generate-001', label: 'Imagen 4.0 (Recommended)' },
          { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash' }
      ];
  };

  const getCharacterModels = () => {
      if (settings.characterImageProvider === 'custom') {
          const customList = appSettings.customModels?.image || [];
          if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
          return customList.map(model => ({ value: model, label: model }));
      }
      if (settings.characterImageProvider === 'local-comfy') {
          const workflows = appSettings.comfyWorkflows?.txt2img || [];
          if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
          return workflows.map(wf => ({ value: wf.id, label: wf.name }));
      }
      return [
          { value: 'imagen-4.0-generate-001', label: 'Imagen 4.0 (Recommended)' },
          { value: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro (HQ)' },
          { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash' }
      ];
  };

  const getEditModels = () => {
      if (settings.imageEditProvider === 'custom') {
          const customList = appSettings.customModels?.image || [];
          if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
          return customList.map(model => ({ value: model, label: model }));
      }
      if (settings.imageEditProvider === 'local-comfy') {
          const workflows = appSettings.comfyWorkflows?.img2img || [];
          if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
          return workflows.map(wf => ({ value: wf.id, label: wf.name }));
      }
      return [
          { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash (Best for Edit)' }
      ];
  };

  const getVideoModels = () => {
      if (settings.videoProvider === 'custom') {
          const customList = appSettings.customModels?.video || [];
          if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
          return customList.map(model => ({ value: model, label: model }));
      }
      if (settings.videoProvider === 'local-comfy') {
          const workflows = appSettings.comfyWorkflows?.img2video || [];
          if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
          return workflows.map(wf => ({ value: wf.id, label: wf.name }));
      }
      return [
          { value: 'veo-3.1-fast-generate-preview', label: 'Veo Fast (Preview)' },
          { value: 'veo-3.1-generate-preview', label: 'Veo High Quality' }
      ];
  };

  const renderComfySizeSelector = () => (
      <div className="grid grid-cols-1 gap-2 mt-1 animate-in slide-in-from-top-1">
          <label className="text-[10px] font-medium text-gray-500 uppercase flex items-center gap-1">
              <ImageIcon size={10} />
              {language === 'zh' ? '生成尺寸 (Latent 长边)' : 'Generation Size (Long Edge)'}
          </label>
          <select
              value={settings.comfyImageSize || 1024}
              onChange={(e) => handleChange('comfyImageSize', parseInt(e.target.value))}
              className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
          >
              <option value="512">512px (SD1.5 Fast)</option>
              <option value="768">768px (SD2/SDXL Turbo)</option>
              <option value="1024">1024px (SDXL Standard)</option>
              <option value="1280">1280px (High Res)</option>
              <option value="1536">1536px (2K-ish)</option>
              <option value="2048">2048px (4K-ish)</option>
          </select>
      </div>
  );

  return (
    <>
    <div className="w-72 bg-white dark:bg-gray-850 border-r border-gray-200 dark:border-gray-700 flex flex-col h-full text-sm select-none transition-colors duration-200 relative z-10">
      
      {/* SEGMENTED TAB CONTROL */}
      <div className="p-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
        <div className="flex bg-gray-200 dark:bg-gray-800 p-1 rounded-lg">
            <button 
                onClick={() => setActiveTab('analysis')}
                className={`flex-1 flex flex-col items-center justify-center py-1.5 rounded-md text-[10px] font-bold transition-all ${activeTab === 'analysis' ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}
                title={language === 'zh' ? '剧本分析' : 'Analysis'}
            >
                <FileText size={14} className="mb-0.5" />
                <span>{language === 'zh' ? '分析' : 'Script'}</span>
            </button>
            <button 
                onClick={() => setActiveTab('locations')}
                className={`flex-1 flex flex-col items-center justify-center py-1.5 rounded-md text-[10px] font-bold transition-all ${activeTab === 'locations' ? 'bg-white dark:bg-gray-700 text-green-600 dark:text-green-400 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}
                title={language === 'zh' ? '场景管理' : 'Locations'}
            >
                <MapPin size={14} className="mb-0.5" />
                <span>{language === 'zh' ? '场景' : 'Locs'}</span>
            </button>
            <button 
                onClick={() => setActiveTab('image')}
                className={`flex-1 flex flex-col items-center justify-center py-1.5 rounded-md text-[10px] font-bold transition-all ${activeTab === 'image' ? 'bg-white dark:bg-gray-700 text-pink-600 dark:text-pink-400 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}
                title={language === 'zh' ? '角色与绘图' : 'Image Gen'}
            >
                <Image size={14} className="mb-0.5" />
                <span>{language === 'zh' ? '绘图' : 'Gen'}</span>
            </button>
            <button 
                onClick={() => setActiveTab('video')}
                className={`flex-1 flex flex-col items-center justify-center py-1.5 rounded-md text-[10px] font-bold transition-all ${activeTab === 'video' ? 'bg-white dark:bg-gray-700 text-purple-600 dark:text-purple-400 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}
                title={language === 'zh' ? '视频设置' : 'Video'}
            >
                <Video size={14} className="mb-0.5" />
                <span>{language === 'zh' ? '视频' : 'Video'}</span>
            </button>
        </div>
      </div>

      <div className="p-4 space-y-6 overflow-y-auto flex-1 custom-scrollbar">
        
        {/* --- TAB 1: ANALYSIS --- */}
        {activeTab === 'analysis' && (
          <div className="space-y-6 animate-in fade-in duration-300">
             <div className="space-y-3">
                <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                    <Zap size={12} className="text-amber-500" />
                    {language === 'zh' ? '剧本分析引擎' : 'Script Intelligence'}
                </div>
                <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-2">
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Provider</label>
                        <select 
                            value={settings.scriptProvider || 'google'}
                            onChange={(e) => {
                                const provider = e.target.value as any;
                                let defaultModel = 'gemini-3-flash-preview';
                                if (provider === 'custom') {
                                    const customList = appSettings.customModels?.script || [];
                                    defaultModel = customList.length > 0 ? customList[0] : 'gpt-4o';
                                }
                                onSettingsChange({ 
                                    ...settings, 
                                    scriptProvider: provider, 
                                    scriptModel: defaultModel 
                                });
                            }}
                            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                        >
                            <option value="google">Google Gemini</option>
                            <option value="custom">Custom (OpenAI)</option>
                        </select>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                         <label className="text-[10px] font-medium text-gray-500 uppercase">Model</label>
                         <select 
                            value={settings.scriptModel}
                            onChange={(e) => handleChange('scriptModel', e.target.value)}
                            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                        >
                            {getScriptModels().map(m => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                        </select>
                    </div>
                </div>
             </div>

             <hr className="border-gray-200 dark:border-gray-700" />
            
             {/* CINEMATOGRAPHY */}
             <div className="space-y-3">
                 <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                     <Camera size={12} className="text-teal-500" />
                     {t.cinematography}
                 </div>
                 
                 <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 space-y-3">
                     <div className="flex flex-col gap-1.5">
                         <label className="text-[10px] font-medium text-gray-500 uppercase flex items-center gap-1">
                             <Move size={10} /> {t.cameraMovement}
                         </label>
                         <select 
                            value={selectedCameraStyle}
                            onChange={(e) => setSelectedCameraStyle(e.target.value)}
                            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded px-2 py-1.5 text-xs focus:border-teal-500 outline-none"
                         >
                            <option value="Auto Optimize" className="font-bold text-teal-600 dark:text-teal-400">{t.autoOptimize}</option>
                            <optgroup label={t.styles.static}>
                                <option value="Dolly In">{t.styles["Dolly In"]}</option>
                                <option value="Dolly Out">{t.styles["Dolly Out"]}</option>
                                <option value="Pan Right">{t.styles["Pan Right"]}</option>
                                <option value="Tracking Shot">{t.styles["Tracking Shot"]}</option>
                            </optgroup>
                            <optgroup label={t.styles.dynamic}>
                                <option value="Handheld">{t.styles["Handheld"]}</option>
                                <option value="FPV Drone">{t.styles["FPV Drone"]}</option>
                                <option value="Whip Pan">{t.styles["Whip Pan"]}</option>
                            </optgroup>
                             <optgroup label={t.styles.emotional}>
                                <option value="Dutch Angle">{t.styles["Dutch Angle"]}</option>
                                <option value="Low Angle">{t.styles["Low Angle"]}</option>
                                <option value="Overhead">{t.styles["Overhead"]}</option>
                            </optgroup>
                         </select>
                     </div>

                     <div className="grid grid-cols-2 gap-2">
                        <button 
                            onClick={executeApplyCamera}
                            disabled={!activeSceneId || isApplyingCamera || isApplyingCameraAll}
                            className={`py-2 rounded text-xs font-bold flex items-center justify-center gap-2 transition border ${
                                !activeSceneId 
                                    ? 'bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400 cursor-not-allowed'
                                    : 'bg-teal-600 hover:bg-teal-500 text-white border-transparent shadow-sm'
                            }`}
                            title={t.applyCamera}
                        >
                            {isApplyingCamera ? <RefreshCw size={12} className="animate-spin" /> : <VideoIcon size={12} />}
                            {language === 'zh' ? '应用当前' : 'Apply One'}
                        </button>
                        
                        <button 
                            onClick={executeApplyCameraAll}
                            disabled={isApplyingCameraAll || isApplyingCamera}
                            className={`py-2 rounded text-xs font-bold flex items-center justify-center gap-2 transition border ${
                                isApplyingCameraAll
                                    ? 'bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400 cursor-not-allowed'
                                    : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-900/20'
                            }`}
                            title={t.applyCameraAll}
                        >
                            {isApplyingCameraAll ? <RefreshCw size={12} className="animate-spin" /> : <Layers size={12} />}
                            {language === 'zh' ? '应用所有' : 'Apply All'}
                        </button>
                     </div>
                 </div>
             </div>
             
             <hr className="border-gray-200 dark:border-gray-700" />

             {/* Global Context */}
             {storyContext && (
                 <div className="space-y-4">
                    <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                        <Globe size={12} className="text-indigo-500" />
                        {t.globalSetting}
                    </div>
                    <div className="space-y-1">
                        <textarea 
                           value={storyContext.globalSetting}
                           onChange={(e) => handleContextChange('globalSetting', e.target.value)}
                           className="w-full h-32 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded p-2 text-xs resize-none focus:border-indigo-500 outline-none"
                           placeholder="Describe the world, era, and visual style..."
                        />
                    </div>
                 </div>
             )}
          </div>
        )}

        {/* --- TAB 2: LOCATIONS (NEW) --- */}
        {activeTab === 'locations' && storyContext && (
            <div className="space-y-6 animate-in fade-in duration-300">
                {/* LOCATION GENERATION SETTINGS */}
                <div className="space-y-3 bg-green-50/50 dark:bg-green-900/10 p-3 rounded-lg border border-green-100 dark:border-green-800/30">
                    <div className="flex items-center gap-2 text-green-800 dark:text-green-200 font-bold text-xs uppercase tracking-wider">
                        <Settings size={12} className="text-green-500" />
                        {language === 'zh' ? '场景生成设置' : 'Scene Generation Settings'}
                    </div>
                    <div className="space-y-2">
                        <div className="grid grid-cols-1 gap-2">
                            <label className="text-[10px] font-medium text-gray-500 uppercase">Provider</label>
                            <select 
                                value={settings.locationImageProvider || 'google'}
                                onChange={(e) => {
                                    const provider = e.target.value as any;
                                    let defaultModel = 'gemini-3-pro-image-preview';
                                    if (provider === 'custom') {
                                         const customList = appSettings.customModels?.image || [];
                                         defaultModel = customList.length > 0 ? customList[0] : 'dall-e-3';
                                    } else if (provider === 'local-comfy') {
                                         defaultModel = appSettings.comfyWorkflows?.txt2img?.[0]?.id || '';
                                    }
                                    onSettingsChange({ 
                                        ...settings, 
                                        locationImageProvider: provider, 
                                        locationImageModel: defaultModel 
                                    });
                                }}
                                className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-green-500 outline-none"
                            >
                                <option value="google">Google Gemini/Imagen</option>
                                <option value="custom">Custom (OpenAI)</option>
                                {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>}
                            </select>
                        </div>
                        
                        <div className="grid grid-cols-1 gap-2">
                                <label className="text-[10px] font-medium text-gray-500 uppercase">Model</label>
                                <select 
                                value={settings.locationImageModel}
                                onChange={(e) => handleChange('locationImageModel', e.target.value)}
                                className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-green-500 outline-none"
                            >
                                {getLocationModels().map(m => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>

                <div className="space-y-4">
                    <div className="flex items-center justify-between text-gray-800 dark:text-gray-200">
                        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider whitespace-nowrap overflow-hidden">
                            <Globe size={12} className="text-green-500 flex-shrink-0" />
                            <span className="truncate">{language === 'zh' ? '场景列表 (Environment)' : 'Location List'}</span>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                            {/* BATCH DELETE BUTTON */}
                            <button
                                onClick={() => setDeleteAllMode('location')}
                                className="p-1 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded hover:bg-red-200 dark:hover:bg-red-900/50 transition"
                                title={language === 'zh' ? '清空全部场景 (常用于重新导入)' : 'Delete All Locations (For re-import)'}
                            >
                                <Trash2 size={12} />
                            </button>
                            {/* IMPORT BUTTON */}
                            <button 
                                onClick={() => setImportMode('location')}
                                className="p-1 bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-300 rounded hover:bg-yellow-200 dark:hover:bg-yellow-900/50 transition"
                                title={language === 'zh' ? '从收藏导入' : 'Import from Favorites'}
                            >
                                <Star size={12} />
                            </button>
                            <button
                                onClick={handleGenerateAllLocations}
                                disabled={isBatchGeneratingLocs || (storyContext.locations || []).length === 0}
                                className={`p-1 rounded hover:bg-green-200 dark:hover:bg-green-900/50 transition flex items-center gap-1 ${isBatchGeneratingLocs ? 'bg-green-100 text-green-400 cursor-not-allowed' : 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-300'}`}
                                title={language === 'zh' ? '为场景生成图片' : 'Generate Location Images'}
                            >
                                {isBatchGeneratingLocs ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
                                <span className="text-[10px] whitespace-nowrap">{language === 'zh' ? '生成全部' : 'Gen All'}</span>
                            </button>
                            <button 
                                onClick={handleAddLocation}
                                className="p-1 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-300 rounded hover:bg-green-200 dark:hover:bg-green-900/50 transition"
                                title={language === 'zh' ? '添加场景' : 'Add Location'}
                            >
                                <Plus size={12} />
                            </button>
                        </div>
                    </div>

                    <div className="space-y-3">
                        {(!storyContext.locations || storyContext.locations.length === 0) && (
                            <div className="text-xs text-gray-400 italic text-center py-4 border border-dashed border-gray-200 dark:border-gray-800 rounded">
                                {language === 'zh' ? '暂无场景数据' : 'No locations found.'}
                                <div className="flex gap-2 justify-center mt-2">
                                    <button onClick={handleAddLocation} className="text-green-500 hover:underline">{language === 'zh' ? '手动添加' : 'Add Manually'}</button>
                                    <span className="text-gray-300">|</span>
                                    <button onClick={() => setImportMode('location')} className="text-yellow-500 hover:underline flex items-center gap-1"><Star size={10}/> {language === 'zh' ? '从收藏导入' : 'Import Favorites'}</button>
                                </div>
                            </div>
                        )}
                        {(storyContext.locations || []).map(loc => {
                            const isActive = activeLocationId === loc.id;
                            return (
                            <div 
                                key={loc.id} 
                                onClick={() => onSelectLocation?.(loc.id)}
                                className={`flex flex-col bg-gray-50 dark:bg-gray-900 border rounded-lg overflow-hidden group relative transition-all duration-200 cursor-pointer
                                    ${isActive 
                                        ? 'border-green-500 dark:border-green-500 shadow-sm ring-1 ring-green-500/20 bg-green-50/10 dark:bg-green-900/20' 
                                        : 'border-gray-200 dark:border-gray-700 hover:border-green-300 dark:hover:border-green-600 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                            >
                                <div className="p-3 pb-8">
                                    <div className="flex gap-3">
                                        <div className="w-12 h-12 rounded bg-gray-200 dark:bg-gray-800 flex-shrink-0 overflow-hidden relative shadow-sm border border-gray-300 dark:border-gray-600 group/img">
                                            {loc.imageUrl ? (
                                                <SmartImage src={loc.imageUrl} className="w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-500" alt={loc.name} />
                                            ) : (
                                                <div className="flex items-center justify-center h-full">
                                                    <Globe size={16} className="text-gray-400" />
                                                </div>
                                            )}
                                        </div>
                                        
                                        <div className="flex-1 min-w-0 space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <input 
                                                    value={loc.name}
                                                    onChange={(e) => handleLocationUpdate(loc.id, 'name', e.target.value)}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="flex-1 bg-transparent border-b border-transparent hover:border-gray-300 dark:hover:border-gray-600 focus:border-green-500 outline-none text-xs font-bold px-0"
                                                    placeholder={language === 'zh' ? '场景名' : 'Location Name'}
                                                />
                                            </div>
                                            {/* Upload Input Hidden */}
                                            <input 
                                                id={`upload-loc-${loc.id}`}
                                                type="file" 
                                                className="hidden" 
                                                accept="image/*"
                                                onChange={(e) => {
                                                    if (e.target.files?.[0]) {
                                                        onUploadLocationImage?.(loc.id, e.target.files[0]);
                                                    }
                                                }}
                                            />
                                            <div className="flex gap-1 items-center">
                                               <span className="text-[9px] text-gray-400">
                                                   {isActive 
                                                      ? (language === 'zh' ? '正在编辑...' : 'Editing...') 
                                                      : (language === 'zh' ? '点击选中以编辑' : 'Click to Edit')}
                                               </span>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <textarea 
                                        value={loc.description}
                                        onChange={(e) => handleLocationUpdate(loc.id, 'description', e.target.value)}
                                        onClick={(e) => e.stopPropagation()}
                                        className="w-full bg-white dark:bg-gray-950/50 border border-gray-200 dark:border-gray-800 rounded p-1.5 mt-2 text-[10px] text-gray-600 dark:text-gray-400 outline-none resize-none h-16 focus:border-green-500"
                                        placeholder={language === 'zh' ? '环境描述...' : 'Environment description...'}
                                    />

                                    {/* --- LOCATION HISTORY GRID --- */}
                                    {isActive && loc.history && loc.history.length > 0 && (
                                        <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700" onClick={e => e.stopPropagation()}>
                                            <div className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-2 flex items-center gap-1">
                                                <History size={10} /> {t.history}
                                            </div>
                                            <div className="grid grid-cols-4 gap-2 max-h-32 overflow-y-auto">
                                                {loc.history.map(item => (
                                                    <div 
                                                        key={item.id} 
                                                        onClick={() => onSelectLocationHistory?.(loc.id, item)}
                                                        className={`aspect-video rounded overflow-hidden border cursor-pointer relative group hover:ring-2 ring-green-500 transition-all
                                                            ${loc.imageUrl === item.imageUrl ? 'border-green-500 ring-1 ring-green-500' : 'border-gray-200 dark:border-gray-700'}
                                                        `}
                                                        title={item.description}
                                                    >
                                                        <SmartImage src={item.imageUrl} className="w-full h-full object-cover" />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                
                                {/* STATIC BOTTOM TOOLBAR */}
                                <div className="absolute bottom-0 left-0 right-0 h-8 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/80 flex items-center justify-end px-2 gap-2" onClick={e => e.stopPropagation()}>
                                    <button 
                                        type="button"
                                        onClick={(e) => handleDeleteLocationClick(loc.id, e)}
                                        className="text-gray-400 hover:text-red-500 transition-colors p-1"
                                        title={language === 'zh' ? '删除场景' : 'Delete Location'}
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            </div>
                            );
                        })}
                    </div>
                    
                    {!activeLocationId && (
                        <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded border border-green-100 dark:border-green-800">
                            <p className="text-[10px] text-green-700 dark:text-green-300 leading-relaxed">
                                {language === 'zh' 
                                ? '提示：选中场景后，右侧中央大屏将切换为“场景预览模式”，可进行大图生成。' 
                                : 'Tip: Selecting a location switches the Center Stage to "Location Mode".'}
                            </p>
                        </div>
                    )}
                </div>
            </div>
        )}

        {/* --- TAB 3: IMAGE --- */}
        {activeTab === 'image' && (
          <div className="space-y-6 animate-in fade-in duration-300">
              
              {/* STORYBOARD GENERATION SETTINGS */}
              <div className="space-y-3">
                  <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                        <Image size={12} className="text-pink-500" />
                        {language === 'zh' ? '分镜生成设置 (Storyboard Generation)' : 'Storyboard Generation'}
                  </div>
                  <div className="space-y-2">
                        <div className="grid grid-cols-1 gap-2">
                            <label className="text-[10px] font-medium text-gray-500 uppercase">Provider</label>
                            <select 
                                value={settings.imageProvider || 'google'}
                                onChange={(e) => {
                                    const provider = e.target.value as any;
                                    let defaultModel = 'gemini-3-pro-image-preview'; 
                                    if (provider === 'custom') {
                                         const customList = appSettings.customModels?.image || [];
                                         defaultModel = customList.length > 0 ? customList[0] : 'dall-e-3';
                                    } else if (provider === 'local-comfy') {
                                         defaultModel = appSettings.comfyWorkflows?.txt2img?.[0]?.id || '';
                                    }
                                    onSettingsChange({ 
                                        ...settings, 
                                        imageProvider: provider, 
                                        imageModel: defaultModel 
                                    });
                                }}
                                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                            >
                                <option value="google">Google Gemini/Imagen</option>
                                <option value="custom">Custom (OpenAI)</option>
                                {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>}
                            </select>
                        </div>
                        
                        <div className="grid grid-cols-1 gap-2">
                                <label className="text-[10px] font-medium text-gray-500 uppercase">Model / Workflow</label>
                                <select 
                                value={settings.imageModel}
                                onChange={(e) => handleChange('imageModel', e.target.value)}
                                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                            >
                                {getImageModels().map(m => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </div>

                        {/* ComfyUI Size Selector */}
                        {settings.imageProvider === 'local-comfy' && renderComfySizeSelector()}
                  </div>
              </div>

              <hr className="border-gray-200 dark:border-gray-700" />

              {/* CHARACTER GENERATION SETTINGS */}
              <div className="space-y-3">
                  <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                        <User size={12} className="text-indigo-500" />
                        {language === 'zh' ? '角色生成设置 (Character Generation)' : 'Character Generation'}
                  </div>
                  <div className="space-y-2">
                        <div className="grid grid-cols-1 gap-2">
                            <label className="text-[10px] font-medium text-gray-500 uppercase">Provider</label>
                            <select 
                                value={settings.characterImageProvider || 'google'}
                                onChange={(e) => {
                                    const provider = e.target.value as any;
                                    let defaultModel = 'imagen-4.0-generate-001'; 
                                    if (provider === 'custom') {
                                         const customList = appSettings.customModels?.image || [];
                                         defaultModel = customList.length > 0 ? customList[0] : 'dall-e-3';
                                    } else if (provider === 'local-comfy') {
                                         defaultModel = appSettings.comfyWorkflows?.txt2img?.[0]?.id || '';
                                    }
                                    onSettingsChange({ 
                                        ...settings, 
                                        characterImageProvider: provider, 
                                        characterImageModel: defaultModel 
                                    });
                                }}
                                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                            >
                                <option value="google">Google Imagen</option>
                                <option value="custom">Custom (OpenAI)</option>
                                {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>}
                            </select>
                        </div>
                        
                        <div className="grid grid-cols-1 gap-2">
                                <label className="text-[10px] font-medium text-gray-500 uppercase">Model / Workflow</label>
                                <select 
                                value={settings.characterImageModel}
                                onChange={(e) => handleChange('characterImageModel', e.target.value)}
                                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                            >
                                {getCharacterModels().map(m => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </div>

                        {/* ComfyUI Size Selector for Character */}
                        {settings.characterImageProvider === 'local-comfy' && renderComfySizeSelector()}
                  </div>
              </div>

              <hr className="border-gray-200 dark:border-gray-700" />

              {/* IMAGE EDITING SETTINGS */}
              <div className="space-y-3">
                  <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                        <Pencil size={12} className="text-orange-500" />
                        {language === 'zh' ? '重绘/编辑设置 (Image Editing)' : 'Inpainting/Editing'}
                  </div>
                  <div className="space-y-2">
                        <div className="grid grid-cols-1 gap-2">
                            <label className="text-[10px] font-medium text-gray-500 uppercase">Provider</label>
                            <select 
                                value={settings.imageEditProvider || 'google'}
                                onChange={(e) => {
                                    const provider = e.target.value as any;
                                    let defaultModel = 'gemini-2.5-flash-image';
                                    if (provider === 'custom') {
                                         const customList = appSettings.customModels?.image || [];
                                         defaultModel = customList.length > 0 ? customList[0] : 'dall-e-3';
                                    } else if (provider === 'local-comfy') {
                                         defaultModel = appSettings.comfyWorkflows?.img2img?.[0]?.id || '';
                                    }
                                    onSettingsChange({ 
                                        ...settings, 
                                        imageEditProvider: provider, 
                                        imageEditModel: defaultModel 
                                    });
                                }}
                                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                            >
                                <option value="google">Google Gemini</option>
                                <option value="custom">Custom (OpenAI)</option>
                                {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>}
                            </select>
                        </div>
                        
                        <div className="grid grid-cols-1 gap-2">
                                <label className="text-[10px] font-medium text-gray-500 uppercase">Model / Workflow</label>
                                <select 
                                value={settings.imageEditModel}
                                onChange={(e) => handleChange('imageEditModel', e.target.value)}
                                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                            >
                                {getEditModels().map(m => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </div>

                        {/* ComfyUI Size Selector for Edit */}
                        {settings.imageEditProvider === 'local-comfy' && renderComfySizeSelector()}
                  </div>
              </div>

              <hr className="border-gray-200 dark:border-gray-700" />

              <div className="space-y-2">
                   <label className="text-[10px] font-medium text-gray-500 uppercase">{t.aspectRatio}</label>
                   <div className="grid grid-cols-2 gap-2">
                       {['16:9', '9:16', '1:1', '4:3'].map(ratio => (
                           <button
                               key={ratio}
                               onClick={() => handleChange('aspectRatio', ratio)}
                               className={`flex items-center justify-center gap-2 py-2 rounded border text-xs transition ${settings.aspectRatio === ratio ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-300' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400'}`}
                           >
                               {ratio === '16:9' && <Layout size={12}/>}
                               {ratio === '9:16' && <Smartphone size={12}/>}
                               {ratio === '1:1' && <Square size={12}/>}
                               <span>{ratio}</span>
                           </button>
                       ))}
                   </div>
              </div>

              {/* Storyboard Aspect Ratio Selector */}
              <div className="space-y-2">
                   <label className="text-[10px] font-medium text-gray-500 uppercase flex items-center gap-1">
                       <ImageIcon size={10} />
                       {language === 'zh' ? '分镜比例 (参考图)' : 'Storyboard Ratio (Ref Image)'}
                   </label>
                   <div className="grid grid-cols-5 gap-1">
                       {['16:9', '9:16', '1:1', '4:3', '21:9'].map(ratio => (
                           <button
                               key={ratio}
                               onClick={() => handleChange('storyboardAspectRatio', ratio)}
                               className={`flex items-center justify-center py-2 rounded border text-[10px] font-bold transition ${settings.storyboardAspectRatio === ratio ? 'border-pink-500 bg-pink-50 dark:bg-pink-900/20 text-pink-600 dark:text-pink-300 shadow-sm' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400'}`}
                           >
                               {ratio}
                           </button>
                       ))}
                   </div>
              </div>

              <div className="space-y-2">
                  <label className="text-[10px] font-medium text-gray-500 uppercase">Style Preset</label>
                  <select 
                      value={settings.stylePreset}
                      onChange={(e) => handleChange('stylePreset', e.target.value)}
                      className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                  >
                      <option value="Anime">Anime / 2D</option>
                      <option value="Cinematic">Cinematic Film</option>
                      <option value="3D Animation">3D Animation</option>
                      <option value="Photorealistic">Photorealistic</option>
                      <option value="Cyberpunk">Cyberpunk</option>
                      <option value="Watercolor">Watercolor</option>
                  </select>
              </div>
              
              <hr className="border-gray-200 dark:border-gray-700" />

              {/* CHARACTER MANAGEMENT */}
              {storyContext && (
                 <div className="space-y-4">
                    <div className="flex items-center justify-between text-gray-800 dark:text-gray-200">
                        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider whitespace-nowrap overflow-hidden">
                            <Users size={12} className="text-indigo-500 flex-shrink-0" />
                            <span className="truncate" title={t.characters}>{t.characters}</span>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                            {/* BATCH DELETE BUTTON */}
                            <button
                                onClick={() => setDeleteAllMode('character')}
                                className="p-1 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded hover:bg-red-200 dark:hover:bg-red-900/50 transition"
                                title={language === 'zh' ? '清空全部角色 (常用于重新导入)' : 'Delete All Characters (For re-import)'}
                            >
                                <Trash2 size={12} />
                            </button>
                            {/* IMPORT BUTTON */}
                            <button 
                                onClick={() => setImportMode('character')}
                                className="p-1 bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-300 rounded hover:bg-yellow-200 dark:hover:bg-yellow-900/50 transition"
                                title={language === 'zh' ? '从收藏导入' : 'Import from Favorites'}
                            >
                                <Star size={12} />
                            </button>
                            <button
                                onClick={handleGenerateAllCharacters}
                                disabled={isBatchGeneratingChars || storyContext.characters.length === 0}
                                className={`p-1 rounded hover:bg-indigo-200 dark:hover:bg-indigo-900/50 transition flex items-center gap-1 ${isBatchGeneratingChars ? 'bg-indigo-100 text-indigo-400 cursor-not-allowed' : 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300'}`}
                                title={language === 'zh' ? '为缺图角色生成画像' : 'Generate Missing Character Images'}
                            >
                                {isBatchGeneratingChars ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
                                <span className="text-[10px] whitespace-nowrap">{language === 'zh' ? '一键补全' : 'Fill All'}</span>
                            </button>
                            <button 
                                onClick={handleAddCharacter}
                                className="p-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 rounded hover:bg-indigo-200 dark:hover:bg-indigo-900/50 transition"
                                title={language === 'zh' ? '添加角色' : 'Add Character'}
                            >
                                <Plus size={12} />
                            </button>
                        </div>
                    </div>

                    <div className="space-y-3">
                        {storyContext.characters.length === 0 && (
                            <div className="text-xs text-gray-400 italic text-center py-4 border border-dashed border-gray-200 dark:border-gray-800 rounded">
                                {t.noCharacters}
                                <div className="flex gap-2 justify-center mt-2">
                                    <button onClick={handleAddCharacter} className="text-indigo-500 hover:underline">{language === 'zh' ? '手动添加' : 'Add Manually'}</button>
                                    <span className="text-gray-300">|</span>
                                    <button onClick={() => setImportMode('character')} className="text-yellow-500 hover:underline flex items-center gap-1"><Star size={10}/> {language === 'zh' ? '从收藏导入' : 'Import Favorites'}</button>
                                </div>
                            </div>
                        )}
                        {storyContext.characters.map(char => {
                            const isActive = activeCharacterId === char.id;
                            const hasCameo = !!char.cameoConfig?.videoUrl; 
                            const isRegistered = !!char.cameoConfig?.soraUsername; 

                            return (
                            <div 
                                key={char.id} 
                                className={`flex flex-col bg-gray-50 dark:bg-gray-900 border rounded-lg overflow-hidden group relative transition-all duration-200 cursor-pointer
                                    ${isActive 
                                        ? 'border-indigo-500 dark:border-indigo-500 shadow-sm ring-1 ring-indigo-500/20 bg-indigo-50/10 dark:bg-indigo-900/20' 
                                        : 'border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-600 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                                onClick={() => onSelectCharacter?.(char.id)}
                            >
                                <div className="p-3 pb-8">
                                    <div className="flex gap-3">
                                        <div className="w-12 h-12 rounded bg-gray-200 dark:bg-gray-800 flex-shrink-0 overflow-hidden relative shadow-sm border border-gray-300 dark:border-gray-600 group/img">
                                            {char.imageUrl ? (
                                                <SmartImage src={char.imageUrl} className="w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-500" alt={char.name} />
                                            ) : (
                                                <div className="flex items-center justify-center h-full">
                                                    <Users size={16} className="text-gray-400" />
                                                </div>
                                            )}
                                        </div>
                                        
                                        <div className="flex-1 min-w-0 space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <input 
                                                    value={char.name}
                                                    onChange={(e) => handleCharacterUpdate(char.id, 'name', e.target.value)}
                                                    className="flex-1 bg-transparent border-b border-transparent hover:border-gray-300 dark:hover:border-gray-600 focus:border-indigo-500 outline-none text-xs font-bold px-0"
                                                    placeholder={language === 'zh' ? '角色名' : 'Name'}
                                                    onClick={e => e.stopPropagation()}
                                                />
                                            </div>
                                            {/* Upload Input Hidden */}
                                            <input 
                                                id={`upload-${char.id}`}
                                                type="file" 
                                                className="hidden" 
                                                accept="image/*"
                                                onChange={(e) => {
                                                    if (e.target.files?.[0]) {
                                                        onUploadCharacterImage?.(char.id, e.target.files[0]);
                                                    }
                                                }}
                                            />
                                            <div className="flex gap-1 items-center">
                                               <span className="text-[9px] text-gray-400">
                                                   {isActive 
                                                      ? (language === 'zh' ? '正在编辑...' : 'Editing...') 
                                                      : (language === 'zh' ? '点击选中以编辑' : 'Click to Edit')}
                                               </span>
                                               {isRegistered && <CheckCircle size={10} className="text-green-500 ml-auto" />}
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <textarea 
                                        value={char.description}
                                        onChange={(e) => handleCharacterUpdate(char.id, 'description', e.target.value)}
                                        onClick={e => e.stopPropagation()}
                                        className="w-full bg-white dark:bg-gray-950/50 border border-gray-200 dark:border-gray-800 rounded p-1.5 mt-2 text-[10px] text-gray-600 dark:text-gray-400 outline-none resize-none h-16 focus:border-indigo-500"
                                        placeholder={language === 'zh' ? '外貌描述...' : 'Visual description...'}
                                    />

                                    {isActive && char.history && char.history.length > 0 && (
                                        <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700" onClick={e => e.stopPropagation()}>
                                            <div className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-2 flex items-center gap-1">
                                                <History size={10} /> {t.history}
                                            </div>
                                            <div className="grid grid-cols-4 gap-2 max-h-32 overflow-y-auto">
                                                {char.history.map(item => (
                                                    <div 
                                                        key={item.id} 
                                                        onClick={() => onSelectCharacterHistory?.(char.id, item)}
                                                        className={`aspect-square rounded overflow-hidden border cursor-pointer relative group hover:ring-2 ring-indigo-500 transition-all
                                                            ${char.imageUrl === item.imageUrl ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-gray-200 dark:border-gray-700'}
                                                        title={item.prompt}`}
                                                    >
                                                        <SmartImage src={item.imageUrl} className="w-full h-full object-cover" />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                
                                {/* STATIC BOTTOM TOOLBAR */}
                                <div className="absolute bottom-0 left-0 right-0 h-8 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/80 flex items-center justify-between px-2 gap-2" onClick={e => e.stopPropagation()}>
                                    <button 
                                        type="button"
                                        onClick={(e) => handleCameoClick(char.id, e)}
                                        className={`transition-colors p-1 rounded ${hasCameo ? 'text-green-500 bg-green-100 dark:bg-green-900/30' : 'text-purple-500 hover:text-purple-600 hover:bg-purple-100 dark:hover:bg-purple-900/30'}`}
                                        title={language === 'zh' ? '角色客串 / 生成视频' : 'Cameo / Video'}
                                    >
                                        <VideoIcon size={12} />
                                    </button>
                                    
                                    <button 
                                        type="button"
                                        onClick={(e) => handleDeleteCharacterClick(char.id, e)}
                                        className="text-gray-400 hover:text-red-500 transition-colors p-1"
                                        title={language === 'zh' ? '删除角色' : 'Delete Character'}
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            </div>
                            );
                        })}
                    </div>
                    
                    {!activeCharacterId && (
                        <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded border border-blue-100 dark:border-blue-800">
                            <p className="text-[10px] text-blue-700 dark:text-blue-300 leading-relaxed">
                                {language === 'zh' 
                                ? '提示：选中角色后，右侧中央大屏将切换为“角色模式”。' 
                                : 'Tip: Selecting a character switches the Center Stage to "Character Mode".'}
                            </p>
                        </div>
                    )}
                 </div>
             )}
          </div>
        )}
        
        {/* ... (Video Tab Content Omitted for Brevity) ... */}
        {activeTab === 'video' && (
           <div className="space-y-6 animate-in fade-in duration-300">
               {/* ... same settings ... */}
               <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-bold text-xs uppercase tracking-wider">
                    <Video size={12} className="text-purple-500" />
                    {language === 'zh' ? '视频合成' : 'Video Synthesis'}
              </div>
              <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-2">
                        <label className="text-[10px] font-medium text-gray-500 uppercase">Provider</label>
                        <select 
                            value={settings.videoProvider || 'google'}
                            onChange={(e) => {
                                const provider = e.target.value as any;
                                let defaultModel = 'veo-3.1-fast-generate-preview';
                                if (provider === 'custom') {
                                     const customList = appSettings.customModels?.video || [];
                                     defaultModel = customList.length > 0 ? customList[0] : 'luma-dream-machine';
                                } else if (provider === 'local-comfy') {
                                     defaultModel = appSettings.comfyWorkflows?.img2video?.[0]?.id || '';
                                }
                                onSettingsChange({ 
                                    ...settings, 
                                    videoProvider: provider, 
                                    videoModel: defaultModel 
                                });
                            }}
                            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                        >
                            <option value="google">Google Veo</option>
                            <option value="custom">Custom (Sora/Luma)</option>
                            {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>}
                        </select>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                         <label className="text-[10px] font-medium text-gray-500 uppercase">Model</label>
                         <select 
                            value={settings.videoModel}
                            onChange={(e) => handleChange('videoModel', e.target.value)}
                            className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                        >
                            {getVideoModels().map(m => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                        </select>
                    </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                      <label className="text-[10px] font-medium text-gray-500 uppercase">{t.defaultDuration}</label>
                      <div className="relative">
                          <input 
                              type="number"
                              min={1}
                              max={60}
                              value={settings.defaultDuration}
                              onChange={(e) => handleChange('defaultDuration', parseInt(e.target.value) || 15)}
                              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                          />
                          <span className="absolute right-2 top-1.5 text-[10px] text-gray-400">s</span>
                      </div>
                  </div>
                  <div className="space-y-1">
                      <label className="text-[10px] font-medium text-gray-500 uppercase">{t.resolution}</label>
                      <select 
                          value={settings.resolution}
                          onChange={(e) => handleChange('resolution', e.target.value)}
                          className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs focus:border-indigo-500 outline-none"
                      >
                          <option value="720p">720p HD</option>
                          <option value="1080p">1080p FHD</option>
                      </select>
                  </div>
              </div>
           </div>
        )}
      </div>
    </div>
    
    {/* CUSTOM DELETE MODAL */}
    {(charToDelete || locationToDelete) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={() => { setCharToDelete(null); setLocationToDelete(null); }}>
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-xs p-6 animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                <div className="flex flex-col items-center text-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400">
                        <AlertTriangle size={24} />
                    </div>
                    <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
                            {language === 'zh' ? '确认删除' : 'Delete?'}
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {language === 'zh' ? '此操作无法撤销。' : 'This action cannot be undone.'}
                        </p>
                    </div>
                    <div className="flex gap-3 w-full mt-2">
                        <button 
                            onClick={() => { setCharToDelete(null); setLocationToDelete(null); }}
                            className="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium transition"
                        >
                            {language === 'zh' ? '取消' : 'Cancel'}
                        </button>
                        <button 
                            onClick={confirmDelete}
                            className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold transition shadow-lg shadow-red-900/20"
                        >
                            {language === 'zh' ? '删除' : 'Delete'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )}

    {/* CUSTOM BATCH DELETE ALL MODAL */}
    {deleteAllMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={() => setDeleteAllMode(null)}>
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-xs p-6 animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                <div className="flex flex-col items-center text-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400">
                        <Trash2 size={24} />
                    </div>
                    <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
                            {deleteAllMode === 'character' 
                                ? (language === 'zh' ? '清空所有角色？' : 'Delete All Characters?') 
                                : (language === 'zh' ? '清空所有场景？' : 'Delete All Locations?')}
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {language === 'zh' 
                                ? '此操作将移除列表中的所有项，通常用于从收藏夹导入新设定前。确定要继续吗？' 
                                : 'This will remove all items from the list. Often used before importing new sets from favorites. Continue?'}
                        </p>
                    </div>
                    <div className="flex gap-3 w-full mt-2">
                        <button 
                            onClick={() => setDeleteAllMode(null)}
                            className="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium transition"
                        >
                            {language === 'zh' ? '取消' : 'Cancel'}
                        </button>
                        <button 
                            onClick={handleConfirmDeleteAll}
                            className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold transition shadow-lg shadow-red-900/20"
                        >
                            {language === 'zh' ? '全部清空' : 'Delete All'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )}

    {/* CUSTOM BATCH GENERATE MODAL */}
    {showGenerateAllConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={() => setShowGenerateAllConfirm(false)}>
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-xs p-6 animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                <div className="flex flex-col items-center text-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                        <Sparkles size={24} />
                    </div>
                    <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">
                            {language === 'zh' ? '一键生成角色' : 'Generate Characters'}
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {language === 'zh' 
                                ? `即将为 ${storyContext?.characters.filter(c => !c.imageUrl && c.description).length} 个角色生成图片。` 
                                : `Ready to generate images for ${storyContext?.characters.filter(c => !c.imageUrl && c.description).length} characters.`}
                        </p>
                    </div>
                    <div className="flex gap-3 w-full mt-2">
                        <button 
                            onClick={() => setShowGenerateAllConfirm(false)}
                            className="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium transition"
                        >
                            {language === 'zh' ? '取消' : 'Cancel'}
                        </button>
                        <button 
                            onClick={confirmGenerateAll}
                            className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold transition shadow-lg shadow-indigo-900/20"
                        >
                            {language === 'zh' ? '开始生成' : 'Start'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )}

    {/* NEW: IMPORT MODAL */}
    <ImportFromFavoritesModal 
        isOpen={importMode !== null}
        onClose={() => setImportMode(null)}
        assets={(favoriteAssets || []).filter(asset => {
            if (importMode === 'character') return asset.type === 'character_image';
            if (importMode === 'location') return asset.type === 'location_image';
            return false;
        })}
        title={importMode === 'character' ? (language === 'zh' ? '从收藏导入角色' : 'Import Character') : (language === 'zh' ? '从收藏导入场景' : 'Import Location')}
        onSelect={handleImportAsset}
        language={language}
    />
    </>
  );
};

export default LeftSidebar;
