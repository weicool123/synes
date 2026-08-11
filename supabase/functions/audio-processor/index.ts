import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// --- Helper: 原生 Fetch ---
async function executeRequest(url: string, options: any) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`API Error ${res.status}: ${txt}`);
  }
  return await res.json();
}

// --- 1. Gemini: 提取字幕 (多模态) ---
async function callGeminiSubtitles(apiKey: string, base64Audio: string, context?: { script?: string, characters?: {name: string, id: string}[] }) {
  // Update to gemini-2.5-flash
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  
  // Construct Context String
  let contextInfo = "";
  if (context) {
      if (context.script) contextInfo += `\nScript/Prompt Context: "${context.script}"`;
      if (context.characters && context.characters.length > 0) {
          contextInfo += `\nCharacter List: ${JSON.stringify(context.characters)}`;
      }
  }

  // Gemini 2.5 Flash 能够直接处理音频 token
  const prompt = `Listen to this audio carefully. Transcribe the spoken dialogue into a strict JSON array of objects.
  
  ${contextInfo ? `CONTEXT INFORMATION:${contextInfo}\n` : ''}

  Format: [{"id": "1", "startTime": 0.0, "endTime": 1.5, "text": "Hello", "speaker": "Speaker 1"}]. 
  
  Rules:
  1. Timestamps must be in seconds (float).
  2. "text" should be the exact spoken words.
  3. "speaker" field:
     - IF context characters are provided, you MUST try to match the voice/dialogue to a character from the list based on the Script Context.
     - Return the Character's 'id' (e.g. "char_123") as the speaker value if a match is found.
     - If no match or ambiguous, use "Speaker A", "Speaker B" etc.
  4. Output ONLY the JSON array, no markdown formatting.`;
  
  const body = {
    contents: [{
      parts: [
        { text: prompt },
        { inlineData: { mimeType: "audio/mp3", data: base64Audio } }
      ]
    }]
  };
  
  const data = await executeRequest(url, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body) });
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
  
  try {
    // 尝试提取 JSON
    const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/) || text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
        return JSON.parse(jsonMatch[1] || jsonMatch[0]);
    }
    // 假如返回不是标准 JSON，尝试宽松解析
    return JSON.parse(text);
  } catch (e) { 
      console.error("Gemini Subtitle Parse Error:", text);
      return []; 
  }
}

