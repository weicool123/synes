
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, FileVideo, List, Trash2, X, Edit2, AlertTriangle, Moon, Sun, ArrowRight, Copy, Clapperboard, Folder, LayoutGrid, Database, Film, Download, FileJson, ZoomIn, ZoomOut, Move, Maximize, Expand, RotateCcw, MapPin, Star, Wand2, Sparkles, Save, CheckCircle, AlertCircle, RefreshCw, UserCircle, LogOut, Settings as SettingsIcon, Fingerprint, FileText, User, UploadCloud, Link as LinkIcon, Image as ImageIcon, Video as VideoIcon, ChevronDown, ShieldCheck, Zap, ChevronRight, Cloud, HardDrive, Loader2, Check, Server, Bot, Play } from 'lucide-react';
import { ProjectMetadata, AppSettings, Asset, AssetType, ServiceConfig, ProjectSettings, DEFAULT_SETTINGS } from '../types';
import { TRANSLATIONS } from '../utils/translations';
import { getAssetsFromDB, deleteAssetFromDB, toggleAssetFavorite, saveAssetToDB, loadProjectFromDB, saveProjectToDB } from '../services/storageService';
import { editSceneImage } from '../services/geminiService';
import { performAction, refundAction } from '../services/creditService';
import { supabase } from '../services/supabaseClient'; 
import Logo from './Logo';
import RechargeModal from './RechargeModal';
import AdminRechargePanel from './AdminRechargePanel';
import UserBalance from './UserBalance';
import { SmartImage } from './SmartImage';
import { SmartVideo } from './SmartVideo';
import ProjectConfigModal from './ProjectConfigModal';

export interface DashboardProps {
  projects: ProjectMetadata[];
  onCreateNew: (templateId?: string) => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onRenameProject?: (projectId: string, newName: string) => void;
  onOpenSettings: () => void;
  language?: 'en' | 'zh';
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  appSettings?: AppSettings;
  onAppSettingsChange?: (newSettings: AppSettings) => void;
  onOpenRules?: () => void;
  user?: any;
  onLoginClick?: () => void;
  onLogout?: () => void;
  isSyncing?: boolean; 
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  onRunAutomation?: (projectId: string) => void; // NEW PROP
}

interface Banner {
  id: string;
  image_url: string;
  link_url?: string;
  title?: string;
}

const getGradientFromId = (id: string) => {
    const gradients = [
        'from-blue-400 to-indigo-500',
        'from-purple-400 to-pink-500',
        'from-green-400 to-teal-500',
        'from-orange-400 to-red-500',
        'from-pink-400 to-rose-500',
        'from-indigo-400 to-purple-500',
        'from-teal-400 to-cyan-500'
    ];
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
        hash = id.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % gradients.length;
    return gradients[index];
};

