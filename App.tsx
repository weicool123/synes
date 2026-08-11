import React, { useState, useEffect, useRef, useCallback } from 'react';
import { saveProjectToDB, saveAssetToDB, getAssetsFromDB, loadProjectFromDB } from './services/storageService';
import { cloudService } from './services/cloudService'; // Import Cloud Service
import { Asset, Scene, SceneStatus, ProjectMetadata, CharacterHistoryItem, LocationHistoryItem, SceneLocation, AssetType } from './types';
import { TRANSLATIONS } from './utils/translations';

// UI 组件导入
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import LeftSidebar from './components/LeftSidebar';
import CenterStage from './components/CenterStage';
import RightSidebar from './components/RightSidebar';
import Timeline from './components/Timeline';
import Sequencer from './components/Sequencer';
import SettingsModal from './components/SettingsModal';
import DirectorRulesModal from './components/DirectorRulesModal';
import AuthModal from './components/AuthModal';
import AddScriptModal from './components/AddScriptModal'; 
import GlobalStatusBar from './components/GlobalStatusBar';
import NewProjectModal from './components/NewProjectModal';

// 自定义 Hooks 导入 (业务逻辑拆分)
import { useAuth } from './hooks/useAuth';
import { useProjectSystem } from './hooks/useProjectSystem';
import { useSceneManager } from './hooks/useSceneManager';
import { useAIGenerator } from './hooks/useAIGenerator';
import { useSingleSession } from './hooks/useSingleSession'; // Import Session Guard