// --- 2. Custom API: 通用调用 (GPT-SoVITS / Demucs / Whisper) ---
async function callCustomAPI(apiKey: string, baseUrl: string, endpoint: string, body: any) {
  let url = baseUrl.trim().replace(/\/$/, "");
  if (!url.startsWith("http")) url = `https://${url}`;
  // 移除 v1 后缀以防重复拼接，视具体 API 而定，这里假设传入的 baseUrl 是根地址
  if (url.endsWith("/v1")) url = url.slice(0, -3);
  
  return await executeRequest(`${url}${endpoint}`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

// --- 3. Replicate API: 音频分离 (Demucs) ---
async function callReplicate(apiToken: string, audioUrl: string) {
  // cjwbw/demucs [Updated Version]
  const modelVersion = "25a173108cff36ef9f80f854c162d01df9e6528be175794b81158fa03836d953";
  
  const startRes = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      "Authorization": `Token ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      version: modelVersion,
      input: {
        audio: audioUrl,
        // CORRECTED based on docs:
        // Use 'stem' parameter to isolate one track vs the rest.
        // stem: "vocals" will produce 'vocals' output and 'other' (accompaniment) output.
        stem: "vocals", 
        model_name: "htdemucs", // Optional: explicit model selection
        mp3_bitrate: 320
      }
    })
  });

  if (!startRes.ok) {
      const txt = await startRes.text();
      throw new Error(`Replicate Start Error: ${txt}`);
  }
  const startData = await startRes.json();
  
  let prediction = startData;
  const getUrl = startData.urls.get;

  // Simple Polling
  while (prediction.status !== "succeeded" && prediction.status !== "failed" && prediction.status !== "canceled") {
    await new Promise(r => setTimeout(r, 2000));
    const checkRes = await fetch(getUrl, {
      headers: { "Authorization": `Token ${apiToken}` }
    });
    if (!checkRes.ok) throw new Error("Replicate Polling Error");
    prediction = await checkRes.json();
  }

  if (prediction.status === "failed" || prediction.status === "canceled") {
      throw new Error(`Replicate separation failed: ${prediction.error}`);
  }

  // Demucs 'stem' mode output mapping:
  // When input stem="vocals":
  // prediction.output.vocals -> The isolated vocals
  // prediction.output.other  -> The rest (Accompaniment/Background)
  return {
    vocal: prediction.output?.vocals,
    bg: prediction.output?.other || prediction.output?.no_vocals // 'other' is the standard field for the remainder
  };
}

// --- 4. Replicate API: 声音克隆/TTS (IndexTTS-2) ---
async function callReplicateTTS(apiToken: string, text: string, speakerUrl: string) {
  // IndexTTS-2 Model Version
  const modelVersion = "b219b0f22f95fd97cb2c8e3bbea6827a450a7fff05674c996d83171d70b3f685";
  
  console.log(`[IndexTTS-2] Cloning voice from: ${speakerUrl}`);

  const startRes = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      "Authorization": `Token ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      version: modelVersion,
      input: {
        // 1. 核心参数
        text: text,             // 直接输入中文即可，模型会自动识别
        speaker_audio: speakerUrl, // 参考音频URL
        
        // 2. 情感控制 (可选高级玩法)
        // 将参考音频作为情感参考，使生成的语音模仿原声的情绪
        emotion_audio: speakerUrl, 
        emotion_scale: 1.0,     // 情感强度 (0-1)
        randomize_emotion: false,

        // 3. 生成参数
        top_p: 0.8,
        temperature: 0.8,
        max_mel_tokens: 1500
      }
    })
  });

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(`IndexTTS-2 Error: ${errText}`);
  }

  const startData = await startRes.json();
  const getUrl = startData.urls.get;
  
  // 轮询直到完成
  let prediction = startData;
  let attempts = 0;

  while (prediction.status !== "succeeded" && prediction.status !== "failed" && prediction.status !== "canceled") {
    if (attempts++ > 120) throw new Error("IndexTTS task timed out"); // 4分钟超时
    await new Promise(r => setTimeout(r, 2000));
    const checkRes = await fetch(getUrl, { headers: { "Authorization": `Token ${apiToken}` } });
    prediction = await checkRes.json();
  }

  if (prediction.status !== "succeeded") {
    throw new Error(`IndexTTS failed: ${prediction.error}`);
  }

  console.log("[IndexTTS] Success:", prediction.output);

  // IndexTTS-2 在 Replicate 上返回的是一个 URI 字符串 (output 是音频 URL)
  return { audio_url: prediction.output };
}

