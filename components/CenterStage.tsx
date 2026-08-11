
import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Play, Pause, SkipBack, SkipForward, Image as ImageIcon, ZoomIn, ZoomOut, Maximize, RefreshCw, Download, Users, Sparkles, Upload, Video as VideoIcon, CheckCircle, Clock, UserPlus, Info, Copy, Cloud, ExternalLink, Link as LinkIcon, RotateCcw, Loader2, Save, ToggleLeft, ToggleRight, MapPin, AlertCircle } from 'lucide-react';
import { Scene, SceneStatus, ProjectSettings, Character, ServiceConfig, AppSettings, Asset, AssetType, SceneLocation } from '../types';
import { TRANSLATIONS } from '../utils/translations';
import { SmartImage } from './SmartImage';
import { useAssetUrl } from '../hooks/useAssetUrl'; // Import Hook
import { cloudService } from '../services/cloudService'; // Import Cloud Service

interface CenterStageProps {
  viewMode?: 'scene' | 'character' | 'location';
  activeScene: Scene | undefined;
  activeCharacter?: Character | undefined; 
  activeLocation?: SceneLocation | undefined;
  activeTab?: 'image' | 'cameo'; 
  onTabChange?: (tab: 'image' | 'cameo') => void; 
  settings?: ProjectSettings;
  appSettings?: AppSettings; 
  onGenerateVideo?: (id: string) => void;
  onGenerateStoryboard?: (id: string) => void;
  onGenerateCharacterImage?: (id: string, prompt?: string, forceNew?: boolean) => Promise<void>; 
  onGenerateLocationImage?: (id: string, prompt?: string, forceNew?: boolean) => Promise<void>;
  onUpdateCharacter?: (id: string, updates: any) => void; 
  onUpdateLocation?: (id: string, updates: any) => void;
  onGenerateCharacterVideo?: (id: string, prompt?: string, skipRefImage?: boolean) => Promise<void>; 
  generatingCharIds?: string[]; 
  language?: 'en' | 'zh';
  onSaveAsset?: (asset: Asset) => Promise<void>; 
  onRegisterCharacter?: (id: string, videoFile: File | null, videoUrl: string, start: number, end: number) => Promise<void>;
  registeringCharIds?: string[];
  projectTitle?: string; 
  projectId?: string; 
}