const ProjectCard: React.FC<{
    project: ProjectMetadata;
    isSelected: boolean;
    viewMode: 'grid' | 'list';
    onClick: () => void;
    onDoubleClick: () => void;
    onRename: (e: React.MouseEvent) => void;
    onDelete: (e: React.MouseEvent) => void;
    onConfig: (e: React.MouseEvent) => void; 
    onRun: (e: React.MouseEvent) => void; // NEW PROP
    t: any;
}> = ({ project, isSelected, viewMode, onClick, onDoubleClick, onRename, onDelete, onConfig, onRun, t }) => {
    const [imgError, setImgError] = useState(false);
    const gradient = useMemo(() => getGradientFromId(project.id), [project.id]);

    useEffect(() => {
        setImgError(false);
    }, [project.thumbnail]);

    const dateStr = useMemo(() => {
        let ts = project.createdAt;
        if (!ts) {
             const match = project.id.match(/^proj_(\d+)/);
             if (match) { ts = parseInt(match[1]); }
        }
        if (!ts || isNaN(ts)) { ts = project.lastModified === 'Just now' ? Date.now() : new Date(project.lastModified).getTime(); }
        if (isNaN(ts)) ts = Date.now();
        return new Date(ts).toLocaleDateString();
    }, [project]);

    if (viewMode === 'list') {
        return (
            <div onClick={onClick} onDoubleClick={onDoubleClick} className={`bg-white dark:bg-gray-900 border rounded-xl p-4 flex items-center gap-4 cursor-pointer transition-all group ${isSelected ? 'border-indigo-500 dark:border-indigo-500 bg-indigo-50/10 dark:bg-indigo-900/10 ring-1 ring-indigo-500/20' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}>
                <div className={`w-24 h-16 rounded-lg overflow-hidden shrink-0 relative bg-gradient-to-br ${gradient}`}>
                    {project.thumbnail && !imgError ? (
                        <SmartImage src={project.thumbnail} className="w-full h-full object-cover" onError={() => setImgError(true)} />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center bg-black/10">
                            <FileVideo size={20} className="text-white opacity-70" />
                        </div>
                    )}
                </div>
                <div className="flex-1 min-w-0">
                    <h3 className={`font-bold truncate ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-800 dark:text-gray-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400'}`}>{project.title}</h3>
                    {project.description && <p className="text-sm text-gray-600 dark:text-gray-500 truncate">{project.description}</p>}
                    <span className="text-xs text-gray-400 mt-1 block">{dateStr}</span>
                </div>
                <div className="flex items-center gap-6 text-xs text-gray-500 shrink-0">
                    {isSelected && <button onClick={(e) => { e.stopPropagation(); onDoubleClick(); }} className="px-3 py-1 bg-indigo-600 text-white rounded-md font-bold shadow-sm hover:bg-indigo-500">{t.openProject}</button>}
                    <span className="bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded text-gray-600 dark:text-gray-400 font-medium w-16 text-center">{project.sceneCount} {t.shots}</span>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={onRun} className="p-2 rounded-lg text-indigo-500 hover:text-white hover:bg-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 transition" title="Run Automation"><Play size={16} fill="currentColor"/></button>
                        <button type="button" onClick={onConfig} className="p-2 rounded-lg text-gray-500 hover:text-purple-600 hover:bg-purple-100 transition" title="Config"><Bot size={16} /></button>
                        <button type="button" onClick={onRename} className="p-2 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-100 transition"><Edit2 size={16} /></button>
                        <button type="button" onClick={onDelete} className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-100 transition"><Trash2 size={16} /></button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div onClick={onClick} onDoubleClick={onDoubleClick} className={`group bg-white dark:bg-gray-900 border rounded-2xl overflow-hidden cursor-pointer hover:shadow-2xl transition-all duration-300 flex flex-col min-h-[260px] relative transform hover:-translate-y-1 ${isSelected ? 'border-2 border-indigo-500 ring-2 ring-indigo-500/20 z-10' : 'border-gray-200 dark:border-gray-800'}`}>
            <div className={`h-40 relative overflow-hidden shrink-0 bg-gradient-to-br ${gradient}`}>
                {project.thumbnail && !imgError ? (
                    <SmartImage src={project.thumbnail} className="w-full h-full object-cover group-hover:scale-105 transition-all duration-700" onError={() => setImgError(true)} />
                ) : (
                    <div className="w-full h-full flex items-center justify-center bg-black/10">
                        <FileVideo size={36} className="text-white opacity-60" />
                    </div>
                )}
                
                <div className="absolute top-3 right-3 bg-black/40 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded-full font-medium">
                    {dateStr}
                </div>

                {isSelected && (
                    <div className="absolute inset-0 bg-indigo-900/60 backdrop-blur-[2px] flex items-center justify-center animate-in fade-in duration-200">
                        <button onClick={(e) => { e.stopPropagation(); onDoubleClick(); }} className="px-5 py-2.5 bg-white text-indigo-700 rounded-full font-bold text-sm shadow-xl flex items-center gap-2 hover:scale-105 transition-transform hover:bg-indigo-50">
                            {t.openProject} <ArrowRight size={14} />
                        </button>
                    </div>
                )}
            </div>
            
            <div className={`p-5 flex-1 flex flex-col justify-between ${isSelected ? 'bg-indigo-50/20 dark:bg-indigo-900/10' : ''}`}>
                <div>
                    <h3 className={`font-bold text-lg truncate mb-1 ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-800 dark:text-gray-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors'}`}>{project.title}</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 leading-relaxed">
                        {project.description || (t.shots + ": " + project.sceneCount)}
                    </p>
                </div>
                
                <div className="flex items-center justify-between pt-3 border-t border-gray-100 dark:border-gray-800/50 mt-2">
                    <span className="text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-2 py-1 rounded-md">
                        {project.sceneCount} {t.shots}
                    </span>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button type="button" onClick={onRun} className="p-1.5 rounded-md text-indigo-500 hover:text-white hover:bg-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 transition" title="Run Automation"><Play size={14} fill="currentColor"/></button>
                        <button type="button" onClick={onConfig} className="p-1.5 rounded-md text-gray-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/30 transition" title="Configuration & Automation"><Bot size={14} /></button>
                        <button type="button" onClick={onRename} className="p-1.5 rounded-md text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition" title={t.rename}><Edit2 size={14} /></button>
                        <button type="button" onClick={onDelete} className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition" title={t.delete}><Trash2 size={14} /></button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const Dashboard: React.FC<DashboardProps> = ({ 
    projects, onCreateNew, onOpenProject, onDeleteProject, onRenameProject, onOpenSettings, language = 'en', theme = 'dark', onToggleTheme, onOpenRules, user, onLoginClick, onLogout, appSettings, isSyncing, cloudSyncStatus, onRunAutomation
}) => {
  const t = TRANSLATIONS[language].dashboard;
  const [activeTab, setActiveTab] = useState<'projects' | 'assets'>('projects');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  
  // Modal States
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectToRename, setProjectToRename] = useState<ProjectMetadata | null>(null);
  const [renameName, setRenameName] = useState('');
  const [projectToDelete, setProjectToDelete] = useState<ProjectMetadata | null>(null);
  
  // Config Modal State
  const [configProject, setConfigProject] = useState<ProjectMetadata | null>(null);
  const [currentConfigSettings, setCurrentConfigSettings] = useState<ProjectSettings>(DEFAULT_SETTINGS);
  
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetFilter, setAssetFilter] = useState<'all' | 'character' | 'storyboard' | 'video' | 'script' | 'location'>('all');
  const [viewScope, setViewScope] = useState<'all' | 'favorites'>('all');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const previousAssetIdRef = useRef<string | null>(null);
  const [assetResolutions, setAssetResolutions] = useState<Record<string, string>>({});
  const [viewerScale, setViewerScale] = useState(1);
  const [viewerPosition, setViewerPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [showRedrawPanel, setShowRedrawPanel] = useState(false);
  const [redrawPrompt, setRedrawPrompt] = useState('');
  const [redrawProvider, setRedrawProvider] = useState<string>('google');
  const [redrawModel, setRedrawModel] = useState<string>('gemini-2.5-flash-image');
  const [isGeneratingRedraw, setIsGeneratingRedraw] = useState(false);
  const [generatedRedrawImage, setGeneratedRedrawImage] = useState<string | null>(null);
  const [showRecharge, setShowRecharge] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  // This only controls UI visibility. Supabase RLS/RPC policies must enforce
  // every privileged operation on the server.
  const isAdmin = user?.app_metadata?.role === 'admin';

  // Fix: Reset redraw state when selecting a different asset or closing modal
  useEffect(() => {
      setGeneratedRedrawImage(null);
      setRedrawPrompt('');
      setIsGeneratingRedraw(false);
      setShowRedrawPanel(false);
  }, [selectedAsset?.id]);

  useEffect(() => {
      if (activeTab === 'assets' && !isSyncing) {
          getAssetsFromDB().then(setAssets).catch(console.error);
      }
  }, [activeTab, isSyncing]);

  useEffect(() => {
      const loadBanners = async () => {
          const { data } = await supabase
              .from('app_banners')
              .select('id, image_url, link_url, title')
              .eq('is_active', true)
              .order('sort_order', { ascending: false })
              .order('created_at', { ascending: false });
          if (data) setBanners(data);
      };
      loadBanners();
  }, []);

  const totalSlides = 1 + banners.length;
  useEffect(() => {
      if (totalSlides <= 1) return;
      const interval = setInterval(() => {
          setHeroSlideIndex(prev => (prev + 1) % totalSlides);
      }, 6000); 
      return () => clearInterval(interval);
  }, [totalSlides]);

  const handleBannerClick = (e: React.MouseEvent, link?: string) => {
      if (!link) { e.preventDefault(); return; }
      if (link === 'internal://recharge') {
          e.preventDefault();
          if (!user) { alert(language === 'zh' ? "请先登录以进行充值" : "Please login to recharge."); onLoginClick?.(); return; }
          setShowRecharge(true);
      }
  };

  const handleOpenConfig = async (project: ProjectMetadata) => {
      // 1. Fetch current settings from DB
      try {
          const data = await loadProjectFromDB(project.id);
          if (data && data.settings) {
              setCurrentConfigSettings(data.settings);
          } else {
              setCurrentConfigSettings(DEFAULT_SETTINGS);
          }
      } catch (e) {
          console.error("Failed to load project config", e);
          setCurrentConfigSettings(DEFAULT_SETTINGS);
      }
      setConfigProject(project);
  };

  const handleSaveConfig = async (newSettings: ProjectSettings) => {
      if (!configProject) return;
      try {
          // 1. Load full data again to ensure we don't overwrite concurrent changes (optimistic)
          const data = await loadProjectFromDB(configProject.id);
          if (data) {
              const updatedData = { ...data, settings: newSettings, lastSaved: Date.now() };
              await saveProjectToDB(configProject.id, updatedData);
              // Note: Metadata in `projects` list doesn't strictly need update as settings are internal content
              // But we might want to update lastModified timestamp
              // For simplicity, we assume just saving the content blob is enough for config.
          }
      } catch (e) {
          console.error("Failed to save config", e);
          alert("Failed to save configuration");
      }
  };

  const handleDeleteAsset = async (assetId: string) => { if (confirm(language === 'zh' ? '确定删除此资产吗？' : 'Are you sure you want to delete this asset?')) { await deleteAssetFromDB(assetId); setAssets(prev => prev.filter(a => a.id !== assetId)); setSelectedAsset(null); } };
  const handleToggleFavorite = async (assetId: string) => { const isSelected = selectedAsset && selectedAsset.id === assetId; setAssets(prev => prev.map(a => a.id === assetId ? { ...a, isFavorite: !a.isFavorite } : a)); if (isSelected) { setSelectedAsset(prev => prev ? { ...prev, isFavorite: !prev.isFavorite } : null); } try { await toggleAssetFavorite(assetId); } catch (error) { setAssets(prev => prev.map(a => a.id === assetId ? { ...a, isFavorite: !a.isFavorite } : a)); if (isSelected) { setSelectedAsset(prev => prev ? { ...prev, isFavorite: !prev.isFavorite } : null); } } };
  const handleRenameSubmit = (e?: React.FormEvent) => { if (e) e.preventDefault(); if (projectToRename && renameName.trim() && onRenameProject) { onRenameProject(projectToRename.id, renameName.trim()); setProjectToRename(null); } };
  
  // Mouse Handlers
  const handleViewerWheel = (e: React.WheelEvent) => { e.stopPropagation(); const delta = e.deltaY * -0.001; const newScale = Math.min(Math.max(viewerScale + delta, 0.5), 5); setViewerScale(newScale); };
  const handleMouseDown = (e: React.MouseEvent) => { if (viewerScale > 1) { e.preventDefault(); setIsDragging(true); dragStart.current = { x: e.clientX - viewerPosition.x, y: e.clientY - viewerPosition.y }; } };
  const handleMouseMove = (e: React.MouseEvent) => { if (isDragging) { e.preventDefault(); setViewerPosition({ x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y }); } };
  const handleMouseUp = () => setIsDragging(false);
  const handleZoomIn = () => setViewerScale(s => Math.min(s + 0.5, 5));
  const handleZoomOut = () => setViewerScale(s => Math.max(s - 0.5, 0.5));
  const handleResetZoom = () => { setViewerScale(1); setViewerPosition({ x: 0, y: 0 }); };
  const toggleFullScreen = () => { if (!document.fullscreenElement) { previewContainerRef.current?.requestFullscreen().catch(err => { console.error(`Error attempting to enable full-screen mode: ${err.message}`); }); } else { document.exitFullscreen(); } };

  const handleAssetRedraw = async () => { 
      if (!selectedAsset || !redrawPrompt.trim() || !appSettings) return; 
      
      const shouldCharge = redrawProvider !== 'local-comfy';

      if (shouldCharge) {
          try {
              await performAction('generate_image', `Asset Redraw: ${selectedAsset.name}`);
          } catch (e: any) {
              alert(e.message);
              return;
          }
      }

      setIsGeneratingRedraw(true); 
      setGeneratedRedrawImage(null); 
      
      try { 
          const creds = redrawProvider === 'custom' ? (appSettings.providers.customImage || appSettings.providers.custom) : appSettings.providers.google; 
          const config: ServiceConfig = { provider: redrawProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: redrawModel, isZhenzhenImageGen: creds.isZhenzhenImageGen, isZhenzhenImageEdit: creds.isZhenzhenImageEdit }; 
          
          if (redrawProvider === 'local-comfy') { 
              config.provider = 'local-comfy'; 
              config.baseUrl = appSettings.comfyUiUrl; 
              const wf = appSettings.comfyWorkflows?.img2img?.find(w => w.id === redrawModel) || appSettings.comfyWorkflows?.img2img?.[0]; 
              if (wf) config.comfyWorkflow = wf.json; 
          } 
          
          const results = await editSceneImage(selectedAsset.url, redrawPrompt, 1, config); 
          
          if (results && results.length > 0) { 
              setGeneratedRedrawImage(results[0]); 
          } 
      } catch (error: any) { 
          alert(`Redraw failed: ${error.message}`); 
          if (shouldCharge) {
              await refundAction('generate_image', `Failed Asset Redraw: ${error.message}`);
          }
      } finally { 
          setIsGeneratingRedraw(false); 
      } 
  };

  const handleSaveRedraw = async () => { if (!generatedRedrawImage || !selectedAsset) return; try { const newAsset: Asset = { id: `asset_edit_${Date.now()}`, type: selectedAsset.type, url: generatedRedrawImage, name: `${selectedAsset.name}_Edit`, createdAt: Date.now(), metadata: { ...selectedAsset.metadata, sourceAssetId: selectedAsset.id, redrawPrompt: redrawPrompt, model: redrawModel } }; await saveAssetToDB(newAsset); setAssets(prev => [newAsset, ...prev]); alert(language === 'zh' ? '已保存为新资产' : 'Saved as new asset'); setSelectedAsset(newAsset); } catch (e) { console.error("Save failed", e); } };
  const getEditModels = () => { if (redrawProvider === 'custom') { const customList = appSettings?.customModels?.image || []; if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(空)' : '(Empty)' }]; return customList.map(model => ({ value: model, label: model })); } if (redrawProvider === 'local-comfy') { const workflows = appSettings?.comfyWorkflows?.img2img || []; return workflows.map(wf => ({ value: wf.id, label: wf.name })); } return [ { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash' } ]; };
  const filteredAssets = useMemo(() => { let result = assets; if (viewScope === 'favorites') { result = result.filter(a => a.isFavorite); } if (assetFilter !== 'all') { if (assetFilter === 'character') { result = result.filter(a => a.type === 'character_image' || a.type === 'registration_info'); } else if (assetFilter === 'storyboard') { result = result.filter(a => a.type === 'storyboard_image'); } else if (assetFilter === 'location') { result = result.filter(a => a.type === 'location_image'); } else { result = result.filter(a => a.type === assetFilter); } } return result; }, [assets, assetFilter, viewScope]);
  const AssetTabButton = ({ id, label, icon: Icon }: { id: string, label: string, icon: any }) => ( <button onClick={() => setAssetFilter(id as any)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all border whitespace-nowrap flex-shrink-0 ${assetFilter === id ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : 'bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'}`}> <Icon size={12} /> {label} </button> );
  const getAssetIcon = (type: AssetType) => { switch(type) { case 'character_image': return <User size={16} />; case 'registration_info': return <Fingerprint size={16} />; case 'storyboard_image': return <ImageIcon size={16} />; case 'location_image': return <MapPin size={16} />; case 'video': return <Film size={16} />; case 'script': return <FileText size={16} />; default: return <Database size={16} />; } };
  const getAssetTypeLabel = (type: AssetType) => { switch(type) { case 'character_image': return language === 'zh' ? '角色画像' : 'Character Portrait'; case 'registration_info': return language === 'zh' ? '注册信息' : 'Registration Info'; case 'storyboard_image': return language === 'zh' ? '分镜图' : 'Storyboard'; case 'location_image': return language === 'zh' ? '场景图' : 'Location Image'; case 'video': return language === 'zh' ? '视频片段' : 'Video Clip'; case 'script': return language === 'zh' ? '剧本' : 'Script'; default: return type; } };
  const onImageLoad = (assetId: string, e: React.SyntheticEvent<HTMLImageElement>) => { const { naturalWidth, naturalHeight } = e.currentTarget; if (naturalWidth > 0 && naturalHeight > 0) { setAssetResolutions(prev => ({ ...prev, [assetId]: `${naturalWidth}x${naturalHeight}` })); } };
  const renderInteractivePreview = (asset: Asset) => { if (asset.type === 'video' || (asset.type === 'registration_info' && asset.url && !asset.url.match(/\.(png|jpg|jpeg|webp)$/i))) { return ( <SmartVideo src={asset.url} controls className="max-w-full max-h-[80vh] rounded shadow-lg bg-black" controlsList="nodownload" /> ); } if (asset.type === 'script') { return ( <div className="w-full h-full bg-white dark:bg-gray-800 p-8 rounded-lg shadow-sm overflow-y-auto border border-gray-200 dark:border-gray-700 max-w-3xl mx-auto my-4 min-h-[50vh]"> <h4 className="text-xl font-bold mb-6 text-center text-gray-900 dark:text-white border-b border-gray-100 dark:border-gray-700 pb-4"> {asset.metadata?.projectName || asset.name} </h4> <div className="whitespace-pre-wrap font-serif text-sm md:text-base text-gray-800 dark:text-gray-200 leading-loose"> {asset.metadata?.content || asset.url || 'No content available'} </div> </div> ); } const displayUrl = generatedRedrawImage || asset.url; return ( <div ref={previewContainerRef} className="relative w-full h-full flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing select-none bg-black/5" onWheel={handleViewerWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}> <div className="transition-transform duration-75 ease-out" style={{ transform: `translate(${viewerPosition.x}px, ${viewerPosition.y}px) scale(${viewerScale})`, willChange: 'transform' }}> <SmartImage src={displayUrl} alt={asset.name} className="max-w-[85vw] max-h-[80vh] object-contain shadow-2xl pointer-events-none" onLoad={(e) => !generatedRedrawImage && onImageLoad(asset.id, e)} /> </div> <div className="absolute bottom-6 flex gap-2 bg-black/60 backdrop-blur-md p-1.5 rounded-full border border-white/10 shadow-lg z-50"> <button onClick={handleZoomOut} className="p-2 text-white hover:bg-white/20 rounded-full transition" title={language === 'zh' ? '缩小' : 'Zoom Out'}><ZoomOut size={16} /></button> <button onClick={handleResetZoom} className="p-2 text-white hover:bg-white/20 rounded-full transition" title={language === 'zh' ? '重置缩放' : 'Reset Zoom'}><RotateCcw size={16} /></button> <button onClick={handleZoomIn} className="p-2 text-white hover:bg-white/20 rounded-full transition" title={language === 'zh' ? '放大' : 'Zoom In'}><ZoomIn size={16} /></button> <div className="w-px h-4 bg-white/20 my-auto mx-1"></div> <button onClick={toggleFullScreen} className="p-2 text-white hover:bg-white/20 rounded-full transition" title={language === 'zh' ? '全屏' : 'Full Screen'}><Expand size={16} /></button> <span className="text-[10px] text-white/80 font-mono flex items-center px-2 border-l border-white/20 ml-1"> {Math.round(viewerScale * 100)}% </span> </div> </div> ); };
  const isImageAssset = selectedAsset && (selectedAsset.type === 'storyboard_image' || selectedAsset.type === 'character_image' || selectedAsset.type === 'location_image');
  const greeting = useMemo(() => { const hour = new Date().getHours(); if (language === 'zh') { if (hour < 6) return '夜深了，注意休息'; if (hour < 12) return '早上好'; if (hour < 18) return '下午好'; return '晚上好'; } else { if (hour < 6) return 'Good Night'; if (hour < 12) return 'Good Morning'; if (hour < 18) return 'Good Afternoon'; return 'Good Evening'; } }, [language]);
  const renderCloudStatus = () => { if (!cloudSyncStatus || cloudSyncStatus === 'idle') return null; switch (cloudSyncStatus) { case 'syncing': return ( <div className="flex items-center gap-1.5 text-blue-500 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded-full text-[10px] font-medium border border-blue-100 dark:border-blue-800 transition-all animate-in fade-in" title={language === 'zh' ? '正在同步到云端...' : 'Syncing to Cloud...'}> <Loader2 size={12} className="animate-spin" /> <span className="hidden sm:inline">{language === 'zh' ? '同步中' : 'Syncing'}</span> </div> ); case 'synced': return ( <div className="flex items-center gap-1.5 text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 px-2 py-1 rounded-full text-[10px] font-medium border border-green-100 dark:border-green-800 transition-all animate-in fade-in" title={language === 'zh' ? '所有更改已保存到云端' : 'All changes saved to Cloud'}> <Cloud size={12} className="fill-green-100 dark:fill-green-900" /> <Check size={8} className="absolute ml-[3px] mt-[1px] text-green-700 dark:text-green-300 font-bold" strokeWidth={4} /> <span className="hidden sm:inline ml-1">{language === 'zh' ? '已同步' : 'Synced'}</span> </div> ); case 'error': return ( <div className="flex items-center gap-1.5 text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded-full text-[10px] font-medium border border-red-100 dark:border-red-800 transition-all animate-in fade-in" title={language === 'zh' ? '云端同步失败' : 'Cloud Sync Failed'}> <AlertCircle size={12} /> <span className="hidden sm:inline">{language === 'zh' ? '同步失败' : 'Error'}</span> </div> ); default: return null; } };

  return (
    <div className="h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-sans overflow-hidden flex flex-col transition-colors duration-200">
      <style>{`@keyframes bg-scroll-left-to-right { 0% { background-position: 0 0; } 100% { background-position: 1000px 0; } } .animate-hero-pattern { animation: bg-scroll-left-to-right 60s linear infinite; }`}</style>
      <div className="h-20 px-8 flex items-center justify-between border-b border-white/50 dark:border-white/5 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md shrink-0 z-20 sticky top-0"> 
        <div className="flex items-center gap-8"> 
            <Logo size="medium" showSlogan={true} language={language} className="hover:scale-105 transition-transform duration-300" /> 
            <div className="flex bg-gray-100/50 dark:bg-gray-800/50 rounded-full p-1 border border-gray-200/50 dark:border-gray-700/50"> 
                <button onClick={() => setActiveTab('projects')} className={`px-6 py-2 rounded-full text-sm font-bold transition-all flex items-center gap-2 ${activeTab === 'projects' ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-md' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}> <Folder size={16} /> {t.projects} </button> 
                <button onClick={() => setActiveTab('assets')} className={`px-6 py-2 rounded-full text-sm font-bold transition-all flex items-center gap-2 ${activeTab === 'assets' ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-md' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'}`}> <Database size={16} /> {t.assetLibrary} </button> 
            </div> 
        </div> 
        <div className="flex items-center gap-4"> 
            {renderCloudStatus()} 
            {user ? ( 
                <div className="flex items-center gap-3 bg-white/50 dark:bg-gray-800/50 rounded-full pr-1 pl-4 py-1.5 border border-gray-200 dark:border-gray-700 shadow-sm backdrop-blur-sm hover:shadow-md transition-shadow"> 
                    <UserBalance /> 
                    <div className="hidden sm:flex flex-col items-end leading-none"> 
                        <span className="text-xs font-bold text-gray-900 dark:text-white truncate max-w-[120px]">{user.user_metadata?.full_name || user.email?.split('@')[0]}</span> 
                        <button onClick={() => setShowRecharge(true)} className="text-[10px] text-green-600 dark:text-green-400 font-bold mt-0.5 hover:underline flex items-center gap-0.5 cursor-pointer uppercase tracking-wider"> Pro Plan 💎 </button> 
                    </div> 
                    <button onClick={onLogout} className="p-2 rounded-full text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20 transition" title={language === 'zh' ? '注销' : 'Logout'}> <LogOut size={16} /> </button> 
                </div> 
            ) : ( 
                <button onClick={onLoginClick} className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold transition-all shadow-lg shadow-indigo-600/20 hover:shadow-indigo-600/40 hover:-translate-y-0.5"> <UserCircle size={18} /> {language === 'zh' ? '登录' : 'Login'} </button> 
            )} 
            <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 mx-1 hidden md:block"></div> 
            <div className="flex items-center gap-2"> 
                {isAdmin && ( <button onClick={() => setShowAdminPanel(true)} className="w-10 h-10 rounded-full flex items-center justify-center text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition border border-indigo-100 dark:border-indigo-800" title={language === 'zh' ? '管理员审核台' : 'Admin Panel'}> <ShieldCheck size={18} /> </button> )} 
                <button onClick={onOpenRules} className="w-10 h-10 rounded-full flex items-center justify-center text-gray-500 hover:text-blue-600 bg-gray-100 dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition" title={language === 'zh' ? 'AI 导演规则' : 'Director Rules'}><Clapperboard size={18} /></button> 
                <button onClick={onToggleTheme} className="w-10 h-10 rounded-full flex items-center justify-center text-gray-500 hover:text-orange-500 bg-gray-100 dark:bg-gray-800 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button> 
                <button onClick={onOpenSettings} className="w-10 h-10 rounded-full flex items-center justify-center text-gray-500 hover:text-gray-900 dark:hover:text-white bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition"><SettingsIcon size={18} /></button> 
            </div> 
        </div> 
      </div>

      <div className="flex-1 overflow-y-auto relative custom-scrollbar">
        {activeTab === 'projects' && (
            <div className="p-8 pb-20 max-w-[1600px] mx-auto space-y-12">
                <div className="relative w-full rounded-3xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500 group aspect-[4/3] sm:aspect-[2/1] md:aspect-[21/9] xl:aspect-[3/1] min-h-[340px]">
                    <div className="relative w-full h-full">
                        <div className={`absolute inset-0 w-full h-full bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600 transition-opacity duration-700 ease-in-out ${heroSlideIndex === 0 ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}> <div className="absolute top-0 right-0 p-12 opacity-10"> <Clapperboard size={300} className="text-white" /> </div> <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10 animate-hero-pattern"></div> <div className="relative z-10 flex flex-col justify-center h-full p-10 md:p-14 max-w-3xl"> <div className="flex items-center gap-3 text-indigo-100 font-medium mb-4 text-sm md:text-base bg-white/10 w-fit px-4 py-1.5 rounded-full backdrop-blur-sm border border-white/10"> <Sparkles size={16} className="text-yellow-300" /> {greeting}, {user?.user_metadata?.full_name || (language === 'zh' ? '创作者' : 'Creator')} </div> <h1 className="text-4xl md:text-5xl lg:text-6xl font-black tracking-tight mb-4 leading-tight text-white"> {t.startTitle} </h1> <p className="text-lg md:text-xl text-indigo-100 max-w-2xl mb-8 leading-relaxed font-light opacity-90"> {t.startSubtitle} </p> <div className="flex flex-wrap gap-4"> <button onClick={() => onCreateNew(undefined)} className="group flex items-center gap-3 px-8 py-4 bg-white text-indigo-600 rounded-full font-bold text-lg shadow-xl hover:shadow-2xl hover:bg-gray-50 transition-all transform hover:-translate-y-1"> <Plus size={24} className="group-hover:rotate-90 transition-transform duration-300" /> {t.createButton} </button> </div> </div> </div>
                        {banners.map((banner, index) => { const slideIndex = index + 1; const isActive = heroSlideIndex === slideIndex; return ( <a key={banner.id} href={banner.link_url === 'internal://recharge' ? '#' : (banner.link_url || undefined)} target={banner.link_url === 'internal://recharge' ? undefined : "_blank"} rel="noreferrer" className={`absolute inset-0 w-full h-full bg-gray-900 transition-opacity duration-700 ease-in-out ${isActive ? 'opacity-100 z-10' : 'opacity-0 z-0'}`} onClick={(e) => handleBannerClick(e, banner.link_url)} style={{ cursor: banner.link_url ? 'pointer' : 'default' }}> <img src={banner.image_url} alt={banner.title || "Banner"} className="w-full h-full object-cover" loading="lazy" /> <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-60"></div> {banner.link_url && ( <div className="absolute bottom-10 right-10 bg-white/20 backdrop-blur-md border border-white/30 text-white px-6 py-2.5 rounded-full flex items-center gap-2 font-bold hover:bg-white/30 transition-all group-hover:translate-x-1"> {banner.link_url === 'internal://recharge' ? ( <>立即充值 <Zap size={18} className="text-orange-500 fill-orange-500"/></> ) : ( <>了解更多 <ChevronRight size={18} /></> )} </div> )} </a> ); })}
                    </div>
                    {totalSlides > 1 && ( <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex gap-2"> {Array.from({ length: totalSlides }).map((_, idx) => ( <button key={idx} onClick={(e) => { e.preventDefault(); setHeroSlideIndex(idx); }} className={`h-1.5 rounded-full transition-all shadow-sm ${idx === heroSlideIndex ? 'w-8 bg-white' : 'w-2 bg-white/40 hover:bg-white/60'}`} /> ))} </div> )}
                </div>

                <div className="animate-in fade-in slide-in-from-bottom-8 duration-700 delay-100">
                    <div className="flex items-center justify-between mb-6"> 
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100 flex items-center gap-3"> 
                            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg text-indigo-600 dark:text-indigo-400"><FileVideo size={20} /></div> 
                            {t.recentProjects} 
                        </h2> 
                        <div className="flex bg-white dark:bg-gray-900 rounded-lg p-1 border border-gray-200 dark:border-gray-800 shadow-sm"> 
                            <button onClick={() => setViewMode('grid')} className={`p-2 rounded-md transition ${viewMode === 'grid' ? 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'}`}><LayoutGrid size={18} /></button> 
                            <button onClick={() => setViewMode('list')} className={`p-2 rounded-md transition ${viewMode === 'list' ? 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'}`}><List size={18} /></button> 
                        </div> 
                    </div>
                    {projects.length > 0 ? ( 
                        <div className={viewMode === 'grid' ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-6" : "space-y-3"}> 
                            {viewMode === 'grid' && ( <div onClick={() => onCreateNew(undefined)} className="group bg-white dark:bg-gray-900 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer transition-all min-h-[260px] hover:border-indigo-500 hover:bg-indigo-50/5 dark:hover:bg-indigo-900/10"> <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4 transition-transform group-hover:scale-110 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/30 group-hover:text-indigo-600 text-gray-400"> <Plus size={32} /> </div> <h3 className="text-lg font-bold text-gray-500 dark:text-gray-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{t.newProject}</h3> </div> )} 
                            {projects.map((project) => ( 
                                <ProjectCard 
                                    key={project.id} 
                                    project={project} 
                                    isSelected={selectedProjectId === project.id} 
                                    viewMode={viewMode} 
                                    onClick={() => setSelectedProjectId(prev => prev === project.id ? null : project.id)} 
                                    onDoubleClick={() => onOpenProject(project.id)} 
                                    onRename={(e) => { e.stopPropagation(); setProjectToRename(project); setRenameName(project.title); }} 
                                    onDelete={(e) => { e.stopPropagation(); setProjectToDelete(project); }} 
                                    onConfig={(e) => { e.stopPropagation(); handleOpenConfig(project); }}
                                    onRun={(e) => { e.stopPropagation(); onRunAutomation?.(project.id); }}
                                    t={t} 
                                /> 
                            ))} 
                        </div> 
                    ) : ( <div className="flex flex-col items-center justify-center py-20 bg-white/50 dark:bg-gray-900/50 rounded-3xl border border-dashed border-gray-300 dark:border-gray-700"> <div className="w-24 h-24 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mb-6"> <Film size={48} className="text-gray-300 dark:text-gray-600" /> </div> <h3 className="text-xl font-bold text-gray-700 dark:text-gray-300 mb-2">{t.emptyState}</h3> <button onClick={() => onCreateNew(undefined)} className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"> {t.emptyStateAction} </button> </div> )}
                </div>
            </div>
        )}
        
        {activeTab === 'assets' && (
            <div className="flex flex-col min-h-full">
                <div className="sticky top-0 z-10 px-8 pt-8 pb-4 bg-gray-50/95 dark:bg-gray-950/95 backdrop-blur-sm border-b border-transparent transition-all space-y-4">
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200 flex items-center gap-3">
                            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg text-indigo-600 dark:text-indigo-400"><Database size={20} /></div>
                            {t.assetLibrary}
                        </h2>
                        
                        <div className="flex bg-gray-200 dark:bg-gray-800 p-1 rounded-lg">
                            <button onClick={() => setViewScope('all')} className={`px-4 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewScope === 'all' ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400'}`}> {language === 'zh' ? '全部' : 'All'} </button>
                            <button onClick={() => setViewScope('favorites')} className={`px-4 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewScope === 'favorites' ? 'bg-white dark:bg-gray-700 text-yellow-600 dark:text-yellow-400 shadow-sm' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400'}`}> <Star size={14} fill={viewScope === 'favorites' ? "currentColor" : "none"} /> {language === 'zh' ? '收藏' : 'Favorites'} </button>
                        </div>
                    </div>
                    
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
                        <AssetTabButton id="all" label={language === 'zh' ? '全部类型' : 'All Types'} icon={LayoutGrid} />
                        <AssetTabButton id="character" label={language === 'zh' ? '角色 & 注册' : 'Characters & Reg'} icon={User} />
                        <AssetTabButton id="storyboard" label={language === 'zh' ? '分镜图' : 'Storyboards'} icon={ImageIcon} />
                        <AssetTabButton id="location" label={language === 'zh' ? '场景图' : 'Locations'} icon={MapPin} />
                        <AssetTabButton id="video" label={language === 'zh' ? '视频' : 'Videos'} icon={Film} />
                        <AssetTabButton id="script" label={language === 'zh' ? '剧本' : 'Scripts'} icon={FileText} />
                    </div>
                </div>
                
                <div className="px-8 pb-20 pt-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                        {filteredAssets.map(asset => {
                            const isSynced = !asset.url.startsWith('blob:') && !asset.url.startsWith('data:');
                            return (
                            <div key={asset.id} className="group relative bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden cursor-pointer hover:shadow-xl hover:border-indigo-300 dark:hover:border-indigo-700 transition-all" onClick={() => setSelectedAsset(asset)}>
                                <div className="aspect-square bg-gray-100 dark:bg-gray-800 relative flex items-center justify-center overflow-hidden">
                                    {asset.type === 'video' ? (
                                        <SmartVideo src={asset.url} className="w-full h-full object-cover" />
                                    ) : asset.type === 'script' || (asset.type === 'registration_info' && !asset.url) ? (
                                        <div className="flex flex-col items-center gap-2 text-gray-400">
                                            {getAssetIcon(asset.type)}
                                            <span className="text-[10px] font-bold uppercase">{asset.type === 'script' ? 'SCRIPT' : 'META'}</span>
                                        </div>
                                    ) : (
                                        <SmartImage 
                                            src={asset.url} 
                                            className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-500" 
                                            alt={asset.name} 
                                            onLoad={(e) => onImageLoad(asset.id, e)} 
                                        />
                                    )}
                                    {asset.type === 'registration_info' && ( <div className="absolute inset-0 bg-black/40 flex items-center justify-center backdrop-blur-[1px]"> <div className="bg-green-500 text-white text-[10px] font-bold px-3 py-1 rounded-full shadow-lg flex items-center gap-1.5"> <Fingerprint size={12} /> REG </div> </div> )}
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-3"> <div className="flex justify-between items-end w-full"> {assetResolutions[asset.id] && (asset.type === 'storyboard_image' || asset.type === 'character_image' || asset.type === 'location_image') && ( <span className="text-[9px] text-white/90 bg-white/20 backdrop-blur-sm px-1.5 py-0.5 rounded border border-white/10 font-mono"> {assetResolutions[asset.id]} </span> )} <div className="flex gap-2 ml-auto"> <button onClick={(e) => { e.stopPropagation(); handleToggleFavorite(asset.id); }} className={`p-1.5 rounded-full transition ${asset.isFavorite ? 'bg-yellow-500 text-white' : 'bg-black/50 text-white hover:bg-yellow-500'}`}> <Star size={14} fill={asset.isFavorite ? "currentColor" : "none"} /> </button> <button onClick={(e) => { e.stopPropagation(); handleDeleteAsset(asset.id); }} className="p-1.5 bg-red-500/80 hover:bg-red-600 text-white rounded-full transition"><Trash2 size={14} /></button> </div> </div> </div>
                                    <div className="absolute top-2 left-2 bg-black/50 text-white text-[9px] px-2 py-1 rounded backdrop-blur-sm flex items-center gap-1 shadow-sm"> {getAssetIcon(asset.type)} </div>
                                    <div className={`absolute bottom-2 right-2 px-1.5 py-1 rounded backdrop-blur-sm shadow-sm ${isSynced ? 'bg-blue-600/80 text-white' : 'bg-yellow-500/80 text-white'}`} title={isSynced ? (language === 'zh' ? '已同步到云端' : 'Synced to Cloud') : (language === 'zh' ? '仅本地' : 'Local Only')}> {isSynced ? <Cloud size={10} fill="currentColor" /> : <HardDrive size={10} />} </div>
                                    {asset.isFavorite && ( <div className="absolute top-2 right-2 text-yellow-500 drop-shadow-md"> <Star size={16} fill="currentColor" /> </div> )}
                                </div>
                                <div className="p-3">
                                    <h4 className="text-xs font-bold truncate text-gray-700 dark:text-gray-200" title={asset.name}>{asset.name}</h4>
                                    <div className="flex justify-between items-center mt-1"> <span className="text-[9px] text-gray-400 truncate max-w-[70%]">{asset.metadata?.projectName || 'Unknown Project'}</span> <span className="text-[9px] text-gray-300">{new Date(asset.createdAt).toLocaleDateString()}</span> </div>
                                </div>
                            </div>
                        )})}
                        {filteredAssets.length === 0 && (
                            <div className="col-span-full py-16 text-center text-gray-400 dark:text-gray-600 italic border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-xl bg-white/50 dark:bg-gray-900/50">
                                {language === 'zh' ? '暂无此类资产' : 'No assets found in this category'}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        )}
      </div>

      {selectedAsset && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md" onClick={() => {
            // Close Action
            setSelectedAsset(null);
            setGeneratedRedrawImage(null);
            setRedrawPrompt('');
            setIsGeneratingRedraw(false);
            setShowRedrawPanel(false);
        }}>
            <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 border border-gray-200 dark:border-gray-800" onClick={e => e.stopPropagation()}>
                <div className="h-16 px-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-white dark:bg-gray-900 shrink-0 z-20">
                    <div className="flex items-center gap-3 overflow-hidden">
                        <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 shrink-0"> {getAssetIcon(selectedAsset.type)} </div>
                        <div className="min-w-0"> <h3 className="text-lg font-bold text-gray-900 dark:text-white truncate flex items-center gap-2"> {selectedAsset.name} {!selectedAsset.url.startsWith('blob:') && !selectedAsset.url.startsWith('data:') ? ( <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-bold border border-blue-200 dark:border-blue-800">CLOUD</span> ) : ( <span className="px-2 py-0.5 rounded-full bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400 text-[10px] font-bold border border-yellow-200 dark:border-yellow-800">LOCAL</span> )} </h3> <p className="text-xs text-gray-500 flex items-center gap-2"> <span>{new Date(selectedAsset.createdAt).toLocaleString()}</span> <span>•</span> <span className="uppercase">{getAssetTypeLabel(selectedAsset.type)}</span> </p> </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {isImageAssset && ( <button onClick={() => setShowRedrawPanel(!showRedrawPanel)} className={`p-2 rounded-full transition flex items-center gap-2 px-3 text-xs font-bold ${showRedrawPanel ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500'}`} title={language === 'zh' ? '重绘/编辑' : 'Redraw/Edit'}> <Wand2 size={16} /> <span className="hidden sm:inline">{language === 'zh' ? '重绘' : 'Redraw'}</span> </button> )}
                        <div className="w-px h-6 bg-gray-200 dark:bg-gray-800 mx-1"></div>
                        <button onClick={() => handleToggleFavorite(selectedAsset.id)} className={`p-2 rounded-full transition ${selectedAsset.isFavorite ? 'bg-yellow-100 text-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-400' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400'}`} title={language === 'zh' ? '收藏' : 'Favorite'}> <Star size={20} fill={selectedAsset.isFavorite ? "currentColor" : "none"} /> </button>
                        <div className="w-px h-6 bg-gray-200 dark:bg-gray-800 mx-1"></div>
                        <button onClick={() => { const link = document.createElement('a'); link.href = selectedAsset.url; if (selectedAsset.type === 'script') { const blob = new Blob([selectedAsset.metadata?.content || ''], { type: 'text/plain' }); link.href = URL.createObjectURL(blob); } link.download = selectedAsset.name; link.click(); }} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full text-gray-500 transition" title={language === 'zh' ? '下载' : 'Download'}> <Download size={20} /> </button>
                        <div className="w-px h-6 bg-gray-200 dark:bg-gray-800 mx-1"></div>
                        <button onClick={() => { handleDeleteAsset(selectedAsset.id); setSelectedAsset(null); }} className="p-2 hover:bg-red-50 dark:hover:bg-red-900/20 text-gray-400 hover:text-red-500 rounded-full transition" title={language === 'zh' ? '删除' : 'Delete'}> <Trash2 size={20} /> </button>
                        <button onClick={() => {
                            setSelectedAsset(null);
                            setGeneratedRedrawImage(null);
                            setRedrawPrompt('');
                            setIsGeneratingRedraw(false);
                            setShowRedrawPanel(false);
                        }} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full text-gray-500 transition ml-2"> <X size={24} /> </button>
                    </div>
                </div>
                <div className="flex-1 overflow-hidden flex flex-col lg:flex-row">
                    <div className="flex-1 bg-gray-200 dark:bg-black relative overflow-hidden flex items-center justify-center"> <div className="absolute inset-0 bg-[url('https://res.cloudinary.com/demo/image/upload/v1675317765/transparent_bg_dark.png')] opacity-10 pointer-events-none"></div> {renderInteractivePreview(selectedAsset)} </div>
                    <div className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 overflow-y-auto shrink-0 z-10">
                        {showRedrawPanel ? (
                            <div className="space-y-6 animate-in slide-in-from-right-4 fade-in duration-300 h-full flex flex-col"> <div className="flex items-center justify-between mb-2"> <h4 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2"> <Wand2 size={14} className="text-indigo-500"/> {language === 'zh' ? '图片重绘' : 'Image Redraw'} </h4> <button onClick={() => setShowRedrawPanel(false)} className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">{language === 'zh' ? '返回元数据' : 'Back to Meta'}</button> </div> <div className="space-y-4 flex-1 overflow-y-auto custom-scrollbar"> <div className="space-y-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700"> <div className="grid grid-cols-1 gap-2"> <label className="text-[10px] font-bold text-gray-500 uppercase">Provider</label> <select value={redrawProvider} onChange={(e) => setRedrawProvider(e.target.value)} className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs outline-none focus:border-indigo-500"> <option value="google">Google Gemini</option> <option value="custom">Custom</option> {appSettings?.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>} </select> </div> <div className="grid grid-cols-1 gap-2"> <label className="text-[10px] font-bold text-gray-500 uppercase">Model</label> <select value={redrawModel} onChange={(e) => setRedrawModel(e.target.value)} className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 text-xs outline-none focus:border-indigo-500"> {getEditModels().map(m => ( <option key={m.value} value={m.value}>{m.label}</option> ))} </select> </div> </div> <div className="space-y-2"> <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase"> {language === 'zh' ? '重绘提示词' : 'Redraw Prompt'} </label> <textarea value={redrawPrompt} onChange={(e) => setRedrawPrompt(e.target.value)} placeholder={language === 'zh' ? '描述你想要的修改 (例如: 加上一顶红色帽子)...' : 'Describe changes (e.g. add a red hat)...'} className="w-full h-24 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-xs outline-none focus:border-indigo-500 resize-none" /> </div> <button onClick={handleAssetRedraw} disabled={isGeneratingRedraw || !redrawPrompt.trim()} className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg font-bold text-xs shadow-md transition flex items-center justify-center gap-2"> {isGeneratingRedraw ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />} {isGeneratingRedraw ? (language === 'zh' ? '正在生成...' : 'Generating...') : (language === 'zh' ? '开始重绘' : 'Generate')} </button> {generatedRedrawImage && ( <div className="mt-4 p-3 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800 animate-in fade-in slide-in-from-bottom-2"> <div className="flex items-center gap-2 text-green-700 dark:text-green-400 text-xs font-bold mb-2"> <CheckCircle size={14} /> {language === 'zh' ? '生成成功' : 'Generation Successful'} </div> <div className="relative aspect-video rounded overflow-hidden border border-gray-200 dark:border-gray-700 mb-3 cursor-zoom-in" onClick={() => {}}> <img src={generatedRedrawImage} className="w-full h-full object-cover" /> </div> <div className="flex gap-2"> <button onClick={handleSaveRedraw} className="flex-1 py-2 bg-green-600 hover:bg-green-500 text-white rounded font-bold text-xs shadow-sm transition"> {language === 'zh' ? '保存新资产' : 'Save Asset'} </button> <button onClick={() => setGeneratedRedrawImage(null)} className="px-3 py-2 bg-white dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/30 text-gray-500 hover:text-red-500 border border-gray-200 dark:border-gray-700 rounded transition" title={language === 'zh' ? '丢弃' : 'Discard'}> <Trash2 size={14} /> </button> </div> </div> )} </div> </div>
                        ) : (
                            <div className="animate-in fade-in duration-300"> <h4 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider mb-4 flex items-center gap-2"> <FileJson size={14} className="text-indigo-500"/> {language === 'zh' ? '元数据' : 'Metadata'} </h4> <div className="space-y-4"> {(!selectedAsset.url.startsWith('blob:') && !selectedAsset.url.startsWith('data:') && !selectedAsset.url.startsWith('http')) && ( <div className="space-y-1 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-100 dark:border-blue-800"> <label className="text-xs text-blue-700 dark:text-blue-300 font-bold flex items-center gap-1.5 uppercase tracking-wider mb-1"> <Cloud size={12} /> {language === 'zh' ? '云端存储路径 (R2 Key)' : 'Cloud Storage Key'} </label> <div className="flex items-center gap-2"> <div className="flex-1 text-[10px] font-mono text-blue-800 dark:text-blue-200 break-all select-all leading-relaxed"> {selectedAsset.url} </div> <button onClick={() => { navigator.clipboard.writeText(selectedAsset.url); alert(language === 'zh' ? '已复制' : 'Copied'); }} className="p-1.5 hover:bg-blue-100 dark:hover:bg-blue-800 rounded-md text-blue-600 dark:text-blue-400 transition shrink-0" title={language === 'zh' ? '复制路径' : 'Copy Path'} > <Copy size={12} /> </button> </div> </div> )} {assetResolutions[selectedAsset.id] && (selectedAsset.type === 'storyboard_image' || selectedAsset.type === 'character_image' || selectedAsset.type === 'location_image') && ( <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg border border-gray-100 dark:border-gray-700 flex items-center justify-between"> <span className="text-xs font-medium text-gray-500">{language === 'zh' ? '分辨率' : 'Resolution'}</span> <span className="text-xs font-mono font-bold text-gray-800 dark:text-gray-200">{assetResolutions[selectedAsset.id]}</span> </div> )} {selectedAsset.metadata?.soraInfo && ( <div className="bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-900/20 dark:to-indigo-900/20 p-3 rounded-lg border border-purple-100 dark:border-purple-800 mb-4 shadow-sm"> <div className="text-[10px] uppercase font-bold text-purple-600 dark:text-purple-400 mb-1 flex items-center gap-1"> <Fingerprint size={10} /> Sora Cameo Username </div> <div className="flex items-center gap-2"> <code className="bg-white dark:bg-black/20 px-2 py-1 rounded text-xs font-mono select-all flex-1 text-purple-700 dark:text-purple-300 break-all"> @{selectedAsset.metadata.soraInfo.username} </code> <button onClick={() => { navigator.clipboard.writeText(`@{${selectedAsset.metadata.soraInfo.username}}`); }} className="p-1.5 hover:bg-purple-100 dark:hover:bg-purple-800 rounded text-purple-600 dark:text-purple-400 transition" title={language === 'zh' ? '复制 Tag' : 'Copy Tag'} > <Copy size={12} /> </button> </div> </div> )} <div className="space-y-1"> <label className="text-xs text-gray-500 font-medium">Asset ID</label> <div className="text-xs font-mono text-gray-700 dark:text-gray-300 break-all bg-gray-50 dark:bg-gray-800 p-2 rounded border border-gray-200 dark:border-gray-700"> {selectedAsset.id} </div> </div> {selectedAsset.metadata && Object.entries(selectedAsset.metadata).map(([key, value]) => { if (key === 'content' && selectedAsset.type === 'script') return null; if (key === 'soraInfo') return null; return ( <div key={key} className="space-y-1"> <label className="text-xs text-gray-500 font-medium capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</label> <div className="text-sm text-gray-800 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 p-2 rounded border border-gray-100 dark:border-gray-800 break-words max-h-40 overflow-y-auto custom-scrollbar"> {typeof value === 'object' ? <pre className="text-[10px] whitespace-pre-wrap font-mono">{JSON.stringify(value, null, 2)}</pre> : String(value)} </div> </div> ); })} </div> </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
      )}

      {projectToRename && ( <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4"> <div className="bg-white dark:bg-gray-900 border border-gray-200 rounded-xl shadow-2xl w-full max-w-md p-6"> <h3 className="text-lg font-bold mb-4">{t.rename}</h3> <input type="text" value={renameName} onChange={e => setRenameName(e.target.value)} className="w-full bg-gray-50 dark:bg-gray-800 border rounded-lg px-4 py-2 outline-none" autoFocus /> <div className="flex justify-end gap-3 mt-6"> <button onClick={() => setProjectToRename(null)} className="px-4 py-2 text-sm text-gray-500">{language === 'zh' ? '取消' : 'Cancel'}</button> <button onClick={() => handleRenameSubmit()} className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-lg">保存</button> </div> </div> </div> )}
      {projectToDelete && ( <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4"> <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl p-6 w-full max-w-sm text-center animate-in zoom-in-95 duration-200"> <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-900/30 mx-auto flex items-center justify-center text-red-600 dark:text-red-400 mb-4"><AlertTriangle size={28} /></div> <h3 className="text-lg font-bold mb-2 text-gray-900 dark:text-white">{language === 'zh' ? '删除项目？' : 'Delete Project?'}</h3> <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">"{projectToDelete.title}"<br/>{language === 'zh' ? '此操作无法恢复。' : 'This action cannot be undone.'}</p> <div className="flex gap-3"> <button onClick={() => setProjectToDelete(null)} className="flex-1 px-4 py-2.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg font-medium transition">{language === 'zh' ? '取消' : 'Cancel'}</button> <button onClick={() => { onDeleteProject?.(projectToDelete.id); setProjectToDelete(null); }} className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold shadow-lg shadow-red-900/20 transition">{language === 'zh' ? '删除' : 'Delete'}</button> </div> </div> </div> )}
      <RechargeModal isOpen={showRecharge} onClose={() => setShowRecharge(false)} />
      {showAdminPanel && ( <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setShowAdminPanel(false)}> <div className="bg-white dark:bg-gray-900 w-full max-w-5xl h-[85vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-gray-200 dark:border-gray-800" onClick={e => e.stopPropagation()}> <div className="flex justify-between items-center p-4 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900"> <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2"> <ShieldCheck size={20} className="text-indigo-600 dark:text-indigo-400" /> {language === 'zh' ? '管理员控制台' : 'Admin Console'} </h3> <button onClick={() => setShowAdminPanel(false)} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-full transition text-gray-500"> <X size={20}/> </button> </div> <div className="flex-1 overflow-hidden bg-gray-100 dark:bg-black/20"> <AdminRechargePanel /> </div> </div> </div> )}
      
      {/* Config Modal */}
      {configProject && (
          <ProjectConfigModal 
              isOpen={!!configProject}
              onClose={() => setConfigProject(null)}
              project={configProject}
              settings={currentConfigSettings}
              appSettings={appSettings || {} as AppSettings}
              onSave={handleSaveConfig}
              onRunAutomation={onRunAutomation} // Pass handler
              language={language}
          />
      )}
    </div>
  );
}

export default Dashboard;
