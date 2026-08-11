
import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { Scene, ProjectSettings, AppSettings } from '../types';
import { Play, Pause, SkipBack, Download, Film, Volume2, VolumeX, Repeat, Scissors, Captions, ZoomIn, ZoomOut, AlertCircle, FileJson, Upload, Music, Square, Settings as SettingsIcon, Trash2, Scaling, Maximize2, Minimize2, Unlink2, Link2, Undo2, Redo2, Loader2, Save, Mic, Disc, Split, Merge } from 'lucide-react';
import { TRANSLATIONS } from '../utils/translations';
import { SmartImage } from './SmartImage';
import { cloudService } from '../services/cloudService'; 
import { ffmpegService, SceneExportData } from '../services/ffmpegService';
import { audioService } from '../services/audioService';
import { uploadFileToOSS } from '../services/geminiService';
import { saveAssetToDB } from '../services/storageService';
import JSZip from 'jszip';

interface SequencerProps {
  scenes: Scene[];
  settings: ProjectSettings;
  appSettings: AppSettings;
  language?: 'en' | 'zh';
  projectTitle?: string;
  onImportVideo?: (file: File) => void;
  onUpdateScenes?: (updatedScenes: Scene[]) => void;
}

interface AudioTrackGroup {
    vocal?: HTMLAudioElement;
    bgm?: HTMLAudioElement;
    dubs?: { el: HTMLAudioElement; start: number }[];
}

