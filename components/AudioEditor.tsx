import React, { useState, useRef, useEffect } from 'react';
import { Scene, SubtitleItem, AppSettings, StoryContext, VoiceModel, Asset, ServiceConfig, DubHistoryItem } from '../types';
import { audioService } from '../services/audioService';
import { ffmpegService } from '../services/ffmpegService'; // Import new service
import { uploadFileToOSS } from '../services/geminiService';
import { saveAssetToDB } from '../services/storageService';
import { cloudService } from '../services/cloudService'; // Import Cloud Service for URL refreshing
import { Loader2, Mic, Split, Type, Wand2, RefreshCw, Play, Pause, AlertCircle, CheckCircle, Volume2, User, ChevronRight, Save, Star, Trash2, Headphones, Download, ChevronDown, Check, Clock, Film, Merge, VolumeX } from 'lucide-react';

interface AudioEditorProps {
  scene: Scene;
  appSettings: AppSettings;
  storyContext: StoryContext; 
  onUpdate: (updates: Partial<Scene>) => void;
  onUpdateCharacter?: (id: string, updates: any) => void;
  language?: 'en' | 'zh';
}

const AudioEditor: React.FC<AudioEditorProps> = ({ scene, appSettings, storyContext, onUpdate, onUpdateCharacter, language = 'en' }) => {
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState<string | null>(null); // Subtitle ID open for history
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  // Helper: Slice Audio Buffer (Browser-side)
  const sliceAudioBlob = async (audioUrl: string, start: number, end: number): Promise<Blob> => {
      try {
          const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
          // Force refresh URL before fetching for slice to avoid 403
          const freshUrl = await cloudService.resolveAssetUrl(audioUrl, true);
          
          const response = await fetch(freshUrl);
          if (!response.ok) throw new Error(`Failed to fetch audio: ${response.statusText}`);
          const arrayBuffer = await response.arrayBuffer();
          const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

          const sampleRate = audioBuffer.sampleRate;
          const startSample = Math.floor(start * sampleRate);
          const endSample = Math.floor(end * sampleRate);
          const length = endSample - startSample;

          if (length <= 0) throw new Error("Invalid time range");

          const newBuffer = audioContext.createBuffer(
              audioBuffer.numberOfChannels,
              length,
              sampleRate
          );

          for (let i = 0; i < audioBuffer.numberOfChannels; i++) {
              const channelData = audioBuffer.getChannelData(i);
              const newChannelData = newBuffer.getChannelData(i);
              newChannelData.set(channelData.subarray(startSample, endSample));
          }

          const buffer = toWav(newBuffer);
          return new Blob([buffer], { type: 'audio/wav' });
      } catch (e: any) {
          console.error("Slice Audio Error:", e);
          throw new Error(language === 'zh' ? "音频处理失败 (可能源文件已过期)" : "Audio processing failed (Source might be expired)");
      }
  };

  const toWav = (buffer: AudioBuffer) => {
      const numChannels = buffer.numberOfChannels;
      const sampleRate = buffer.sampleRate;
      const format = 1; 
      const bitDepth = 16;
      
      const bytesPerSample = bitDepth / 8;
      const blockAlign = numChannels * bytesPerSample;
      
      const dataLength = buffer.length * blockAlign;
      const bufferLength = 44 + dataLength;
      
      const arrayBuffer = new ArrayBuffer(bufferLength);
      const view = new DataView(arrayBuffer);
      
      const writeString = (offset: number, str: string) => {
          for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
      };

      writeString(0, 'RIFF');
      view.setUint32(4, 36 + dataLength, true);
      writeString(8, 'WAVE');
      writeString(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, numChannels, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * blockAlign, true);
      view.setUint16(32, blockAlign, true);
      view.setUint16(34, bitDepth, true);
      writeString(36, 'data');
      view.setUint32(40, dataLength, true);

      const offset = 44;
      for (let i = 0; i < buffer.length; i++) {
          for (let channel = 0; channel < numChannels; channel++) {
              const sample = buffer.getChannelData(channel)[i];
              const s = Math.max(-1, Math.min(1, sample));
              const int16 = s < 0 ? s * 0x8000 : s * 0x7FFF;
              view.setInt16(offset + (i * blockAlign) + (channel * bytesPerSample), int16, true);
          }
      }
      return arrayBuffer;
  };

  const getAudioDuration = (url: string): Promise<number> => {
      return new Promise((resolve) => {
          const a = new Audio(url);
          a.onloadedmetadata = () => resolve(a.duration);
          a.onerror = () => resolve(0);
      });
  };

  const togglePlay = async (url: string, volume: number = 1.0) => {
      if (playingUrl === url && audioRef.current) {
          audioRef.current.pause();
          setPlayingUrl(null);
      } else {
          if (audioRef.current) {
              audioRef.current.pause();
              setPlayingUrl(null);
          }
          
          try {
              // Refresh URL before playing to avoid 403
              const freshUrl = await cloudService.resolveAssetUrl(url, true);
              
              const audio = new Audio(freshUrl);
              audio.volume = Math.max(0, Math.min(1, volume)); 
              audio.onended = () => setPlayingUrl(null);
              audio.onerror = (e) => {
                  console.error("Audio Load Error", e);
                  setPlayingUrl(null);
                  alert(language === 'zh' ? "无法加载音频，可能链接已过期。" : "Failed to load audio. Link might be expired.");
              };
              
              const playPromise = audio.play();
              if (playPromise !== undefined) {
                  playPromise.catch(error => {
                      console.error("Audio Play Error", error);
                      setPlayingUrl(null);
                      if (error.name === 'NotSupportedError' || error.name === 'NotAllowedError') {
                          // Ignore auto-play blocks
                      } else {
                          alert(language === 'zh' ? "播放失败：" + error.message : "Playback failed: " + error.message);
                      }
                  });
              }
              
              audioRef.current = audio;
              setPlayingUrl(url); // Keep tracking original key/url for UI state
          } catch (e: any) {
              console.error("Audio Construction Error", e);
              alert(language === 'zh' ? "音频初始化失败" : "Audio Init Failed");
          }
      }
  };

  const playSegment = async (start: number, end: number, urlOverride?: string, playbackRate?: number, volume: number = 1.0) => {
      const rawUrl = urlOverride || scene.vocalTrackUrl || scene.audioUrl || scene.videoUrl;
      if (!rawUrl) return;

      if (audioRef.current) {
          audioRef.current.pause();
          setPlayingUrl(null);
      }

      try {
          // Resolve URL
          const freshUrl = await cloudService.resolveAssetUrl(rawUrl, true);

          const audio = new Audio(freshUrl);
          if (!urlOverride) {
              audio.currentTime = start;
          }
          
          if (playbackRate && playbackRate !== 1) {
              audio.playbackRate = playbackRate;
              audio.preservesPitch = true;
          }

          audio.volume = Math.min(Math.max(volume, 0), 1);
          
          audio.onended = () => setPlayingUrl(null);
          audio.onerror = (e) => {
              console.error("Segment Audio Load Error", e);
              setPlayingUrl(null);
              alert(language === 'zh' ? "无法加载音频片段。" : "Failed to load audio segment.");
          };

          const playPromise = audio.play();
          if (playPromise !== undefined) {
              playPromise.catch(error => {
                  console.error("Segment Play Error", error);
                  setPlayingUrl(null);
              });
          }

          audioRef.current = audio;
          setPlayingUrl(urlOverride ? `dub-${rawUrl}` : `segment-${start}`);

          if (!urlOverride) {
              const duration = (end - start) * 1000;
              setTimeout(() => {
                  if (audioRef.current === audio && !audio.paused) {
                      audio.pause();
                      setPlayingUrl(null);
                  }
              }, duration);
          }
      } catch (e: any) {
          console.error("Segment Init Error", e);
      }
  };

  const handleSeparate = async () => {
    if (!scene.videoUrl && !scene.audioUrl) return alert(language === 'zh' ? "请先生成视频或音频" : "No video/audio source");
    setLoadingAction('separate');
    try {
      let sourceUrl = scene.videoUrl || scene.audioUrl;
      if (!sourceUrl) throw new Error("No source media");

      // 1. Force refresh URL to ensure validity (Handles R2 Private Buckets)
      console.log("[AudioEditor] Refreshing source URL for separation...");
      const freshUrl = await cloudService.resolveAssetUrl(sourceUrl, true);
      let finalUrl = freshUrl;

      // 2. If Blob/Data URL, upload to Public OSS for Replicate access
      if (freshUrl.startsWith('blob:') || freshUrl.startsWith('data:')) {
          console.log("[AudioEditor] Uploading local blob for separation...");
          const response = await fetch(freshUrl);
          const blob = await response.blob();
          
          let ext = 'mp4';
          if (blob.type.includes('audio')) ext = 'wav';
          else if (blob.type.includes('video')) ext = 'mp4';
          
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
          console.log("[AudioEditor] Uploaded source to:", finalUrl);
      }

      const result = await audioService.separateAudio(finalUrl, appSettings);
      
      const vocal = result.vocal || result.vocals;
      const bg = result.bg || result.other || result.bgm || result.no_vocals || result.accompaniment || result.background;
      
      // We should probably save these results as Assets too to make them persistent?
      // For now, keep as URLs. If they are from Replicate, they might be temporary.
      // Ideally, download and save as asset. 
      // But keeping it simple for now as per instruction.
      
      onUpdate({ vocalTrackUrl: vocal, backgroundTrackUrl: bg });
    } catch(e: any) { alert(e.message); } finally { setLoadingAction(null); }
  };

  const handleExtract = async () => {
    const sourceUrl = scene.vocalTrackUrl || scene.audioUrl || scene.videoUrl;
    if (!sourceUrl) return alert(language === 'zh' ? "无音频源" : "No audio source");
    setLoadingAction('extract');
    try {
      // Refresh URL
      const freshUrl = await cloudService.resolveAssetUrl(sourceUrl, true);
      
      const response = await fetch(freshUrl);
      if (!response.ok) throw new Error("Audio source not found (possibly expired)");
      const blob = await response.blob();
      const reader = new FileReader();
      reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];
          try {
              // 构造上下文：角色列表 + 剧本/提示词
              const contextPayload = {
                  script: scene.scriptText || scene.visualPrompt || "",
                  characters: storyContext.characters.map(c => ({ 
                      name: c.name, 
                      id: c.id 
                  }))
              };

              const subs = await audioService.extractSubtitles(base64, appSettings, contextPayload);
              const normalizedSubs = subs.map((s: any) => ({ ...s, speaker: s.speaker || '' }));
              onUpdate({ subtitles: normalizedSubs });
          } catch (err: any) { alert(err.message); } finally { setLoadingAction(null); }
      };
      reader.readAsDataURL(blob);
    } catch(e: any) { alert(e.message); setLoadingAction(null); }
  };

  const handleCloneSegment = async (sub: SubtitleItem, index: number) => {
      const sourceUrl = scene.vocalTrackUrl || scene.audioUrl;
      if (!sourceUrl) return alert(language === 'zh' ? "请先分离音轨" : "Separate audio first");
      
      const charId = sub.speaker;
      const character = storyContext.characters.find(c => c.id === charId);
      
      if (!charId || !character) {
          alert(language === 'zh' 
              ? "请先在上方下拉框为该字幕指定一个角色，克隆的声音将自动绑定到该角色。" 
              : "Please assign a character to this subtitle line first. The cloned voice will be bound to that character.");
          return;
      }

      setLoadingAction(`clone-${sub.id}`);
      try {
          const blob = await sliceAudioBlob(sourceUrl, sub.startTime, sub.endTime);
          const file = new File([blob], `clone_sample_${Date.now()}.wav`, { type: 'audio/wav' });
          
          const uploadConfig = {
              provider: 'cloudflare-r2' as any,
              apiKey: appSettings.uploadConfig.apiKey,
              accessKeySecret: appSettings.uploadConfig.accessKeySecret,
              bucket: appSettings.uploadConfig.bucket,
              accountId: appSettings.uploadConfig.accountId,
              publicDomain: appSettings.uploadConfig.publicDomain
          };
          const publicUrl = await uploadFileToOSS(file, uploadConfig);
          
          const voiceName = `Voice_${character.name}_${Date.now().toString().slice(-4)}`;
          const result = await audioService.cloneVoice(publicUrl, voiceName, appSettings);
          
          let providerVoiceId = "";
          if (typeof result === 'string') providerVoiceId = result;
          else if (result && typeof result === 'object') providerVoiceId = result.voice_id || result.id || "";

          if (providerVoiceId) {
              const newVoice: VoiceModel = {
                  id: `voice_${Date.now()}`,
                  name: voiceName,
                  previewUrl: publicUrl,
                  providerId: providerVoiceId,
                  isFavorite: false
              };
              
              await saveAssetToDB({
                  id: newVoice.id,
                  type: 'voice_model',
                  url: publicUrl,
                  name: voiceName,
                  createdAt: Date.now(),
                  metadata: { providerVoiceId, originalText: sub.text, characterId: charId }
              });
              
              if (onUpdateCharacter) {
                  onUpdateCharacter(charId, { voiceId: providerVoiceId });
              }
              
              updateSubtitle(index, 'selectedVoiceId', providerVoiceId);

              alert(language === 'zh' 
                  ? `克隆成功！声音已绑定到角色 "${character.name}"。` 
                  : `Voice cloned! Assigned to character "${character.name}".`);
          }
      } catch (e: any) {
          console.error(e);
          alert(language === 'zh' ? "克隆失败: " + e.message : "Clone Failed: " + e.message);
      } finally {
          setLoadingAction(null);
      }
  };

  const handleRedub = async (sub: SubtitleItem, idx: number, voiceIdToUse: string) => {
    if (!voiceIdToUse) return alert(language === 'zh' ? "请选择一个声音模型" : "Select a voice model");
    
    setLoadingAction(`dub-${sub.id}`);
    try {
      const response = await audioService.submitTask('dubbing_segment', {
          text: sub.text,
          voiceId: voiceIdToUse,
      }, {
          provider: 'custom',
          apiKey: appSettings.providers.customScript?.apiKey || '',
          baseUrl: appSettings.providers.customScript?.baseUrl || ''
      });

      let audioUrl;
      if (response.isAsync && response.taskId) {
          audioUrl = await audioService.pollResult(response.taskId, 300000);
      } else {
          audioUrl = response.result;
      }
      
      if (audioUrl) {
          // --- FORCE SYNC TO PRIVATE BUCKET START ---
          // The audioUrl returned might be temporary. We need to save it as an Asset to ensure persistence.
          // 1. Fetch the blob from the provider's URL
          const res = await fetch(audioUrl);
          if (!res.ok) throw new Error("Failed to fetch generated audio for saving.");
          const blob = await res.blob();
          
          // 2. Save as Asset (This triggers syncAsset which uploads to Private R2 and returns final Key)
          const newAssetId = `asset_dub_${Date.now()}`;
          const finalUrl = await saveAssetToDB({
              id: newAssetId,
              type: 'video', // Using 'video' type broadly for media assets if 'audio' isn't defined, or add 'audio' type
              url: URL.createObjectURL(blob), // Temp local blob for now
              name: `Dub_${sub.id}_${Date.now()}`,
              createdAt: Date.now(),
              metadata: { subtitleId: sub.id, text: sub.text, voiceId: voiceIdToUse }
          });
          
          // Use the final synced key/url
          audioUrl = finalUrl;
          // --- FORCE SYNC TO PRIVATE BUCKET END ---

          const targetDuration = sub.endTime - sub.startTime;
          let rate = 1.0;
          
          try {
              // Get fresh URL for duration check (if audioUrl is a Key)
              const checkUrl = await cloudService.resolveAssetUrl(audioUrl);
              const genDuration = await getAudioDuration(checkUrl);
              if (genDuration > 0 && targetDuration > 0) {
                  rate = genDuration / targetDuration;
                  rate = Math.max(0.5, Math.min(4.0, rate));
              }
          } catch(e) {
              console.warn("Duration calc failed", e);
          }

          const newItem: DubHistoryItem = {
              id: `dub_${Date.now()}`,
              url: audioUrl,
              voiceId: voiceIdToUse,
              timestamp: Date.now(),
              playbackRate: rate 
          };
          
          const newHistory = [newItem, ...(sub.dubHistory || [])];
          
          const newSubs = [...(scene.subtitles || [])];
          newSubs[idx] = { 
              ...newSubs[idx], 
              dubAudioUrl: audioUrl, 
              selectedVoiceId: voiceIdToUse,
              dubHistory: newHistory,
              playbackRate: rate,
              volume: 1.0 // Reset volume to default for new dub
          };
          onUpdate({ subtitles: newSubs });
      }
    } catch(e: any) { 
        alert(e.message); 
    } finally { 
        setLoadingAction(null); 
    }
  };

  // --- MERGE AUDIO & VIDEO (FRONTEND FFMPEG) ---
  const handleMergeAudio = async () => {
      if (!scene.videoUrl) return alert(language === 'zh' ? "无视频源" : "No video source");
      
      // Determine what to mix
      const hasDubs = scene.subtitles?.some(s => s.dubAudioUrl);
      const hasVocal = !!scene.vocalTrackUrl;
      const hasBG = !!scene.backgroundTrackUrl;
      
      if (!hasDubs && !hasVocal && !hasBG) return alert(language === 'zh' ? "没有可合并的音频（配音、人声轨或背景轨）" : "No audio to merge");

      setLoadingAction('merge');
      try {
          // Resolve ALL asset URLs before passing to FFmpeg
          // FFmpeg needs fetchable URLs (Blob or Presigned)
          console.log("[AudioEditor] Resolving assets for merge...");
          
          const freshVideoUrl = await cloudService.resolveAssetUrl(scene.videoUrl, true);
          const freshBackgroundUrl = scene.backgroundTrackUrl ? await cloudService.resolveAssetUrl(scene.backgroundTrackUrl, true) : undefined;
          const freshVocalUrl = scene.vocalTrackUrl ? await cloudService.resolveAssetUrl(scene.vocalTrackUrl, true) : undefined;
          
          // Resolve Dubs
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
          
          // --- FORCE SYNC TO PRIVATE BUCKET START ---
          const newAssetId = `asset_merge_${Date.now()}`;
          const finalUrl = await saveAssetToDB({
              id: newAssetId,
              type: 'video',
              url: URL.createObjectURL(blob),
              name: `Scene_${scene.index + 1}_Merged`,
              createdAt: Date.now(),
              metadata: { sceneId: scene.id, type: 'merged_video' }
          });
          
          // Use the final synced key/url
          onUpdate({ videoUrl: finalUrl });
          // --- FORCE SYNC TO PRIVATE BUCKET END ---
          
          alert(language === 'zh' ? "视频音轨替换成功！" : "Audio replaced successfully!");
          
      } catch(e: any) {
          console.error("Merge error:", e);
          alert(language === 'zh' ? `合并失败: ${e.message}` : `Merge failed: ${e.message}`);
      } finally {
          setLoadingAction(null);
      }
  };

  const handleSelectHistoryDub = (subIdx: number, item: DubHistoryItem) => {
      const newSubs = [...(scene.subtitles || [])];
      newSubs[subIdx] = {
          ...newSubs[subIdx],
          dubAudioUrl: item.url,
          selectedVoiceId: item.voiceId,
          playbackRate: item.playbackRate || 1.0
      };
      onUpdate({ subtitles: newSubs });
      setHistoryOpen(null);
      
      togglePlay(item.url);
  };

  const handleDeleteHistoryDub = (subIdx: number, itemId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      const sub = scene.subtitles![subIdx];
      const newHistory = (sub.dubHistory || []).filter(h => h.id !== itemId);
      
      let newActiveUrl = sub.dubAudioUrl;
      let newActiveVoice = sub.selectedVoiceId;
      let newRate = sub.playbackRate;
      
      const deletedItem = sub.dubHistory?.find(h => h.id === itemId);
      if (deletedItem && deletedItem.url === sub.dubAudioUrl) {
          if (newHistory.length > 0) {
              newActiveUrl = newHistory[0].url;
              newActiveVoice = newHistory[0].voiceId;
              newRate = newHistory[0].playbackRate;
          } else {
              newActiveUrl = undefined;
              newActiveVoice = sub.selectedVoiceId;
              newRate = 1.0;
          }
      }

      const newSubs = [...(scene.subtitles || [])];
      newSubs[subIdx] = {
          ...newSubs[subIdx],
          dubAudioUrl: newActiveUrl,
          selectedVoiceId: newActiveVoice,
          dubHistory: newHistory,
          playbackRate: newRate
      };
      onUpdate({ subtitles: newSubs });
  };

  const updateSubtitle = (idx: number, field: string, value: any) => {
      const newSubs = [...(scene.subtitles || [])];
      newSubs[idx] = { ...newSubs[idx], [field]: value };
      onUpdate({ subtitles: newSubs });
  };

  const renderVoiceSelector = (currentVoiceId: string | undefined, onChange: (id: string) => void) => {
      const options = storyContext.characters.filter(c => c.voiceId).map(c => ({ id: c.voiceId!, name: c.name }));
      if (scene.clonedVoiceId && typeof scene.clonedVoiceId === 'string') {
          options.push({ id: scene.clonedVoiceId, name: 'Scene Clone' });
      }
      if (currentVoiceId && currentVoiceId.startsWith('http') && !options.find(o => o.id === currentVoiceId)) {
           options.push({ id: currentVoiceId, name: 'Custom / Cloned' });
      }

      return (
          <select 
              value={currentVoiceId || ''} 
              onChange={(e) => onChange(e.target.value)}
              className="flex-1 min-w-0 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-[10px] outline-none focus:border-indigo-500 text-gray-700 dark:text-gray-300"
          >
              <option value="">{language === 'zh' ? '选择配音模型...' : 'Select Voice...'}</option>
              {options.map((opt, i) => (
                  <option key={i} value={opt.id}>{opt.name}</option>
              ))}
          </select>
      );
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-850 overflow-hidden">
      {/* Header Controls */}
      <div className="p-4 space-y-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/50">
          <h3 className="font-bold text-xs uppercase tracking-wider text-green-700 dark:text-green-400 flex items-center gap-2">
              <Mic size={14} className="fill-current text-green-500"/> 
              {language === 'zh' ? 'AI 音频工坊' : 'AI Audio Studio'}
          </h3>
          
          <div className="grid grid-cols-2 gap-2">
            <button 
                onClick={handleSeparate} 
                disabled={!!loadingAction} 
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 hover:border-indigo-200 dark:hover:border-indigo-800 transition group shadow-sm"
            >
              {loadingAction === 'separate' ? <Loader2 className="animate-spin text-indigo-500" size={14}/> : <Split size={14} className="text-gray-600 dark:text-gray-300 group-hover:text-indigo-500"/>}
              <span className="text-[10px] font-medium text-gray-600 dark:text-gray-300">{language === 'zh' ? '分离音轨' : 'Separate'}</span>
            </button>
            <button 
                onClick={handleExtract} 
                disabled={!!loadingAction} 
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-200 dark:hover:border-blue-800 transition group shadow-sm"
            >
              {loadingAction === 'extract' ? <Loader2 className="animate-spin text-blue-500" size={14}/> : <Type size={14} className="text-gray-600 dark:text-gray-300 group-hover:text-blue-500"/>}
              <span className="text-[10px] font-medium text-gray-600 dark:text-gray-300">{language === 'zh' ? '提取字幕 (智能识别角色)' : 'Subtitles (Auto Role)'}</span>
            </button>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg p-3 text-xs border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col gap-3">
              {/* Vocal Track Control */}
              <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center h-6">
                      <span className="text-gray-700 dark:text-gray-300 font-medium">{language === 'zh' ? '人声/原声' : 'Vocal'}</span>
                      {scene.vocalTrackUrl ? (
                          <button onClick={() => togglePlay(scene.vocalTrackUrl!, scene.vocalVolume ?? 1.0)} className={`flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold transition-all ${playingUrl === scene.vocalTrackUrl ? 'bg-green-100 text-green-700 shadow-inner' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-green-50 dark:hover:bg-gray-600'}`}>
                              {playingUrl === scene.vocalTrackUrl ? <Pause size={10}/> : <Play size={10}/>} Play
                          </button>
                      ) : <span className="text-gray-300">-</span>}
                  </div>
                  {scene.vocalTrackUrl && (
                      <div className="flex items-center gap-2 pl-1 pr-1">
                          <Volume2 size={10} className="text-gray-400"/>
                          <input 
                              type="range" min="0" max="2" step="0.1" 
                              value={scene.vocalVolume ?? 1.0}
                              onChange={(e) => onUpdate({ vocalVolume: parseFloat(e.target.value) })}
                              className="flex-1 h-1 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                          />
                          <span className="text-[9px] font-mono text-gray-500 w-6 text-right">{((scene.vocalVolume ?? 1.0) * 100).toFixed(0)}%</span>
                      </div>
                  )}
              </div>

              {/* Background Track Control */}
              <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center h-6">
                      <span className="text-gray-700 dark:text-gray-300 font-medium">{language === 'zh' ? '背景音轨' : 'Background'}</span>
                      {scene.backgroundTrackUrl ? (
                          <button onClick={() => togglePlay(scene.backgroundTrackUrl!, scene.backgroundVolume ?? 1.0)} className={`flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold transition-all ${playingUrl === scene.backgroundTrackUrl ? 'bg-green-100 text-green-700 shadow-inner' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-green-50 dark:hover:bg-gray-600'}`}>
                              {playingUrl === scene.backgroundTrackUrl ? <Pause size={10}/> : <Play size={10}/>} Play
                          </button>
                      ) : <span className="text-gray-300">-</span>}
                  </div>
                  {scene.backgroundTrackUrl && (
                      <div className="flex items-center gap-2 pl-1 pr-1">
                          <Volume2 size={10} className="text-gray-400"/>
                          <input 
                              type="range" min="0" max="2" step="0.1" 
                              value={scene.backgroundVolume ?? 1.0}
                              onChange={(e) => onUpdate({ backgroundVolume: parseFloat(e.target.value) })}
                              className="flex-1 h-1 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                          />
                          <span className="text-[9px] font-mono text-gray-500 w-6 text-right">{((scene.backgroundVolume ?? 1.0) * 100).toFixed(0)}%</span>
                      </div>
                  )}
              </div>
          </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar bg-gray-50/30 dark:bg-black/20">
          <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">{language === 'zh' ? '字幕与配音' : 'Subtitles & Dubbing'}</span>
              <span className="text-[10px] text-gray-400">{scene.subtitles?.length || 0} segments</span>
          </div>
          
          <div className="space-y-4">
            {scene.subtitles?.map((sub, idx) => {
              const linkedChar = storyContext.characters.find(c => c.id === sub.speaker);
              const hasVoice = !!linkedChar?.voiceId;
              const hasHistory = sub.dubHistory && sub.dubHistory.length > 0;
              const currentVersionIndex = sub.dubHistory?.findIndex(h => h.url === sub.dubAudioUrl);
              const currentVersionDisplay = currentVersionIndex !== undefined && currentVersionIndex !== -1 ? `${sub.dubHistory!.length - currentVersionIndex}` : (sub.dubAudioUrl ? '1' : '-');
              const playbackRateDisplay = sub.playbackRate && sub.playbackRate !== 1 ? `${sub.playbackRate.toFixed(2)}x` : null;
              
              // Volume State
              const currentVolume = sub.volume ?? 1.0;

              return (
              <div key={sub.id || idx} className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-3 rounded-lg shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 transition group relative">
                
                <div className="absolute -top-2 left-2 px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded text-[9px] font-mono text-gray-500 dark:text-gray-400 flex items-center gap-1">
                    {typeof sub.startTime === 'number' ? sub.startTime.toFixed(1) : sub.startTime}s - {typeof sub.endTime === 'number' ? sub.endTime.toFixed(1) : sub.endTime}s
                    {playbackRateDisplay && (
                        <span className="bg-orange-100 text-orange-600 px-1 rounded flex items-center gap-0.5" title={language === 'zh' ? '已自动调整语速以匹配时长' : 'Speed adjusted to match duration'}>
                            <Clock size={8} /> {playbackRateDisplay}
                        </span>
                    )}
                </div>

                <div className="flex justify-end items-center gap-2 mb-2 mt-1">
                    <button 
                        onClick={() => playSegment(sub.startTime, sub.endTime)}
                        className={`p-1.5 rounded transition ${playingUrl === `segment-${sub.startTime}` ? 'bg-indigo-100 text-indigo-600' : 'hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400'}`}
                        title={language === 'zh' ? '播放原声片段' : 'Play Original Segment'}
                    >
                        {playingUrl === `segment-${sub.startTime}` ? <Pause size={12} /> : <Play size={12} />}
                    </button>

                    <button 
                        onClick={() => handleCloneSegment(sub, idx)}
                        disabled={!!loadingAction || !scene.vocalTrackUrl}
                        className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] transition disabled:opacity-50 ${sub.speaker ? 'bg-pink-50 dark:bg-pink-900/10 text-pink-600 dark:text-pink-400 hover:bg-pink-100 dark:hover:bg-pink-900/30' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
                        title={!sub.speaker ? (language === 'zh' ? '请先选择角色' : 'Select character first') : (language === 'zh' ? '克隆这段声音并绑定到角色' : 'Clone to Character')}
                    >
                        {loadingAction === `clone-${sub.id}` ? <Loader2 size={10} className="animate-spin"/> : <Wand2 size={10} />}
                        {language === 'zh' ? '克隆' : 'Clone'}
                    </button>
                </div>

                <div className="mb-2 flex items-center gap-2">
                    <div className={`text-[10px] flex items-center gap-1 ${hasVoice ? 'text-green-500' : 'text-gray-400'}`}>
                        {hasVoice ? <Mic size={12} /> : <User size={12} />}
                    </div>
                    <select 
                        value={sub.speaker || ''} 
                        onChange={(e) => updateSubtitle(idx, 'speaker', e.target.value)}
                        className="flex-1 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded px-1.5 py-1 text-[10px] outline-none focus:border-indigo-500 text-gray-700 dark:text-gray-300"
                    >
                        <option value="">{language === 'zh' ? '未指定角色 (必选以克隆)' : 'Select Character (Required to Clone)'}</option>
                        {storyContext.characters.map(char => (
                            <option key={char.id} value={char.id}>
                                {char.name} {char.voiceId ? '🎤' : ''}
                            </option>
                        ))}
                    </select>
                </div>

                <textarea 
                  className="w-full bg-transparent text-sm text-gray-800 dark:text-gray-200 resize-none outline-none border-b border-transparent border-dashed focus:border-indigo-300 dark:focus:border-indigo-700 transition-colors mb-2"
                  rows={2}
                  value={sub.text} 
                  onChange={e => updateSubtitle(idx, 'text', e.target.value)}
                />

                {/* VOLUME CONTROL (Dub) */}
                {sub.dubAudioUrl && (
                    <div className="mb-2 px-2 py-1 bg-gray-50 dark:bg-gray-900/30 rounded border border-gray-100 dark:border-gray-800 flex items-center gap-2">
                        <div className="text-gray-400">
                            {currentVolume === 0 ? <VolumeX size={10} /> : <Volume2 size={10} />}
                        </div>
                        <input 
                            type="range"
                            min="0"
                            max="2"
                            step="0.1"
                            value={currentVolume}
                            onChange={(e) => updateSubtitle(idx, 'volume', parseFloat(e.target.value))}
                            className="w-full h-1 bg-gray-300 dark:bg-gray-600 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                        />
                        <span className="text-[9px] font-mono text-gray-500 w-8 text-right">
                            {Math.round(currentVolume * 100)}%
                        </span>
                    </div>
                )}

                <div className="bg-gray-50 dark:bg-gray-900/50 rounded p-2 border border-gray-100 dark:border-gray-800/50 space-y-2 relative">
                    <div className="flex items-center gap-2">
                        <div className="text-[10px] text-gray-400"><Headphones size={12}/></div>
                        {renderVoiceSelector(sub.selectedVoiceId || (linkedChar?.voiceId), (id) => updateSubtitle(idx, 'selectedVoiceId', id))}
                        
                        {sub.dubAudioUrl && (
                            <div className="flex items-center gap-1 bg-green-50 dark:bg-green-900/30 rounded-full border border-green-200 dark:border-green-800/50 px-2 py-1 animate-in fade-in zoom-in ml-2 shadow-sm relative">
                                <button 
                                    onClick={() => playSegment(0, 0, sub.dubAudioUrl, sub.playbackRate, sub.volume)}
                                    className={`p-1 rounded-full transition ${playingUrl === `dub-${sub.dubAudioUrl}` ? 'bg-green-200 text-green-800' : 'text-green-600 hover:bg-green-100 dark:hover:bg-green-800'}`}
                                    title={language === 'zh' ? '播放配音' : 'Play Dub'}
                                >
                                    {playingUrl === `dub-${sub.dubAudioUrl}` ? <Pause size={10} /> : <Play size={10} />}
                                </button>
                                
                                {hasHistory && (
                                    <button 
                                        onClick={() => setHistoryOpen(historyOpen === sub.id ? null : sub.id)}
                                        className="flex items-center gap-0.5 px-1 text-[9px] font-bold text-green-700 hover:bg-green-100 rounded cursor-pointer"
                                        title={language === 'zh' ? '选择版本' : 'Select Version'}
                                    >
                                        v{currentVersionDisplay} <ChevronDown size={8} />
                                    </button>
                                )}

                                <a 
                                    href={sub.dubAudioUrl}
                                    download={`dub_segment_${idx + 1}.wav`}
                                    className="p-1 text-green-600 hover:text-green-800 hover:bg-green-100 dark:hover:bg-green-800 rounded-full transition"
                                    title={language === 'zh' ? '下载音频' : 'Download Audio'}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <Download size={10} />
                                </a>
                                <div className="w-px h-3 bg-green-200 dark:bg-green-700 mx-1"></div>
                                <button 
                                    onClick={() => updateSubtitle(idx, 'dubAudioUrl', undefined)}
                                    className="p-1 text-green-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition"
                                    title={language === 'zh' ? '删除当前配音' : 'Delete Dub'}
                                >
                                    <Trash2 size={10} />
                                </button>
                            </div>
                        )}

                        <button 
                            onClick={() => handleRedub(sub, idx, sub.selectedVoiceId || linkedChar?.voiceId || '')}
                            disabled={!!loadingAction || (!sub.selectedVoiceId && !linkedChar?.voiceId)}
                            className="p-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded disabled:opacity-50 transition ml-auto shadow-sm"
                            title={language === 'zh' ? '生成配音' : 'Generate Dub'}
                        >
                            {loadingAction === `dub-${sub.id}` ? <Loader2 size={10} className="animate-spin"/> : <RefreshCw size={10}/>}
                        </button>
                    </div>

                    {historyOpen === sub.id && hasHistory && (
                        <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-20 max-h-32 overflow-y-auto animate-in fade-in slide-in-from-top-1">
                            <div className="text-[9px] font-bold text-gray-400 px-2 py-1 bg-gray-50 dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700">
                                {language === 'zh' ? '历史版本' : 'History'}
                            </div>
                            {sub.dubHistory!.map((h, hIdx) => {
                                const isCurrent = h.url === sub.dubAudioUrl;
                                const versionNum = sub.dubHistory!.length - hIdx; 
                                
                                return (
                                    <div 
                                        key={h.id} 
                                        onClick={() => handleSelectHistoryDub(idx, h)}
                                        className={`flex items-center justify-between px-2 py-1.5 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 border-b border-gray-100 dark:border-gray-800 last:border-0 ${isCurrent ? 'bg-indigo-50 dark:bg-indigo-900/10' : ''}`}
                                    >
                                        <div className="flex items-center gap-2 overflow-hidden">
                                            <span className={`text-[10px] font-bold w-4 ${isCurrent ? 'text-indigo-600' : 'text-gray-500'}`}>v{versionNum}</span>
                                            <span className="text-[10px] text-gray-600 dark:text-gray-300 truncate max-w-[80px]">
                                                {new Date(h.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                            </span>
                                            {h.playbackRate && h.playbackRate !== 1 && (
                                                <span className="text-[8px] bg-orange-100 text-orange-600 px-1 rounded flex items-center">{h.playbackRate.toFixed(1)}x</span>
                                            )}
                                            {isCurrent && <CheckCircle size={10} className="text-indigo-500" />}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <button 
                                                onClick={(e) => { e.stopPropagation(); playSegment(0,0, h.url, h.playbackRate, sub.volume); }}
                                                className="p-1 text-gray-400 hover:text-green-500 rounded hover:bg-gray-200 dark:hover:bg-gray-600"
                                            >
                                                <Play size={10} />
                                            </button>
                                            <button 
                                                onClick={(e) => handleDeleteHistoryDub(idx, h.id, e)}
                                                className="p-1 text-gray-400 hover:text-red-500 rounded hover:bg-gray-200 dark:hover:bg-gray-600"
                                            >
                                                <Trash2 size={10} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

              </div>
            );})}
            
            {(!scene.subtitles || scene.subtitles.length === 0) && (
                <div className="text-center py-8 text-gray-400 dark:text-gray-600 text-xs">
                    <AlertCircle size={24} className="mx-auto mb-2 opacity-50"/>
                    {language === 'zh' ? '暂无字幕数据' : 'No subtitle data'}
                </div>
            )}
          </div>
      </div>

      {/* FOOTER: Merge Action */}
      <div className="p-3 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
          <button 
              onClick={handleMergeAudio}
              disabled={!!loadingAction || !scene.videoUrl || !scene.subtitles?.some(s => s.dubAudioUrl)}
              className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-lg shadow-lg font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
              {loadingAction === 'merge' ? <Loader2 size={14} className="animate-spin"/> : <Merge size={14} />}
              {language === 'zh' ? '合成音频并替换视频音轨' : 'Merge Dubs & Replace Video Audio'}
          </button>
          <div className="text-[9px] text-gray-400 text-center mt-1">
              {language === 'zh' ? '将当前选择的配音片段与背景音混合，生成新视频。' : 'Mixes selected dubs with BGM into new video track.'}
          </div>
      </div>
    </div>
  );
};

export default AudioEditor;