const CenterStage: React.FC<CenterStageProps> = ({ 
    viewMode = 'scene',
    activeScene, 
    activeCharacter,
    activeLocation,
    activeTab = 'image',
    onTabChange,
    settings, 
    appSettings,
    onGenerateVideo, 
    onGenerateStoryboard, 
    onGenerateCharacterImage,
    onGenerateLocationImage,
    onUpdateCharacter,
    onUpdateLocation,
    onGenerateCharacterVideo,
    generatingCharIds = [],
    language = 'en',
    onSaveAsset,
    onRegisterCharacter,
    registeringCharIds = [],
    projectTitle,
    projectId
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const prevCharIdRef = useRef<string | null>(null);
  const prevLocIdRef = useRef<string | null>(null);
  
  const progressBarRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  
  const [videoDuration, setVideoDuration] = useState(0);
  
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });

  const [isGeneratingChar, setIsGeneratingChar] = useState(false);
  const [isGeneratingLoc, setIsGeneratingLoc] = useState(false);
  
  const [charPrompt, setCharPrompt] = useState('');
  const [locPrompt, setLocPrompt] = useState('');
  
  const [cameoPrompt, setCameoPrompt] = useState(''); 
  const [skipRefImage, setSkipRefImage] = useState(true); 

  const [cameoVideoFile, setCameoVideoFile] = useState<File | null>(null);
  const [cameoVideoUrl, setCameoVideoUrl] = useState('');
  const [uploadedCameoUrl, setUploadedCameoUrl] = useState<string | null>(null); 
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(3);
  const cameoVideoRef = useRef<HTMLVideoElement>(null);
  const [manualUrlInput, setManualUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);

  // --- RESOLVE ASSET URLS FOR CLOUD SUPPORT ---
  const initialVideoUrl = useAssetUrl(activeScene?.videoUrl);
  // We resolve these for background blur effects which need raw CSS urls
  const resolvedSceneRefUrl = useAssetUrl(activeScene?.referenceImageUrl);
  const resolvedCharImgUrl = useAssetUrl(activeCharacter?.imageUrl);
  const resolvedLocImgUrl = useAssetUrl(activeLocation?.imageUrl);
  // Cameo video resolution
  const resolvedCameoUrl = useAssetUrl(cameoVideoUrl);

  // --- VIDEO ERROR HANDLING STATE ---
  const [currentVideoSrc, setCurrentVideoSrc] = useState<string>('');
  const [videoError, setVideoError] = useState(false);
  const [isRefreshingVideo, setIsRefreshingVideo] = useState(false);

  // Sync video source when scene changes or initial resolution completes
  useEffect(() => {
      if (initialVideoUrl) {
          setCurrentVideoSrc(initialVideoUrl);
          setVideoError(false);
          setIsRefreshingVideo(false);
      } else {
          setCurrentVideoSrc('');
      }
  }, [initialVideoUrl, activeScene?.id]);

  const handleVideoError = async () => {
      if (!activeScene?.videoUrl || isRefreshingVideo) return;
      
      console.log(`[CenterStage] Video load failed for ${activeScene.id}, attempting cloud refresh...`);
      setIsRefreshingVideo(true);
      setVideoError(false); // Reset to show loading state

      try {
          // Force refresh the specific asset from cloud
          const newUrl = await cloudService.resolveAssetUrl(activeScene.videoUrl, true);
          if (newUrl && newUrl !== currentVideoSrc) {
              console.log("[CenterStage] Video URL refreshed successfully.");
              setCurrentVideoSrc(newUrl);
              // Auto-play if it was playing or intended to play
              if (videoRef.current) {
                  videoRef.current.load();
              }
          } else {
              console.error("[CenterStage] Failed to refresh video URL.");
              setVideoError(true);
          }
      } catch (e) {
          console.error("[CenterStage] Error during video refresh:", e);
          setVideoError(true);
      } finally {
          setIsRefreshingVideo(false);
      }
  };

  const t = TRANSLATIONS[language].editor;

  const isGeneratingCharVideo = activeCharacter ? generatingCharIds.includes(activeCharacter.id) : false;
  const isRegistering = activeCharacter ? registeringCharIds.includes(activeCharacter.id) : false;

  // ... (Effects for reset state etc remain unchanged) ...
  useEffect(() => {
      setIsPlaying(false);
      setProgress(0);
      setScale(1);
      setPan({ x: 0, y: 0 });
      setVideoDuration(0);
      setIsGeneratingChar(false);
      setIsGeneratingLoc(false);
      setShowUrlInput(false);
      setIsScrubbing(false);
      
      if (viewMode === 'character' && activeCharacter) {
          if (activeCharacter.id !== prevCharIdRef.current) {
              setCharPrompt(activeCharacter.description || '');
              setCameoPrompt(activeCharacter.introLine || activeCharacter.description || '');
              setSkipRefImage(!!activeCharacter.cameoConfig?.soraUsername);
              prevCharIdRef.current = activeCharacter.id;
          }

          if (activeCharacter.cameoConfig) {
              setCameoVideoUrl(activeCharacter.cameoConfig.videoUrl);
              setStartTime(activeCharacter.cameoConfig.startTime);
              setEndTime(activeCharacter.cameoConfig.endTime);
              if (activeCharacter.cameoConfig.videoUrl.startsWith('http')) {
                   setUploadedCameoUrl(activeCharacter.cameoConfig.videoUrl);
              } else {
                   setUploadedCameoUrl(null);
              }
          } else {
              setCameoVideoUrl('');
              setUploadedCameoUrl(null);
              setStartTime(0);
              setEndTime(3);
          }
      } else if (viewMode === 'location' && activeLocation) {
          if (activeLocation.id !== prevLocIdRef.current) {
              setLocPrompt(activeLocation.description || '');
              prevLocIdRef.current = activeLocation.id;
          }
      } else {
          prevCharIdRef.current = null;
          prevLocIdRef.current = null;
      }
  }, [activeScene?.id, activeCharacter?.id, activeLocation?.id, viewMode, activeCharacter?.cameoConfig]);

  const updateScrub = useCallback((clientX: number) => {
      if (progressBarRef.current && videoRef.current) {
          const rect = progressBarRef.current.getBoundingClientRect();
          const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
          const percentage = x / rect.width;
          const duration = videoRef.current.duration || 0;
          
          if (isFinite(duration) && duration > 0) {
              videoRef.current.currentTime = percentage * duration;
              setProgress(percentage * 100);
          }
      }
  }, []);

  const handleScrubStart = (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      setIsScrubbing(true);
      updateScrub(e.clientX);
  };

  useEffect(() => {
      const handleWindowMouseMove = (e: MouseEvent) => {
          if (isScrubbing) {
              e.preventDefault();
              updateScrub(e.clientX);
          }
      };
      const handleWindowMouseUp = () => {
          if (isScrubbing) {
              setIsScrubbing(false);
          }
      };
      if (isScrubbing) {
          window.addEventListener('mousemove', handleWindowMouseMove);
          window.addEventListener('mouseup', handleWindowMouseUp);
      }
      return () => {
          window.removeEventListener('mousemove', handleWindowMouseMove);
          window.removeEventListener('mouseup', handleWindowMouseUp);
      };
  }, [isScrubbing, updateScrub]);

  const togglePlay = (e?: React.MouseEvent) => {
      e?.stopPropagation(); 
      if (videoRef.current) {
          if (isPlaying) {
              videoRef.current.pause();
          } else {
              videoRef.current.play();
          }
          setIsPlaying(!isPlaying);
      }
  };

  const handleTimeUpdate = () => {
      if (videoRef.current && !isScrubbing) {
          const duration = videoRef.current.duration || 1;
          setProgress((videoRef.current.currentTime / duration) * 100);
      }
  };

  const handleLoadedMetadata = () => {
      if (videoRef.current && videoRef.current.duration && isFinite(videoRef.current.duration)) {
          setVideoDuration(videoRef.current.duration);
          setVideoError(false); // Clear error on success
      }
  };

  const handleEnded = () => {
      setIsPlaying(false);
      setProgress(100);
  };

  const handleZoomIn = () => setScale(prev => Math.min(prev + 0.25, 5));
  const handleZoomOut = () => setScale(prev => Math.max(prev - 0.25, 0.5));
  
  const handleResetZoom = () => {
      setScale(1);
      setPan({ x: 0, y: 0 });
  };

  const handleWheel = (e: React.WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY * -0.001;
      const newScale = Math.min(Math.max(scale + delta, 0.1), 5);
      setScale(newScale);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
      if (e.button === 0) { 
          setIsDragging(true);
          dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
      if (isDragging) {
          e.preventDefault();
          setPan({
              x: e.clientX - dragStartRef.current.x,
              y: e.clientY - dragStartRef.current.y
          });
      }
  };

  const handleMouseUp = () => {
      setIsDragging(false);
  };

  const handleRegenerate = (forceNew: boolean = false) => {
      if (viewMode === 'character' && activeCharacter && onGenerateCharacterImage) {
          setIsGeneratingChar(true);
          onGenerateCharacterImage(activeCharacter.id, charPrompt, forceNew).finally(() => setIsGeneratingChar(false));
          return;
      }
      
      if (viewMode === 'location' && activeLocation && onGenerateLocationImage) {
          setIsGeneratingLoc(true);
          onGenerateLocationImage(activeLocation.id, locPrompt, forceNew).finally(() => setIsGeneratingLoc(false));
          return;
      }

      if (!activeScene) return;
      if (activeScene.videoUrl) {
          onGenerateVideo?.(activeScene.id);
      } else {
          onGenerateStoryboard?.(activeScene.id);
      }
  };

  const handleDownload = async () => {
      let src = '';
      let filename = 'download';

      if (viewMode === 'character' && activeCharacter) {
          src = resolvedCharImgUrl || '';
          const safeName = activeCharacter.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
          filename = `character_${safeName || 'unnamed'}.png`;
      } else if (viewMode === 'location' && activeLocation) {
          src = resolvedLocImgUrl || '';
          const safeName = activeLocation.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
          filename = `location_${safeName || 'unnamed'}.png`;
      } else if (activeScene) {
          src = currentVideoSrc || resolvedSceneRefUrl || activeScene.thumbnailUrl || '';
          // If we have a resolved thumbnail but main src is empty, we might want to check
          const ext = activeScene.videoUrl ? 'mp4' : 'png';
          filename = `scene_${activeScene.index + 1}_${activeScene.id.slice(-4)}.${ext}`;
      }

      if (!src) return;
      
      try {
          // If resolved URL is blob or http, fetch it
          const res = await fetch(src);
          const blob = await res.blob();
          const blobUrl = URL.createObjectURL(blob);
          
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(blobUrl);
      } catch (e) {
          console.error("Download failed", e);
          const link = document.createElement('a');
          link.href = src;
          link.download = filename;
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
      }
  };

  const handleSaveToAssetLibrary = async (type: 'video' | 'image') => {
      if (!onSaveAsset) return;
      
      let src = '';
      let name = '';
      let assetType: AssetType = type === 'video' ? 'video' : 'storyboard_image';
      
      let metadata: any = { 
          source: viewMode, 
          characterId: activeCharacter?.id, 
          locationId: activeLocation?.id,
          sceneId: activeScene?.id,
          projectId,
          projectName: projectTitle
      };
      
      if (viewMode === 'character' && activeCharacter) {
          if (type === 'video') {
              src = resolvedCameoUrl || '';
              name = `${activeCharacter.name}_cameo`;
              assetType = 'video';
              metadata.characterName = activeCharacter.name;
          } else {
              src = resolvedCharImgUrl || '';
              name = `${activeCharacter.name}_portrait`;
              assetType = 'character_image';
              metadata = { ...metadata, characterName: activeCharacter.name, characterDescription: activeCharacter.description, soraInfo: activeCharacter.cameoConfig?.soraUsername ? { username: activeCharacter.cameoConfig.soraUsername, id: activeCharacter.cameoConfig.soraId, avatar: activeCharacter.cameoConfig.soraAvatar } : undefined };
          }
      } else if (viewMode === 'location' && activeLocation) {
          src = resolvedLocImgUrl || '';
          name = `${activeLocation.name}_location`;
          assetType = 'location_image';
          metadata = { ...metadata, locationName: activeLocation.name, description: activeLocation.description };
      } else if (activeScene) {
          if (type === 'video') {
              src = currentVideoSrc || '';
              name = `Scene_${activeScene.index + 1}_Video`;
              assetType = 'video';
          } else {
              src = resolvedSceneRefUrl || activeScene.thumbnailUrl || '';
              name = `Scene_${activeScene.index + 1}_Image`;
              assetType = 'storyboard_image';
          }
      }

      if (!src) return;

      try {
          await onSaveAsset({
              id: `asset_${Date.now()}`,
              type: assetType,
              url: src,
              name,
              createdAt: Date.now(),
              metadata
          });
          alert(language === 'zh' ? '已保存到资产库' : 'Saved to Asset Library');
      } catch (e) { console.error("Failed to save asset", e); }
  };
  
  // ... (Other handlers like handleCameoVideoUpload remain same) ...
  const handleCameoVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file && activeCharacter && onUpdateCharacter) {
          const url = URL.createObjectURL(file);
          setCameoVideoFile(file);
          setCameoVideoUrl(url);
          setUploadedCameoUrl(null);
          setShowUrlInput(false);
          
          onUpdateCharacter(activeCharacter.id, {
              cameoConfig: { videoUrl: url, startTime: 0, endTime: 3, soraUsername: activeCharacter.cameoConfig?.soraUsername }
          });
      }
  };

  const handleManualUrlSubmit = () => {
      if (manualUrlInput && activeCharacter && onUpdateCharacter) {
          setCameoVideoFile(null); 
          setCameoVideoUrl(manualUrlInput);
          setUploadedCameoUrl(manualUrlInput); 
          onUpdateCharacter(activeCharacter.id, {
              cameoConfig: { videoUrl: manualUrlInput, startTime: 0, endTime: 3, soraUsername: activeCharacter.cameoConfig?.soraUsername }
          });
          setShowUrlInput(false);
      }
  };

  const handleRegisterClick = () => {
      if (onRegisterCharacter && activeCharacter && cameoVideoUrl) {
          const urlToUse = uploadedCameoUrl || cameoVideoUrl;
          onRegisterCharacter(activeCharacter.id, cameoVideoFile, urlToUse, startTime, endTime);
      }
  };

  const resetCameoPrompt = () => {
      if (activeCharacter) {
          setCameoPrompt(activeCharacter.introLine || activeCharacter.description || '');
      }
  };

  // --- RENDER ---

  // ... (Location and Character Mode Rendering Logic Same as Before) ...
  if (viewMode === 'location') {
      if (!activeLocation) return <div className="flex-1 bg-gray-100 dark:bg-gray-900 flex items-center justify-center flex-col text-gray-400 dark:text-gray-500"><MapPin size={48} className="opacity-20 mb-4" /><p>{language === 'zh' ? '未选择场景' : 'No Location Selected'}</p></div>;
      
      // ... (Location Mode JSX) ...
      return (
        <div className="flex-1 bg-gray-50 dark:bg-gray-950 flex flex-col relative overflow-hidden transition-colors duration-200">
            {/* Top Bar */}
            <div className="h-10 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-4 text-xs select-none z-10 relative">
                <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                    <span className="bg-green-100 dark:bg-green-900/50 px-2 py-0.5 rounded text-green-700 dark:text-green-300 font-bold">Location</span>
                    <span className="font-bold text-gray-900 dark:text-white">{activeLocation.name}</span>
                </div>
            </div>
             {/* Main Viewport */}
            <div className="flex-1 relative bg-gray-100 dark:bg-gray-950/50 overflow-hidden">
                 <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
                     {activeLocation.imageUrl && resolvedLocImgUrl && (
                         <div className="absolute inset-[-50%] w-[200%] h-[200%] opacity-20 dark:opacity-30 blur-3xl scale-125 transition-all duration-700" style={{
                             backgroundImage: `url(${resolvedLocImgUrl})`,
                             backgroundPosition: 'center',
                             backgroundSize: 'cover'
                         }}></div>
                     )}
                     <div className="absolute inset-0 bg-gray-100/50 dark:bg-black/20"></div>
                 </div>
                 {/* ... Location View ... */}
                 <div className="w-full h-full flex items-center justify-center cursor-grab active:cursor-grabbing overflow-hidden z-10 relative" onWheel={handleWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} onDoubleClick={handleResetZoom}>
                    <div className="transition-transform duration-100 ease-out relative shadow-2xl border border-gray-200 dark:border-gray-800 bg-black" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}>
                        {activeLocation.imageUrl ? (
                            <SmartImage src={activeLocation.imageUrl} alt={activeLocation.name} className="max-w-[80vw] max-h-[80vh] object-contain block select-none pointer-events-none" />
                        ) : (
                            <div className="w-[640px] h-[360px] bg-gray-900 flex items-center justify-center text-gray-500 flex-col gap-4">
                                <MapPin size={64} className="opacity-20" />
                                <p className="text-sm">No environment image generated</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            {/* Bottom Controls */}
            <div className="h-16 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-t border-gray-200 dark:border-gray-800 flex items-center px-4 select-none z-20 relative gap-3">
                 <button onClick={() => document.getElementById(`upload-loc-${activeLocation.id}`)?.click()} className="flex flex-col items-center justify-center gap-1 w-16 h-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 transition rounded px-1"><Upload size={16} /><span className="text-[10px] font-medium">{language === 'zh' ? '上传图片' : 'Upload'}</span></button>
                 <div className="flex-1 h-10 bg-gray-100/80 dark:bg-gray-950/80 border border-gray-200 dark:border-gray-700 rounded-full flex items-center px-4 transition-colors focus-within:border-green-500 focus-within:ring-1 focus-within:ring-green-500/50">
                     <input type="text" value={locPrompt} onChange={(e) => setLocPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleRegenerate(false)} className="w-full bg-transparent text-xs text-gray-800 dark:text-gray-200 outline-none placeholder-gray-400 dark:placeholder-gray-600" placeholder={language === 'zh' ? '这里填写环境描述 (临时提示词)...' : 'Environment description (temporary prompt)...'} />
                 </div>
                 {onGenerateLocationImage && (
                     <div className="flex items-center gap-2">
                         <button onClick={() => handleRegenerate(false)} disabled={isGeneratingLoc} className="h-9 px-4 bg-gradient-to-r from-green-600 to-teal-600 hover:from-green-500 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full shadow-md transition flex items-center gap-2">
                             {isGeneratingLoc ? <RefreshCw size={14} className="animate-spin" /> : (activeLocation.imageUrl ? <RefreshCw size={14} /> : <Sparkles size={14} />)}
                             <span className="text-xs font-bold">{activeLocation.imageUrl ? (language === 'zh' ? 'AI 重绘' : 'AI Redraw') : (language === 'zh' ? 'AI 生成' : 'AI Generate')}</span>
                         </button>
                     </div>
                 )}
            </div>
        </div>
      );
  }

  // 2. CHARACTER MODE
  if (viewMode === 'character') {
      if (!activeCharacter) return <div className="flex-1 bg-gray-100 dark:bg-gray-900 flex items-center justify-center flex-col text-gray-400 dark:text-gray-500"><Users size={48} className="opacity-20 mb-4" /><p>{language === 'zh' ? '未选择角色' : 'No Character Selected'}</p></div>;

      // ... (Character Mode JSX) ...
      return (
        <div className="flex-1 bg-gray-50 dark:bg-gray-950 flex flex-col relative overflow-hidden transition-colors duration-200">
            {/* Top Bar */}
            <div className="h-10 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-4 text-xs select-none z-10 relative">
                <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                    <span className="bg-indigo-100 dark:bg-indigo-900/50 px-2 py-0.5 rounded text-indigo-700 dark:text-indigo-300 font-bold">Character</span>
                    <span className="font-bold text-gray-900 dark:text-white">{activeCharacter.name}</span>
                </div>
                <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg border border-gray-200 dark:border-gray-700">
                    <button onClick={() => onTabChange?.('image')} className={`px-3 py-1 rounded-md transition-all flex items-center gap-1 ${activeTab === 'image' ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300 shadow-sm' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`}><ImageIcon size={12} /> {language === 'zh' ? '画像' : 'Image'}</button>
                    <button onClick={() => onTabChange?.('cameo')} className={`px-3 py-1 rounded-md transition-all flex items-center gap-1 ${activeTab === 'cameo' ? 'bg-white dark:bg-gray-700 text-purple-600 dark:text-purple-300 shadow-sm' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`}><VideoIcon size={12} /> Sora Cameo</button>
                </div>
            </div>
             {/* Main Viewport */}
            <div className="flex-1 relative bg-gray-100 dark:bg-gray-950/50 overflow-hidden">
                 {activeTab === 'image' && (
                     <>
                        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
                            {activeCharacter.imageUrl && resolvedCharImgUrl && (
                                <div className="absolute inset-[-50%] w-[200%] h-[200%] opacity-20 dark:opacity-30 blur-3xl scale-125 transition-all duration-700" style={{
                                    backgroundImage: `url(${resolvedCharImgUrl})`,
                                    backgroundPosition: 'center',
                                    backgroundSize: 'cover'
                                }}></div>
                            )}
                            <div className="absolute inset-0 bg-gray-100/50 dark:bg-black/20"></div>
                        </div>
                        {/* Controls Overlay */}
                        <div className="absolute top-4 right-4 flex flex-col gap-2 z-30 bg-black/60 backdrop-blur-sm p-1.5 rounded-lg border border-white/10 shadow-lg transition-opacity duration-200 opacity-80 hover:opacity-100">
                            <button onClick={handleZoomIn} className="p-1.5 text-white hover:bg-white/20 rounded transition"><ZoomIn size={16} /></button>
                            <button onClick={handleZoomOut} className="p-1.5 text-white hover:bg-white/20 rounded transition"><ZoomOut size={16} /></button>
                            <button onClick={handleResetZoom} className="p-1.5 text-white hover:bg-white/20 rounded transition"><Maximize size={16} /></button>
                            <button onClick={() => handleRegenerate(false)} disabled={isGeneratingChar} className="p-1.5 text-white hover:bg-white/20 rounded transition disabled:opacity-50"><RefreshCw size={16} className={isGeneratingChar ? 'animate-spin' : ''} /></button>
                            <button onClick={() => handleSaveToAssetLibrary('image')} disabled={!activeCharacter.imageUrl} className="p-1.5 text-white hover:bg-white/20 rounded transition disabled:opacity-50"><Save size={16} /></button>
                            <div className="h-px bg-white/20 my-0.5 mx-1"></div>
                            <button onClick={handleDownload} className="p-1.5 text-white hover:bg-white/20 rounded transition" disabled={!activeCharacter.imageUrl}><Download size={16} /></button>
                        </div>
                        <div className="w-full h-full flex items-center justify-center cursor-grab active:cursor-grabbing overflow-hidden z-10 relative" onWheel={handleWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} onDoubleClick={handleResetZoom}>
                            <div className="transition-transform duration-100 ease-out relative shadow-2xl border border-gray-200 dark:border-gray-800 bg-black" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}>
                                {activeCharacter.imageUrl ? <SmartImage src={activeCharacter.imageUrl} alt={activeCharacter.name} className="max-w-[80vw] max-h-[80vh] object-contain block select-none pointer-events-none" /> : <div className="w-[640px] h-[640px] bg-gray-900 flex items-center justify-center text-gray-500 flex-col gap-4"><Users size={64} className="opacity-20" /><p className="text-sm">No image generated</p></div>}
                            </div>
                        </div>
                     </>
                 )}
                 {activeTab === 'cameo' && (
                     <div className="w-full h-full flex flex-col p-6 items-center overflow-y-auto custom-scrollbar z-10 relative bg-gray-100/50 dark:bg-gray-950/80">
                         {/* ... Cameo UI ... */}
                         <div className="max-w-4xl w-full space-y-4 pb-10">
                             {/* ... Config Panels ... */}
                             <div className="w-full bg-gradient-to-r from-purple-100 to-indigo-100 dark:from-purple-900/30 dark:to-indigo-900/30 border border-purple-200 dark:border-purple-800 rounded-xl p-4 flex items-start gap-3">
                                <Info size={20} className="text-purple-600 dark:text-purple-400 mt-0.5 shrink-0" />
                                <div><h3 className="text-sm font-bold text-purple-900 dark:text-purple-300">Sora 2 Guest Appearance</h3><p className="text-xs text-purple-800 dark:text-purple-400 mt-1 leading-relaxed">{language === 'zh' ? '上传包含该角色的视频，Sora 将学习其特征并允许在生成视频时让其客串出演。视频中不能出现真⼈。' : 'Upload a video featuring this character...'}</p></div>
                             </div>
                             <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 shadow-sm">
                                 {/* ... Cameo Controls ... */}
                                 <div className="flex justify-between items-center mb-3"><div className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider"><Sparkles size={14} className="text-purple-500" />{language === 'zh' ? '视频生成配置' : 'Video Generation Config'}</div><div className="flex gap-4 items-center">{activeCharacter.cameoConfig?.soraUsername && (<div className="flex items-center gap-2 cursor-pointer bg-gray-50 dark:bg-gray-800 px-2 py-1 rounded border border-gray-200 dark:border-gray-700" onClick={() => setSkipRefImage(!skipRefImage)}><span className="text-xs text-gray-500 dark:text-gray-400 font-medium">{language === 'zh' ? '跳过参考图' : 'Skip Ref'}</span><button className={`text-indigo-600 dark:text-indigo-400 transition-colors`}>{skipRefImage ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}</button></div>)}<button onClick={resetCameoPrompt} className="text-xs text-gray-500 hover:text-indigo-500 flex items-center gap-1 transition"><RotateCcw size={10} /> {language === 'zh' ? '重置为规则默认' : 'Reset to Rule'}</button></div></div>
                                 <textarea value={cameoPrompt} onChange={(e) => setCameoPrompt(e.target.value)} placeholder={language === 'zh' ? '输入视频生成提示词...' : 'Enter prompt for video generation...'} className="w-full h-24 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-gray-800 dark:text-gray-200 focus:border-indigo-500 outline-none resize-none mb-3"/>
                                 {!skipRefImage && activeCharacter.imageUrl && (<div className="mb-4 p-2 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800 rounded-lg flex items-center gap-3 animate-in fade-in"><div className="w-10 h-10 rounded overflow-hidden border border-indigo-200 dark:border-indigo-700 shrink-0 shadow-sm relative"><SmartImage src={activeCharacter.imageUrl} className="w-full h-full object-cover" alt="Ref" /><div className="absolute inset-0 ring-1 ring-inset ring-black/10"></div></div><div className="flex flex-col gap-0.5"><span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5"><ImageIcon size={12} />{language === 'zh' ? '已启用参考图 (Image-to-Video)' : 'Reference Image Enabled'}</span><span className="text-[10px] text-indigo-600 dark:text-indigo-400 opacity-80 leading-tight">{language === 'zh' ? 'Sora 将基于左侧角色画像生成一致的视频内容。' : 'Sora will generate video based on the character portrait.'}</span></div></div>)}
                                 <div className="h-px bg-gray-100 dark:bg-gray-800 my-4"></div>
                                 <div className="flex items-center justify-between"><div className="flex-1 pr-4">{isGeneratingCharVideo && (<div className="flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 animate-pulse"><Loader2 size={14} className="animate-spin" />{language === 'zh' ? `正在为 ${activeCharacter.name} 生成视频中...` : `Generating video for ${activeCharacter.name}...`}</div>)}{!isGeneratingCharVideo && cameoVideoUrl && (<div className="flex items-center gap-3"><div className="flex items-center gap-2 text-xs font-medium text-green-600 dark:text-green-500"><CheckCircle size={14} />{language === 'zh' ? '视频已就绪' : 'Video Ready'}</div><button onClick={() => handleSaveToAssetLibrary('video')} className="flex items-center gap-1 text-xs text-gray-500 hover:text-indigo-500 transition"><Save size={12} /> {language === 'zh' ? '保存' : 'Save'}</button></div>)}</div>{onGenerateCharacterVideo && (<button onClick={() => onGenerateCharacterVideo(activeCharacter.id, cameoPrompt, skipRefImage)} disabled={isGeneratingCharVideo || (!activeCharacter.imageUrl && !activeCharacter.cameoConfig?.soraUsername)} className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 rounded-lg text-white font-bold text-sm transition disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-purple-900/20">{isGeneratingCharVideo ? <RefreshCw size={16} className="animate-spin"/> : <VideoIcon size={16} />}{language === 'zh' ? '生成视频 (Veo/Sora)' : 'Generate Video (Veo/Sora)'}</button>)}</div>
                             </div>
                             
                             <div className="bg-black rounded-xl overflow-hidden shadow-lg border border-gray-200 dark:border-gray-800 aspect-video relative group">
                                {cameoVideoUrl ? (
                                    <video ref={cameoVideoRef} key={resolvedCameoUrl || cameoVideoUrl} src={resolvedCameoUrl || cameoVideoUrl} className="w-full h-full object-contain" controls playsInline />
                                ) : (<div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500"><VideoIcon size={48} className="opacity-30 mb-2" /><p className="text-sm">{language === 'zh' ? '暂无视频' : 'No Video Available'}</p></div>)}
                             </div>
                             
                             {/* ... Registration controls ... */}
                             <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 shadow-sm space-y-5"><div className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider"><UserPlus size={14} className="text-green-500" />{language === 'zh' ? 'Sora 角色注册' : 'Sora Character Registration'}</div><div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between bg-gray-50 dark:bg-gray-900/50 p-4 rounded-lg border border-gray-100 dark:border-gray-800"><div className="space-y-1"><label className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1"><Clock size={12} /> {language === 'zh' ? '时间范围 (1s ~ 3s)' : 'Time Range (1s ~ 3s)'}</label><div className="flex items-center gap-2"><input type="number" step="0.1" min="0" value={startTime} onChange={e => setStartTime(parseFloat(e.target.value))} className="w-16 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-sm font-mono outline-none focus:border-indigo-500 text-center"/><span className="text-gray-400">-</span><input type="number" step="0.1" min="0" value={endTime} onChange={e => setEndTime(parseFloat(e.target.value))} className="w-16 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-sm font-mono outline-none focus:border-indigo-500 text-center"/><span className={`text-xs ml-2 font-mono ${(endTime-startTime < 0.9 || endTime-startTime > 3.1) ? 'text-red-500 font-bold' : 'text-green-600 dark:text-green-500'}`}>Duration: {(endTime - startTime).toFixed(1)}s</span></div></div><div className="flex flex-col items-end gap-1"><button onClick={handleRegisterClick} disabled={isRegistering || !cameoVideoUrl} className="px-6 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg shadow-md font-bold text-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition">{isRegistering ? (<><RefreshCw size={14} className="animate-spin" />{language === 'zh' ? '处理中...' : 'Processing...'}</>) : (<><CheckCircle size={14} />{language === 'zh' ? '注册角色 (@Username)' : 'Register Character'}</>)}</button><div className="text-xs text-gray-400">{activeCharacter.cameoConfig?.soraUsername ? (<div className="flex items-center gap-2 bg-purple-50 dark:bg-purple-900/20 px-2 py-1 rounded border border-purple-100 dark:border-purple-800"><span className="text-purple-600 dark:text-purple-400 font-bold select-all">@{activeCharacter.cameoConfig.soraUsername}</span><button onClick={() => { navigator.clipboard.writeText(`@${activeCharacter.cameoConfig?.soraUsername}`); }} className="text-gray-400 hover:text-purple-500 transition p-0.5"><Copy size={10} /></button></div>) : (language === 'zh' ? '尚未注册' : 'Not Registered')}</div></div></div><div className="flex items-center gap-4 text-xs text-gray-500 pt-2 border-t border-gray-100 dark:border-gray-800"><button onClick={() => document.getElementById(`cameo-upload-${activeCharacter.id}`)?.click()} className="flex items-center gap-1 hover:text-indigo-500 transition"><Upload size={12} /> {language === 'zh' ? '上传本地视频覆盖' : 'Upload Local Video'}</button><button onClick={() => setShowUrlInput(!showUrlInput)} className="flex items-center gap-1 hover:text-indigo-500 transition"><LinkIcon size={12} /> {language === 'zh' ? '输入网络链接' : 'Input URL'}</button></div>{showUrlInput && (<div className="flex gap-2 animate-in slide-in-from-top-2"><input type="text" value={manualUrlInput} onChange={(e) => setManualUrlInput(e.target.value)} placeholder="https://..." className="flex-1 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-3 py-1.5 text-xs outline-none"/><button onClick={handleManualUrlSubmit} className="px-3 py-1.5 bg-indigo-600 text-white rounded text-xs font-bold">OK</button></div>)}</div>
                         </div>
                     </div>
                 )}
            </div>
            
            {activeTab === 'image' && (
                <div className="h-16 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-t border-gray-200 dark:border-gray-800 flex items-center px-4 select-none z-20 relative gap-3 shadow-lg">
                     <button onClick={() => document.getElementById(`upload-${activeCharacter.id}`)?.click()} className="flex flex-col items-center justify-center gap-1 w-16 h-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 transition rounded px-1"><Upload size={16} /><span className="text-[10px] font-medium">{language === 'zh' ? '上传图片' : 'Upload'}</span></button>
                     <div className="flex-1 h-10 bg-gray-100/80 dark:bg-gray-950/80 border border-gray-200 dark:border-gray-700 rounded-full flex items-center px-4 transition-colors focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500/50"><input type="text" value={charPrompt} onChange={(e) => setCharPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleRegenerate(false)} className="w-full bg-transparent text-xs text-gray-800 dark:text-gray-200 outline-none placeholder-gray-400 dark:placeholder-gray-600" placeholder={language === 'zh' ? '这里填写临时提示词 (仅用于本次生成)...' : 'Enter temporary prompt (for this generation only)...'}/></div>
                     {onGenerateCharacterImage && (<div className="flex items-center gap-2"><button onClick={() => handleRegenerate(false)} disabled={isGeneratingChar} className="h-9 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full shadow-md transition flex items-center gap-2">{isGeneratingChar ? <RefreshCw size={14} className="animate-spin" /> : (activeCharacter.imageUrl ? <RefreshCw size={14} /> : <Sparkles size={14} />)}<span className="text-xs font-bold">{activeCharacter.imageUrl ? (language === 'zh' ? 'AI 重绘' : 'AI Redraw') : (language === 'zh' ? 'AI 生成' : 'AI Generate')}</span></button>{activeCharacter.imageUrl && (<button onClick={() => handleRegenerate(true)} disabled={isGeneratingChar} className="h-9 px-4 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 text-indigo-600 dark:text-indigo-400 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-sm transition flex items-center gap-2">{isGeneratingChar ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}<span className="text-xs font-bold">{language === 'zh' ? '重新生成' : 'New Gen'}</span></button>)}</div>)}
                </div>
            )}
            <input id={`cameo-upload-${activeCharacter.id}`} type="file" className="hidden" accept="video/mp4,video/quicktime,video/webm" onChange={handleCameoVideoUpload}/>
        </div>
      );
  }

  // 3. SCENE MODE (Default)
  if (!activeScene) {
    return (
      <div className="flex-1 bg-gray-100 dark:bg-gray-900 flex items-center justify-center flex-col text-gray-400 dark:text-gray-500 transition-colors duration-200">
        <div className="w-24 h-24 border-2 border-gray-300 dark:border-gray-700 border-dashed rounded-lg flex items-center justify-center mb-4"><Play size={32} className="opacity-20" /></div>
        <p>No Scene Selected</p>
      </div>
    );
  }
  
  const displayDuration = (videoDuration > 0) ? Math.floor(videoDuration) : activeScene.duration;
  
  return (
    <div className="flex-1 bg-gray-50 dark:bg-gray-950 flex flex-col relative overflow-hidden transition-colors duration-200">
        {/* Top Bar */}
        <div className="h-10 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-800 flex items-center px-4 text-xs text-gray-500 dark:text-gray-400 select-none z-10 relative">
            <span className="bg-gray-200 dark:bg-gray-800 px-2 py-0.5 rounded text-gray-700 dark:text-white mr-2">Player</span>
            <span className="mr-auto truncate font-medium">Scene {activeScene.index + 1}: {activeScene.scriptText.substring(0, 80)}...</span>
            {activeScene.status === SceneStatus.GENERATING_VIDEO && <span className="text-yellow-500 animate-pulse font-bold">Generating Video...</span>}
        </div>
        
        {/* Main Viewport */}
        <div className="flex-1 relative bg-gray-100 dark:bg-gray-950/50 overflow-hidden">
            {/* AMBIENT BACKGROUND */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
                {(activeScene.videoUrl || activeScene.referenceImageUrl) && (
                    <>
                        {activeScene.videoUrl && currentVideoSrc ? (
                            <video src={currentVideoSrc} className="absolute inset-[-50%] w-[200%] h-[200%] object-cover opacity-20 dark:opacity-30 blur-3xl scale-125 pointer-events-none" muted autoPlay loop />
                        ) : resolvedSceneRefUrl ? (
                            <div className="absolute inset-[-50%] w-[200%] h-[200%] opacity-20 dark:opacity-30 blur-3xl scale-125 transition-all duration-700" style={{
                                backgroundImage: `url(${resolvedSceneRefUrl})`,
                                backgroundPosition: 'center',
                                backgroundSize: 'cover'
                            }}></div>
                        ) : null}
                    </>
                )}
                <div className="absolute inset-0 bg-gray-100/50 dark:bg-black/20"></div>
            </div>

            <div className="absolute top-4 right-4 flex flex-col gap-2 z-30 bg-black/60 backdrop-blur-sm p-1.5 rounded-lg border border-white/10 shadow-lg transition-opacity duration-200 opacity-80 hover:opacity-100">
                <button onClick={handleZoomIn} className="p-1.5 text-white hover:bg-white/20 rounded transition"><ZoomIn size={16} /></button>
                <button onClick={handleZoomOut} className="p-1.5 text-white hover:bg-white/20 rounded transition"><ZoomOut size={16} /></button>
                <button onClick={handleResetZoom} className="p-1.5 text-white hover:bg-white/20 rounded transition"><Maximize size={16} /></button>
                <button onClick={() => handleRegenerate()} className="p-1.5 text-white hover:bg-white/20 rounded transition"><RefreshCw size={16} className={activeScene.status === SceneStatus.GENERATING_VIDEO || activeScene.status === SceneStatus.GENERATING_IMAGE ? 'animate-spin' : ''}/></button>
                <button onClick={() => handleSaveToAssetLibrary(activeScene.videoUrl ? 'video' : 'image')} disabled={!activeScene.videoUrl && !activeScene.referenceImageUrl} className="p-1.5 text-white hover:bg-white/20 rounded transition disabled:opacity-50"><Save size={16} /></button>
                <button onClick={handleDownload} className="p-1.5 text-white hover:bg-white/20 rounded transition"><Download size={16} /></button>
            </div>
            
            <div ref={containerRef} className="w-full h-full flex items-center justify-center cursor-grab active:cursor-grabbing overflow-hidden z-10 relative" onWheel={handleWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} onDoubleClick={handleResetZoom}>
                <div className={`relative flex items-center justify-center ${isDragging ? '' : 'transition-transform duration-200 ease-out'} will-change-transform`} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, minWidth: '100%', minHeight: '100%' }}>
                    <div className="relative bg-black shadow-2xl border border-gray-200 dark:border-gray-800">
                        {activeScene.videoUrl ? (
                            isRefreshingVideo ? (
                                <div className="max-w-[80vw] max-h-[80vh] w-[640px] h-[360px] flex items-center justify-center flex-col gap-2 text-gray-500">
                                    <Loader2 className="animate-spin" size={32} />
                                    <span className="text-xs">Restoring secure link...</span>
                                </div>
                            ) : videoError ? (
                                <div className="max-w-[80vw] max-h-[80vh] w-[640px] h-[360px] flex items-center justify-center flex-col gap-3 bg-gray-900 text-gray-400">
                                    <AlertCircle size={32} className="opacity-50 text-red-500"/>
                                    <p className="text-sm font-bold">Video Unavailable</p>
                                    <button 
                                        onClick={handleVideoError}
                                        className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-full text-xs transition"
                                    >
                                        Try Refresh
                                    </button>
                                </div>
                            ) : (
                                <video 
                                    ref={videoRef} 
                                    src={currentVideoSrc || undefined} 
                                    className="max-w-[80vw] max-h-[80vh] object-contain block" 
                                    onTimeUpdate={handleTimeUpdate} 
                                    onLoadedMetadata={handleLoadedMetadata} 
                                    onEnded={handleEnded} 
                                    onClick={(e) => !isDragging && togglePlay(e)} 
                                    onError={handleVideoError}
                                    playsInline 
                                />
                            )
                        ) : activeScene.referenceImageUrl ? (
                            <div className="relative">
                                <SmartImage src={activeScene.referenceImageUrl} alt="Reference" className="max-w-[80vw] max-h-[80vh] object-contain block select-none" draggable={false} />
                                <div className="absolute bottom-4 right-4 bg-black/70 backdrop-blur-sm text-white text-[10px] px-2 py-1 rounded border border-white/10 flex items-center gap-1.5"><ImageIcon size={12} /> Reference Image</div>
                            </div>
                        ) : activeScene.thumbnailUrl ? (
                            <div className="relative">
                                <SmartImage src={activeScene.thumbnailUrl} alt="Storyboard" className="max-w-[80vw] max-h-[80vh] object-contain opacity-90 block select-none" draggable={false} />
                                <div className="absolute bottom-4 right-4 bg-black/70 backdrop-blur-sm text-white text-[10px] px-2 py-1 rounded border border-white/10">Storyboard Preview</div>
                            </div>
                        ) : (
                            <div className="w-[640px] h-[360px] bg-gray-900 flex items-center justify-center p-6 text-center"><div><p className="text-gray-400 dark:text-gray-500 mb-2">Waiting for generation...</p><p className="text-xs text-gray-500 dark:text-gray-700 max-w-md line-clamp-4">{activeScene.visualPrompt}</p></div></div>
                        )}
                    </div>
                </div>
            </div>
        </div>
        
        {/* Playback Controls Bar */}
        <div className="h-14 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-t border-gray-200 dark:border-gray-800 flex items-center justify-between px-6 select-none z-20 relative shadow-lg">
             <div className="flex items-center gap-4 text-gray-500 dark:text-gray-400"><button className="hover:text-gray-900 dark:hover:text-white"><SkipBack size={18}/></button><button className="w-8 h-8 bg-gray-900 dark:bg-white text-white dark:text-black rounded-full flex items-center justify-center hover:scale-105 transition shadow-sm" onClick={() => togglePlay()} disabled={!activeScene.videoUrl}>{isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5"/>}</button><button className="hover:text-gray-900 dark:hover:text-white"><SkipForward size={18}/></button></div>
             
             {/* DRAGGABLE PROGRESS BAR */}
             <div 
                className="flex-1 mx-6 h-6 flex items-center cursor-pointer group relative"
                ref={progressBarRef}
                onMouseDown={handleScrubStart}
             >
                 {/* Track */}
                 <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden relative pointer-events-none">
                     <div className="h-full bg-indigo-500 transition-all duration-75 ease-out" style={{ width: `${progress}%` }}/>
                 </div>
                 {/* Scrub Handle (Thumb) */}
                 <div 
                    className={`absolute w-3.5 h-3.5 bg-white border-2 border-indigo-600 rounded-full top-1/2 -translate-y-1/2 -translate-x-1/2 shadow-sm transition-transform duration-100 ${isScrubbing ? 'scale-125' : 'scale-0 group-hover:scale-100'}`}
                    style={{ left: `${progress}%` }}
                 />
             </div>

             <div className="text-xs font-mono text-gray-500 w-20 text-right">00:{Math.floor(((videoRef.current?.currentTime || 0))).toString().padStart(2,'0')} / 00:{displayDuration.toString().padStart(2, '0')}</div>
        </div>
    </div>
  );
};

export default CenterStage;