export const App: React.FC = () => {
  // ==================================================================================
  // 1. 核心状态与逻辑 Hooks (Core Hooks)
  // ==================================================================================

  // [认证模块] 处理用户登录、注册、注销及弹窗状态
  const { user, showAuthModal, setShowAuthModal, authModalMode, setAuthModalMode, handleLogout, openLogin } = useAuth();

  // [单点登录保护] 开启异地登录检测
  useSingleSession(user);

  // [项目系统模块] 管理项目列表、应用全局设置、视图模式(Dashboard/Editor)
  const { 
    projects, setProjects,
    currentProject, setCurrentProject,
    appSettings, setAppSettings,
    settings, setSettings,
    view, setView, // 'dashboard' | 'editor'
    projectMode, setProjectMode, // 'storyboard' (分镜) | 'sequencer' (剪辑)
    handleDeleteProject, handleRenameProject, handleGoHome 
  } = useProjectSystem();

  // [场景管理模块] 管理核心剧本数据：场景列表、角色/地点上下文、选中状态
  const {
    scenes, setScenes,
    storyContext, setStoryContext,
    activeSceneId, setActiveSceneId,
    activeCharacterId, setActiveCharacterId,
    activeLocationId, setActiveLocationId,
    centerStageMode, setCenterStageMode,
    characterModeTab, setCharacterModeTab,
    activeScene, activeCharacter, activeLocation,
    handleSelectScene, handleSelectCharacter, handleSelectLocation,
    handleUpdateScene, handleUpdateScenes, handleAddBlankScene, 
    handleDeleteScene, handleDuplicateScene, handleReorderScenes,
    handleUpdateCharacter, handleUpdateLocation, 
    handleDeleteCharacter, handleDeleteLocation,
    handleSelectCharacterHistory, handleSelectLocationHistory
  } = useSceneManager(settings.defaultDuration);

  // [UI 状态] 收藏夹资产 (仅用于 UI 显示) - FIXED: Define state locally
  const [favoriteAssets, setFavoriteAssets] = useState<Asset[]>([]);

  // [AI 生成器模块] 封装所有 AI 调用逻辑 (视频、图片、音频、剧本分析)
  const {
    isAnalyzing, analysisProgress, analysisStepMessage, // 分析状态
    isGeneratingAudio, generatingCharIds, registeringCharIds, // 具体生成状态
    isBatchProcessing, batchProgress, batchStatusMessage, // 批量处理状态
    handleGenerateVideo, handleGenerateStoryboard,
    handleBatchStart, handleBatchStop,
    executeAnalysis, handleAppendScript,
    handleGenerateAudio, handleOptimizePrompt, handleApplyCameraStyle, handleTranslate,
    handleEditImage, handleGenerateCharacterImage, handleGenerateLocationImage,
    handleRegisterCharacter, handleGenerateCharacterVideo, handleApplyCameraToAll, handleSaveAsset
  } = useAIGenerator(
      scenes, setScenes, 
      storyContext, setStoryContext, 
      appSettings, settings, 
      currentProject, setCurrentProject, setProjects, 
      setFavoriteAssets // FIXED: Pass real setter
  );

  // ==================================================================================
  // 2. 本地 UI 状态 (Local UI State)
  // ==================================================================================
  
  // 模态框显示控制
  const [showScriptModal, setShowScriptModal] = useState(false); // 新建项目/分析弹窗
  const [showSettingsModal, setShowSettingsModal] = useState(false); // 设置弹窗
  const [showRulesModal, setShowRulesModal] = useState(false); // 导演规则弹窗
  const [showAddScriptModal, setShowAddScriptModal] = useState(false); // 追加剧本弹窗
  
  // 临时输入状态 (用于新建项目弹窗)
  const [scriptInput, setScriptInput] = useState('');
  const [characterInput, setCharacterInput] = useState('');
  const [modalProjectName, setModalProjectName] = useState('');

  // ★★★ 关键数据安全标志 ★★★
  // 防止在刷新页面后，数据尚未从 IndexedDB 加载完成时，空的初始状态被自动保存覆盖掉原有数据。
  const [isProjectContentRestored, setIsProjectContentRestored] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false); // Loading state for cloud sync (initial pull)
  
  // NEW: Cloud Sync Status State for Auto-Save
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');

  // New: Pending Auto-Start State
  const [pendingAutoStart, setPendingAutoStart] = useState(false);

  // ==================================================================================
  // 3. 副作用与生命周期 (Effects)
  // ==================================================================================

  // Effect: ★★★ 云端数据同步 (登录时触发) ★★★
  useEffect(() => {
      const syncData = async () => {
          if (user) {
              setIsSyncing(true);
              setCloudSyncStatus('syncing');
              try {
                  // 拉取云端数据并更新本地 IndexedDB
                  const { projects: cloudProjects, assets: cloudAssets } = await cloudService.pullAllData();
                  
                  // ★★★ 关键：将云端项目合并到当前 UI 状态 ★★★
                  if (cloudProjects && cloudProjects.length > 0) {
                      setProjects(prev => {
                          const existingIds = new Set(prev.map(p => p.id));
                          const newProjs: ProjectMetadata[] = cloudProjects.map((p: any) => {
                              // 从 JSONB data 中提取元数据，或者使用顶层字段
                              const content = p.data || {};
                              return {
                                  id: p.id,
                                  title: p.title || content.title || 'Untitled Cloud Project',
                                  description: content.description || '', 
                                  // p.updated_at 通常是 ISO 字符串
                                  lastModified: new Date(p.updated_at).toLocaleString(),
                                  createdAt: new Date(p.created_at || p.updated_at).getTime(),
                                  sceneCount: content.scenes?.length || 0,
                                  thumbnail: content.scenes?.[0]?.thumbnailUrl || content.scenes?.[0]?.videoUrl
                              };
                          });
                          
                          // 合并策略：如果本地已有 (ID相同)，用云端覆盖(假设云端更新)；如果是新的，添加。
                          const merged = [...prev];
                          newProjs.forEach(np => {
                              const idx = merged.findIndex(m => m.id === np.id);
                              if (idx !== -1) merged[idx] = np;
                              else merged.push(np);
                          });
                          
                          // 按时间倒序
                          return merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                      });
                  }

                  console.log("Cloud sync complete.");
                  setCloudSyncStatus('synced');
                  setTimeout(() => setCloudSyncStatus('idle'), 3000);
              } catch (e) {
                  console.error("Cloud Sync Failed", e);
                  setCloudSyncStatus('error');
              } finally {
                  setIsSyncing(false);
              }
          }
      };
      
      // Delay slightly to ensure auth state is stable
      if (user) {
          syncData();
      }
  }, [user]); // Runs when user logs in

  // Effect: 进入编辑器视图时，加载收藏夹资产
  useEffect(() => {
      if (view === 'editor') {
          getAssetsFromDB().then(async assets => {
              // Hydrate asset URLs on load
              const hydratedAssets = await Promise.all(assets.map(async a => ({
                  ...a,
                  url: await cloudService.resolveAssetUrl(a.url)
              })));
              
              const favs = hydratedAssets.filter(a => a.isFavorite && (a.type === 'character_image' || a.type === 'location_image' || a.type === 'storyboard_image'));
              setFavoriteAssets(favs);
          }).catch(console.error);
      }
  }, [view]);

  // Effect: ★★★ 项目内容恢复逻辑 ★★★
  // 当应用加载且存在 currentProject (从 localStorage 恢复) 时，立即从 IndexedDB 读取完整的 scenes 和 context 数据。
  useEffect(() => {
      const restoreContent = async () => {
          if (currentProject && !isProjectContentRestored) {
              console.log("[App] 正在恢复项目内容:", currentProject.id);
              try {
                  const data = await loadProjectFromDB(currentProject.id);
                  if (data) {
                      // ★★★ Hydrate Keys -> Blob URLs ★★★
                      const hydratedData = await cloudService.hydrateProjectAssets(data);
                      
                      // 数据清洗：如果上次退出时正在生成，将状态重置为 IDLE，防止卡死
                      const sanitizedScenes = (hydratedData.scenes || []).map((s: Scene) => {
                          if ([SceneStatus.GENERATING_VIDEO, SceneStatus.GENERATING_IMAGE, SceneStatus.ANALYZING].includes(s.status)) {
                              return { ...s, status: SceneStatus.IDLE, statusMessage: 'Generation interrupted' };
                          }
                          return s;
                      });

                      // 恢复状态
                      setScenes(sanitizedScenes);
                      setStoryContext(hydratedData.context || { globalSetting: '', characters: [], locations: [], removedLocations: [] });
                      setSettings(hydratedData.settings || settings);
                      if (hydratedData.context?.originalScript) setScriptInput(hydratedData.context.originalScript);
                      
                      // 恢复视图
                      setView('editor');
                      setProjectMode('storyboard');
                  }
              } catch (e) {
                  console.error("项目内容恢复失败:", e);
              } finally {
                  // 标记为已恢复，允许自动保存开始工作
                  setIsProjectContentRestored(true);
              }
          } else if (!currentProject) {
              // 如果没有选中项目 (Dashboard)，标记为不需要恢复
              setIsProjectContentRestored(false);
          }
      };
      
      restoreContent();
  }, [currentProject?.id]); // 仅当项目 ID 变化时触发

  // Effect: Auto-Start Automation
  useEffect(() => {
      if (pendingAutoStart && currentProject && isProjectContentRestored) {
          // Add a small delay to ensure UI is fully mounted and scenes state is stable
          const timer = setTimeout(() => {
              console.log("[App] Auto-starting batch processing...");
              handleBatchStart();
              setPendingAutoStart(false);
          }, 500);
          return () => clearTimeout(timer);
      }
  }, [pendingAutoStart, currentProject, isProjectContentRestored, handleBatchStart]);

  // Effect: ★★★ 自动保存逻辑 (含云同步) ★★★
  // 定期将当前状态保存到 IndexedDB 和 LocalStorage，并触发云同步
  useEffect(() => {
    const saveState = async () => {
        try {
            // 设置和项目列表总是安全的，直接保存
            localStorage.setItem('appSettings', JSON.stringify(appSettings));
            localStorage.setItem('projectsList', JSON.stringify(projects));

            // 关键检查：只有当内容确实已加载/初始化后，才保存项目详情
            // 避免覆盖数据
            // [MODIFIED] 添加 !showScriptModal 检查：确保新建项目时，只有在完成剧本分析（模态框关闭）后才开始同步到云端
            // 这避免了在项目刚创建但未生成任何内容时就同步空项目
            if (currentProject && isProjectContentRestored && !showScriptModal) {
                localStorage.setItem('currentProject', JSON.stringify(currentProject));
                
                const projectData = { scenes, context: storyContext, settings, lastSaved: Date.now() };
                
                // 1. 云端同步 (若已登录) -> 获取 Clean Data (Keys)
                // 2. 本地保存 -> 保存 Clean Data (Keys)
                
                let dataToSave = projectData;

                if (user) {
                    setCloudSyncStatus('syncing');
                    try {
                        // Sync returns data with Storage Keys instead of Blob URLs
                        // syncProject handles the dehydration via processObjectForUpload
                        const cleanData = await cloudService.syncProject(currentProject, projectData);
                        if (cleanData) dataToSave = cleanData;
                        
                        setCloudSyncStatus('synced');
                    } catch (e) {
                        console.error("Auto-sync failed:", e);
                        setCloudSyncStatus('error');
                    }
                } else {
                    // Not logged in: Dehydrate manually (Convert known BlobURLs to Keys if they exist in map)
                    // This ensures that even if user is offline, we try to preserve keys for existing assets
                    // so they can be re-loaded (hydrated) from cache next time.
                    dataToSave = cloudService.dehydrateProjectAssets(projectData);
                }
                
                // ALWAYS save Dehydrated (Key-based) data to Local DB
                await saveProjectToDB(currentProject.id, dataToSave);

            } else {
                if (!currentProject) {
                    localStorage.removeItem('currentProject');
                }
            }
        } catch (e) {
            console.error("自动保存失败", e);
        }
    };
    // 防抖：1秒后执行
    const timeoutId = setTimeout(saveState, 1000); 
    return () => clearTimeout(timeoutId);
  }, [currentProject, scenes, storyContext, appSettings, settings, projects, isProjectContentRestored, user, showScriptModal]);

  // ==================================================================================
  // 4. 事件处理函数 (Handlers)
  // ==================================================================================

  // 创建新项目
  const handleCreateNewProject = (templateId?: string) => {
      setScriptInput('');
      setCharacterInput('');
      
      const now = new Date();
      const timeString = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      
      setModalProjectName(`${timeString} ${timeStr}`);
      
      const newProj: ProjectMetadata = { 
          id: `proj_${Date.now()}`, 
          title: `${timeString} ${timeStr}`, 
          description: templateId ? 'Created from template' : '', 
          lastModified: 'Just now',
          createdAt: Date.now(), 
          sceneCount: 0 
      };
      
      setCurrentProject(newProj);
      // 立即加入列表，确保持久化
      setProjects(prev => [newProj, ...prev]);
      
      // 新项目初始化状态，标记为已就绪 (Restored)，允许保存
      // 注意：我们在 useEffect 中通过 !showScriptModal 阻止了立即云同步
      setScenes([]);
      setStoryContext({ globalSetting: '', characters: [], locations: [], removedLocations: [] });
      setIsProjectContentRestored(true); 
      
      setShowScriptModal(true);
  };

  // 打开现有项目
  const handleOpenProject = async (projectId: string) => {
      const project = projects.find(p => p.id === projectId);
      if (project) {
          // If already open, just switch view
          if (currentProject?.id === projectId && isProjectContentRestored) {
              setView('editor');
              setProjectMode('storyboard');
              return;
          }

          setIsProjectContentRestored(false); // Reset loading state
          
          try {
              const data = await loadProjectFromDB(projectId);
              if (data) {
                  // ★★★ Hydrate Keys -> Blob URLs ★★★
                  const hydratedData = await cloudService.hydrateProjectAssets(data);

                  setScenes(hydratedData.scenes || []);
                  setStoryContext(hydratedData.context || { globalSetting: '', characters: [], locations: [], removedLocations: [] });
                  setSettings(hydratedData.settings || settings);
                  if (hydratedData.context?.originalScript) setScriptInput(hydratedData.context.originalScript);
              }
          } catch (e) { console.error("Error loading project", e); }
          
          setCurrentProject(project);
          setIsProjectContentRestored(true); // 标记加载完成
          setView('editor');
          setProjectMode('storyboard');
      }
  };

  // Run Automation from Dashboard
  const handleRunProjectAutomation = async (projectId: string) => {
      await handleOpenProject(projectId);
      setPendingAutoStart(true);
  };

  // Safe Delete Wrapper to clear scenes if deleting active project
  const onDashboardDeleteProject = async (projectId: string) => {
      await handleDeleteProject(projectId);
      if (currentProject?.id === projectId) {
          // Clear active memory if we deleted the current project
          // This prevents the status bar from showing "Generating..." for a deleted project
          setScenes([]);
          setStoryContext({ globalSetting: '', characters: [], locations: [], removedLocations: [] });
      }
  };

  // 手动保存项目 (点击顶部保存按钮)
  const handleSaveProject = async () => {
      if (currentProject) {
          const updatedProject = { ...currentProject, lastModified: 'Just now', sceneCount: scenes.length };
          setCurrentProject(updatedProject);
          setProjects(prev => prev.map(p => p.id === updatedProject.id ? updatedProject : p));
          
          // Force explicit sync
          if (user) {
              setCloudSyncStatus('syncing');
              try {
                  const projectData = { scenes, context: storyContext, settings, lastSaved: Date.now() };
                  const cleanData = await cloudService.syncProject(updatedProject, projectData);
                  
                  // Also save clean data to local DB
                  if (cleanData) await saveProjectToDB(updatedProject.id, cleanData);
                  
                  setCloudSyncStatus('synced');
                  alert(appSettings.language === 'zh' ? "项目已保存并同步" : "Project Saved & Synced");
              } catch (e) {
                  setCloudSyncStatus('error');
                  alert(appSettings.language === 'zh' ? "保存成功，但云端同步失败" : "Saved locally, but cloud sync failed");
              }
          } else {
              // Local save
              const projectData = { scenes, context: storyContext, settings, lastSaved: Date.now() };
              const cleanData = cloudService.dehydrateProjectAssets(projectData);
              await saveProjectToDB(updatedProject.id, cleanData);
              alert(appSettings.language === 'zh' ? "项目已本地保存 (未登录)" : "Project Saved Locally (Not Logged In)");
          }
      }
  };

  // 导入本地视频作为新镜头
  const handleImportVideo = (file: File) => {
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.muted = true;
      const url = URL.createObjectURL(file);
      
      tempVideo.onloadedmetadata = () => {
          const newScene: Scene = { id: `imported-${Date.now()}`, index: scenes.length, scriptText: file.name, visualPrompt: 'Imported Video Clip', duration: tempVideo.duration || 5, videoUrl: url, status: SceneStatus.COMPLETED, aspectRatio: tempVideo.videoWidth < tempVideo.videoHeight ? '9:16' : '16:9' };
          setScenes([...scenes, newScene]);
          handleSelectScene(newScene.id);
      };
      tempVideo.onerror = () => {
          const newScene: Scene = { id: `imported-${Date.now()}`, index: scenes.length, scriptText: file.name, visualPrompt: 'Imported Video Clip', duration: 5, videoUrl: url, status: SceneStatus.COMPLETED };
          setScenes([...scenes, newScene]);
          handleSelectScene(newScene.id);
      };
      tempVideo.src = url;
  };

  // 上传角色参考图
  const handleUploadCharacterImage = async (charId: string, file: File) => {
      const reader = new FileReader();
      reader.onloadend = async () => {
          const result = reader.result as string;
          const newItem = { id: `hist_${Date.now()}`, imageUrl: result, prompt: 'Uploaded', timestamp: Date.now() };
          handleUpdateCharacter(charId, { imageUrl: result, history: [newItem] }); 
          
          // Sync asset manually if needed, or rely on future asset management for uploads
          // For now, we just store it locally in the character object unless explicit "Save as Asset" is called
      };
      reader.readAsDataURL(file);
  };

  // 上传场景参考图
  const handleUploadLocationImage = async (locId: string, file: File) => {
      const reader = new FileReader();
      reader.onloadend = async () => {
          const result = reader.result as string;
          handleUpdateLocation(locId, { imageUrl: result });
      };
      reader.readAsDataURL(file);
  };

  // 从收藏夹导入场景
  const handleImportLocation = (asset: Asset) => {
      const name = asset.name.replace(/\.[^/.]+$/, "").replace(/_location/i, "").replace(/_image/i, "");
      const newId = `loc_imp_${Date.now()}`;
      const newLoc: SceneLocation = { id: newId, name: name, description: asset.metadata?.description || 'Imported', imageUrl: asset.url };
      
      setStoryContext(prev => ({ ...prev, locations: [...(prev.locations || []), newLoc] }));
      handleSelectLocation(newId);
  };

  // 计算全局状态 (用于 GlobalStatusBar 显示)
  const globalStatus = (() => {
    if (isSyncing) return { type: 'batch' as const, message: appSettings.language === 'zh' ? '正在同步云端数据...' : 'Syncing cloud data...' };
    if (isAnalyzing) return { type: 'analyzing' as const, progress: analysisProgress, message: analysisStepMessage };
    if (isBatchProcessing) return { type: 'batch' as const, progress: batchProgress.total > 0 ? (batchProgress.current / batchProgress.total) * 100 : 0, message: batchStatusMessage, detail: `${batchProgress.current} / ${batchProgress.total}` };
    if (isGeneratingAudio) return { type: 'audio' as const };
    const runningScene = scenes.find(s => s.status === SceneStatus.GENERATING_VIDEO || s.status === SceneStatus.GENERATING_IMAGE);
    if (runningScene) {
        return { 
            type: runningScene.status === SceneStatus.GENERATING_VIDEO ? 'video' as const : 'image' as const,
            message: runningScene.statusMessage || (runningScene.status === SceneStatus.GENERATING_VIDEO ? (appSettings.language === 'zh' ? '正在生成视频...' : 'Generating Video...') : (appSettings.language === 'zh' ? '正在生成分镜...' : 'Generating Image...')), 
            detail: `Scene ${runningScene.index + 1}`
        };
    }
    return { type: 'idle' as const };
  })();

  // 执行剧本分析
  const handleAnalyze = () => {
      executeAnalysis(scriptInput, modalProjectName, characterInput, false, () => {
          setShowScriptModal(false);
          setView('editor');
          setProjectMode('storyboard');
      });
  };

  // ==================================================================================
  // 5. 视图渲染 (Render)
  // ==================================================================================
  return (
    <div className={`${appSettings.theme} h-screen w-screen overflow-hidden`}>
      {view === 'dashboard' ? (
          // 仪表盘视图：项目列表
          <Dashboard 
            projects={projects} 
            onCreateNew={(tid) => handleCreateNewProject(tid)}
            onOpenProject={handleOpenProject}
            onDeleteProject={onDashboardDeleteProject} // Use wrapper here
            onRenameProject={handleRenameProject}
            onOpenSettings={() => setShowSettingsModal(true)}
            language={appSettings.language}
            theme={appSettings.theme}
            onToggleTheme={() => setAppSettings(prev => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))}
            appSettings={appSettings}
            onAppSettingsChange={setAppSettings}
            onOpenRules={() => setShowRulesModal(true)} 
            user={user}
            onLoginClick={openLogin}
            onLogout={handleLogout}
            isSyncing={isSyncing} 
            cloudSyncStatus={cloudSyncStatus} 
            onRunAutomation={handleRunProjectAutomation} 
          />
      ) : (
        // 编辑器视图：创作界面
        <div className="h-full w-full bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 flex flex-col overflow-hidden font-sans transition-colors duration-200">
          <Header 
            onGoHome={handleGoHome} 
            projectTitle={currentProject?.title} 
            onBatchStart={handleBatchStart}
            onBatchStop={handleBatchStop}
            onSave={handleSaveProject}
            isBatchProcessing={isBatchProcessing}
            batchProgress={batchProgress}
            language={appSettings.language}
            currentMode={projectMode}
            onSwitchMode={setProjectMode}
            theme={appSettings.theme}
            onToggleTheme={() => setAppSettings(prev => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))}
            user={user}
            onLoginClick={openLogin}
            onLogout={handleLogout}
            cloudSyncStatus={cloudSyncStatus} 
          />

          {projectMode === 'storyboard' ? (
            // 分镜模式：左侧资源 + 中间舞台 + 右侧属性 + 底部时间轴
            <>
              <div className="flex-1 flex overflow-hidden">
                <LeftSidebar 
                    settings={settings} 
                    appSettings={appSettings}
                    storyContext={storyContext}
                    onSettingsChange={setSettings} 
                    onContextChange={setStoryContext}
                    onGenerateCharacterImage={handleGenerateCharacterImage}
                    onGenerateLocationImage={handleGenerateLocationImage} 
                    onUploadCharacterImage={handleUploadCharacterImage}
                    onUploadLocationImage={handleUploadLocationImage} 
                    onSelectCharacter={handleSelectCharacter}
                    onSelectLocation={handleSelectLocation} 
                    onDeleteCharacter={handleDeleteCharacter}
                    onDeleteLocation={handleDeleteLocation} 
                    activeCharacterId={activeCharacterId}
                    activeLocationId={activeLocationId} 
                    activeSceneId={activeSceneId} 
                    onSelectCharacterHistory={handleSelectCharacterHistory}
                    onSelectLocationHistory={handleSelectLocationHistory} 
                    language={appSettings.language}
                    onApplyCameraStyle={handleApplyCameraStyle} 
                    onApplyCameraToAll={handleApplyCameraToAll}
                    favoriteAssets={favoriteAssets}
                    onImportLocation={handleImportLocation}
                />
                <CenterStage 
                  viewMode={centerStageMode}
                  activeScene={activeScene} 
                  activeCharacter={activeCharacter}
                  activeLocation={activeLocation} 
                  activeTab={characterModeTab} 
                  onTabChange={setCharacterModeTab} 
                  settings={settings}
                  appSettings={appSettings} 
                  onGenerateVideo={handleGenerateVideo}
                  onGenerateStoryboard={handleGenerateStoryboard}
                  onGenerateCharacterImage={handleGenerateCharacterImage}
                  onGenerateLocationImage={handleGenerateLocationImage} 
                  onUpdateCharacter={handleUpdateCharacter}
                  onUpdateLocation={handleUpdateLocation} 
                  onGenerateCharacterVideo={handleGenerateCharacterVideo}
                  generatingCharIds={generatingCharIds} 
                  language={appSettings.language}
                  onSaveAsset={handleSaveAsset} 
                  onRegisterCharacter={handleRegisterCharacter}
                  registeringCharIds={registeringCharIds}
                  projectTitle={currentProject?.title} 
                  projectId={currentProject?.id} 
                />
                <RightSidebar 
                    activeScene={activeScene} 
                    settings={settings}
                    appSettings={appSettings} 
                    storyContext={storyContext}
                    onGenerateVideo={handleGenerateVideo}
                    onGenerateAllVideos={() => scenes.forEach(s => !s.videoUrl && handleGenerateVideo(s.id))}
                    onGenerateAudio={handleGenerateAudio}
                    onGenerateStoryboard={handleGenerateStoryboard}
                    onUpdateScene={handleUpdateScene}
                    onUpdateCharacter={handleUpdateCharacter} // Pass handler here
                    onEditImage={handleEditImage}
                    onOptimizePrompt={handleOptimizePrompt}
                    onTranslate={handleTranslate}
                    isGenerating={activeScene?.status === SceneStatus.GENERATING_VIDEO}
                    isGeneratingAudio={isGeneratingAudio}
                    language={appSettings.language}
                    onSaveAsset={handleSaveAsset}
                />
              </div>
              <Timeline 
                scenes={scenes} 
                activeSceneId={activeSceneId} 
                onSceneSelect={handleSelectScene} 
                onAddScene={() => setShowAddScriptModal(true)} 
                onDeleteScene={handleDeleteScene}
                onDuplicateScene={handleDuplicateScene}
                onReorderScenes={handleReorderScenes}
              />
            </>
          ) : (
              // 剪辑模式：时间线编辑器
              <Sequencer 
                 scenes={scenes} 
                 settings={settings}
                 appSettings={appSettings} 
                 language={appSettings.language}
                 projectTitle={currentProject?.title}
                 onImportVideo={handleImportVideo}
                 onUpdateScenes={handleUpdateScenes}
              />
          )}
        </div>
      )}

      {/* Global Status Bar - Always Rendered (for persistent generation status across views) */}
      <GlobalStatusBar 
        isVisible={globalStatus.type !== 'idle'}
        projectTitle={currentProject?.title}
        statusType={globalStatus.type}
        progress={globalStatus.progress}
        message={globalStatus.message} 
        detail={globalStatus.detail}
        language={appSettings.language}
        onCancel={globalStatus.type === 'batch' ? handleBatchStop : undefined}
      />

      {/* 全局模态框 (放在根节点) */}
      <NewProjectModal 
        isOpen={showScriptModal}
        onClose={() => {
            setShowScriptModal(false);
            // Check if we are in "creation mode" (view is dashboard) and have a draft project
            if (view === 'dashboard' && currentProject) {
                // Cleanup the empty project that was just instantiated to avoid it persisting
                handleDeleteProject(currentProject.id); 
            }
        }}
        language={appSettings.language}
        settings={settings}
        onSettingsChange={setSettings}
        appSettings={appSettings}
        projectName={modalProjectName}
        onProjectNameChange={setModalProjectName}
        script={scriptInput}
        onScriptChange={setScriptInput}
        characterDesc={characterInput}
        onCharacterDescChange={setCharacterInput}
        onAnalyze={handleAnalyze}
        isAnalyzing={isAnalyzing}
        analysisProgress={analysisProgress}
        analysisStepMessage={analysisStepMessage}
        onOpenRules={() => setShowRulesModal(true)}
      />
      
      <AddScriptModal
        isOpen={showAddScriptModal}
        onClose={() => setShowAddScriptModal(false)}
        onAnalyze={(txt) => handleAppendScript(txt, () => setShowAddScriptModal(false))}
        isAnalyzing={isAnalyzing}
        language={appSettings.language}
        onAddBlank={() => { handleAddBlankScene(); setShowAddScriptModal(false); }}
      />

      <SettingsModal 
        isOpen={showSettingsModal} 
        onClose={() => setShowSettingsModal(false)} 
        settings={appSettings} 
        onSave={setAppSettings}
        userEmail={user?.email}
        onChangePassword={() => { setAuthModalMode('verify_old'); setShowAuthModal(true); }}
      />
      <DirectorRulesModal isOpen={showRulesModal} onClose={() => setShowRulesModal(false)} appSettings={appSettings} onAppSettingsChange={setAppSettings} language={appSettings.language} />
      <AuthModal 
        isOpen={showAuthModal} 
        onClose={() => setShowAuthModal(false)} 
        language={appSettings.language} 
        initialMode={authModalMode}
        defaultEmail={user?.email}
        isLoggedIn={!!user} 
      />
    </div>
  );
};