const Sequencer: React.FC<SequencerProps> = ({ 
    scenes, 
    settings, 
    appSettings,
    language = 'en', 
    projectTitle = "Project",
    onImportVideo,
    onUpdateScenes
}) => {
  const t = TRANSLATIONS[language].sequencer;
  
  // --- REFS & STATE ---
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timelineContainerRef = useRef<HTMLDivElement>(null);
  const rulerCanvasRef = useRef<HTMLCanvasElement>(null);
  
  const [isPlaying, setIsPlaying] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false); 
  const [currentTime, setCurrentTime] = useState(0); 
  const [zoom, setZoom] = useState(30); 
  const [scrollLeft, setScrollLeft] = useState(0);

  const [canvasRatio, setCanvasRatio] = useState<'16:9' | '9:16' | '1:1' | '4:3'>('16:9');
  const [canvasResolution, setCanvasResolution] = useState<'720p' | '1080p'>('1080p');
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain'); 

  // Loading state for async operations (split/merge)
  const [loadingAction, setLoadingAction] = useState<string | null>(null);

  // Track manual mute states if needed, but primary logic derives from scene data
  const [detachedAudioScenes, setDetachedAudioScenes] = useState<Set<string>>(new Set());

  useEffect(() => {
      if (settings.aspectRatio) setCanvasRatio(settings.aspectRatio);
      if (settings.resolution) setCanvasResolution(settings.resolution);
  }, [settings.aspectRatio, settings.resolution]);

  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderStatus, setRenderStatus] = useState("");
  
  const [isLooping, setIsLooping] = useState(false);
  const [volume, setVolume] = useState(1.0);
  const [showScript, setShowScript] = useState(true);
  
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [activeTrackType, setActiveTrackType] = useState<'video' | 'audio' | null>(null);
  const [currentScriptText, setCurrentScriptText] = useState("");
  const [draggedSceneIndex, setDraggedSceneIndex] = useState<number | null>(null);

  const [past, setPast] = useState<Scene[][]>([]);
  const [future, setFuture] = useState<Scene[][]>([]);

  // --- AUDIO ELEMENTS CACHE ---
  // We need to manage multiple audio tracks per scene:
  // key: sceneId -> { vocal: Audio, bgm: Audio, dubs: Audio[] }
  const audioTracksRef = useRef<{ [key: string]: AudioTrackGroup }>({});
  
  // Video Elements
  const videoElementsRef = useRef<{ [key: string]: HTMLVideoElement }>({});
  
  // ... (Undo/Redo) ...
  const saveHistory = () => { setPast(prev => [...prev, scenes]); setFuture([]); };
  const handleUndo = useCallback(() => { if (past.length === 0 || !onUpdateScenes) return; const previous = past[past.length - 1]; const newPast = past.slice(0, past.length - 1); setFuture(prev => [scenes, ...prev]); setPast(newPast); onUpdateScenes(previous); }, [past, scenes, onUpdateScenes]);
  const handleRedo = useCallback(() => { if (future.length === 0 || !onUpdateScenes) return; const next = future[0]; const newFuture = future.slice(1); setPast(prev => [...prev, scenes]); setFuture(newFuture); onUpdateScenes(next); }, [future, scenes, onUpdateScenes]);

  const MIN_ZOOM = 5;
  const MAX_ZOOM = 150;

  const validScenes = useMemo(() => scenes.filter(s => s.videoUrl), [scenes]);

  const timelineItems = useMemo(() => {
      let cursor = 0;
      return validScenes.map(scene => {
          const rawDuration = scene.duration || 3;
          const effectiveDuration = Math.max(0.5, rawDuration);
          const start = cursor;
          const end = cursor + effectiveDuration;
          cursor = end;
          return { ...scene, startTime: start, endTime: end, effectiveDuration, sourceStartTime: scene.sourceStartTime || 0 };
      });
  }, [validScenes]);

  const totalDuration = timelineItems.length > 0 ? timelineItems[timelineItems.length - 1].endTime : 0;
  const totalWidth = Math.max(totalDuration * zoom + 500, window.innerWidth);

  // --- ASSET LOADER (ENHANCED) ---
  useEffect(() => {
      const initElements = async () => {
          for (const scene of validScenes) {
              const sceneId = scene.id;
              
              // 1. Load Video
              const vUrl = await cloudService.resolveAssetUrl(scene.videoUrl);
              
              if (vUrl) {
                  let vid = videoElementsRef.current[sceneId];
                  
                  // Initialize if missing
                  if (!vid) {
                      vid = document.createElement('video');
                      vid.crossOrigin = "anonymous";
                      vid.preload = "auto";
                      vid.muted = true; // Controlled by logic
                      videoElementsRef.current[sceneId] = vid;
                  }

                  // Attach robust error handler for expiration/refresh
                  vid.onerror = async () => {
                      console.warn(`[Sequencer] Video load error for scene ${sceneId}, attempting refresh...`);
                      try {
                          const freshUrl = await cloudService.resolveAssetUrl(scene.videoUrl, true); // Force refresh
                          if (freshUrl && vid.src !== freshUrl) {
                              console.log(`[Sequencer] Refreshed URL for ${sceneId}`);
                              vid.src = freshUrl;
                              // vid.load() is often automatic on src change but explicit call is safer
                              vid.load();
                          }
                      } catch (e) {
                          console.error(`[Sequencer] Failed to refresh video ${sceneId}`, e);
                      }
                  };

                  // Update src if changed (e.g. regeneration or just resolved differently)
                  if (vid.src !== vUrl) {
                      vid.src = vUrl;
                      // Don't call vid.load() immediately if we want to avoid interrupting playback if it was just a minor change,
                      // but typically src change means new content.
                  }
              }

              // 2. Load Audio Tracks
              if (!audioTracksRef.current[sceneId]) {
                  audioTracksRef.current[sceneId] = { dubs: [] };
              }
              const tracks = audioTracksRef.current[sceneId];

              // A. Vocal
              if (scene.vocalTrackUrl) {
                  const url = await cloudService.resolveAssetUrl(scene.vocalTrackUrl);
                  if (!tracks.vocal || tracks.vocal.src !== url) {
                      const aud = new Audio(url);
                      aud.preload = "auto";
                      tracks.vocal = aud;
                  }
              } else { tracks.vocal = undefined; }

              // B. BGM
              if (scene.backgroundTrackUrl) {
                  const url = await cloudService.resolveAssetUrl(scene.backgroundTrackUrl);
                  if (!tracks.bgm || tracks.bgm.src !== url) {
                      const aud = new Audio(url);
                      aud.preload = "auto";
                      tracks.bgm = aud;
                  }
              } else { tracks.bgm = undefined; }

              // C. Dubs
              if (scene.subtitles && scene.subtitles.length > 0) {
                  const activeDubs = scene.subtitles.filter(s => s.dubAudioUrl);
                  // Simple diff: if count mismatch or url mismatch, reload all dubs for scene
                  // Optimization: This could be granular, but full reload ensures consistency
                  tracks.dubs = [];
                  for (const sub of activeDubs) {
                      const url = await cloudService.resolveAssetUrl(sub.dubAudioUrl!);
                      const aud = new Audio(url);
                      aud.preload = "auto";
                      tracks.dubs?.push({ el: aud, start: sub.startTime });
                  }
              } else { tracks.dubs = []; }
          }
      };

      initElements();
      
      // Cleanup
      Object.keys(videoElementsRef.current).forEach(id => {
          if (!validScenes.find(s => s.id === id)) {
              delete videoElementsRef.current[id];
              delete audioTracksRef.current[id];
          }
      });
  }, [validScenes]); 

  // Volume Sync
  useEffect(() => {
      Object.values(audioTracksRef.current).forEach((group: AudioTrackGroup) => {
          if (group.vocal) group.vocal.volume = volume;
          if (group.bgm) group.bgm.volume = volume;
          group.dubs?.forEach(d => d.el.volume = volume);
      });
      Object.values(videoElementsRef.current).forEach((v: HTMLVideoElement) => {
          v.volume = volume;
      });
  }, [volume]);

  // Ruler
  useEffect(() => {
      if (!rulerCanvasRef.current || !timelineContainerRef.current) return;
      const canvas = rulerCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = totalWidth; canvas.height = 32;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#9ca3af'; ctx.strokeStyle = '#e5e7eb'; ctx.font = '10px sans-serif';
      const tickInterval = zoom > 60 ? 1 : (zoom > 30 ? 5 : 10);
      const subTicks = zoom > 60 ? 5 : 0;
      for (let t = 0; t <= totalDuration + 10; t += tickInterval) {
          const x = t * zoom;
          ctx.beginPath(); ctx.moveTo(x, 15); ctx.lineTo(x, 32); ctx.stroke();
          ctx.fillText(`${t}s`, x + 2, 28);
          if (subTicks > 0) { const subStep = tickInterval / subTicks; for (let j = 1; j < subTicks; j++) { const subX = (t + j * subStep) * zoom; ctx.beginPath(); ctx.moveTo(subX, 25); ctx.lineTo(subX, 32); ctx.stroke(); } }
      }
  }, [totalWidth, totalDuration, zoom]);

  // --- PLAYBACK ENGINE ---
  const requestRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);

  const drawVideoToCanvas = (ctx: CanvasRenderingContext2D, video: HTMLVideoElement, canvasW: number, canvasH: number, mode: 'contain' | 'cover') => {
      const hRatio = canvasW / video.videoWidth;
      const vRatio = canvasH / video.videoHeight;
      const ratio = mode === 'cover' ? Math.max(hRatio, vRatio) : Math.min(hRatio, vRatio);
      const w = video.videoWidth * ratio;
      const h = video.videoHeight * ratio;
      const x = (canvasW - w) / 2;
      const y = (canvasH - h) / 2;
      ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight, x, y, w, h);
  };

  const renderFrame = useCallback(() => {
      if (!canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);

      const activeItem = timelineItems.find(item => currentTime >= item.startTime && currentTime < item.endTime);

      if (activeItem) {
          setCurrentScriptText(activeItem.scriptText);
          const vid = videoElementsRef.current[activeItem.id];
          const audioGroup = audioTracksRef.current[activeItem.id];
          
          const hasSplitAudio = audioGroup && (audioGroup.vocal || audioGroup.bgm || (audioGroup.dubs && audioGroup.dubs.length > 0));
          const isManuallyDetached = detachedAudioScenes.has(activeItem.id);
          
          // --- VIDEO ---
          if (vid && vid.readyState >= 2) {
              const localTime = currentTime - activeItem.startTime + activeItem.sourceStartTime;
              const duration = vid.duration || 100;

              if (localTime < duration) {
                   const drift = Math.abs(vid.currentTime - localTime);
                   
                   // Mute video if we have separate tracks handling audio OR if manually detached
                   vid.muted = !!hasSplitAudio || isManuallyDetached;
                   if (!vid.muted) vid.volume = volume;

                   if (isPlaying && !isScrubbing) {
                       if (drift > 0.3 || vid.paused) { vid.currentTime = localTime; vid.play().catch(() => {}); }
                   } else {
                       vid.currentTime = localTime; vid.pause();
                   }
                   drawVideoToCanvas(ctx, vid, canvasRef.current.width, canvasRef.current.height, fitMode);
              }
          }

          // --- SPLIT AUDIO ---
          if (hasSplitAudio) {
              const localTime = currentTime - activeItem.startTime;
              
              // Vocal
              if (audioGroup.vocal) {
                  const a = audioGroup.vocal;
                  const drift = Math.abs(a.currentTime - localTime);
                  a.volume = (activeItem.vocalVolume ?? 1.0) * volume;
                  if (isPlaying && !isScrubbing) { if (drift > 0.3 || a.paused) { a.currentTime = localTime; a.play().catch(()=>{}); } }
                  else { a.pause(); a.currentTime = localTime; }
              }
              // BGM
              if (audioGroup.bgm) {
                  const a = audioGroup.bgm;
                  const drift = Math.abs(a.currentTime - localTime);
                  a.volume = (activeItem.backgroundVolume ?? 1.0) * volume;
                  if (isPlaying && !isScrubbing) { if (drift > 0.3 || a.paused) { a.currentTime = localTime; a.play().catch(()=>{}); } }
                  else { a.pause(); a.currentTime = localTime; }
              }
              // Dubs
              if (audioGroup.dubs) {
                  audioGroup.dubs.forEach(dub => {
                      const dubLocalTime = localTime - dub.start;
                      const a = dub.el;
                      if (dubLocalTime >= 0 && dubLocalTime < a.duration) {
                          const drift = Math.abs(a.currentTime - dubLocalTime);
                          a.volume = volume; // Can add dub volume later
                          if (isPlaying && !isScrubbing) { if (drift > 0.3 || a.paused) { a.currentTime = dubLocalTime; a.play().catch(()=>{}); } }
                          else { a.pause(); a.currentTime = dubLocalTime; }
                      } else {
                          a.pause();
                      }
                  });
              }
          }

      } else {
          // Pause all
          Object.values(videoElementsRef.current).forEach((v: HTMLVideoElement) => !v.paused && v.pause());
          Object.values(audioTracksRef.current).forEach((g: AudioTrackGroup) => {
              if(g.vocal && !g.vocal.paused) g.vocal.pause();
              if(g.bgm && !g.bgm.paused) g.bgm.pause();
              g.dubs?.forEach(d => !d.el.paused && d.el.pause());
          });
          if (isPlaying && currentTime >= totalDuration && !isLooping) { setIsPlaying(false); }
      }
  }, [currentTime, isPlaying, isScrubbing, timelineItems, totalDuration, isLooping, volume, fitMode, detachedAudioScenes]);

  const loop = (timestamp: number) => {
      if (!lastFrameTimeRef.current) lastFrameTimeRef.current = timestamp;
      const deltaTime = (timestamp - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = timestamp;
      if (isPlaying && !isScrubbing) {
          setCurrentTime(prev => {
              const next = prev + deltaTime;
              if (next >= totalDuration) {
                  if (isLooping) return 0;
                  setIsPlaying(false);
                  return totalDuration; 
              }
              if (timelineContainerRef.current) {
                   const container = timelineContainerRef.current;
                   const playheadX = next * zoom;
                   const rightEdge = container.scrollLeft + container.clientWidth;
                   if (playheadX > rightEdge - 50) { container.scrollLeft = playheadX - container.clientWidth * 0.2; }
              }
              return next;
          });
      }
      renderFrame();
      requestRef.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
      requestRef.current = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(requestRef.current);
  }, [isPlaying, isLooping, isScrubbing, totalDuration, renderFrame]);

  // Handlers
  const togglePlay = () => { if (currentTime >= totalDuration) { setCurrentTime(0); if (timelineContainerRef.current) timelineContainerRef.current.scrollLeft = 0; } setIsPlaying(!isPlaying); lastFrameTimeRef.current = 0; };
  const updateTimeFromEvent = (clientX: number) => { if (!timelineContainerRef.current) return; const rect = timelineContainerRef.current.getBoundingClientRect(); const x = clientX - rect.left + timelineContainerRef.current.scrollLeft; const newTime = Math.max(0, Math.min(x / zoom, totalDuration)); setCurrentTime(newTime); };
  const handleTimelineMouseDown = (e: React.MouseEvent<HTMLDivElement>) => { if (e.button !== 0) return; e.preventDefault(); setIsScrubbing(true); updateTimeFromEvent(e.clientX); const handleMouseMove = (moveEvent: MouseEvent) => { moveEvent.preventDefault(); updateTimeFromEvent(moveEvent.clientX); }; const handleMouseUp = () => { setIsScrubbing(false); document.removeEventListener('mousemove', handleMouseMove); document.removeEventListener('mouseup', handleMouseUp); }; document.addEventListener('mousemove', handleMouseMove); document.addEventListener('mouseup', handleMouseUp); };
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => { setScrollLeft(e.currentTarget.scrollLeft); };
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 10, MAX_ZOOM));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 10, MIN_ZOOM));
  
  const handleSplitScene = () => { if (!onUpdateScenes) return; if (!activeSceneId) { alert(language === 'zh' ? '请先点击选中要分割的视频片段' : 'Please select a video clip to split first.'); return; } const activeItem = timelineItems.find(item => item.id === activeSceneId); if (!activeItem || currentTime <= activeItem.startTime || currentTime >= activeItem.endTime) { alert(language === 'zh' ? '播放头必须位于选中片段的时间范围内' : 'Playhead must be positioned inside the selected clip duration.'); return; } const relativeSplitTime = currentTime - activeItem.startTime; if (relativeSplitTime < 0.5 || (activeItem.effectiveDuration - relativeSplitTime) < 0.5) { alert(language === 'zh' ? '片段过短，无法分割' : 'Clip too short to split'); return; } const originalSceneIndex = scenes.findIndex(s => s.id === activeItem.id); if (originalSceneIndex === -1) return; const originalScene = scenes[originalSceneIndex]; saveHistory(); const sceneA: Scene = { ...originalScene, duration: relativeSplitTime }; const sceneB: Scene = { ...originalScene, id: `split_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`, index: originalScene.index + 1, duration: activeItem.effectiveDuration - relativeSplitTime, sourceStartTime: (originalScene.sourceStartTime || 0) + relativeSplitTime, scriptText: `${originalScene.scriptText}` }; if (detachedAudioScenes.has(originalScene.id)) { setDetachedAudioScenes(prev => { const next = new Set(prev); next.add(sceneA.id); next.add(sceneB.id); return next; }); } const newScenes = [...scenes]; newScenes.splice(originalSceneIndex, 1, sceneA, sceneB); const reIndexed = newScenes.map((s, i) => ({ ...s, index: i })); onUpdateScenes(reIndexed); setActiveSceneId(sceneB.id); setIsPlaying(false); };
  const handleDeleteActiveScene = useCallback(() => { if (!onUpdateScenes || !activeSceneId) return; saveHistory(); const newScenes = scenes.filter(s => s.id !== activeSceneId).map((s, i) => ({ ...s, index: i })); onUpdateScenes(newScenes); setIsPlaying(false); setActiveSceneId(null); setActiveTrackType(null); }, [onUpdateScenes, activeSceneId, scenes, language]);
  const handleDragStart = (e: React.DragEvent, index: number) => { e.dataTransfer.setData('sourceIndex', index.toString()); e.dataTransfer.effectAllowed = e.altKey ? 'copy' : 'move'; setDraggedSceneIndex(index); };
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'; };
  const handleDrop = (e: React.DragEvent, targetIndex: number) => { e.preventDefault(); setDraggedSceneIndex(null); if (!onUpdateScenes) return; const sourceIndexStr = e.dataTransfer.getData('sourceIndex'); if (!sourceIndexStr) return; const sourceIndex = parseInt(sourceIndexStr); if (isNaN(sourceIndex)) return; saveHistory(); const isCopy = e.altKey; const newScenes = [...scenes]; if (isCopy) { const sourceScene = newScenes[sourceIndex]; const newScene = { ...sourceScene, id: `copy_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`, index: targetIndex }; if (detachedAudioScenes.has(sourceScene.id)) { setDetachedAudioScenes(prev => { const next = new Set(prev); next.add(newScene.id); return next; }); } newScenes.splice(targetIndex, 0, newScene); } else { if (sourceIndex === targetIndex) return; const [movedScene] = newScenes.splice(sourceIndex, 1); newScenes.splice(targetIndex, 0, movedScene); } const reIndexed = newScenes.map((s, i) => ({ ...s, index: i })); onUpdateScenes(reIndexed); };
  
  // --- SEPARATE AUDIO (AI) ---
  const handleSeparateAudio = async () => {
      const scene = scenes.find(s => s.id === activeSceneId);
      if (!scene || (!scene.videoUrl && !scene.audioUrl)) {
          alert(language === 'zh' ? "无音频源" : "No audio source");
          return;
      }
      // If tracks already exist, assume toggling "Detach" state (Mute Video)
      if (scene.vocalTrackUrl || scene.backgroundTrackUrl) {
          setDetachedAudioScenes(prev => {
              const next = new Set(prev);
              if (next.has(scene.id)) next.delete(scene.id);
              else next.add(scene.id);
              return next;
          });
          return;
      }

      setLoadingAction('separate');
      try {
          // 1. Resolve URL
          const freshUrl = await cloudService.resolveAssetUrl(scene.videoUrl || scene.audioUrl, true);
          let finalUrl = freshUrl;

          // 2. If Blob/Data URL, upload to Public OSS for Replicate access
          if (freshUrl.startsWith('blob:') || freshUrl.startsWith('data:')) {
              const response = await fetch(freshUrl);
              const blob = await response.blob();
              let ext = blob.type.includes('video') ? 'mp4' : 'wav';
              const file = new File([blob], `temp_sep_source_${Date.now()}.${ext}`, { type: blob.type });
              const uploadConfig = {
                  provider: 'cloudflare-r2' as any,
                  apiKey: appSettings.uploadConfig.apiKey,
                  accessKeySecret: appSettings.uploadConfig.accessKeySecret,
                  bucket: appSettings.uploadConfig.bucket,
                  accountId: appSettings.uploadConfig.accountId,
                  publicDomain: appSettings.uploadConfig.publicDomain
              };
              finalUrl = await uploadFileToOSS(file, uploadConfig);
          }

          const result = await audioService.separateAudio(finalUrl, appSettings);
          const vocal = result.vocal || result.vocals;
          const bg = result.bg || result.other || result.bgm;

          saveHistory();
          const newScenes = scenes.map(s => s.id === scene.id ? { ...s, vocalTrackUrl: vocal, backgroundTrackUrl: bg } : s);
          onUpdateScenes?.(newScenes);
          
          // Auto-detach to mute original video
          setDetachedAudioScenes(prev => new Set(prev).add(scene.id));

      } catch(e: any) { alert(e.message); } finally { setLoadingAction(null); }
  };

  // --- MERGE AUDIO (FFMPEG) ---
  const handleMergeAudio = async () => {
      const scene = scenes.find(s => s.id === activeSceneId);
      if (!scene || !scene.videoUrl) return alert(language === 'zh' ? "无视频源" : "No video source");
      
      const hasDubs = scene.subtitles?.some(s => s.dubAudioUrl);
      const hasVocal = !!scene.vocalTrackUrl;
      const hasBG = !!scene.backgroundTrackUrl;
      
      if (!hasDubs && !hasVocal && !hasBG) return alert(language === 'zh' ? "没有可合并的音频" : "No audio to merge");

      setLoadingAction('merge');
      try {
          const freshVideoUrl = await cloudService.resolveAssetUrl(scene.videoUrl, true);
          const freshBackgroundUrl = scene.backgroundTrackUrl ? await cloudService.resolveAssetUrl(scene.backgroundTrackUrl, true) : undefined;
          const freshVocalUrl = scene.vocalTrackUrl ? await cloudService.resolveAssetUrl(scene.vocalTrackUrl, true) : undefined;
          
          const resolvedSubtitles = await Promise.all(
              (scene.subtitles || []).map(async s => {
                  if (s.dubAudioUrl) {
                      return { ...s, dubAudioUrl: await cloudService.resolveAssetUrl(s.dubAudioUrl, true) };
                  }
                  return s;
              })
          );

          const blob = await ffmpegService.mergeVideoAudio(
              freshVideoUrl, 
              resolvedSubtitles, 
              freshBackgroundUrl,
              freshVocalUrl, 
              { 
                  vocal: scene.vocalVolume ?? 1.0, 
                  background: scene.backgroundVolume ?? 1.0 
              }
          );
          
          const newAssetId = `asset_merge_${Date.now()}`;
          const finalUrl = await saveAssetToDB({
              id: newAssetId,
              type: 'video',
              url: URL.createObjectURL(blob),
              name: `Scene_${scene.index + 1}_Merged`,
              createdAt: Date.now(),
              metadata: { sceneId: scene.id, type: 'merged_video' }
          });
          
          saveHistory();
          const newScenes = scenes.map(s => s.id === scene.id ? { ...s, videoUrl: finalUrl } : s);
          onUpdateScenes?.(newScenes);
          
          alert(language === 'zh' ? "视频音轨替换成功！" : "Audio replaced successfully!");
          
      } catch(e: any) {
          alert(language === 'zh' ? `合并失败: ${e.message}` : `Merge failed: ${e.message}`);
      } finally {
          setLoadingAction(null);
      }
  };

  // --- EXPORT FUNCTIONS ---
  const handleExport = async () => {
      if (validScenes.length === 0) return;
      setIsRendering(true);
      setRenderStatus(language === 'zh' ? '正在准备资源...' : 'Preparing assets...');
      setRenderProgress(0);

      try {
          const exportScenes: SceneExportData[] = await Promise.all(validScenes.map(async s => {
              const url = await cloudService.resolveAssetUrl(s.videoUrl, true);
              const dubs = [];
              if (s.subtitles) {
                  for (const sub of s.subtitles) {
                      if (sub.dubAudioUrl) {
                          const dubUrl = await cloudService.resolveAssetUrl(sub.dubAudioUrl, true);
                          dubs.push({ url: dubUrl, startTime: sub.startTime, volume: sub.volume ?? 1.0 });
                      }
                  }
              }
              return {
                  url, 
                  duration: s.duration || 3,
                  vocalUrl: s.vocalTrackUrl ? await cloudService.resolveAssetUrl(s.vocalTrackUrl, true) : undefined,
                  backgroundUrl: s.backgroundTrackUrl ? await cloudService.resolveAssetUrl(s.backgroundTrackUrl, true) : undefined,
                  dubs: dubs.length > 0 ? dubs : undefined,
                  volumes: { vocal: s.vocalVolume ?? 1.0, background: s.backgroundVolume ?? 1.0 },
                  isMuted: detachedAudioScenes.has(s.id) 
              };
          }));

          setRenderStatus(language === 'zh' ? '正在合成视频 (FFmpeg)...' : 'Rendering Video (FFmpeg)...');
          const blob = await ffmpegService.concatScenes(exportScenes, (progress) => { setRenderProgress(progress); });

          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `${projectTitle.replace(/\s+/g, '_')}_Final.mp4`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);

      } catch (e: any) {
          console.error("Export Failed", e);
          alert(language === 'zh' ? `导出失败: ${e.message}` : `Export Failed: ${e.message}`);
      } finally {
          setIsRendering(false);
          setRenderStatus("");
      }
  };

  const handleCapCutExport = async () => {
      if (validScenes.length === 0) return;
      setIsRendering(true);
      setRenderStatus(language === 'zh' ? '正在打包剪映草稿...' : 'Packaging CapCut Draft...');
      setRenderProgress(0);

      try {
          // @ts-ignore
          const { default: JSZip } = await import(/* @vite-ignore */ "https://esm.sh/jszip@3.10.1");
          const zip = new JSZip();
          const folderName = `${projectTitle.replace(/\s+/g, '_')}_Draft`;
          const root = zip.folder(folderName);
          if (!root) throw new Error("Failed to create zip folder");
          const materialFolder = root.folder("materials");
          const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8); return v.toString(16); });
          const materialsVideo: any[] = []; const materialsAudio: any[] = []; const tracks: any[] = [];
          const videoSegments: any[] = []; const vocalSegments: any[] = []; const bgmSegments: any[] = []; const dubSegments: any[] = [];
          let globalCursor = 0; const usToSec = 1000000; const width = canvasResolution === '1080p' ? 1920 : 1280; const height = canvasResolution === '1080p' ? 1080 : 720; 

          const addMaterial = async (url: string, name: string, type: 'video' | 'audio', durationUs: number) => {
              const resolved = await cloudService.resolveAssetUrl(url, true);
              const response = await fetch(resolved);
              const blob = await response.blob();
              materialFolder?.file(name, blob);
              const id = uuid();
              const material = { "id": id, "type": type, "category_name": "local", "material_name": name, "path": `materials/${name}`, "duration": durationUs };
              if (type === 'video') { (material as any).width = width; (material as any).height = height; materialsVideo.push(material); } else { materialsAudio.push(material); }
              return id;
          };

          for (let i = 0; i < validScenes.length; i++) {
              const scene = validScenes[i];
              setRenderStatus(`${language === 'zh' ? '处理素材' : 'Processing'} ${i+1}/${validScenes.length}`);
              setRenderProgress((i / validScenes.length) * 80);
              const sceneDurationUs = Math.round((scene.duration || 3) * usToSec);
              const sourceStartUs = Math.round((scene.sourceStartTime || 0) * usToSec);
              const vidName = `video_${i}.mp4`;
              const vidMatId = await addMaterial(scene.videoUrl!, vidName, 'video', sceneDurationUs);
              const shouldMuteVideo = scene.vocalTrackUrl || scene.backgroundTrackUrl || scene.subtitles?.some(s=>s.dubAudioUrl) || detachedAudioScenes.has(scene.id);
              videoSegments.push({ "id": uuid(), "material_id": vidMatId, "render_index": 0, "source_timerange": { "duration": sceneDurationUs, "start": sourceStartUs }, "target_timerange": { "duration": sceneDurationUs, "start": globalCursor }, "volume": shouldMuteVideo ? 0 : 1.0, "visible": true, "clip": { "alpha": 1.0, "scale": { "x": 1.0, "y": 1.0 }, "transform": { "x": 0.0, "y": 0.0 } } });
              if (scene.vocalTrackUrl) { const vocalName = `vocal_${i}.wav`; const vocalMatId = await addMaterial(scene.vocalTrackUrl, vocalName, 'audio', sceneDurationUs); vocalSegments.push({ "id": uuid(), "material_id": vocalMatId, "render_index": 0, "source_timerange": { "duration": sceneDurationUs, "start": 0 }, "target_timerange": { "duration": sceneDurationUs, "start": globalCursor }, "volume": scene.vocalVolume ?? 1.0 }); }
              if (scene.backgroundTrackUrl) { const bgmName = `bgm_${i}.mp3`; const bgmMatId = await addMaterial(scene.backgroundTrackUrl, bgmName, 'audio', sceneDurationUs); bgmSegments.push({ "id": uuid(), "material_id": bgmMatId, "render_index": 0, "source_timerange": { "duration": sceneDurationUs, "start": 0 }, "target_timerange": { "duration": sceneDurationUs, "start": globalCursor }, "volume": scene.backgroundVolume ?? 1.0 }); }
              if (scene.subtitles) { for (let j = 0; j < scene.subtitles.length; j++) { const sub = scene.subtitles[j]; if (sub.dubAudioUrl) { const dubDurationUs = Math.round((sub.endTime - sub.startTime) * usToSec); const dubName = `dub_${i}_${j}.wav`; const dubMatId = await addMaterial(sub.dubAudioUrl, dubName, 'audio', dubDurationUs); dubSegments.push({ "id": uuid(), "material_id": dubMatId, "render_index": 0, "source_timerange": { "duration": dubDurationUs, "start": 0 }, "target_timerange": { "duration": dubDurationUs, "start": globalCursor + Math.round(sub.startTime * usToSec) }, "volume": sub.volume ?? 1.0 }); } } }
              globalCursor += sceneDurationUs;
          }
          tracks.push({ "id": uuid(), "type": "video", "segments": videoSegments, "flag": 0 }); 
          if (vocalSegments.length > 0) tracks.push({ "id": uuid(), "type": "audio", "segments": vocalSegments, "flag": 0 });
          if (bgmSegments.length > 0) tracks.push({ "id": uuid(), "type": "audio", "segments": bgmSegments, "flag": 0 });
          if (dubSegments.length > 0) tracks.push({ "id": uuid(), "type": "audio", "segments": dubSegments, "flag": 0 });

          const draftContent = { "canvas_config": { "height": height, "width": width, "ratio": "custom" }, "color_space": 0, "config": { "adjust_max_index": 1, "extract_audio_last_index": 1, "main_track_index": 0 }, "create_time": Date.now() * 1000, "duration": globalCursor, "fps": 30.0, "id": uuid(), "materials": { "videos": materialsVideo, "audios": materialsAudio, "texts": [] }, "name": projectTitle, "platform": { "os": "windows", "app_version": "5.9.0" }, "tracks": tracks, "update_time": Date.now() * 1000, "version": 360000 };
          const metaInfo = { "draft_cloud_last_action_download": false, "draft_cloud_purchase_info": "", "draft_cover": "", "draft_fold_path": "", "draft_id": uuid(), "draft_is_ai_shorts": false, "draft_is_invisible": false, "draft_json_file": "draft_content.json", "draft_name": projectTitle, "draft_new_version": "", "draft_root_path": "", "tm_draft_cloud_completed": "", "tm_draft_cloud_modified": 0, "tm_draft_create": Date.now() * 1000, "tm_draft_modified": Date.now() * 1000, "tm_duration": globalCursor };
          root.file("draft_content.json", JSON.stringify(draftContent, null, 2)); root.file("draft_meta_info.json", JSON.stringify(metaInfo, null, 2));
          setRenderStatus(language === 'zh' ? '正在压缩...' : 'Zipping...');
          const zipBlob = await zip.generateAsync({ type: "blob" });
          setRenderProgress(100);
          const url = URL.createObjectURL(zipBlob);
          const link = document.createElement('a'); link.href = url; link.download = `${folderName}.zip`; document.body.appendChild(link); link.click(); document.body.removeChild(link); URL.revokeObjectURL(url);
          alert(language === 'zh' ? "草稿导出成功！请解压到剪映草稿目录。" : "Draft Exported! Extract to CapCut Drafts.");
      } catch (e: any) { alert(language === 'zh' ? `导出失败: ${e.message}` : `Export Failed: ${e.message}`); } finally { setIsRendering(false); setRenderStatus(""); }
  };

  const getCanvasDims = () => { const width = canvasResolution === '1080p' ? 1920 : 1280; const height = canvasResolution === '1080p' ? 1080 : 720; if (canvasRatio === '16:9') return { w: width, h: height }; if (canvasRatio === '9:16') return { w: height, h: width }; if (canvasRatio === '4:3') return { w: height * (4/3), h: height }; if (canvasRatio === '1:1') return { w: height, h: height }; return { w: width, h: height }; };
  const { w: cW, h: cH } = getCanvasDims();
  
  // Is current scene audio detached/separated?
  // Check if we have vocal/bgm tracks OR explicit mute flag
  const activeScene = scenes.find(s => s.id === activeSceneId);
  const isAudioSeparated = activeScene && (!!activeScene.vocalTrackUrl || !!activeScene.backgroundTrackUrl);
  const isMuted = activeScene && detachedAudioScenes.has(activeScene.id);

  return (
    <div className="flex-1 w-full h-full flex flex-col bg-gray-100 dark:bg-gray-950 overflow-hidden select-none">
      
      {/* MAIN PREVIEW AREA */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 bg-gray-200 dark:bg-gray-900 relative overflow-hidden">
         <div 
            className="relative bg-black shadow-2xl rounded-sm overflow-hidden border border-gray-300 dark:border-gray-700 transition-all duration-300"
            style={{ aspectRatio: `${cW}/${cH}`, width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%' }}
         >
             <canvas ref={canvasRef} width={cW} height={cH} className="w-full h-full object-contain" />
             {showScript && currentScriptText && !isRendering && ( <div className="absolute bottom-[10%] left-0 right-0 text-center px-4 pointer-events-none"> <span className="inline-block bg-black/70 backdrop-blur-sm text-white px-4 py-2 rounded-lg text-base md:text-lg font-medium border border-white/10 shadow-lg max-w-[90%] animate-in fade-in slide-in-from-bottom-2"> {currentScriptText} </span> </div> )}
             {isRendering && ( <div className="absolute inset-0 bg-black/90 z-50 flex flex-col items-center justify-center text-white"> <div className="w-16 h-16 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-6"></div> <h3 className="text-xl font-bold tracking-tight">{t.rendering}</h3> <p className="text-sm text-gray-400 mt-1">{renderStatus}</p> <div className="w-64 h-1.5 bg-gray-800 rounded-full mt-6 overflow-hidden"> <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${renderProgress}%` }}></div> </div> </div> )}
             {validScenes.length === 0 && !isRendering && ( <div className="absolute inset-0 flex items-center justify-center text-gray-500 flex-col gap-2"> <AlertCircle size={32} className="opacity-50"/> <p>{t.noClips}</p> </div> )}
         </div>
      </div>

      {/* TIMELINE CONTROLLER */}
      <div className="h-[320px] shrink-0 bg-white dark:bg-gray-850 border-t border-gray-200 dark:border-gray-800 flex flex-col shadow-2xl z-10 relative">
          
          {/* Toolbar */}
          <div className="h-12 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-4 bg-gray-50 dark:bg-gray-800/50">
              <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1 bg-white dark:bg-gray-900 rounded-md p-1 border border-gray-200 dark:border-gray-700 shadow-sm">
                      <button onClick={() => { setCurrentTime(0); setIsPlaying(false); if(timelineContainerRef.current) timelineContainerRef.current.scrollLeft = 0; }} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-600 dark:text-gray-300"><SkipBack size={16} /></button>
                      <button onClick={togglePlay} className={`w-8 h-8 flex items-center justify-center rounded transition-all ${isPlaying ? 'bg-indigo-600 text-white shadow-md' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-900 dark:text-white'}`}>{isPlaying ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor" className="ml-0.5"/>}</button>
                  </div>
                  <div className="font-mono text-lg font-bold text-gray-800 dark:text-gray-100 w-24 tabular-nums">{currentTime.toFixed(1)}<span className="text-xs text-gray-400 font-normal">s</span></div>
                  <div className="w-px h-6 bg-gray-300 dark:bg-gray-700 mx-2"></div>
                  <button onClick={() => setIsLooping(!isLooping)} className={`p-2 rounded transition-colors ${isLooping ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400' : 'text-gray-400 hover:text-gray-600'}`} title={t.loop}><Repeat size={18} /></button>
                  <div className="flex items-center gap-2 px-2 group"> <button onClick={() => setVolume(v => v === 0 ? 1 : 0)} className="text-gray-500 hover:text-indigo-500 transition-colors"> {volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />} </button> <input type="range" min="0" max="1" step="0.1" value={volume} onChange={(e) => setVolume(parseFloat(e.target.value))} className="w-20 h-1 bg-gray-300 dark:bg-gray-600 rounded-lg appearance-none cursor-pointer accent-indigo-500 opacity-50 group-hover:opacity-100 transition-opacity" /> </div>
              </div>

              <div className="flex items-center gap-3">
                   {onUpdateScenes && ( <div className="flex items-center bg-gray-100 dark:bg-gray-900 rounded-md border border-gray-200 dark:border-gray-700 mr-2"> <button onClick={handleUndo} disabled={past.length === 0} className={`p-1.5 rounded transition-colors ${past.length === 0 ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed' : 'text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800'}`} title={language === 'zh' ? '撤销 (Ctrl+Z)' : 'Undo (Ctrl+Z)'}><Undo2 size={16} /></button> <div className="w-px h-4 bg-gray-200 dark:bg-gray-700"></div> <button onClick={handleRedo} disabled={future.length === 0} className={`p-1.5 rounded transition-colors ${future.length === 0 ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed' : 'text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800'}`} title={language === 'zh' ? '重做 (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'}><Redo2 size={16} /></button> </div> )}
                   
                   {onUpdateScenes && ( 
                       <div className="flex items-center bg-gray-100 dark:bg-gray-900 rounded-md border border-gray-200 dark:border-gray-700 mr-2"> 
                           <button onClick={handleSplitScene} className="px-3 py-1.5 flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-white dark:hover:bg-gray-800 rounded transition-colors border-r border-gray-200 dark:border-gray-700" title={language === 'zh' ? '在播放头处分割' : 'Split'}>
                               <Scissors size={14} /> {language === 'zh' ? '分割' : 'Split'}
                           </button> 
                           {/* Separate Audio Button */}
                           <button 
                                onClick={handleSeparateAudio} 
                                disabled={!activeSceneId || !!loadingAction} 
                                className={`px-3 py-1.5 flex items-center gap-2 text-xs font-bold transition-colors border-r border-gray-200 dark:border-gray-700 ${isAudioSeparated ? 'text-green-600 bg-green-50 dark:bg-green-900/20' : 'text-gray-700 dark:text-gray-200 hover:bg-white dark:hover:bg-gray-800'}`} 
                                title={language === 'zh' ? 'AI 分离音轨' : 'AI Separate Audio'}
                           > 
                                {loadingAction === 'separate' ? <Loader2 size={14} className="animate-spin" /> : (isAudioSeparated ? <Link2 size={14} /> : <Split size={14} />)} 
                                {language === 'zh' ? '分离' : 'Detach'}
                           </button>
                           {/* Merge Audio Button */}
                           <button 
                                onClick={handleMergeAudio} 
                                disabled={!activeSceneId || !!loadingAction || (!isAudioSeparated && !activeScene?.subtitles?.some(s=>s.dubAudioUrl))} 
                                className="px-3 py-1.5 flex items-center gap-2 text-xs font-bold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded transition-colors border-r border-gray-200 dark:border-gray-700" 
                                title={language === 'zh' ? '合并音频到视频' : 'Merge Audio to Video'}
                           > 
                                {loadingAction === 'merge' ? <Loader2 size={14} className="animate-spin" /> : <Merge size={14} />} 
                                {language === 'zh' ? '合并' : 'Merge'}
                           </button>
                           <button onClick={() => handleDeleteActiveScene()} className="px-3 py-1.5 flex items-center gap-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors" title={language === 'zh' ? '删除' : 'Delete'}>
                               <Trash2 size={14} />
                           </button> 
                       </div> 
                   )}

                   <div className="flex items-center bg-gray-100 dark:bg-gray-900 rounded-md border border-gray-200 dark:border-gray-700 mr-2"> <div className="px-2 text-[10px] text-gray-400 font-bold uppercase border-r border-gray-200 dark:border-gray-700 h-full flex items-center select-none cursor-default">{language === 'zh' ? '画布' : 'Size'}</div> <button onClick={() => setFitMode(prev => prev === 'contain' ? 'cover' : 'contain')} className={`px-2 py-1.5 border-r border-gray-200 dark:border-gray-700 transition flex items-center gap-1 ${fitMode === 'cover' ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`} title={language === 'zh' ? (fitMode === 'cover' ? '模式：填充 (Cover)' : '模式：适应 (Contain)') : (fitMode === 'cover' ? 'Mode: Fill' : 'Mode: Fit')}> {fitMode === 'cover' ? <Maximize2 size={12} /> : <Minimize2 size={12} />} </button> <select value={canvasRatio} onChange={(e) => setCanvasRatio(e.target.value as any)} className="bg-transparent text-xs font-bold text-gray-700 dark:text-gray-300 px-2 py-1.5 outline-none hover:bg-gray-200 dark:hover:bg-gray-800 transition rounded-r cursor-pointer"> <option value="16:9">16:9</option> <option value="9:16">9:16</option> <option value="1:1">1:1</option> <option value="4:3">4:3</option> </select> </div>
                   <button onClick={() => setShowScript(!showScript)} className={`p-2 rounded transition-colors ${showScript ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400' : 'text-gray-400 hover:text-gray-600'}`} title={t.scriptOverlay}><Captions size={18} /></button>
                   <div className="flex items-center bg-gray-100 dark:bg-gray-900 rounded-md border border-gray-200 dark:border-gray-700 ml-2"> <button onClick={handleZoomOut} className="p-1.5 text-gray-500 hover:text-gray-900 dark:hover:text-white"><ZoomOut size={14}/></button> <button onClick={handleZoomIn} className="p-1.5 text-gray-500 hover:text-gray-900 dark:hover:text-white"><ZoomIn size={14}/></button> </div>
                   <div className="h-6 w-px bg-gray-300 dark:bg-gray-700 mx-1"></div>
                   {onImportVideo && ( <> <input type="file" id="sequencer-video-upload" className="hidden" accept="video/*" onChange={(e) => { if (e.target.files?.[0]) { onImportVideo(e.target.files[0]); e.target.value = ''; } }} /> <button onClick={() => document.getElementById('sequencer-video-upload')?.click()} className="text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 px-2 py-1.5 rounded transition-all mr-2 flex items-center gap-1" title={language === 'zh' ? '导入视频素材' : 'Import Video Asset'}> <Upload size={18} /> </button> </> )}
                   
                   {/* CAPCUT EXPORT BUTTON */}
                   <button onClick={handleCapCutExport} disabled={isRendering || validScenes.length === 0} className="text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 px-2 py-1.5 rounded transition-all disabled:opacity-50" title={language === 'zh' ? '导出剪映草稿 (Draft)' : 'Export CapCut Draft (JSON)'}> <FileJson size={18} /> </button>
                   
                   {/* MAIN EXPORT BUTTON (VIDEO) */}
                   <button onClick={handleExport} disabled={validScenes.length === 0 || isRendering} className="bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-gray-700 dark:hover:bg-gray-200 px-4 py-1.5 rounded-md text-sm font-bold flex items-center gap-2 shadow-lg transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"> <Download size={16} /> <span>{t.export} (MP4)</span> </button>
              </div>
          </div>

          {/* Timeline Scroll Area */}
          <div ref={timelineContainerRef} className="flex-1 overflow-x-auto overflow-y-hidden relative custom-scrollbar bg-[#1e1e1e] dark:bg-black" onScroll={handleScroll} onMouseDown={handleTimelineMouseDown}>
              <div className="relative h-full min-w-full" style={{ width: totalWidth + 'px' }}>
                  <div className="sticky top-0 h-8 bg-[#2d2d2d] dark:bg-[#111] border-b border-gray-700 z-20 pointer-events-none"> <canvas ref={rulerCanvasRef} className="absolute top-0 left-0 h-full w-full" /> </div>
                  <div className="py-4 space-y-2 mt-2">
                      {/* Video Track */}
                      <div className="relative h-20 bg-[#2a2a2a] rounded-lg border border-gray-700/50">
                          <div className="absolute left-2 top-2 text-[10px] font-bold text-gray-500 flex items-center gap-1 uppercase tracking-wider z-10 pointer-events-none"> <Film size={10} /> Video Track </div>
                          {timelineItems.map((item, idx) => (
                              <div key={item.id} className={`absolute top-1 bottom-1 rounded border overflow-hidden group flex flex-col transition-all duration-75 cursor-pointer ${activeSceneId === item.id && activeTrackType === 'video' ? 'border-indigo-500 bg-indigo-900/40 z-10 shadow-lg ring-1 ring-indigo-500/50' : 'border-gray-600 bg-gray-800 opacity-90 hover:opacity-100 hover:border-gray-400'}`} style={{ left: item.startTime * zoom, width: item.effectiveDuration * zoom }} draggable={true} onDragStart={(e) => handleDragStart(e, idx)} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, idx)} onMouseDown={(e) => { e.stopPropagation(); setActiveSceneId(item.id); setActiveTrackType('video'); }}>
                                  <div className="h-full w-full relative">
                                      <div className="absolute inset-0 opacity-10 pointer-events-none" style={{ backgroundImage: 'linear-gradient(45deg, #000 25%, transparent 25%, transparent 50%, #000 50%, #000 75%, transparent 75%, transparent)', backgroundSize: '10px 10px' }}></div>
                                      {item.thumbnailUrl && ( <SmartImage src={item.thumbnailUrl} className="h-full w-full object-cover opacity-40 pointer-events-none grayscale group-hover:grayscale-0 transition-all" /> )}
                                      <div className="absolute top-1 left-1 bg-black/60 text-white text-[9px] px-1 rounded font-mono border border-white/10 truncate max-w-[90%] pointer-events-none"> SC{idx + 1} </div>
                                      <div className="absolute bottom-1 right-1 text-[9px] text-gray-400 font-mono pointer-events-none"> {item.effectiveDuration.toFixed(1)}s </div>
                                      {item.sourceStartTime > 0 && ( <div className="absolute bottom-1 left-1 text-[9px] text-orange-400 font-mono bg-black/50 px-1 rounded pointer-events-none"> Cut </div> )}
                                      {(detachedAudioScenes.has(item.id) || !item.audioUrl) && ( <div className="absolute bottom-1 left-8 text-white opacity-50 pointer-events-none"> {detachedAudioScenes.has(item.id) ? <VolumeX size={10} /> : <Volume2 size={10} />} </div> )}
                                  </div>
                              </div>
                          ))}
                      </div>
                      
                      {/* Audio Tracks Group */}
                      <div className="space-y-1">
                          {/* Vocal */}
                          <div className="relative h-10 bg-[#2a2a2a] rounded-lg border border-gray-700/50">
                               <div className="absolute left-2 top-2 text-[10px] font-bold text-gray-500 flex items-center gap-1 uppercase tracking-wider z-10 pointer-events-none"> <Mic size={10} /> Vocal </div>
                               {timelineItems.map((item, idx) => item.vocalTrackUrl && (
                                   <div key={`voc-${item.id}`} className="absolute top-1 bottom-1 rounded border border-blue-600 bg-blue-900/60 opacity-80" style={{ left: item.startTime * zoom, width: item.effectiveDuration * zoom }}></div>
                               ))}
                          </div>
                          {/* BGM */}
                          <div className="relative h-10 bg-[#2a2a2a] rounded-lg border border-gray-700/50">
                               <div className="absolute left-2 top-2 text-[10px] font-bold text-gray-500 flex items-center gap-1 uppercase tracking-wider z-10 pointer-events-none"> <Music size={10} /> BGM </div>
                               {timelineItems.map((item, idx) => item.backgroundTrackUrl && (
                                   <div key={`bg-${item.id}`} className="absolute top-1 bottom-1 rounded border border-green-600 bg-green-900/60 opacity-80" style={{ left: item.startTime * zoom, width: item.effectiveDuration * zoom }}></div>
                               ))}
                          </div>
                          {/* Dubs */}
                          <div className="relative h-10 bg-[#2a2a2a] rounded-lg border border-gray-700/50">
                               <div className="absolute left-2 top-2 text-[10px] font-bold text-gray-500 flex items-center gap-1 uppercase tracking-wider z-10 pointer-events-none"> <Disc size={10} /> Dubs </div>
                               {timelineItems.map((item, idx) => item.subtitles?.map((sub, sIdx) => sub.dubAudioUrl && (
                                   <div key={`dub-${item.id}-${sIdx}`} className="absolute top-1 bottom-1 rounded border border-orange-600 bg-orange-900/60 opacity-80" style={{ left: (item.startTime + sub.startTime) * zoom, width: (sub.endTime - sub.startTime) * zoom }}></div>
                               )))}
                          </div>
                      </div>
                  </div>
                  <div className="absolute top-0 bottom-0 w-px bg-red-500 z-30 pointer-events-none transition-transform duration-75 ease-linear" style={{ transform: `translateX(${currentTime * zoom}px)` }}> <div className="absolute -top-0 -left-[5px] w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[8px] border-t-red-500"></div> <div className="h-full w-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]"></div> </div>
              </div>
          </div>
      </div>
    </div>
  );
};

export default Sequencer;