// --- 主逻辑: 异步任务处理 ---
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { action, payload, config } = await req.json();
    const taskId = crypto.randomUUID();

    // 立即响应 TaskID，防止前端超时
    const backgroundTask = async () => {
      // @ts-ignore
      const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      let result = null;

      try {
        console.log(`[Task ${taskId}] Processing ${action}...`);
        
        // Config Handling
        // @ts-ignore
        const googleKey = config?.apiKey || Deno.env.get('GOOGLE_API_KEY'); 
        // @ts-ignore
        const customKey = config?.apiKey || Deno.env.get('ZHENZHEN_API_KEY');
        // @ts-ignore
        const replicateToken = Deno.env.get('REPLICATE_API_TOKEN');
        // @ts-ignore
        const customBase = config?.baseUrl || Deno.env.get('ZHENZHEN_BASE_URL') || '';

        // === A. 字幕提取 (Extract Subtitles) ===
        if (action === 'extract_subtitles') {
          if (config?.provider === 'google' && googleKey) {
            // Remove header if present in base64
            const cleanBase64 = payload.audioBase64.replace(/^data:audio\/[a-z]+;base64,/, "");
            const context = payload.context || {};
            result = await callGeminiSubtitles(googleKey, cleanBase64, context);
          } else {
             if(!customKey) throw new Error("Missing Custom API Key for subtitles");
             // Fallback to Whisper or similar
             // Note: Standard Whisper API usually doesn't support context-based speaker ID nicely
             result = await callCustomAPI(customKey, customBase, '/v1/audio/transcriptions', {
               file: payload.audioBase64, // Custom API likely expects file upload or base64
               model: "whisper-1", 
               response_format: "verbose_json",
               timestamp_granularities: ["segment"]
             });
             // Normalize result to SubtitleItem format if needed
             if (result.segments) {
                 result = result.segments.map((s: any, idx: number) => ({
                     id: String(idx),
                     startTime: s.start,
                     endTime: s.end,
                     text: s.text
                 }));
             }
          }
        } 
        
        // === B. 音频分离 (Separate Tracks) ===
        else if (action === 'separate_tracks') {
             const audioUrl = payload.videoUrl || payload.audioUrl;

             if (replicateToken) {
                 console.log("Using Replicate for separation...");
                 result = await callReplicate(replicateToken, audioUrl);
             } else {
                 if(!customKey) throw new Error("Separation requires Replicate Token or Custom API Key");
                 // 假设 Custom API 有一个 UVR5/Demucs 封装接口
                 result = await callCustomAPI(customKey, customBase, '/v1/audio/separate', {
                   audio_url: audioUrl, 
                   model: "uvr5-demucs"
                 });
             }
        }
        
        // === C. 声音克隆 (Clone Voice - Registration) ===
        else if (action === 'clone_voice') {
          // Changed: Prioritize Replicate if token exists, ignoring presence of customKey.
          // This fixes issues where customKey (default fallback) forces a path that doesn't support cloning.
          if (replicateToken) {
              console.log("[Clone] Using Replicate Zero-shot strategy");
              result = { voice_id: payload.referenceAudioUrl };
          } else {
              if(!customKey) throw new Error("Cloning requires Custom API Key or Replicate Token");
              result = await callCustomAPI(customKey, customBase, '/v1/audio/clone', {
                audio_url: payload.referenceAudioUrl,
                name: payload.name
              });
          }
        }

        // === D. 局部配音 (Dubbing Segment - TTS) ===
        else if (action === 'dubbing_segment') {
            const { text, voiceId } = payload;
            
            if (replicateToken) {
                // 如果 voiceId 是 URL (IndexTTS 逻辑)，直接调用 Replicate
                if (voiceId.startsWith('http')) {
                    const ttsRes = await callReplicateTTS(replicateToken, text, voiceId);
                    result = ttsRes.audio_url; // 直接返回音频 URL 字符串
                } 
                // Don't error immediately if not URL, fall through to Custom API attempt
            }
            
            // 如果 Replicate 没处理（比如 voiceId 不是 URL 或者是 ID），且有 Custom Key，尝试 Custom API
            if (!result && customKey) {
                 const apiRes = await callCustomAPI(customKey, customBase, '/v1/audio/tts', {
                    text: text,
                    voice_id: voiceId
                 });
                 result = apiRes.audio_url || apiRes.url || apiRes;
            }
            
            if (!result) throw new Error("Dubbing failed: No valid provider configured or invalid Voice ID.");
        }

        // === E. 合成视频音轨 (Merge Audio & Video) ===
        else if (action === 'merge_video_audio') {
            const { videoUrl, backgroundUrl, dubs } = payload;
            
            // This requires a backend processing capability (FFmpeg).
            // We assume the Custom API has an endpoint `/v1/video/merge_audio` that handles this.
            if (!customKey) throw new Error("Merging audio requires Custom API Key (Backend processing)");
            
            const apiRes = await callCustomAPI(customKey, customBase, '/v1/video/merge_audio', {
                video_url: videoUrl,
                background_url: backgroundUrl,
                dubs: dubs // Array of { url, start, end, volume }
            });
            
            // Expected output: { videoUrl: "..." }
            if (apiRes.video_url || apiRes.url) {
                result = { videoUrl: apiRes.video_url || apiRes.url };
            } else if (apiRes.task_id || apiRes.id) {
                // Handle async upstream task if returned
                // Since this proxy is already async, we can just return this result and let frontend poll proxy
                // Or implement sub-polling here. For simplicity, return raw result.
                result = apiRes; 
            } else {
                throw new Error("Custom API did not return a video URL for merge");
            }
        }

        // 成功写库
        await supabase.from('async_tasks').insert({ id: taskId, status: 'completed', result });
        console.log(`[Task ${taskId}] Completed Successfully`);

      } catch (e: any) {
        console.error(`Task Failed: ${e.message}`);
        await supabase.from('async_tasks').insert({ id: taskId, status: 'failed', error: e.message });
      }
    };

    // @ts-ignore
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) {
        // @ts-ignore
        EdgeRuntime.waitUntil(backgroundTask());
    } else {
        backgroundTask();
    }

    return new Response(JSON.stringify({ 
        success: true, 
        data: { 
            task_id: taskId, 
            status: 'processing',
            is_proxy_task: true 
        } 
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
