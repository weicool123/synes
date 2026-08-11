
import React, { useState, useEffect, useRef } from 'react';
import { Scene, SceneStatus, ProjectSettings, StoryContext, Asset, AppSettings } from '../types';
import { Upload, Film, Edit3, Image as ImageIcon, Clock, FileText, Mic, Play, Pause, Trash, ImagePlus, Wand2, Check, Terminal, Sparkles, Monitor, Smartphone, Square, Layout, Languages, ToggleLeft, ToggleRight, Users, ChevronDown, ChevronRight, Video as VideoIcon, CheckCircle, Save, RefreshCw, X, Eye, Maximize, BrainCircuit, MapPin, Map, Plus, Palette, Music } from 'lucide-react';
import { TRANSLATIONS } from '../utils/translations';
import ReferenceCanvasEditor from './ReferenceCanvasEditor';
import AudioEditor from './AudioEditor'; // NEW
import { SmartImage } from './SmartImage';

interface RightSidebarProps {
  activeScene: Scene | undefined;
  settings: ProjectSettings;
  appSettings: AppSettings;
  storyContext?: StoryContext;
  onGenerateVideo: (sceneId: string) => void;
  onGenerateAllVideos?: () => void;
  onGenerateAudio: (sceneId: string) => void;
  onGenerateStoryboard?: (sceneId: string, overrideCharId?: string, useSmartLogic?: boolean, aspectRatio?: string) => void;
  onUpdateScene: (sceneId: string, updates: Partial<Scene>) => void;
  onUpdateCharacter?: (id: string, updates: any) => void; // NEW
  onEditImage: (sceneId: string, prompt: string, count: number) => Promise<void>;
  onOptimizePrompt?: (sceneId: string) => Promise<void>;
  onTranslate?: (text: string) => Promise<string>;
  isGenerating: boolean;
  isGeneratingAudio?: boolean;
  language?: 'en' | 'zh';
  onSaveAsset?: (asset: Asset) => Promise<void>;
}

