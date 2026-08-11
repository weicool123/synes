import { supabase } from './supabaseClient';
import { AppSettings, ServiceConfig, SubtitleItem } from '../types';

/**
 * AudioService
 * 封装了音频处理的异步交互逻辑：提交任务 -> 轮询结果
 */
export const audioService = {
  
  // --- 1. 核心：提交任务 (Submit Task) ---
  async submitTask(action: string, payload: any, config: ServiceConfig) {
    console.log(`[AudioService] Submitting ${action}...`);
    
    const { data, error } = await supabase.functions.invoke('audio-processor', {
      body: { action, payload, config }
    });

    if (error) {
        console.error("Audio Proxy Invocation Error:", error);
        throw new Error(error.message || "Failed to invoke audio service");
    }

    if (!data.success) {
        throw new Error(data.error || "Audio service returned error");
    }

    // 兼容后端返回格式：
    // 1. 直接返回结果 (同步任务)
    if (data.result) return { isAsync: false, result: data.result };
    
    // 2. 返回任务 ID (异步任务)
    // 后端可能返回 { taskId: "..." } 或 { data: { task_id: "..." } }
    const taskId = data.taskId || data.data?.task_id;
    if (taskId) return { isAsync: true, taskId };

    // 3. Fallback
    return { isAsync: false, result: data };
  },

  // --- 2. 核心：智能轮询 (Poll Result) ---
  async pollResult(taskId: string, timeoutMs: number = 60000): Promise<any> {
    const start = Date.now();
    
    while (Date.now() - start < timeoutMs) {
      const { data, error } = await supabase
        .from('async_tasks')
        .select('*')
        .eq('id', taskId)
        .single();
      
      // 忽略暂时的网络错误或查不到记录（任务可能还没写入）
      if (data) {
        if (data.status === 'completed') {
            return data.result;
        }
        if (data.status === 'failed') {
            throw new Error(data.error || "Task processing failed");
        }
      }
      
      // 等待 2 秒后重试
      await new Promise(r => setTimeout(r, 2000));
    }
    
    throw new Error("Task timed out. Please check back later.");
  },

  // --- 3. 业务封装方法 (Business Methods) ---

  /**
   * 提取字幕 (Extract Subtitles)
   * 优先使用 Google Gemini，否则使用 Custom Whisper
   * 
   * @param context (可选) 包含 script, characters 等上下文信息，用于辅助 AI 识别角色
   */
  async extractSubtitles(audioBase64: string, appSettings: AppSettings, context?: { script?: string, characters?: {name: string, id: string}[] }) {
    // 自动选择 Provider
    const provider = appSettings.scriptConfig.provider === 'google' ? 'google' : 'custom';
    
    const config: ServiceConfig = {
        provider: provider,
        apiKey: provider === 'google' ? appSettings.providers.google.apiKey : appSettings.providers.customScript?.apiKey,
        baseUrl: provider === 'custom' ? appSettings.providers.customScript?.baseUrl : undefined,
        modelName: provider === 'google' ? 'gemini-2.5-flash' : 'whisper-1' // Updated to 2.5-flash
    };

    // REMOVED STRICT CHECK: Allow server-side Env Var fallback (GOOGLE_API_KEY or ZHENZHEN_API_KEY)
    // if (!config.apiKey) throw new Error("Missing API Key for Subtitles (Script/Google)");

    const payload = { 
        audioBase64,
        context: context || {} 
    };

    const response = await this.submitTask('extract_subtitles', payload, config);
    
    if (response.isAsync && response.taskId) {
        return await this.pollResult(response.taskId);
    }
    return response.result;
  },

  /**
   * 音频分离 (Separate Audio)
   * 通常用于提取人声 (Vocal) 和伴奏 (BGM)
   */
  async separateAudio(videoUrl: string, appSettings: AppSettings) {
    // 通常使用 Custom Provider (因 Gemini 不支持分离)
    const config: ServiceConfig = {
        provider: 'custom',
        apiKey: appSettings.providers.customVideo?.apiKey || '',
        baseUrl: appSettings.providers.customVideo?.baseUrl || '',
        isZhenzhen: appSettings.providers.customVideo?.isZhenzhen
    };

    // REMOVED STRICT CHECK: allow backend to use REPLICATE_API_TOKEN env var if client key is missing.
    // if (!config.apiKey) throw new Error("Missing API Key for Audio Separation (Custom Video Provider)");

    const response = await this.submitTask('separate_tracks', { videoUrl }, config);
    
    if (response.isAsync && response.taskId) {
        return await this.pollResult(response.taskId, 120000); // 2分钟超时
    }
    return response.result; // { vocal: url, bgm: url }
  },

  /**
   * 声音克隆 (Clone Voice)
   * 注册一个新的声音模型 ID
   */
  async cloneVoice(referenceAudioUrl: string, name: string, appSettings: AppSettings) {
    const config: ServiceConfig = {
        provider: 'custom',
        apiKey: appSettings.providers.customScript?.apiKey || '',
        baseUrl: appSettings.providers.customScript?.baseUrl || ''
    };

    // REMOVED STRICT CHECK: Allow server-side Env Var fallback
    // if (!config.apiKey) throw new Error("Missing API Key for Voice Cloning");

    const response = await this.submitTask('clone_voice', { referenceAudioUrl, name }, config);
    
    if (response.isAsync && response.taskId) {
        // Increase timeout to 5 minutes (300s) for Replicate/GPU tasks
        return await this.pollResult(response.taskId, 300000);
    }
    return response.result; // { voice_id: string }
  },

  /**
   * 合成音频并替换视频音轨 (Merge Audio & Replace Video Track)
   */
  async mergeVideoAudio(
      videoUrl: string, 
      subtitles: SubtitleItem[], 
      backgroundTrackUrl: string | undefined, 
      appSettings: AppSettings
  ) {
      // Use Custom Provider for FFmpeg/Remux tasks
      const config: ServiceConfig = {
          provider: 'custom',
          apiKey: appSettings.providers.customVideo?.apiKey || '',
          baseUrl: appSettings.providers.customVideo?.baseUrl || '',
          isZhenzhen: appSettings.providers.customVideo?.isZhenzhen
      };

      // Construct Dubs Payload
      const dubs = subtitles
          .filter(s => s.dubAudioUrl)
          .map(s => ({
              url: s.dubAudioUrl,
              start: s.startTime,
              end: s.endTime,
              volume: 1.0 // Default volume
          }));

      const payload = {
          videoUrl,
          backgroundUrl: backgroundTrackUrl,
          dubs
      };

      const response = await this.submitTask('merge_video_audio', payload, config);

      if (response.isAsync && response.taskId) {
          return await this.pollResult(response.taskId, 180000); // 3 minutes timeout
      }
      return response.result; // { videoUrl: string }
  }
};