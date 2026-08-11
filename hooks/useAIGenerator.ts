
import React, { useState, useRef, useCallback } from 'react';
import { Scene, StoryContext, AppSettings, ProjectSettings, SceneStatus, Character, ServiceConfig, Asset, CharacterHistoryItem, LocationHistoryItem, SceneLocation, ProjectMetadata } from '../types';
import { performAction, refundAction } from '../services/creditService';
import { 
    generateSceneVideo, 
    generateStoryboardImage, 
    generateSceneAudio, 
    editSceneImage, 
    generateCharacterImage, 
    generateLocationImage,
    analyzeScriptToScenes,
    refinePrompt,
    translateText,
    applyCameraStyle,
    uploadFileToOSS,
    registerSoraCharacter
} from '../services/geminiService';
import { getCreds, sanitizeModel } from '../utils/credsHelper';
import { saveAssetToDB, saveProjectToDB } from '../services/storageService';
import { cloudService } from '../services/cloudService'; // Import Cloud Service

export const useAIGenerator = (
    scenes: Scene[], 
    setScenes: React.Dispatch<React.SetStateAction<Scene[]>>,
    storyContext: StoryContext,
    setStoryContext: React.Dispatch<React.SetStateAction<StoryContext>>,
    appSettings: AppSettings,
    settings: ProjectSettings,
    currentProject: ProjectMetadata | null,
    setCurrentProject: React.Dispatch<React.SetStateAction<ProjectMetadata | null>>,
    setProjects: React.Dispatch<React.SetStateAction<ProjectMetadata[]>>,
    setFavoriteAssets: React.Dispatch<React.SetStateAction<Asset[]>>
) => {
    // Local UI States
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [analysisProgress, setAnalysisProgress] = useState(0);
    const [analysisStepMessage, setAnalysisStepMessage] = useState('');
    
    const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
    const [generatingCharIds, setGeneratingCharIds] = useState<string[]>([]);
    const [registeringCharIds, setRegisteringCharIds] = useState<string[]>([]);

    const [isBatchProcessing, setIsBatchProcessing] = useState(false);
    const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
    const [batchStatusMessage, setBatchStatusMessage] = useState('');
    const stopProcessingRef = useRef(false);

    // Refs for closure access
    const scenesRef = useRef(scenes);
    const settingsRef = useRef(settings);
    const storyContextRef = useRef(storyContext);
    const appSettingsRef = useRef(appSettings);
    const currentProjectRef = useRef(currentProject);

    // Sync refs
    scenesRef.current = scenes;
    settingsRef.current = settings;
    storyContextRef.current = storyContext;
    appSettingsRef.current = appSettings;
    currentProjectRef.current = currentProject;

    // Helper: Asset Save
    const handleSaveAsset = async (asset: Asset) => {
        await saveAssetToDB(asset);
        if (asset.isFavorite) {
            setFavoriteAssets(prev => [asset, ...prev]);
        }
    };

    // --- VIDEO GENERATION ---
    const handleGenerateVideo = useCallback(async (sceneId: string) => {
        const currentSettings = settingsRef.current;
        const activeProvider = currentSettings.videoProvider || 'google';
        const shouldCharge = activeProvider !== 'local-comfy';

        if (shouldCharge) {
            try {
                await performAction('generate_video', `Video Gen: Scene ${scenesRef.current.find(s=>s.id===sceneId)?.index ?? 0 + 1}`);
            } catch (e: any) {
                alert(e.message);
                return;
            }
        }

        const currentStoryContext = storyContextRef.current;
        const currentScenes = scenesRef.current;
        const currentAppSettings = appSettingsRef.current;
        const currentProj = currentProjectRef.current;

        setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, status: SceneStatus.GENERATING_VIDEO, errorMessage: undefined, statusMessage: "Initializing..." } : s));
        
        try {
            const scene = currentScenes.find(s => s.id === sceneId);
            if (!scene) return;
            
            const rawModel = currentSettings.videoModel || 'veo-3.1-fast-generate-preview';
            const activeModel = sanitizeModel(activeProvider, rawModel, 'video');
            const creds = getCreds(currentAppSettings, activeProvider, 'video');
            
            const runtimeConfig: ServiceConfig = { provider: activeProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: activeModel, isZhenzhen: creds.isZhenzhen };
            if (!runtimeConfig.apiKey && currentAppSettings.videoGenConfig.provider === activeProvider) {
                runtimeConfig.apiKey = currentAppSettings.videoGenConfig.apiKey; runtimeConfig.baseUrl = currentAppSettings.videoGenConfig.baseUrl; runtimeConfig.isZhenzhen = currentAppSettings.videoGenConfig.isZhenzhen;
            }
            
            if (activeProvider === 'local-comfy') {
                const selectedId = currentSettings.videoModel;
                const wf = currentAppSettings.comfyWorkflows?.img2video?.find(w => w.id === selectedId) || currentAppSettings.comfyWorkflows?.img2video?.[0];
                if (wf) runtimeConfig.comfyWorkflow = wf.json;
            }

            // CRITICAL: Resolve Cloud Assets before passing to service
            // Shallow copy context characters with resolved URLs
            const resolvedCharacters = await Promise.all(currentStoryContext.characters.map(async c => {
                if (c.imageUrl) return { ...c, imageUrl: await cloudService.resolveAssetUrl(c.imageUrl) };
                return c;
            }));
            const resolvedLocations = await Promise.all((currentStoryContext.locations || []).map(async l => {
                if (l.imageUrl) return { ...l, imageUrl: await cloudService.resolveAssetUrl(l.imageUrl) };
                return l;
            }));
            
            const tempContext = { 
                ...currentStoryContext, 
                characters: resolvedCharacters,
                locations: resolvedLocations
            };

            let locationImageUrls: string[] = [];
            if (scene.locationIds && scene.locationIds.length > 0) {
                scene.locationIds.forEach(locId => {
                    const loc = tempContext.locations?.find(l => l.id === locId);
                    if (loc && loc.imageUrl) locationImageUrls.push(loc.imageUrl);
                });
            }

            const onProgress = (msg: string) => { setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, statusMessage: msg } : s)); };
            
            const videoUrl = await generateSceneVideo(scene, currentSettings, tempContext, runtimeConfig, onProgress, locationImageUrls);
            
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, status: SceneStatus.COMPLETED, videoUrl: videoUrl, statusMessage: "Generation Successful" } : s));
            
            await handleSaveAsset({
                id: `asset_vid_${Date.now()}`,
                type: 'video', 
                url: videoUrl,
                name: `Scene_${scene.index + 1}_Video`,
                createdAt: Date.now(),
                metadata: { 
                    sceneId: scene.id, 
                    projectId: currentProj?.id, 
                    projectName: currentProj?.title, 
                    prompt: scene.visualPrompt
                }
            });

            if (scene.index === 0 && currentProj) {
                const updatedProj = { ...currentProj, thumbnail: videoUrl };
                setCurrentProject(updatedProj);
                setProjects(prev => prev.map(p => p.id === updatedProj.id ? updatedProj : p));
            }

        } catch (error: any) {
            const errorMsg = error.message || "Unknown error occurred";
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, status: SceneStatus.ERROR, errorMessage: errorMsg, statusMessage: "Failed: " + errorMsg } : s));
            if (shouldCharge) await refundAction('generate_video', `Failed Video Gen: ${errorMsg}`);
        }
    }, [setScenes, setCurrentProject, setProjects, setFavoriteAssets]);

    // --- STORYBOARD GENERATION ---
    const handleGenerateStoryboard = async (sceneId: string, overrideCharId?: string, useSmartLogic: boolean = true, aspectRatioOverride?: string) => {
        const currentScenes = scenesRef.current;
        const scene = currentScenes.find(s => s.id === sceneId);
        if (!scene) return;

        const currentSettings = settingsRef.current;
        const activeProvider = currentSettings.imageProvider || 'google';
        const shouldCharge = activeProvider !== 'local-comfy';

        if (shouldCharge) {
            try { await performAction('generate_image', `Storyboard: Scene ${scene.index + 1}`); } catch (e: any) { alert(e.message); return; }
        }

        const currentStoryContext = storyContextRef.current;
        const currentAppSettings = appSettingsRef.current;
        const currentProj = currentProjectRef.current;

        if (!scene.visualPrompt) return;
        setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, status: SceneStatus.GENERATING_IMAGE, statusMessage: "Generating Storyboard..." } : s));
        
        try {
            let matchedChars: Character[] = [];
            if (overrideCharId) { const c = currentStoryContext.characters.find(c => c.id === overrideCharId); if (c) matchedChars.push(c); } 
            else { const sortedChars = [...currentStoryContext.characters].sort((a,b) => b.name.length - a.name.length); const textToScan = (scene.visualPrompt + " " + (scene.speaker || "")).toLowerCase(); matchedChars = sortedChars.filter(c => textToScan.includes(c.name.toLowerCase())); }
            
            // RESOLVE URLS
            // Gemini 3 Pro supports up to 5 character references
            const MAX_REF_IMAGES = 5;
            const characterReferences: Character[] = [];
            for (const c of matchedChars.slice(0, MAX_REF_IMAGES)) {
                if (c.imageUrl) {
                    const resolved = await cloudService.resolveAssetUrl(c.imageUrl);
                    if (resolved) characterReferences.push({ ...c, imageUrl: resolved });
                }
            }

            let locationImageUrls: string[] = [];
            if (scene.locationIds && scene.locationIds.length > 0) { 
                for (const locId of scene.locationIds) {
                    const loc = currentStoryContext.locations?.find(l => l.id === locId); 
                    if (loc && loc.imageUrl) {
                        const resolved = await cloudService.resolveAssetUrl(loc.imageUrl);
                        if (resolved) locationImageUrls.push(resolved);
                    }
                }
            }

            let promptToUse = scene.visualPrompt;
            if (useSmartLogic) {
                const style = currentSettings.stylePreset || 'Cinematic';
                const context = currentStoryContext.globalSetting ? `Global Context: ${currentStoryContext.globalSetting}` : '';
                const userRule = currentAppSettings.analysisRules.storyboardRule;
                const ruleInstruction = userRule ? `\n[MANDATORY GENERATION RULES]: ${userRule}` : '';
                promptToUse = `${style} Style. ${context}${ruleInstruction}\n\n${promptToUse}`;
            } else { if (currentStoryContext.globalSetting) promptToUse = `${promptToUse}. Global Context: ${currentStoryContext.globalSetting}`; if (currentSettings.stylePreset) promptToUse = `${currentSettings.stylePreset} style. ${promptToUse}`; }

            const rawModel = currentSettings.imageModel || 'gemini-3-pro-image-preview';
            const creds = getCreds(currentAppSettings, activeProvider, 'image');
            const runtimeConfig: ServiceConfig = { provider: activeProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(activeProvider, rawModel, 'image'), isZhenzhenImageGen: creds.isZhenzhenImageGen, comfyImageSize: currentSettings.comfyImageSize };
            if (!runtimeConfig.apiKey && currentAppSettings.imageGenConfig.provider === activeProvider) { runtimeConfig.apiKey = currentAppSettings.imageGenConfig.apiKey; runtimeConfig.baseUrl = currentAppSettings.imageGenConfig.baseUrl; runtimeConfig.isZhenzhenImageGen = currentAppSettings.imageGenConfig.isZhenzhenImageGen; }
            if (activeProvider === 'local-comfy') { const selectedId = currentSettings.imageModel; const wf = currentAppSettings.comfyWorkflows?.txt2img?.find(w => w.id === selectedId) || currentAppSettings.comfyWorkflows?.txt2img?.[0]; if (wf) runtimeConfig.comfyWorkflow = wf.json; }

            const effectiveRatio = aspectRatioOverride || scene.aspectRatio || currentSettings.storyboardAspectRatio || currentSettings.aspectRatio || '16:9';
            
            // Pass distinct arrays for Location handling in generateStoryboardImage
            const imageUrl = await generateStoryboardImage(promptToUse, runtimeConfig, effectiveRatio, characterReferences, locationImageUrls);
            
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, referenceImageUrl: imageUrl, thumbnailUrl: imageUrl, status: SceneStatus.IDLE, isSmartStoryboard: useSmartLogic, statusMessage: "Generation Successful" } : s));
            await handleSaveAsset({ id: `asset_sb_${Date.now()}`, type: 'storyboard_image', url: imageUrl, name: `Scene_${scene.index + 1}_Storyboard`, createdAt: Date.now(), metadata: { sceneId: scene.id, projectId: currentProj?.id, projectName: currentProj?.title, prompt: promptToUse } });
            if (scene.index === 0 && currentProj && !scene.videoUrl) { const updatedProj = { ...currentProj, thumbnail: imageUrl }; setCurrentProject(updatedProj); setProjects(prev => prev.map(p => p.id === updatedProj.id ? updatedProj : p)); }
        } catch (e: any) { 
            console.error("Storyboard Gen Error:", e);
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, status: SceneStatus.ERROR, errorMessage: e.message, statusMessage: "Generation Failed" } : s)); 
            if (shouldCharge) await refundAction('generate_image', `Failed Storyboard: ${e.message}`);
        }
    };

    // --- BATCH PROCESSING ---
    const handleBatchStart = async () => {
        if (scenesRef.current.length === 0) return;
        setIsBatchProcessing(true); 
        stopProcessingRef.current = false; 
        const currentAppSettings = appSettingsRef.current; 
        const currentSettings = settingsRef.current;
        const shouldGenStoryboard = currentSettings.enableStoryboardGen !== false;
        const isSmartModeGlobal = currentSettings.enableSmartStoryboard !== false;

        setBatchProgress({ current: 0, total: 0 });

        try {
            // STEP 1: Locations
            const locs = storyContextRef.current.locations || [];
            const missingLocs = locs.filter(l => !l.imageUrl && l.description);
            if (missingLocs.length > 0) {
                 setBatchProgress({ current: 0, total: missingLocs.length });
                 let count = 0;
                 for (const loc of missingLocs) {
                     if (stopProcessingRef.current) break;
                     setBatchStatusMessage(currentAppSettings.language === 'zh' ? `正在生成场景: ${loc.name}` : `Generating Location: ${loc.name}`);
                     try { await handleGenerateLocationImage(loc.id); } catch (e) {}
                     count++; setBatchProgress(prev => ({ ...prev, current: count }));
                 }
            }
            if (stopProcessingRef.current) { setIsBatchProcessing(false); setBatchStatusMessage(''); return; }

            // STEP 2: Characters
            const chars = storyContextRef.current.characters; 
            const missingChars = chars.filter(c => !c.imageUrl && c.description);
            if (missingChars.length > 0) { 
                setBatchProgress({ current: 0, total: missingChars.length });
                let count = 0;
                for (const char of missingChars) { 
                    if (stopProcessingRef.current) break; 
                    setBatchStatusMessage(currentAppSettings.language === 'zh' ? `正在生成角色: ${char.name}` : `Generating Character: ${char.name}`);
                    try { await handleGenerateCharacterImage(char.id); } catch (e) {} 
                    count++; setBatchProgress(prev => ({ ...prev, current: count }));
                } 
            }
            if (stopProcessingRef.current) { setIsBatchProcessing(false); setBatchStatusMessage(''); return; }
            
            // STEP 3: Storyboards
            if (shouldGenStoryboard) {
                const missingStoryboards = scenesRef.current.filter(s => !s.referenceImageUrl);
                if (missingStoryboards.length > 0) { 
                    setBatchProgress({ current: 0, total: missingStoryboards.length }); 
                    
                    if (currentSettings.concurrentSmartStoryboard === true) {
                         setBatchStatusMessage(currentAppSettings.language === 'zh' ? '正在并发生成分镜...' : 'Batch Generating Storyboards...');
                         let completed = 0;
                         const promises = missingStoryboards.map(scene => {
                             const ratio = scene.aspectRatio || currentSettings.storyboardAspectRatio || currentSettings.aspectRatio || '16:9'; 
                             return handleGenerateStoryboard(scene.id, undefined, isSmartModeGlobal, ratio)
                                 .finally(() => { completed++; setBatchProgress(prev => ({ ...prev, current: completed })); });
                         });
                         await Promise.all(promises);
                    } else {
                        let count = 0; 
                        for (const scene of missingStoryboards) { 
                            if (stopProcessingRef.current) break; 
                            setBatchStatusMessage(currentAppSettings.language === 'zh' ? `正在生成分镜: 镜头 ${scene.index + 1}` : `Generating Storyboard: Scene ${scene.index + 1}`);
                            try { const ratio = scene.aspectRatio || currentSettings.storyboardAspectRatio || currentSettings.aspectRatio || '16:9'; await handleGenerateStoryboard(scene.id, undefined, isSmartModeGlobal, ratio); } catch (e) {} 
                            count++; setBatchProgress(prev => ({ ...prev, current: count })); 
                        } 
                    }
                }
            }
            if (stopProcessingRef.current) { setIsBatchProcessing(false); setBatchStatusMessage(''); return; }
            
            // STEP 4: Videos
            const missingVideos = scenesRef.current.filter(s => !s.videoUrl);
            if (missingVideos.length > 0) { 
                const isSora = (currentSettings.videoModel || '').toLowerCase().includes('sora'); 
                setBatchProgress({ current: 0, total: missingVideos.length });
                if (isSora) { 
                    setBatchStatusMessage(currentAppSettings.language === 'zh' ? '正在批量提交视频任务...' : 'Submitting batch video tasks...');
                    let completedCount = 0;
                    const promises = missingVideos.map(async (scene) => {
                        try { await handleGenerateVideo(scene.id); } 
                        finally { completedCount++; setBatchProgress(prev => ({ ...prev, current: completedCount })); }
                    }); 
                    await Promise.allSettled(promises); 
                } else { 
                    let count = 0; 
                    for (const scene of missingVideos) { 
                        if (stopProcessingRef.current) break; 
                        setBatchStatusMessage(currentAppSettings.language === 'zh' ? `正在生成视频: 镜头 ${scene.index + 1}` : `Generating Video: Scene ${scene.index + 1}`);
                        try { await handleGenerateVideo(scene.id); } catch (e) {} 
                        count++; setBatchProgress(prev => ({ ...prev, current: count }));
                    } 
                } 
            }
        } catch (e) { alert(currentAppSettings.language === 'zh' ? "批量处理因错误中止" : "Batch processing stopped due to an error."); } finally { setIsBatchProcessing(false); stopProcessingRef.current = false; setBatchStatusMessage(''); }
    };
    
    const handleBatchStop = () => { stopProcessingRef.current = true; setIsBatchProcessing(false); setBatchStatusMessage(''); };

    // --- SCRIPT ANALYSIS ---
    const executeAnalysis = async (scriptText: string, modalProjectName: string, characterInput: string, isReAnalysis: boolean = false, callback?: () => void) => {
        try {
            await performAction('analyze_script', `Analysis: ${modalProjectName || 'Project'}`);
        } catch (e: any) {
            alert(e.message);
            return;
        }

        if (!scriptText.trim()) return;
        setIsAnalyzing(true); setAnalysisProgress(0); 
        setAnalysisStepMessage(appSettings.language === 'zh' ? '正在连接 AI 服务...' : 'Connecting to AI Service...');

        const stepInterval = setInterval(() => {
            setAnalysisStepMessage(prev => {
                const stepsZh = ['正在解析剧本结构...', '正在提取角色信息...', '正在设计分镜画面...', '正在优化提示词...', '正在整理数据结构...'];
                const stepsEn = ['Parsing script structure...', 'Extracting character info...', 'Designing shot list...', 'Optimizing prompts...', 'Organizing data structure...'];
                const steps = appSettings.language === 'zh' ? stepsZh : stepsEn;
                const currentIdx = steps.indexOf(prev);
                return steps[(currentIdx + 1) % steps.length];
            });
        }, 2000);

        const progressInterval = setInterval(() => { setAnalysisProgress(prev => { const increment = Math.random() * 15; return prev + increment > 95 ? 95 : prev + increment; }); }, 500);
        
        try {
            const activeProvider = settings.scriptProvider || 'google'; const rawModel = settings.scriptModel || 'gemini-3-flash-preview'; const activeModel = sanitizeModel(activeProvider, rawModel, 'script'); const creds = getCreds(appSettings, activeProvider, 'script');
            const runtimeConfig: ServiceConfig = { provider: activeProvider, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: activeModel, analysisRules: appSettings.analysisRules };
            if (!runtimeConfig.apiKey && appSettings.scriptConfig.provider === activeProvider) { runtimeConfig.apiKey = appSettings.scriptConfig.apiKey; runtimeConfig.baseUrl = appSettings.scriptConfig.baseUrl; }
            
            const result = await analyzeScriptToScenes(scriptText, runtimeConfig, appSettings.language, 'normal', characterInput);
            
            clearInterval(progressInterval); setAnalysisProgress(100);
            
            if (result.context) { 
                setStoryContext(prev => {
                    const existingChars = prev.characters || [];
                    const newChars = Array.isArray(result.context.characters) ? result.context.characters : [];
                    const mergedChars = newChars.map((nc: any, idx: number) => {
                        const match = existingChars.find(ec => ec.name && nc.name && ec.name.trim().toLowerCase() === nc.name.trim().toLowerCase());
                        if (match) { return { ...nc, id: match.id, imageUrl: match.imageUrl, cameoConfig: match.cameoConfig, history: match.history, description: match.imageUrl ? match.description : nc.description, voiceId: match.voiceId || nc.voiceId }; }
                        return { ...nc, id: nc.id || `char_${Date.now()}_${idx}` };
                    });
                    
                    const existingLocs = prev.locations || [];
                    const newLocs = Array.isArray(result.context.locations) ? result.context.locations : [];
                    const mergedLocs = newLocs.map((nl: any, idx: number) => {
                        const match = existingLocs.find(el => el.name && nl.name && el.name.trim().toLowerCase() === nl.name.trim().toLowerCase());
                        if (match) { return { ...nl, id: match.id, imageUrl: match.imageUrl, description: match.imageUrl ? match.description : nl.description, history: match.history }; }
                        return { ...nl, id: nl.id || `loc_${Date.now()}_${idx}` };
                    });

                    return { ...prev, globalSetting: result.context.globalSetting || '', characters: mergedChars, locations: mergedLocs, removedLocations: prev.removedLocations || [], originalScript: scriptText };
                });
            }
            const newScenes: Scene[] = result.scenes ? result.scenes.map((s: any, idx: number) => ({ 
                id: `scene-${Date.now()}-${idx}`, index: idx, scriptText: s.scriptText || '', speaker: s.speaker || '', visualPrompt: s.visualPrompt || '', duration: typeof s.duration === 'number' ? s.duration : settings.defaultDuration, status: SceneStatus.IDLE, locationIds: s.locationIds || (s.locationId ? [s.locationId] : []) 
            } as Scene)) : [];
            
            setScenes(newScenes); 
            
            if (currentProject) { 
                const finalTitle = isReAnalysis ? currentProject.title : (modalProjectName || scriptText.substring(0, 20) + "..."); 
                const finalProject = { ...currentProject, title: finalTitle, sceneCount: newScenes.length }; 
                setCurrentProject(finalProject); 
                setProjects(prev => prev.map(p => p.id === finalProject.id ? finalProject : p)); 
                saveProjectToDB(finalProject.id, { scenes: newScenes, context: { ...result.context, originalScript: scriptText }, settings, lastSaved: Date.now() }); 
                if (!isReAnalysis) {
                    await handleSaveAsset({ id: `asset_script_${Date.now()}`, type: 'script', url: '', name: `${finalTitle} - Original Script`, createdAt: Date.now(), metadata: { projectId: finalProject.id, projectName: finalTitle, content: scriptText } });
                }
            }
            if (callback) callback();
        } catch (error: any) { 
            clearInterval(progressInterval); setAnalysisProgress(0); 
            console.error("Analysis failed:", error); 
            alert(`${appSettings.language === 'zh' ? '分析失败' : 'Analysis Failed'}: ${error.message}`); 
            await refundAction('analyze_script', `Failed Analysis: ${error.message}`);
        } finally { 
            clearInterval(stepInterval); clearInterval(progressInterval);
            setIsAnalyzing(false); setAnalysisStepMessage('');
        }
    };

    const handleAppendScript = async (scriptText: string, callback?: () => void) => {
        try { await performAction('analyze_script', `Script Append: ${scriptText.substring(0, 20)}...`); } 
        catch (e: any) { alert(e.message); return; }

        if (!scriptText.trim()) return;
        setIsAnalyzing(true);
        setAnalysisStepMessage(appSettings.language === 'zh' ? '正在连接 AI 服务...' : 'Connecting to AI Service...');
        
        const stepInterval = setInterval(() => { setAnalysisStepMessage(prev => prev.includes('...') ? prev : prev + '...'); }, 2000);
        const progressInterval = setInterval(() => { setAnalysisProgress(prev => Math.min(95, prev + Math.random() * 10)); }, 800);
        
        try {
            const activeProvider = settings.scriptProvider || 'google'; const rawModel = settings.scriptModel || 'gemini-3-flash-preview'; const activeModel = sanitizeModel(activeProvider, rawModel, 'script'); const creds = getCreds(appSettings, activeProvider, 'script');
            const runtimeConfig: ServiceConfig = { provider: activeProvider, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: activeModel, analysisRules: appSettings.analysisRules };
            if (!runtimeConfig.apiKey && appSettings.scriptConfig.provider === activeProvider) { runtimeConfig.apiKey = appSettings.scriptConfig.apiKey; runtimeConfig.baseUrl = appSettings.scriptConfig.baseUrl; }
            
            const result = await analyzeScriptToScenes(scriptText, runtimeConfig, appSettings.language, 'normal');
            
            if (result.scenes) {
                const startIdx = scenesRef.current.length;
                const newScenes: Scene[] = result.scenes.map((s: any, idx: number) => ({
                    id: `scene-${Date.now()}-${startIdx + idx}`, index: startIdx + idx, scriptText: s.scriptText || '', speaker: s.speaker || '', visualPrompt: s.visualPrompt || '', duration: typeof s.duration === 'number' ? s.duration : settings.defaultDuration, status: SceneStatus.IDLE, locationIds: s.locationIds || (s.locationId ? [s.locationId] : [])
                }));
                setScenes(prev => [...prev, ...newScenes]);
                
                if (result.context) {
                    setStoryContext(prev => {
                        const existingChars = prev.characters || []; const newChars = Array.isArray(result.context.characters) ? result.context.characters : [];
                        const uniqueNewChars = newChars.filter((nc: any) => !existingChars.some(ec => ec.name.trim().toLowerCase() === nc.name.trim().toLowerCase())).map((nc: any, i: number) => ({ ...nc, id: nc.id || `char_add_${Date.now()}_${i}` }));
                        const existingLocs = prev.locations || []; const newLocs = Array.isArray(result.context.locations) ? result.context.locations : [];
                        const uniqueNewLocs = newLocs.filter((nl: any) => !existingLocs.some(el => el.name.trim().toLowerCase() === nl.name.trim().toLowerCase())).map((nl: any, i: number) => ({ ...nl, id: nl.id || `loc_add_${Date.now()}_${i}` }));
                        return { ...prev, characters: [...existingChars, ...uniqueNewChars], locations: [...existingLocs, ...uniqueNewLocs] };
                    });
                }
                if (currentProject) {
                    const updatedProject = { ...currentProject, sceneCount: scenesRef.current.length + newScenes.length, lastModified: 'Just now' };
                    setCurrentProject(updatedProject); setProjects(prev => prev.map(p => p.id === updatedProject.id ? updatedProject : p));
                    await handleSaveAsset({ id: `asset_script_append_${Date.now()}`, type: 'script', url: '', name: `${updatedProject.title} - Appended Script (${new Date().toLocaleTimeString()})`, createdAt: Date.now(), metadata: { projectId: updatedProject.id, projectName: updatedProject.title, content: scriptText } });
                }
            }
            if (callback) callback();
        } catch (error: any) {
            console.error("Append Analysis failed:", error);
            alert(`${appSettings.language === 'zh' ? '分析失败' : 'Analysis Failed'}: ${error.message}`);
            await refundAction('analyze_script', `Failed Append: ${error.message}`);
        } finally {
            clearInterval(stepInterval); clearInterval(progressInterval); setIsAnalyzing(false); setAnalysisStepMessage('');
        }
    };

    // --- OTHER GENERATIONS (Audio, Character Image, Location Image, Edit, Optimize, Translate, Register) ---
    
    const handleGenerateAudio = useCallback(async (sceneId: string) => { 
        const scene = scenesRef.current.find(s => s.id === sceneId); if (!scene || !scene.scriptText) return; 
        try { await performAction('analyze_script', `TTS: Scene ${scene.index + 1}`); } catch (e: any) { alert(e.message); return; }
        setIsGeneratingAudio(true); 
        try { 
            let voice = 'Kore'; 
            if (scene.speaker) { const char = storyContextRef.current.characters.find(c => c.name.includes(scene.speaker!) || scene.speaker!.includes(c.name)); if (char && char.voiceId) voice = char.voiceId; } 
            const audioUrl = await generateSceneAudio(scene.scriptText, voice, appSettings.providers.google?.apiKey, appSettings.providers.google?.baseUrl); 
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, audioUrl } : s)); 
        } catch (e: any) { alert("Audio gen failed"); await refundAction('analyze_script', `Failed TTS: ${e.message}`); } 
        finally { setIsGeneratingAudio(false); } 
    }, [setScenes, appSettings]);

    const handleOptimizePrompt = async (sceneId: string) => { 
        const scene = scenesRef.current.find(s => s.id === sceneId); if (!scene || !scene.visualPrompt) return; 
        try { await performAction('analyze_script', `Optimize Prompt: Scene ${scene.index + 1}`); } catch (e: any) { alert(e.message); return; }
        try { 
            const creds = getCreds(appSettings, settings.scriptProvider || 'google', 'script'); 
            const runtimeConfig: ServiceConfig = { provider: settings.scriptProvider, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(settings.scriptProvider, settings.scriptModel, 'script') }; 
            const refined = await refinePrompt(scene.visualPrompt, settings.stylePreset, runtimeConfig, appSettings.language); 
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, visualPrompt: refined } : s));
        } catch (e: any) { await refundAction('analyze_script', `Failed Optimize: ${e.message}`); } 
    };

    const handleApplyCameraStyle = async (sceneId: string, styleName: string) => { 
        const scene = scenesRef.current.find(s => s.id === sceneId); if (!scene || !scene.visualPrompt) return; 
        try { await performAction('analyze_script', `Apply Camera: Scene ${scene.index + 1}`); } catch (e: any) { alert(e.message); return; }
        try { 
            const creds = getCreds(appSettings, settings.scriptProvider || 'google', 'script'); 
            const runtimeConfig: ServiceConfig = { provider: settings.scriptProvider, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(settings.scriptProvider, settings.scriptModel, 'script') }; 
            const newPrompt = await applyCameraStyle(scene.visualPrompt, styleName, runtimeConfig, appSettings.language); 
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, visualPrompt: newPrompt } : s));
        } catch (e: any) { alert("Failed to apply camera style"); await refundAction('analyze_script', `Failed Camera: ${e.message}`); } 
    };

    const handleTranslate = async (text: string) => { 
        try { await performAction('analyze_script', `Translate Text`); } catch (e: any) { alert(e.message); return text; }
        try { 
            const creds = getCreds(appSettings, settings.scriptProvider || 'google', 'script'); 
            const runtimeConfig: ServiceConfig = { provider: settings.scriptProvider, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(settings.scriptProvider, settings.scriptModel, 'script') }; 
            return await translateText(text, runtimeConfig); 
        } catch (e: any) { await refundAction('analyze_script', `Failed Translate: ${e.message}`); return text; } 
    };

    const handleEditImage = async (sceneId: string, prompt: string, count: number) => {
        const scene = scenesRef.current.find(s => s.id === sceneId); if (!scene) return;
        const activeProvider = settings.imageEditProvider || 'google';
        if (activeProvider !== 'local-comfy') { try { await performAction('generate_image', `Edit Image: Scene ${scene.index + 1}`); } catch (e: any) { alert(e.message); return; } }
        try {
            const creds = getCreds(appSettings, activeProvider, 'image'); const editModel = settings.imageEditModel || 'gemini-2.5-flash-image';
            const runtimeConfig: ServiceConfig = { provider: activeProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: editModel, isZhenzhenImageEdit: creds.isZhenzhenImageEdit, comfyImageSize: settings.comfyImageSize };
            if (!runtimeConfig.apiKey) { if (activeProvider === appSettings.imageEditConfig.provider) runtimeConfig.apiKey = appSettings.imageEditConfig.apiKey; else if (activeProvider === appSettings.imageGenConfig.provider) runtimeConfig.apiKey = appSettings.imageGenConfig.apiKey; }
            if (activeProvider === 'local-comfy') { const selectedId = settings.imageEditModel; const wf = appSettings.comfyWorkflows?.img2img?.find(w => w.id === selectedId) || appSettings.comfyWorkflows?.img2img?.[0]; if (wf) runtimeConfig.comfyWorkflow = wf.json; }
            
            // Resolve Reference Image First
            let resolvedRef = scene.referenceImageUrl;
            if (resolvedRef) {
                resolvedRef = await cloudService.resolveAssetUrl(resolvedRef);
            }
            if (!resolvedRef) throw new Error("Could not resolve reference image.");

            const ratio = scene.aspectRatio || settings.aspectRatio || '16:9';
            // Pass resolved URL to editSceneImage
            const newImages = await editSceneImage(resolvedRef, prompt, count, runtimeConfig, ratio);
            
            setScenes(prev => prev.map(s => s.id === sceneId ? { ...s, generatedVariants: newImages } : s));
            if (newImages.length > 0) { await handleSaveAsset({ id: `asset_edit_${Date.now()}`, type: 'storyboard_image', url: newImages[0], name: `Scene_${scene.index + 1}_Edit`, createdAt: Date.now(), metadata: { sceneId: scene.id, projectId: currentProject?.id, projectName: currentProject?.title, prompt: scene.visualPrompt, editPrompt: prompt } }); }
        } catch(e: any) { alert(e.message); if (activeProvider !== 'local-comfy') await refundAction('generate_image', `Failed Edit: ${e.message}`); }
    };

    const handleGenerateCharacterImage = async (characterId: string, promptOverride?: string, forceNew: boolean = false) => {
        const currentStoryContext = storyContextRef.current; const char = currentStoryContext.characters.find(c => c.id === characterId); if (!char) return;
        const currentSettings = settingsRef.current; const currentAppSettings = appSettingsRef.current; const currentProj = currentProjectRef.current;
        const promptToUse = promptOverride || char.description; if (!promptToUse) { alert("Please enter a prompt"); return; }
        
        const activeProvider = currentSettings.characterImageProvider || currentSettings.imageProvider || 'google'; const editProvider = currentSettings.imageEditProvider || 'google';
        const isEditing = !!(char.imageUrl && !forceNew); const providerInUse = isEditing ? editProvider : activeProvider;
        if (providerInUse !== 'local-comfy') { try { await performAction('generate_image', `Character Gen: ${char.name}`); } catch (e: any) { alert(e.message); return; } }

        const rawModel = currentSettings.characterImageModel || currentSettings.imageModel || 'imagen-4.0-generate-001'; const creds = getCreds(currentAppSettings, activeProvider, 'image');
        const runtimeConfigGen: ServiceConfig = { provider: activeProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(activeProvider, rawModel, 'image'), isZhenzhenImageGen: creds.isZhenzhenImageGen, comfyImageSize: currentSettings.comfyImageSize };
        if (!runtimeConfigGen.apiKey && currentAppSettings.imageGenConfig.provider === activeProvider) { runtimeConfigGen.apiKey = currentAppSettings.imageGenConfig.apiKey; runtimeConfigGen.baseUrl = currentAppSettings.imageGenConfig.baseUrl; runtimeConfigGen.isZhenzhenImageGen = currentAppSettings.imageGenConfig.isZhenzhenImageGen; }
        if (activeProvider === 'local-comfy') { const selectedId = currentSettings.characterImageModel || currentSettings.imageModel; const wfGen = currentAppSettings.comfyWorkflows?.txt2img?.find(w => w.id === selectedId) || currentAppSettings.comfyWorkflows?.txt2img?.[0]; if (wfGen) runtimeConfigGen.comfyWorkflow = wfGen.json; }
        
        const editCreds = getCreds(currentAppSettings, editProvider, 'image'); const editModel = currentSettings.imageEditModel || 'gemini-2.5-flash-image';
        const runtimeConfigEdit: ServiceConfig = { provider: editProvider as any, apiKey: editCreds.apiKey, baseUrl: editCreds.baseUrl, modelName: editModel, isZhenzhenImageEdit: editCreds.isZhenzhenImageEdit, comfyImageSize: currentSettings.comfyImageSize };
        if (!runtimeConfigEdit.apiKey) { if (editProvider === currentAppSettings.imageEditConfig.provider) runtimeConfigEdit.apiKey = currentAppSettings.imageEditConfig.apiKey; else if (editProvider === currentAppSettings.imageGenConfig.provider) runtimeConfigEdit.apiKey = currentAppSettings.imageGenConfig.apiKey; }
        if (editProvider === 'local-comfy') { const selectedEditId = currentSettings.imageEditModel; const wfEdit = currentAppSettings.comfyWorkflows?.img2img?.find(w => w.id === selectedEditId) || currentAppSettings.comfyWorkflows?.img2img?.[0]; if (wfEdit) runtimeConfigEdit.comfyWorkflow = wfEdit.json; }
        
        let imageUrl = ""; 
        try {
            if (isEditing) { 
                const resolvedUrl = await cloudService.resolveAssetUrl(char.imageUrl!);
                if (resolvedUrl) {
                    const editedImages = await editSceneImage(resolvedUrl, promptToUse, 1, runtimeConfigEdit); 
                    if (editedImages && editedImages.length > 0) imageUrl = editedImages[0]; 
                }
            } 
            else { const currentStyle = currentSettings.stylePreset || 'Cinematic'; if (activeProvider === 'google') imageUrl = await generateCharacterImage(char.name, promptToUse, currentStyle, runtimeConfigGen, currentStoryContext.globalSetting); else { const customPrompt = `${currentStyle} style. ${promptToUse}. PURE white background. No scenery.`; imageUrl = await generateStoryboardImage(customPrompt, runtimeConfigGen, '9:16'); } }
            if (imageUrl) {
                const historyPrompt = isEditing ? char.description : promptToUse; const newItem: CharacterHistoryItem = { id: `hist_${Date.now()}`, imageUrl: imageUrl, prompt: historyPrompt, timestamp: Date.now() };
                setStoryContext(prev => { const updatedChars = prev.characters.map(c => { if (c.id === characterId) { return { ...c, imageUrl: imageUrl, history: [newItem, ...(c.history || [])] }; } return c; }); return { ...prev, characters: updatedChars }; });
                await handleSaveAsset({ id: `asset_char_${Date.now()}`, type: 'character_image', url: imageUrl, name: `${char.name}_Portrait`, createdAt: Date.now(), metadata: { characterId: char.id, characterName: char.name, projectId: currentProj?.id, projectName: currentProj?.title, description: historyPrompt, editPrompt: isEditing ? promptToUse : undefined } });
            }
        } catch (e: any) { alert(`Gen Failed: ${e.message}`); if (providerInUse !== 'local-comfy') await refundAction('generate_image', `Failed Char Image: ${e.message}`); }
    };

    const handleGenerateLocationImage = async (locationId: string, promptOverride?: string, forceNew: boolean = false) => {
        const currentStoryContext = storyContextRef.current; const loc = currentStoryContext.locations?.find(l => l.id === locationId); if (!loc) return;
        const currentSettings = settingsRef.current; const currentAppSettings = appSettingsRef.current; const currentProj = currentProjectRef.current;
        const promptToUse = promptOverride || loc.description; if (!promptToUse) { alert("Please enter a description"); return; }
        
        const activeProvider = currentSettings.locationImageProvider || currentSettings.imageProvider || 'google'; const editProvider = currentSettings.imageEditProvider || 'google';
        const isEditing = !!(loc.imageUrl && !forceNew); const providerInUse = isEditing ? editProvider : activeProvider;
        if (providerInUse !== 'local-comfy') { try { await performAction('generate_image', `Location Gen: ${loc.name}`); } catch (e: any) { alert(e.message); return; } }

        const rawModel = currentSettings.locationImageModel || currentSettings.imageModel || 'gemini-3-pro-image-preview'; const creds = getCreds(currentAppSettings, activeProvider, 'image');
        const runtimeConfigGen: ServiceConfig = { provider: activeProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(activeProvider, rawModel, 'image'), isZhenzhenImageGen: creds.isZhenzhenImageGen, comfyImageSize: currentSettings.comfyImageSize };
        if (!runtimeConfigGen.apiKey && currentAppSettings.imageGenConfig.provider === activeProvider) { runtimeConfigGen.apiKey = currentAppSettings.imageGenConfig.apiKey; runtimeConfigGen.baseUrl = currentAppSettings.imageGenConfig.baseUrl; runtimeConfigGen.isZhenzhenImageGen = currentAppSettings.imageGenConfig.isZhenzhenImageGen; }
        if (activeProvider === 'local-comfy') { const selectedId = currentSettings.locationImageModel || currentSettings.imageModel; const wfGen = currentAppSettings.comfyWorkflows?.txt2img?.find(w => w.id === selectedId) || currentAppSettings.comfyWorkflows?.txt2img?.[0]; if (wfGen) runtimeConfigGen.comfyWorkflow = wfGen.json; }
        
        const editCreds = getCreds(currentAppSettings, editProvider, 'image'); const editModel = currentSettings.imageEditModel || 'gemini-2.5-flash-image';
        const runtimeConfigEdit: ServiceConfig = { provider: editProvider as any, apiKey: editCreds.apiKey, baseUrl: editCreds.baseUrl, modelName: editModel, isZhenzhenImageEdit: editCreds.isZhenzhenImageEdit, comfyImageSize: currentSettings.comfyImageSize };
        if (!runtimeConfigEdit.apiKey) { if (editProvider === currentAppSettings.imageEditConfig.provider) runtimeConfigEdit.apiKey = currentAppSettings.imageEditConfig.apiKey; else if (editProvider === currentAppSettings.imageGenConfig.provider) runtimeConfigEdit.apiKey = currentAppSettings.imageGenConfig.apiKey; }
        if (editProvider === 'local-comfy') { const selectedEditId = currentSettings.imageEditModel; const wfEdit = currentAppSettings.comfyWorkflows?.img2img?.find(w => w.id === selectedEditId) || currentAppSettings.comfyWorkflows?.img2img?.[0]; if (wfEdit) runtimeConfigEdit.comfyWorkflow = wfEdit.json; }
        
        try {
            let imageUrl = ""; 
            if (isEditing) { 
                const resolvedUrl = await cloudService.resolveAssetUrl(loc.imageUrl!);
                if (resolvedUrl) {
                    const editedImages = await editSceneImage(resolvedUrl, promptToUse, 1, runtimeConfigEdit, '16:9'); 
                    if (editedImages && editedImages.length > 0) imageUrl = editedImages[0]; 
                }
            } 
            else { const currentStyle = currentSettings.stylePreset || 'Cinematic'; if (activeProvider === 'google') { imageUrl = await generateLocationImage(loc.name, promptToUse, currentStyle, runtimeConfigGen, currentStoryContext.globalSetting); } else { const customPrompt = `${currentStyle} style. ${promptToUse}. Wide angle background environment. No people.`; imageUrl = await generateStoryboardImage(customPrompt, runtimeConfigGen, '16:9'); } }
            if (imageUrl) {
                const historyDesc = isEditing ? loc.description : promptToUse; const newItem: LocationHistoryItem = { id: `hist_loc_${Date.now()}`, imageUrl: imageUrl, description: historyDesc, timestamp: Date.now() };
                setStoryContext(prev => ({ ...prev, locations: (prev.locations || []).map(l => l.id === locationId ? { ...l, imageUrl, history: [newItem, ...(l.history || [])] } : l) }));
                await handleSaveAsset({ id: `asset_loc_${Date.now()}`, type: 'location_image', url: imageUrl, name: `${loc.name}_Location`, createdAt: Date.now(), metadata: { locationId: loc.id, locationName: loc.name, projectId: currentProj?.id, projectName: currentProj?.title, description: historyDesc, editPrompt: isEditing ? promptToUse : undefined } });
            }
        } catch (e: any) { alert(`Gen Failed: ${e.message}`); if (providerInUse !== 'local-comfy') await refundAction('generate_image', `Failed Location Image: ${e.message}`); }
    };

    const handleRegisterCharacter = async (charId: string, videoFile: File | null, videoUrl: string, start: number, end: number) => {
        const char = storyContextRef.current.characters.find(c => c.id === charId); if (!char) return;
        try { await performAction('register_sora', `Register Character: ${char.name}`); } catch (e: any) { alert(e.message); return; }
        const currentProj = currentProjectRef.current; const videoProv = appSettings.providers?.customVideo;
        setRegisteringCharIds(prev => [...prev, charId]);
        try {
            let publicUrl = videoUrl;
            if (videoFile && videoUrl.startsWith('blob:')) {
                 const uploadServiceConfig: ServiceConfig = { 
                    provider: 'cloudflare-r2', 
                    apiKey: appSettings.uploadConfig?.apiKey || '', 
                    accessKeySecret: appSettings.uploadConfig?.accessKeySecret, 
                    bucket: appSettings.uploadConfig?.bucket, 
                    accountId: appSettings.uploadConfig?.accountId, 
                    publicDomain: appSettings.uploadConfig?.publicDomain 
                 };
                 // Pass videoFile instead of file
                 publicUrl = await uploadFileToOSS(videoFile, uploadServiceConfig);
                 setStoryContext(prev => ({ ...prev, characters: prev.characters.map(c => c.id === charId ? { ...c, cameoConfig: { ...c.cameoConfig!, videoUrl: publicUrl } } : c) }));
            }
            const regConfig: ServiceConfig = { provider: 'custom', apiKey: videoProv?.apiKey || '', baseUrl: videoProv?.baseUrl || 'https://your-ai-gateway.example.com/v1', isZhenzhen: videoProv?.isZhenzhen };
            const result: any = await registerSoraCharacter(publicUrl, start, end, regConfig);
            const raw = result.raw || {}; const rawData = raw.data || raw.result || {};
            let finalId = result.id || raw.id || rawData.id || rawData.role_id || rawData.character_id || (raw.role && raw.role.role_id) || (raw.role && raw.role.id);
            let finalUsername = result.username || raw.username || rawData.username || rawData.name || rawData.role_name || rawData.character_name || (raw.role && raw.role.role_name) || (raw.role && raw.role.name);
            const finalAvatar = result.avatar || raw.profile_picture_url || rawData.profile_picture_url || rawData.avatar || rawData.avatar_url || (raw.role && raw.role.avatar_url);
            if (finalId && !finalUsername) finalUsername = finalId; if (finalUsername && !finalId) finalId = finalUsername;
            if (!finalUsername) { finalId = `sora_user_${Date.now()}`; finalUsername = finalId; }
            setStoryContext(prev => ({ ...prev, characters: prev.characters.map(c => c.id === charId ? { ...c, cameoConfig: { ...c.cameoConfig!, videoUrl: publicUrl, startTime: start, endTime: end, soraId: finalId, soraUsername: finalUsername, soraAvatar: finalAvatar } } : c) }));
            await handleSaveAsset({ id: `asset_reg_${Date.now()}`, type: 'registration_info', url: publicUrl, name: `${char.name}_Registration_Video`, createdAt: Date.now(), metadata: { characterId: char.id, characterName: char.name, soraInfo: { username: finalUsername, id: finalId, avatar: finalAvatar }, projectId: currentProj?.id, projectName: currentProj?.title } });
            alert(appSettings.language === 'zh' ? `注册成功！角色 ID: ${finalUsername}` : `Registered! Username: ${finalUsername}`);
        } catch (e: any) { console.error("Registration Error", e); await refundAction('register_sora', `Failed Registration: ${e.message}`); alert(`${appSettings.language === 'zh' ? '注册失败' : 'Registration Failed'}: ${e.message}`); } finally { setRegisteringCharIds(prev => prev.filter(id => id !== charId)); }
    };

    const handleGenerateCharacterVideo = async (charId: string, customPrompt?: string, skipRefImage: boolean = false) => {
        const currentStoryContext = storyContextRef.current; const char = currentStoryContext.characters.find(c => c.id === charId); if (!char) return;
        const currentSettings = settingsRef.current; const activeProvider = currentSettings.videoProvider || 'google'; const shouldCharge = activeProvider !== 'local-comfy';
        if (shouldCharge) { try { await performAction('generate_video', `Character Video: ${char.name}`); } catch (e: any) { alert(e.message); return; } }
        const currentAppSettings = appSettingsRef.current; const currentProj = currentProjectRef.current;
        
        let resolvedCharImage = char.imageUrl;
        if (resolvedCharImage && !skipRefImage) {
            resolvedCharImage = await cloudService.resolveAssetUrl(resolvedCharImage);
        }

        if (!resolvedCharImage && !skipRefImage) { alert(currentAppSettings.language === 'zh' ? "角色缺少画像" : "No image"); return; }
        
        setGeneratingCharIds(prev => [...prev, charId]);
        try {
            const promptToUse = customPrompt || char.introLine || `(High Quality) ${char.description}. Character facing forward, slight natural movement...`;
            const dummyScene: Scene = { id: `char-gen-${Date.now()}`, index: 0, scriptText: char.description || 'Character Portrait', visualPrompt: promptToUse, referenceImageUrl: skipRefImage ? undefined : resolvedCharImage, duration: 5, status: SceneStatus.IDLE, aspectRatio: '9:16', resolution: '720p' };
            const rawModel = currentSettings.videoModel || 'veo-3.1-fast-generate-preview'; const creds = getCreds(currentAppSettings, activeProvider, 'video');
            const runtimeConfig: ServiceConfig = { provider: activeProvider as any, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(activeProvider, rawModel, 'video'), isZhenzhen: creds.isZhenzhen };
            if (!runtimeConfig.apiKey && currentAppSettings.videoGenConfig.provider === activeProvider) { runtimeConfig.apiKey = currentAppSettings.videoGenConfig.apiKey; runtimeConfig.baseUrl = currentAppSettings.videoGenConfig.baseUrl; runtimeConfig.isZhenzhen = currentAppSettings.videoGenConfig.isZhenzhen; }
            if (activeProvider === 'local-comfy') { const selectedId = currentSettings.videoModel; const wf = currentAppSettings.comfyWorkflows?.img2video?.find(w => w.id === selectedId) || currentAppSettings.comfyWorkflows?.img2video?.[0]; if (wf) runtimeConfig.comfyWorkflow = wf.json; }
            const tempContext = { ...currentStoryContext, globalSetting: '' };
            const videoUrl = await generateSceneVideo(dummyScene, currentSettings, tempContext, runtimeConfig, (msg) => console.log(`Char Gen [${char.name}]:`, msg));
            setStoryContext(prev => ({ ...prev, characters: prev.characters.map(c => c.id === charId ? { ...c, cameoConfig: { ...c.cameoConfig!, videoUrl: videoUrl, startTime: 0, endTime: 3 } } : c) }));
            await handleSaveAsset({ id: `asset_charvid_${Date.now()}`, type: 'video', url: videoUrl, name: `${char.name}_Cameo_Video`, createdAt: Date.now(), metadata: { characterId: char.id, characterName: char.name, projectId: currentProj?.id, projectName: currentProj?.title } });
        } catch (e: any) { alert(`${currentAppSettings.language === 'zh' ? '生成失败' : 'Failed'}: ${e.message}`); if (shouldCharge) await refundAction('generate_video', `Failed Char Video: ${e.message}`); } finally { setGeneratingCharIds(prev => prev.filter(id => id !== charId)); }
    };

    const handleApplyCameraToAll = async (styleName: string) => { 
        setIsBatchProcessing(true); setBatchStatusMessage(appSettings.language === 'zh' ? '正在应用运镜...' : 'Applying Camera Styles...');
        const actionableScenes = scenesRef.current.filter(s => s.visualPrompt); setBatchProgress({ current: 0, total: actionableScenes.length });
        let successCount = 0; let processedCount = 0;
        try { 
            for (const scene of scenesRef.current) { 
                if (scene.visualPrompt) { 
                    setBatchStatusMessage(appSettings.language === 'zh' ? `正在处理镜头 ${scene.index + 1}...` : `Processing Scene ${scene.index + 1}...`);
                    try {
                        await performAction('analyze_script', `Batch Camera: Scene ${scene.index + 1}`);
                        const creds = getCreds(appSettings, settings.scriptProvider || 'google', 'script'); 
                        const runtimeConfig: ServiceConfig = { provider: settings.scriptProvider, apiKey: creds.apiKey, baseUrl: creds.baseUrl, modelName: sanitizeModel(settings.scriptProvider, settings.scriptModel, 'script') }; 
                        const newPrompt = await applyCameraStyle(scene.visualPrompt, styleName, runtimeConfig, appSettings.language); 
                        setScenes(prev => prev.map(s => s.id === scene.id ? { ...s, visualPrompt: newPrompt } : s)); 
                        successCount++; 
                    } catch (e: any) { console.warn(`Failed ${scene.id}`, e); await refundAction('analyze_script', `Failed Batch Camera: ${e.message}`); }
                    processedCount++; setBatchProgress(prev => ({ ...prev, current: processedCount })); 
                } 
            } 
            alert(`Batch complete. Success: ${successCount}`); 
        } finally { setIsBatchProcessing(false); setBatchStatusMessage(''); } 
    };

    return {
        isAnalyzing,
        analysisProgress,
        analysisStepMessage,
        isGeneratingAudio,
        generatingCharIds,
        registeringCharIds,
        isBatchProcessing,
        batchProgress,
        batchStatusMessage,
        handleGenerateVideo,
        handleGenerateStoryboard,
        handleBatchStart,
        handleBatchStop,
        executeAnalysis,
        handleAppendScript,
        handleGenerateAudio,
        handleOptimizePrompt,
        handleApplyCameraStyle,
        handleTranslate,
        handleEditImage,
        handleGenerateCharacterImage,
        handleGenerateLocationImage,
        handleRegisterCharacter,
        handleGenerateCharacterVideo,
        handleApplyCameraToAll,
        handleSaveAsset
    };
};