const RightSidebar: React.FC<RightSidebarProps> = ({ 
    activeScene,
    settings,
    appSettings,
    storyContext,
    onGenerateVideo,
    onGenerateAllVideos, 
    onGenerateAudio, 
    onGenerateStoryboard,
    onUpdateScene, 
    onUpdateCharacter, // NEW
    onEditImage,
    onOptimizePrompt,
    onTranslate,
    isGenerating, 
    isGeneratingAudio = false,
    language = 'en',
    onSaveAsset
}) => {
  const t = TRANSLATIONS[language].editor;
  
  // Tab State: 'video' (Default) or 'audio' (Advanced)
  const [activeTab, setActiveTab] = useState<'video' | 'audio'>('video');

  const [localPrompt, setLocalPrompt] = useState('');
  const [localScript, setLocalScript] = useState('');
  const [localSpeaker, setLocalSpeaker] = useState('');
  const [localDuration, setLocalDuration] = useState<number>(15);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);
  
  const [editPrompt, setEditPrompt] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [genCount, setGenCount] = useState<number>(1);
  
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isBatchSoraEnabled, setIsBatchSoraEnabled] = useState(false);
  const [isSmartMode, setIsSmartMode] = useState(settings.enableSmartStoryboard !== false);

  const [showLog, setShowLog] = useState(false);
  const [showAllCharacters, setShowAllCharacters] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showLocationSelect, setShowLocationSelect] = useState(false);
  
  const [showCanvasEditor, setShowCanvasEditor] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isGeminiHQ = settings.imageModel === 'gemini-3-pro-image-preview';

  useEffect(() => {
      setIsSmartMode(settings.enableSmartStoryboard !== false);
  }, [settings.enableSmartStoryboard]);

  useEffect(() => {
    if (activeScene) {
      setLocalPrompt(activeScene.visualPrompt);
      setLocalScript(activeScene.scriptText);
      setLocalSpeaker(activeScene.speaker || 'Narrator');
      setLocalDuration(activeScene.duration);
      setEditPrompt('');
    }
  }, [activeScene]);

  useEffect(() => {
      if (activeScene?.audioUrl) {
          const audio = new Audio(activeScene.audioUrl);
          audio.onended = () => setIsPlayingAudio(false);
          setAudioEl(audio);
      } else {
          setAudioEl(null);
      }
  }, [activeScene?.audioUrl]);

  const toggleAudio = () => { if (!audioEl) return; if (isPlayingAudio) { audioEl.pause(); audioEl.currentTime = 0; setIsPlayingAudio(false); } else { audioEl.play().catch(e => console.error("Audio play failed", e)); setIsPlayingAudio(true); } };
  const handlePromptBlur = () => { if (activeScene && localPrompt !== activeScene.visualPrompt) { onUpdateScene(activeScene.id, { visualPrompt: localPrompt }); } };
  const handleScriptBlur = () => { if (activeScene && localScript !== activeScene.scriptText) { onUpdateScene(activeScene.id, { scriptText: localScript }); } };
  const handleSpeakerBlur = () => { if (activeScene && localSpeaker !== activeScene.speaker) { onUpdateScene(activeScene.id, { speaker: localSpeaker }); } };
  const handleDurationBlur = () => { if (activeScene && localDuration !== activeScene.duration) { onUpdateScene(activeScene.id, { duration: localDuration }); } };

  const handleGenerateClick = () => {
      if (!activeScene) return;
      if (localPrompt !== activeScene.visualPrompt) {
          onUpdateScene(activeScene.id, { visualPrompt: localPrompt });
      }
      if (isBatchSoraEnabled && onGenerateAllVideos) {
          onGenerateAllVideos();
      } else {
          onGenerateVideo(activeScene.id);
      }
  };
  
  const handleGenerateStoryboardClick = () => {
      if (!activeScene || !onGenerateStoryboard) return;
      if (localPrompt !== activeScene.visualPrompt) { onUpdateScene(activeScene.id, { visualPrompt: localPrompt }); }
      setTimeout(() => onGenerateStoryboard(activeScene.id, undefined, isSmartMode, settings.storyboardAspectRatio || '16:9'), 0);
  };

  const handleSaveReferenceImage = async () => {
      if (!activeScene || !activeScene.referenceImageUrl || !onSaveAsset) return;
      try {
          await onSaveAsset({
              id: `asset_${Date.now()}`,
              type: 'storyboard_image',
              url: activeScene.referenceImageUrl,
              name: `Ref_Scene_${activeScene.index + 1}`,
              createdAt: Date.now(),
              metadata: { sceneId: activeScene.id, prompt: activeScene.visualPrompt }
          });
          alert(language === 'zh' ? '参考图已保存到资产库' : 'Reference image saved to Asset Library');
      } catch (e) { console.error("Save failed", e); }
  };

  const handleRegenerateReference = () => { if (activeScene && onGenerateStoryboard) { handleGenerateStoryboardClick(); } };

  const getDetectedCharacters = () => {
      if (!storyContext || !activeScene) return [];
      const textToScan = (localScript + " " + localPrompt + " " + localSpeaker).toLowerCase();
      return storyContext.characters.filter(c => textToScan.includes(c.name.toLowerCase()));
  };

  const detectedChars = getDetectedCharacters();
  const otherChars = storyContext?.characters.filter(c => !detectedChars.find(dc => dc.id === c.id)) || [];
  const currentSceneLocationIds = activeScene?.locationIds || [];
  const activeLocations = storyContext?.locations?.filter(l => currentSceneLocationIds.includes(l.id)) || [];
  const availableLocations = storyContext?.locations?.filter(l => !currentSceneLocationIds.includes(l.id)) || [];

  const handleAddLocationToScene = (locationId: string) => { if (!activeScene) return; const currentIds = activeScene.locationIds || []; if (!currentIds.includes(locationId)) { onUpdateScene(activeScene.id, { locationIds: [...currentIds, locationId] }); } setShowLocationSelect(false); };
  const handleRemoveLocationFromScene = (locationId: string) => { if (!activeScene) return; const currentIds = activeScene.locationIds || []; onUpdateScene(activeScene.id, { locationIds: currentIds.filter(id => id !== locationId) }); };
  const handleAddCharacterToPrompt = (charName: string) => { if (!activeScene) return; const separator = localPrompt.trim().length > 0 && !localPrompt.trim().endsWith(',') ? ', ' : ''; const newPrompt = localPrompt ? `${localPrompt}${separator}${charName}` : charName; setLocalPrompt(newPrompt); onUpdateScene(activeScene.id, { visualPrompt: newPrompt }); };

  const handleCanvasSave = (dataUrl: string) => {
      if (activeScene) {
          onUpdateScene(activeScene.id, { referenceImageUrl: dataUrl });
      }
  };

  if (!activeScene) { return <div className="w-80 bg-white dark:bg-gray-850 border-l border-gray-200 dark:border-gray-700 p-4 text-center text-gray-500 text-sm select-none flex items-center justify-center h-full transition-colors duration-200">Select a scene to edit details</div>; }

  // New Update Wrapper for AudioEditor
  const handleAudioEditorUpdate = (updates: Partial<Scene>) => {
      onUpdateScene(activeScene.id, updates);
  };

  return (
    <>
    <div className="w-80 bg-white dark:bg-gray-850 border-l border-gray-200 dark:border-gray-700 flex flex-col h-full select-none transition-colors duration-200">
      
      {/* HEADER TABS */}
      <div className="h-10 flex border-b border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/50">
          <button 
              onClick={() => setActiveTab('video')}
              className={`flex-1 flex items-center justify-center gap-2 text-xs font-bold transition-all ${activeTab === 'video' ? 'bg-white dark:bg-gray-850 text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-500' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
          >
              <Film size={14} />
              {language === 'zh' ? '视频生成' : 'Video Gen'}
          </button>
          <div className="w-px bg-gray-200 dark:bg-gray-700 h-full"></div>
          <button 
              onClick={() => setActiveTab('audio')}
              className={`flex-1 flex items-center justify-center gap-2 text-xs font-bold transition-all ${activeTab === 'audio' ? 'bg-white dark:bg-gray-850 text-green-600 dark:text-green-400 border-b-2 border-green-500' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
          >
              <Music size={14} />
              {language === 'zh' ? '音频工坊' : 'Audio Studio'}
          </button>
      </div>

      {/* CONTENT AREA */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
      
      {activeTab === 'audio' ? (
          // --- AUDIO EDITOR ---
          <AudioEditor 
              scene={activeScene}
              appSettings={appSettings}
              storyContext={storyContext!} // Pass Story Context
              onUpdate={handleAudioEditorUpdate}
              onUpdateCharacter={onUpdateCharacter} // Pass to AudioEditor
              language={language}
          />
      ) : (
          // --- VIDEO GENERATOR (Existing Logic) ---
          <div className="p-4 space-y-6">
            {/* ... Existing Video Tab Content ... */}
            {storyContext && (
                <div className="space-y-2">
                    <label className="text-xs text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1.5"><Users size={12} className="text-pink-500" /> {language === 'zh' ? '角色关联 (Detected Characters)' : 'Detected Characters'}</label>
                    <div className="flex flex-wrap gap-2">
                        {detectedChars.length > 0 ? ( detectedChars.map(char => ( <div key={char.id} className="flex items-center gap-2 pl-1 pr-3 py-1 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-full cursor-default transition group select-none"> <div className="w-6 h-6 rounded-full overflow-hidden border border-indigo-200 dark:border-indigo-700 relative"> {char.imageUrl ? ( <SmartImage src={char.imageUrl} className="w-full h-full object-cover" alt={char.name} /> ) : ( <div className="w-full h-full bg-indigo-200 dark:bg-indigo-800 flex items-center justify-center text-[10px] text-indigo-700 font-bold"> {char.name[0]} </div> )} </div> <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">{char.name}</span> </div> )) ) : ( <div className="text-[10px] text-gray-400 italic w-full text-center py-2 border border-dashed border-gray-200 dark:border-gray-800 rounded">{language === 'zh' ? '当前内容未检测到角色' : 'No characters detected in text'}</div> )}
                    </div>
                    {otherChars.length > 0 && ( <div className="mt-2"> <button onClick={() => setShowAllCharacters(!showAllCharacters)} className="flex items-center gap-1 text-[10px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition"> {showAllCharacters ? <ChevronDown size={10} /> : <ChevronRight size={10} />} {language === 'zh' ? '显示其他角色 (点击添加关联)' : 'Show Other Characters (Click to Add)'} </button> {showAllCharacters && ( <div className="flex flex-wrap gap-2 mt-2 animate-in slide-in-from-top-1"> {otherChars.map(char => ( <button key={char.id} onClick={() => handleAddCharacterToPrompt(char.name)} className="flex items-center gap-1.5 pl-1 pr-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition opacity-80 hover:opacity-100 group" title={language === 'zh' ? '点击添加到当前镜头关联' : 'Click to add to scene context'}> <div className="w-4 h-4 rounded-full overflow-hidden bg-gray-200 relative"> {char.imageUrl ? <SmartImage src={char.imageUrl} className="w-full h-full object-cover" /> : <div className="w-full h-full bg-gray-300"></div>} <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"> <Plus size={8} className="text-white" /> </div> </div> <span className="text-[10px] text-gray-600 dark:text-gray-400">{char.name}</span> </button> ))} </div> )} </div> )}
                </div>
            )}

            <div className="space-y-2">
                <div className="flex justify-between items-center">
                    <label className="text-xs text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1.5"><MapPin size={12} className="text-green-500" /> {language === 'zh' ? '场景关联 (多选)' : 'Location Context (Multi)'}</label>
                    <div className="relative">
                        <button onClick={() => setShowLocationSelect(!showLocationSelect)} disabled={availableLocations.length === 0} className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded border transition ${availableLocations.length === 0 ? 'opacity-50 cursor-not-allowed bg-gray-100 dark:bg-gray-800 text-gray-400 border-transparent' : 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30'}`}> <Plus size={10} /> {language === 'zh' ? '关联' : 'Add'} </button>
                        {showLocationSelect && availableLocations.length > 0 && ( <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50 max-h-48 overflow-y-auto animate-in slide-in-from-top-2"> {availableLocations.map(loc => ( <div key={loc.id} onClick={() => handleAddLocationToScene(loc.id)} className="px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 last:border-0"> <div className="w-6 h-6 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden flex-shrink-0"> {loc.imageUrl && <SmartImage src={loc.imageUrl} className="w-full h-full object-cover" />} </div> <span className="text-xs text-gray-700 dark:text-gray-300 truncate">{loc.name}</span> </div> ))} </div> )}
                    </div>
                </div>
                <div className="space-y-2">
                    {activeLocations.map(loc => ( <div key={loc.id} className="bg-green-50/50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-lg p-2 flex items-center gap-3 group"> <div className="w-10 h-10 bg-gray-200 rounded overflow-hidden flex-shrink-0 border border-green-200 dark:border-green-800"> {loc.imageUrl ? ( <SmartImage src={loc.imageUrl} className="w-full h-full object-cover" alt="Location" /> ) : ( <div className="flex items-center justify-center h-full text-gray-400"><MapPin size={14} /></div> )} </div> <div className="flex-1 min-w-0"> <div className="text-xs font-bold text-green-800 dark:text-green-300 truncate">{loc.name}</div> <div className="text-[10px] text-green-600 dark:text-green-400 line-clamp-1">{loc.description}</div> </div> <button onClick={() => handleRemoveLocationFromScene(loc.id)} className="text-gray-400 hover:text-red-500 p-1 opacity-0 group-hover:opacity-100 transition-opacity" title={language === 'zh' ? '取消关联' : 'Unlink'}> <X size={12} /> </button> </div> ))}
                    {activeLocations.length === 0 && ( <div className="text-[10px] text-gray-400 italic text-center py-2 border border-dashed border-gray-200 dark:border-gray-800 rounded bg-gray-50/50 dark:bg-gray-900/50">{language === 'zh' ? '未关联场景 (支持多选)' : 'No location linked (Multi-select)'}</div> )}
                </div>
            </div>

            <hr className="border-gray-200 dark:border-gray-700" />

            {/* Reference Image Section */}
            <div className="space-y-2">
                <div className="flex justify-between items-center">
                    <label className="text-xs text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <ImageIcon size={12} className="text-orange-500" /> {language === 'zh' ? '参考图 (图生视频)' : 'Reference Image'}
                    </label>
                    <div className="flex items-center gap-1.5 cursor-pointer group select-none" onClick={(e) => { e.stopPropagation(); setIsSmartMode(prev => !prev); }} title={language === 'zh' ? '智能分析分镜' : 'Smart Mode'}>
                        <span className={`text-[9px] font-bold ${isSmartMode ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-400'}`}>{language === 'zh' ? '智能分镜' : 'Smart Gen'}</span>
                        <div className={`${isSmartMode ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-300 dark:text-gray-600'} transition-colors`}>{isSmartMode ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}</div>
                    </div>
                </div>
                
                <div className="bg-gray-50 dark:bg-gray-800/30 p-2.5 rounded-lg border border-gray-100 dark:border-gray-800">
                    {!activeScene.referenceImageUrl ? (
                        <div className="space-y-2">
                            {/* BIG GENERATE BUTTON WHEN EMPTY */}
                            <div onClick={handleGenerateStoryboardClick} className={`w-full h-24 border border-dashed rounded-lg flex flex-col items-center justify-center cursor-pointer transition group relative overflow-hidden ${isGeminiHQ || isSmartMode ? 'bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-900/20 dark:to-pink-900/20 border-purple-400 dark:border-purple-600 shadow-sm' : 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/40'}`}>
                                {(isGeminiHQ || isSmartMode) && ( <div className="absolute inset-0 bg-white/20 dark:bg-black/10 animate-pulse pointer-events-none"></div> )}
                                {activeScene.status === SceneStatus.GENERATING_IMAGE ? ( <div className="flex flex-col items-center gap-2 z-10"> <RefreshCw size={24} className="animate-spin text-indigo-600 dark:text-indigo-400" /> <span className="text-[10px] text-indigo-600 dark:text-indigo-400">{language === 'zh' ? '正在生成分镜...' : 'Generating Storyboard...'}</span> </div> ) : ( <div className="z-10 flex flex-col items-center"> {isSmartMode ? ( <BrainCircuit size={24} className="mb-2 text-purple-600 dark:text-purple-400 group-hover:scale-110 transition-transform"/> ) : ( <Sparkles size={24} className="mb-2 text-indigo-600 dark:text-indigo-400 group-hover:scale-110 transition-transform" /> )} <span className={`text-xs font-bold ${isGeminiHQ || isSmartMode ? 'text-purple-800 dark:text-purple-200' : 'text-indigo-700 dark:text-indigo-300'}`}> {isSmartMode ? (language === 'zh' ? '✨ 智能分镜生成 (保留细节)' : '✨ Smart Storyboard Gen') : (isGeminiHQ ? (language === 'zh' ? 'Gemini 3 Pro (高画质)' : 'Gemini 3 Pro (HQ)') : (language === 'zh' ? '生成分镜 (普通模式)' : 'Generate Storyboard') ) } </span> <span className={`text-[9px] mt-1 ${isGeminiHQ || isSmartMode ? 'text-purple-600 dark:text-purple-400' : 'text-indigo-500/80'}`}> {language === 'zh' ? '点击自动生成' : 'Click to generate'} </span> {activeLocations.length > 0 && ( <div className="flex flex-wrap justify-center gap-1 mt-1 max-w-[90%]"> {activeLocations.map(loc => ( <span key={loc.id} className="text-[9px] text-green-600 dark:text-green-400 font-medium flex items-center gap-0.5 bg-green-50 dark:bg-green-900/30 px-1 rounded"> <MapPin size={8} /> {loc.name} </span> ))} </div> )} </div> )}
                            </div>
                            <div className="text-center text-[10px] text-gray-400 hover:text-indigo-500 cursor-pointer flex items-center justify-center gap-1 transition" onClick={() => fileInputRef.current?.click()}> <Upload size={10} /> {t.uploadRef} </div>
                        </div>
                    ) : (
                        <div className="relative group rounded-md overflow-hidden shadow-sm border border-gray-200 dark:border-gray-700">
                            <SmartImage src={activeScene.referenceImageUrl} className="w-full h-32 object-cover transition-transform duration-500 group-hover:scale-105" alt="Reference" />
                            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 backdrop-blur-[1px]">
                                <button onClick={() => setPreviewImage(activeScene.referenceImageUrl || null)} className="p-1.5 bg-white/20 hover:bg-white/40 rounded-full text-white transition" title={language === 'zh' ? '预览' : 'Preview'}> <Eye size={14} /> </button>
                                <button onClick={handleRegenerateReference} className="p-1.5 bg-white/20 hover:bg-white/40 rounded-full text-white transition" title={t.regenImage}> <RefreshCw size={14} /> </button>
                                <button onClick={handleSaveReferenceImage} className="p-1.5 bg-white/20 hover:bg-white/40 rounded-full text-white transition" title={language === 'zh' ? '保存到资产库' : 'Save to Assets'}> <Save size={14} /> </button>
                                <button onClick={() => onUpdateScene(activeScene.id, { referenceImageUrl: undefined })} className="p-1.5 bg-red-500/80 hover:bg-red-600 rounded-full text-white transition" title={t.removePortrait}> <Trash size={14} /> </button>
                            </div>
                        </div>
                    )}
                    <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) { const reader = new FileReader(); reader.onload = (ev) => { onUpdateScene(activeScene.id, { referenceImageUrl: ev.target?.result as string }); }; reader.readAsDataURL(file); } }} />
                </div>
                
                {onGenerateStoryboard && (
                     <button onClick={handleGenerateStoryboardClick} disabled={isGenerating || activeScene.status === SceneStatus.GENERATING_IMAGE} className={`w-full py-2 rounded text-xs font-medium flex items-center justify-center gap-2 transition shadow-sm border ${isGeminiHQ || isSmartMode ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-md border-transparent hover:from-purple-700 hover:to-pink-700' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}> {activeScene.status === SceneStatus.GENERATING_IMAGE ? ( <RefreshCw size={14} className="animate-spin" /> ) : isSmartMode ? ( <BrainCircuit size={14} /> ) : ( <ImagePlus size={14} /> )} {isSmartMode ? (language === 'zh' ? '智能分镜 (Smart Mode)' : 'Smart Storyboard') : (isGeminiHQ ? (language === 'zh' ? '生成分镜 (Gemini 3 Pro)' : 'Generate Storyboard (HQ)') : (language === 'zh' ? '生成分镜 (普通)' : 'Generate Storyboard (Legacy)') ) } </button>
                )}

                <div className="flex gap-2 mt-2">
                    {activeScene.referenceImageUrl && (
                        <button onClick={() => setIsEditing(!isEditing)} className={`flex-1 py-1.5 rounded text-xs font-medium flex items-center justify-center gap-1 transition border ${isEditing ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 border-indigo-200' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50'}`}> <Wand2 size={12} /> {language === 'zh' ? '局部重绘' : 'Inpaint'} </button>
                    )}
                </div>
                {isEditing && activeScene.referenceImageUrl && ( <div className="bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-gray-200 dark:border-gray-700 animate-in fade-in slide-in-from-top-2"> <textarea value={editPrompt} onChange={(e) => setEditPrompt(e.target.value)} className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded p-2 text-xs outline-none focus:border-indigo-500 mb-2 h-16 resize-none" placeholder={t.modifyPlaceholder} /> <button onClick={() => onEditImage(activeScene.id, editPrompt, genCount)} disabled={!editPrompt.trim()} className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold transition disabled:opacity-50"> {t.applyChange} </button> {activeScene.generatedVariants && activeScene.generatedVariants.length > 0 && ( <div className="mt-3"> <div className="text-[10px] font-bold text-gray-500 uppercase mb-1">{t.generatedResults}</div> <div className="grid grid-cols-2 gap-2"> {activeScene.generatedVariants.map((url, idx) => ( <div key={idx} className="relative group cursor-pointer" onClick={() => onUpdateScene(activeScene.id, { referenceImageUrl: url })}> <SmartImage src={url} className="w-full h-16 object-cover rounded border border-gray-200 dark:border-gray-700" /> <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded"> <span className="text-[9px] text-white font-bold">{t.selectRef}</span> </div> </div> ))} </div> </div> )} </div> )}
            </div>

            <hr className="border-gray-200 dark:border-gray-700" />

            {/* Video Prompt Area */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                  <label className="text-xs text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <Film size={12} className="text-purple-500" /> {t.prompt}
                  </label>
                  <div className="flex gap-2">
                      <button onClick={() => onTranslate && onTranslate(localPrompt).then(setLocalPrompt)} className="text-[10px] text-indigo-500 hover:text-indigo-600 flex items-center gap-1" title={language === 'zh' ? '翻译提示词' : 'Translate Prompt'}> <Languages size={10} /> Translate </button>
                      <button onClick={() => { setIsOptimizing(true); onOptimizePrompt?.(activeScene.id).finally(() => setIsOptimizing(false)); }} disabled={isOptimizing} className="text-[10px] text-purple-500 hover:text-purple-600 flex items-center gap-1"> {isOptimizing ? <RefreshCw size={10} className="animate-spin"/> : <Sparkles size={10} />} {t.optimize} </button>
                  </div>
              </div>
              <textarea value={localPrompt} onChange={(e) => setLocalPrompt(e.target.value)} onBlur={handlePromptBlur} className="w-full h-32 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-xs text-gray-800 dark:text-gray-200 focus:ring-2 focus:ring-purple-500 focus:border-transparent outline-none resize-none transition-all" placeholder="Describe the visual scene..." />
            </div>

            {/* Script & Basic Audio Area */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                  <label className="text-xs text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1.5"><FileText size={12} className="text-blue-500" /> {t.script}</label>
                  <div className="flex items-center gap-2"> <span className="text-[10px] text-gray-400 flex items-center gap-1 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded"> <Clock size={10} /> <input type="number" className="w-6 bg-transparent text-center outline-none" value={localDuration} onChange={(e) => setLocalDuration(parseInt(e.target.value) || 5)} onBlur={handleDurationBlur} /> s </span> </div>
              </div>
              <div className="relative"> 
                  <textarea value={localScript} onChange={(e) => setLocalScript(e.target.value)} onBlur={handleScriptBlur} className="w-full h-24 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-xs text-gray-800 dark:text-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none transition-all" placeholder="Spoken dialogue or action description..." /> 
                  <button onClick={() => onGenerateAudio(activeScene.id)} disabled={isGeneratingAudio} className="absolute bottom-2 right-2 p-1.5 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full hover:bg-blue-200 dark:hover:bg-blue-900/50 transition" title={t.generateAudio}> {isGeneratingAudio ? <RefreshCw size={12} className="animate-spin"/> : <Mic size={12} />} </button> 
              </div>
              <div className="flex items-center gap-2"> 
                  <div className="flex-1 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 flex items-center gap-2"> <Users size={12} className="text-gray-400" /> <input type="text" value={localSpeaker} onChange={(e) => setLocalSpeaker(e.target.value)} onBlur={handleSpeakerBlur} className="bg-transparent text-xs outline-none w-full text-gray-700 dark:text-gray-300 placeholder-gray-400" placeholder={t.speaker} /> </div> 
                  {activeScene.audioUrl && ( <button onClick={toggleAudio} className={`p-1.5 rounded transition ${isPlayingAudio ? 'bg-green-100 text-green-600 animate-pulse' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}> {isPlayingAudio ? <Pause size={14} /> : <Play size={14} />} </button> )} 
              </div>
            </div>

            {/* Generate Video Action */}
            <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
                <div className="mb-2">
                    <button 
                        onClick={() => setShowCanvasEditor(true)}
                        className="w-full py-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition flex items-center justify-center gap-2"
                    >
                        <Palette size={14} />
                        {language === 'zh' ? '绘图板 / 编辑参考图' : 'Canvas Editor / Edit Reference'}
                    </button>
                </div>

                <button onClick={handleGenerateClick} disabled={isGenerating} className="w-full py-3 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-lg font-bold text-sm shadow-lg hover:shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"> {isGenerating ? ( <> <RefreshCw size={16} className="animate-spin" /> {t.processing} </> ) : ( <> <VideoIcon size={16} /> {t.generateVideo} </> )} </button>
                {activeScene.statusMessage && ( <div className={`mt-2 text-[10px] text-center font-medium ${activeScene.status === SceneStatus.ERROR ? 'text-red-500' : 'text-gray-500'}`}> {activeScene.statusMessage} </div> )}
            </div>
          </div>
      )}
      
      </div>
    </div>

    {/* Full Screen Preview Modal */}
    {previewImage && ( <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center cursor-zoom-out" onClick={() => setPreviewImage(null)}> <SmartImage src={previewImage} className="max-w-[95vw] max-h-[95vh] object-contain shadow-2xl rounded-lg" /> <button className="absolute top-4 right-4 text-white/50 hover:text-white p-2"> <X size={32} /> </button> </div> )}
    
    {/* NEW: Canvas Editor Modal */}
    {showCanvasEditor && storyContext && (
        <ReferenceCanvasEditor 
            isOpen={showCanvasEditor}
            onClose={() => setShowCanvasEditor(false)}
            onSave={handleCanvasSave}
            characters={storyContext.characters}
            locations={storyContext.locations || []}
            involvedCharacterIds={detectedChars.map(c => c.id)}
            locationIds={activeScene.locationIds || []}
            initialImage={activeScene.referenceImageUrl}
            aspectRatio={activeScene.aspectRatio || settings.aspectRatio || '16:9'}
            language={language}
            onUpdateCharacter={onUpdateCharacter}
        />
    )}
    </>
  );
};

export default RightSidebar;
