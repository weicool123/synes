
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { S3Client } from "https://deno.land/x/s3_lite_client@0.6.1/mod.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Fix for Deno global types
declare const Deno: any;
declare const EdgeRuntime: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// System R2 Config for PUBLIC BUCKET (temp-video-upload)
const R2_PUBLIC_CONFIG = {
    ACCOUNT_ID: Deno.env.get('CLOUDFLARE_R2_ACCOUNT_ID') || '',
    ACCESS_KEY_ID: Deno.env.get('CLOUDFLARE_R2_ACCESS_KEY_ID') || '',
    SECRET_ACCESS_KEY: Deno.env.get('CLOUDFLARE_R2_SECRET_ACCESS_KEY') || '',
    BUCKET_NAME: Deno.env.get('CLOUDFLARE_R2_BUCKET_NAME') || '', 
    PUBLIC_DOMAIN: Deno.env.get('CLOUDFLARE_R2_PUBLIC_DOMAIN') || ''
};

// System R2 Config for PRIVATE BUCKET (synes-assets)
// Using standard R2 env vars shared with r2-presign function
const R2_PRIVATE_CONFIG = {
    ENDPOINT: Deno.env.get('R2_ENDPOINT') || '',
    ACCESS_KEY_ID: Deno.env.get('R2_ACCESS_KEY_ID') || '',
    SECRET_ACCESS_KEY: Deno.env.get('R2_SECRET_ACCESS_KEY') || '',
    BUCKET_NAME: Deno.env.get('R2_BUCKET_NAME') || ''
};

// 辅助：Base64 转 Blob (Deno 环境)
function base64ToBlob(base64: string): Blob {
    const parts = base64.split(';base64,');
    const contentType = parts[0].split(':')[1] || 'image/png';
    const raw = atob(parts[1]);
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
    }
    return new Blob([uInt8Array], { type: contentType });
}

// 智能切分文本 (Smart Split)
function chunkText(text: string, size: number): string[] {
    const chunks: string[] = [];
    let remaining = text;

    while (remaining.length > 0) {
        const trimmed = remaining.trim();
        if (trimmed.length === 0) break;
        
        if (trimmed.length <= size) {
            chunks.push(trimmed);
            break;
        }

        let splitIndex = -1;
        const terminators = ['。', '！', '？', '!', '?', '\n'];
        const secondary = ['.', ';', '；', ',', '，'];

        for (let i = Math.min(size, remaining.length) - 1; i >= Math.floor(size * 0.7); i--) {
            if (terminators.includes(remaining[i])) {
                splitIndex = i + 1;
                break;
            }
        }

        if (splitIndex === -1) {
            const limit = Math.min(remaining.length, Math.floor(size * 1.2));
            for (let i = size; i < limit; i++) {
                if (terminators.includes(remaining[i])) {
                    splitIndex = i + 1;
                    break;
                }
            }
        }

        if (splitIndex === -1) {
             for (let i = Math.min(size, remaining.length) - 1; i >= Math.floor(size * 0.6); i--) {
                if (secondary.includes(remaining[i])) {
                    splitIndex = i + 1;
                    break;
                }
            }
        }

        if (splitIndex === -1) {
            splitIndex = size;
        }

        const chunk = remaining.slice(0, splitIndex).trim();
        if (chunk.length > 0) {
            chunks.push(chunk);
        }
        
        remaining = remaining.slice(splitIndex);
    }
    return chunks;
}

// 通用 Fetch 包装器
async function fetchGoogle(url: string, apiKey: string, body: any) {
  const response = await fetch(`${url}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) {
    const errorMsg = data.error?.message || response.statusText;
    console.error("Google API Error Details:", JSON.stringify(data));
    throw new Error(`Google API Error (${response.status}): ${errorMsg}`);
  }
  return data;
}

// UPDATED: Support FormData
async function fetchCustom(url: string, apiKey: string, body: any, method: string = 'POST') {
  const cleanUrl = url.replace(/\/$/, '');
  
  const options: any = {
    method: method,
    headers: { 
        'Authorization': `Bearer ${apiKey}`
    }
  };

  if (method === 'POST' && body) {
      if (body instanceof FormData) {
          options.body = body;
      } else {
          options.headers['Content-Type'] = 'application/json';
          options.body = JSON.stringify(body);
      }
  }
  
  try {
      const response = await fetch(cleanUrl, options);
      const text = await response.text();
      let data;
      try {
          data = JSON.parse(text);
      } catch (e) {
          data = { error: { message: text || response.statusText } };
      }

      if (!response.ok) {
        const errorMsg = data.error?.message || JSON.stringify(data) || response.statusText;
        console.error(`[Proxy] Upstream Error (${response.status}) at ${cleanUrl}:`, errorMsg);
        throw new Error(`Custom API Error (${response.status}): ${errorMsg}`);
      }
      return data;
  } catch (error: any) {
      console.error(`[Proxy] Fetch Error at ${cleanUrl}:`, error);
      throw error;
  }
}

// --- Helper: Transfer External URL to Private R2 ---
async function transferToPrivateStorage(url: string, authHeader: string): Promise<string> {
    console.log(`[Transfer] Starting transfer for: ${url.substring(0, 50)}...`);
    
    // 1. Validate Auth & Get User ID
    const supabaseClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !user) throw new Error('Unauthorized: Cannot transfer file without valid user session');

    // 2. Fetch External Content
    const externalRes = await fetch(url);
    if (!externalRes.ok) throw new Error(`Failed to fetch external URL: ${externalRes.status}`);
    
    const contentType = externalRes.headers.get('content-type') || 'application/octet-stream';
    const contentLengthStr = externalRes.headers.get('content-length');
    const contentLength = contentLengthStr ? parseInt(contentLengthStr) : undefined;
    const stream = externalRes.body;
    if (!stream) throw new Error("Response body is empty");

    // 3. Determine File Extension
    let ext = 'bin';
    if (contentType.includes('video')) ext = 'mp4';
    else if (contentType.includes('image')) ext = 'png';
    else if (contentType.includes('audio')) ext = 'wav';
    
    // 4. Generate Key
    const finalKey = `${user.id}/generated/${Date.now()}_${crypto.randomUUID()}.${ext}`;

    // 5. Configure S3 Private
    let host = R2_PRIVATE_CONFIG.ENDPOINT.replace(/^https?:\/\//, '');
    if (host.endsWith('/')) host = host.slice(0, -1);

    const s3 = new S3Client({
        endPoint: host,
        port: 443,
        useSSL: true,
        region: "auto",
        accessKey: R2_PRIVATE_CONFIG.ACCESS_KEY_ID,
        secretKey: R2_PRIVATE_CONFIG.SECRET_ACCESS_KEY,
        bucket: R2_PRIVATE_CONFIG.BUCKET_NAME,
        pathStyle: true 
    });

    // 6. Upload
    const uploadOptions: any = { contentType };
    if (contentLength) {
        uploadOptions.contentLength = contentLength;
        uploadOptions.headers = { 'Content-Length': String(contentLength) };
    }

    await s3.putObject(finalKey, stream, uploadOptions);
    console.log(`[Transfer] Success: ${finalKey}`);
    
    return finalKey;
}

// --- 通用异步任务处理器 (Generic Async Wrapper) ---
async function handleAsyncExecution(logic: () => Promise<any>): Promise<Response> {
    const proxyTaskId = crypto.randomUUID();
    
    const backgroundWork = async () => {
        const supabaseClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        );

        try {
            console.log(`[Background] Task ${proxyTaskId} started.`);
            const result = await logic();
            console.log(`[Background] Task ${proxyTaskId} completed.`);
            
            await supabaseClient.from('async_tasks').insert({
                id: proxyTaskId,
                status: 'completed',
                result: result
            });
        } catch (e: any) {
            console.error(`[Background] Task ${proxyTaskId} failed:`, e);
            await supabaseClient.from('async_tasks').insert({
                id: proxyTaskId,
                status: 'failed',
                error: e.message
            });
        }
    };

    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) {
        EdgeRuntime.waitUntil(backgroundWork());
    } else {
        backgroundWork();
    }

    return new Response(JSON.stringify({ 
        success: true, 
        data: { 
            task_id: proxyTaskId, 
            status: 'processing',
            is_proxy_task: true 
        } 
    }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    const { action, payload, config } = await req.json();
    
    let apiKey = config?.apiKey;
    if (action !== 'get_upload_url' && action !== 'save_url_to_r2' && !apiKey) {
        if (config.provider === 'google') {
            apiKey = Deno.env.get('GOOGLE_API_KEY');
        } else if (config.provider === 'custom') {
            apiKey = Deno.env.get('ZHENZHEN_API_KEY') || Deno.env.get('CUSTOM_API_KEY');
        }
    }

    // --- 0. 获取公共上传地址 (Get Upload URL for Public Bucket) ---
    if (action === 'get_upload_url') {
        const { filename, fileType } = payload;
        if (!filename) throw new Error("Filename is required");

        // Use Public Bucket Credentials (CLOUDFLARE_R2_ prefix)
        const s3 = new S3Client({
            endPoint: `${R2_PUBLIC_CONFIG.ACCOUNT_ID}.r2.cloudflarestorage.com`,
            port: 443,
            useSSL: true,
            region: "auto",
            accessKey: R2_PUBLIC_CONFIG.ACCESS_KEY_ID,
            secretKey: R2_PUBLIC_CONFIG.SECRET_ACCESS_KEY,
            bucket: R2_PUBLIC_CONFIG.BUCKET_NAME,
            pathStyle: true 
        });

        const key = `${Date.now()}_${filename.replace(/\s+/g, '_')}`;
        const uploadUrl = await s3.getPresignedUrl("PUT", key, { expiresIn: 3600 });
        const publicUrl = `${R2_PUBLIC_CONFIG.PUBLIC_DOMAIN.replace(/\/$/, '')}/${key}`;

        return new Response(JSON.stringify({ success: true, data: { uploadUrl, publicUrl, key } }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    // --- 0.1 服务器端转存 (Server-side Transfer to R2 - Streaming Optimized) ---
    else if (action === 'save_url_to_r2') {
        const { url, path, bucketType } = payload;
        if (!url) throw new Error("URL is required");

        // Logic reused in transferToPrivateStorage but kept here for explicit calls
        let s3: S3Client;
        let finalKey = path || `transfers/${Date.now()}_${crypto.randomUUID()}.bin`;

        // 1. Fetch from external source
        const externalRes = await fetch(url);
        if (!externalRes.ok) throw new Error(`Failed to fetch external URL: ${externalRes.status}`);
        
        const contentType = externalRes.headers.get('content-type') || 'application/octet-stream';
        const contentLengthStr = externalRes.headers.get('content-length');
        const contentLength = contentLengthStr ? parseInt(contentLengthStr) : undefined;
        
        const stream = externalRes.body;
        if (!stream) throw new Error("Response body is empty");

        // 2. Configure S3 Client based on bucketType
        if (bucketType === 'private') {
             if (!authHeader) throw new Error('Missing Authorization header for private upload');
             
             const supabaseClient = createClient(
                Deno.env.get('SUPABASE_URL') ?? '',
                Deno.env.get('SUPABASE_ANON_KEY') ?? '',
                { global: { headers: { Authorization: authHeader } } }
             );
             const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
             if (authError || !user) throw new Error('Unauthorized: Invalid Token');

             finalKey = `${user.id}/${path}`;

             let host = R2_PRIVATE_CONFIG.ENDPOINT.replace(/^https?:\/\//, '');
             if (host.endsWith('/')) host = host.slice(0, -1);

             s3 = new S3Client({
                endPoint: host,
                port: 443,
                useSSL: true,
                region: "auto",
                accessKey: R2_PRIVATE_CONFIG.ACCESS_KEY_ID,
                secretKey: R2_PRIVATE_CONFIG.SECRET_ACCESS_KEY,
                bucket: R2_PRIVATE_CONFIG.BUCKET_NAME,
                pathStyle: true 
             });
        } else {
             // Default: Public Bucket
             s3 = new S3Client({
                endPoint: `${R2_PUBLIC_CONFIG.ACCOUNT_ID}.r2.cloudflarestorage.com`,
                port: 443,
                useSSL: true,
                region: "auto",
                accessKey: R2_PUBLIC_CONFIG.ACCESS_KEY_ID,
                secretKey: R2_PUBLIC_CONFIG.SECRET_ACCESS_KEY,
                bucket: R2_PUBLIC_CONFIG.BUCKET_NAME,
                pathStyle: true 
            });
        }

        if (!finalKey) {
             let ext = 'bin';
             if (contentType.includes('video')) ext = 'mp4';
             else if (contentType.includes('image')) ext = 'png';
             else if (contentType.includes('audio')) ext = 'wav';
             finalKey = `transfers/${Date.now()}_${crypto.randomUUID()}.${ext}`;
        }

        const uploadOptions: any = { contentType };
        if (contentLength) {
            uploadOptions.contentLength = contentLength;
            uploadOptions.headers = { 'Content-Length': String(contentLength) };
        }

        await s3.putObject(finalKey, stream, uploadOptions);

        return new Response(JSON.stringify({ success: true, data: { key: finalKey } }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    // --- 1. 剧本分析 (Script Analysis) - ASYNC ---
    else if (action === 'analyze_script') {
        return handleAsyncExecution(async () => {
            const { script, language, analysisRules } = payload;
            const splitRule = analysisRules?.sceneSplitRule || '';
            const match = splitRule.match(/(\d+)\s*(?:个)?(?:字|words?|chars?)/i);
            
            let processedScriptInput = `Script:\n${script}`;
            let strictInstructions = "";

            if (match) {
                const chunkSize = parseInt(match[1], 10);
                if (!isNaN(chunkSize) && chunkSize > 0) {
                    const chunks = chunkText(script, chunkSize);
                    const segmentedText = chunks.map((c, i) => `[SEGMENT_${i + 1}]:\n"${c}"`).join('\n\n');
                    processedScriptInput = `I have pre-split the script into ${chunks.length} segments based on strict length requirements.\n\n${segmentedText}`;
                    strictInstructions = `
                    [CRITICAL INSTRUCTION - READ CAREFULLY]:
                    1. The script provided is pre-split into tags like [SEGMENT_X].
                    2. You MUST generate EXACTLY ONE JSON scene object for EACH [SEGMENT_X].
                    3. The 'scriptText' field for Scene X must contain the content of [SEGMENT_X].
                    4. DO NOT merge segments. DO NOT split segments further.
                    5. Total scenes in output JSON MUST equal ${chunks.length}.
                    `;
                }
            }

            const systemPrompt = `You are a professional film director AI. 
            Language: ${language === 'zh' ? 'Chinese' : 'English'}.
            Task: Analyze the script into video shots (JSON) adhering STRICTLY to the Global Director Rules.

            [GLOBAL DIRECTOR RULES - HIGHEST PRIORITY]:
            
            1. SCENE SPLITTING STRATEGY (CRITICAL): 
            "${analysisRules?.sceneSplitRule || 'Standard logical cuts'}"
            ${strictInstructions}

            2. CHARACTER VISUALS: 
            "${analysisRules?.characterRule || 'Extract main characters with visual details'}"

            3. LOCATION/ENVIRONMENT (NEW):
            "${analysisRules?.locationRule || 'Extract key locations with atmospheric descriptions'}"

            4. VISUAL PROMPT STYLE: 
            "${analysisRules?.visualPromptRule || 'Detailed, cinematic descriptions'}"
            
            ${analysisRules?.characterVideoRule ? `5. CHARACTER CAMEO/VIDEO: ${analysisRules.characterVideoRule}` : ''}
            
            Output strictly valid JSON with this structure: 
            { 
            "context": { 
                "globalSetting": "string", 
                "characters": [{ "id": "string", "name": "string", "description": "string", "introLine": "string" }],
                "locations": [{ "id": "string (unique)", "name": "string", "description": "string" }]
            }, 
            "scenes": [{ "scriptText": "string", "visualPrompt": "string", "duration": number, "speaker": "string", "locationIds": ["string (reference to context.locations.id)"] }] 
            }`;

            let resultData;
            if (config.provider === 'custom') {
                const baseUrl = config.baseUrl || 'https://api.openai.com/v1';
                const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
                
                const body = {
                    model: config.modelName,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: processedScriptInput }
                    ],
                    response_format: { type: "json_object" }
                };
                
                const json = await fetchCustom(url, apiKey, body);
                resultData = JSON.parse(json.choices[0].message.content);
            } else {
                const modelName = config.modelName || 'gemini-1.5-flash';
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
                const result = await fetchGoogle(url, apiKey, {
                    contents: [{ 
                        parts: [
                            { text: systemPrompt },
                            { text: processedScriptInput }
                        ]
                    }],
                    generationConfig: { response_mime_type: "application/json" }
                });
                
                if (!result.candidates?.[0]?.content?.parts?.[0]?.text) {
                    throw new Error("Analysis failed: Empty response from model.");
                }
                
                const text = result.candidates[0].content.parts[0].text;
                try {
                    resultData = JSON.parse(text);
                } catch (e) {
                    const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/) || text.match(/\{[\s\S]*\}/);
                    if (jsonMatch) {
                        resultData = JSON.parse(jsonMatch[1] || jsonMatch[0]);
                    } else {
                        throw new Error("Failed to parse JSON response.");
                    }
                }
            }
            return resultData;
        });
    }

    // --- 2. 图片生成 (Image Generation) - ASYNC ---
    else if (action === 'generate_image') {
        return handleAsyncExecution(async () => {
            const { prompt, aspectRatio, characterReferenceImages, locationReferenceImages } = payload;
            let resultData;

            if (config.provider === 'custom') {
                const baseUrl = config.baseUrl || 'https://api.openai.com/v1';
                const isNanoBanana = config.modelName?.toLowerCase().includes('nano-banana');
                
                if (isNanoBanana && characterReferenceImages && characterReferenceImages.length > 0) {
                    // ... (Nano Banana Logic remains similar for legacy support) ...
                    const url = `${baseUrl.replace(/\/$/, '')}/images/edits`;
                    const formData = new FormData();
                    formData.append('model', config.modelName);
                    formData.append('prompt', prompt);
                    formData.append('response_format', 'b64_json');
                    formData.append('aspect_ratio', aspectRatio || '16:9');
                    
                    if (config.modelName.toLowerCase().includes('nano-banana-2')) {
                        formData.append('image_size', '1K'); 
                    }

                    for (const b64 of characterReferenceImages) {
                        const blob = base64ToBlob(b64);
                        formData.append('image', blob, 'ref.png');
                    }

                    const result = await fetchCustom(url, apiKey, formData);
                    
                    if (result.data && result.data[0]) {
                        const item = result.data[0];
                        if (item.b64_json) {
                            let cleanB64 = item.b64_json.replace(/[\r\n\s]+/g, '');
                            if (!cleanB64.startsWith('data:image')) cleanB64 = `data:image/png;base64,${cleanB64}`;
                            resultData = { base64: cleanB64 };
                        } else if (item.url) {
                            resultData = { url: item.url };
                        }
                    }
                } else {
                    // ... (Standard OpenAI/Custom Image Gen Logic) ...
                    let path = '/images/generations';
                    const url = `${baseUrl.replace(/\/$/, '')}${path}`;
                    let size = "1024x1024";
                    if (aspectRatio === '16:9') size = "1792x1024"; 
                    else if (aspectRatio === '9:16') size = "1024x1792";
                    else if (aspectRatio === '4:3') size = "1024x768";
                    else if (aspectRatio === '3:4') size = "768x1024";
                    const body: any = {
                        model: config.modelName,
                        prompt: prompt,
                        n: 1,
                        size: size, 
                        response_format: "b64_json"
                    };
                    if (aspectRatio) body.aspect_ratio = aspectRatio;
                    const result = await fetchCustom(url, apiKey, body);
                    if (result.data && result.data.length > 0) {
                        const item = result.data[0];
                        if (item.b64_json) {
                            let cleanB64 = item.b64_json.replace(/[\r\n\s]+/g, '');
                            if (!cleanB64.startsWith('data:image')) cleanB64 = `data:image/png;base64,${cleanB64}`;
                            resultData = { base64: cleanB64 };
                        } else if (item.url) {
                            resultData = { url: item.url };
                        }
                    } 
                }
                if (!resultData) throw new Error("No image data returned from Custom API.");
            } else {
                // GOOGLE GEMINI / IMAGEN LOGIC
                let modelName = config.modelName || 'imagen-3.0-generate-001';
                if (modelName === 'gemini-3-pro-image') modelName = 'gemini-3-pro-image-preview';
                
                if (modelName.toLowerCase().includes('gemini')) {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
                    let safeAspectRatio = aspectRatio;
                    if (!["1:1", "3:4", "4:3", "9:16", "16:9"].includes(safeAspectRatio)) safeAspectRatio = '16:9';
                    
                    // --- INTERLEAVED PROMPTING CONSTRUCTION ---
                    const parts: any[] = [];

                    // 1. Add Character Refs
                    if (characterReferenceImages && Array.isArray(characterReferenceImages)) {
                        characterReferenceImages.slice(0, 5).forEach((base64Data: string, index: number) => {
                            const match = base64Data.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                            if (match) { 
                                parts.push({ text: `Character Reference ${index + 1}:` });
                                parts.push({ inlineData: { mimeType: match[1], data: match[2] } }); 
                            }
                        });
                    }

                    // 2. Add Location Refs
                    if (locationReferenceImages && Array.isArray(locationReferenceImages)) {
                        locationReferenceImages.slice(0, 3).forEach((base64Data: string, index: number) => {
                            const match = base64Data.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                            if (match) { 
                                parts.push({ text: `Location/Background Reference ${index + 1}:` });
                                parts.push({ inlineData: { mimeType: match[1], data: match[2] } }); 
                            }
                        });
                    }

                    // 3. Final Prompt Instruction
                    const finalPrompt = `[SYSTEM INSTRUCTION]: You are generating a storyboard scene. 
                    Strictly follow the visual features of the provided character references and the environment of the location references.
                    Combine them into a cohesive scene based on the description below.
                    
                    Scene Description: ${prompt}`;
                    
                    parts.push({ text: finalPrompt });

                    const requestBody = { 
                        contents: [{ parts: parts }], 
                        generationConfig: { 
                            imageConfig: { 
                                aspectRatio: safeAspectRatio,
                                // Gemini 3 Pro supports 2K resolution if requested
                                imageSize: modelName.includes('gemini-3-pro') ? "2K" : undefined
                            } 
                        } 
                    };
                    const result = await fetchGoogle(url, apiKey, requestBody);
                    const candidate = result.candidates?.[0];
                    if (candidate?.content?.parts) {
                        const imagePart = candidate.content.parts.find((p: any) => p.inlineData || p.inline_data);
                        if (imagePart) {
                            const inlineData = imagePart.inlineData || imagePart.inline_data;
                            resultData = { base64: `data:${inlineData.mimeType || inlineData.mime_type};base64,${inlineData.data}` };
                        } else { throw new Error(`Model returned content but no image found.`); }
                    }
                } else {
                    // Google Imagen Logic
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:predict`;
                    let safeAspectRatio = aspectRatio;
                    if (!["1:1", "3:4", "4:3", "9:16", "16:9"].includes(safeAspectRatio)) safeAspectRatio = '16:9'; 
                    const requestBody = { instances: [{ prompt: prompt }], parameters: { aspectRatio: safeAspectRatio, sampleCount: 1 } };
                    const result = await fetchGoogle(url, apiKey, requestBody);
                    if (result.predictions && result.predictions.length > 0) {
                        const p = result.predictions[0];
                        const bytes = p.bytesBase64Encoded || p.image?.imageBytes || p.bytes;
                        if (bytes) { resultData = { base64: `data:image/png;base64,${bytes}` }; }
                        else if (p.mimeType && p.data) { resultData = { base64: `data:${p.mimeType};base64,${p.data}` }; }
                    } else if (result.images && result.images.length > 0) { resultData = { base64: `data:image/png;base64,${result.images[0].imageBytes}` }; }
                    else { resultData = result; }
                }
            }
            return resultData;
        });
    }

    // --- 3. 图片重绘 (Image Editing) - ASYNC ---
    else if (action === 'edit_image') {
        return handleAsyncExecution(async () => {
            const { image, prompt, count, aspectRatio } = payload;
            
            if (config.provider === 'custom') {
                const isGemini = config.modelName?.toLowerCase().includes('gemini');
                
                if (isGemini) {
                    const parts: any[] = [{ text: prompt }];
                    const match = image.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                    if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
                    const body = { contents: [{ parts }] };
                    
                    const baseUrl = config.baseUrl || 'https://api.openai.com/v1';
                    const cleanBase = baseUrl.replace(/\/v1\/?$/, '');
                    const url = `${cleanBase}/v1beta/models/${config.modelName}:generateContent`;
                    
                    const result = await fetchCustom(url, apiKey, body);
                    const candidate = result.candidates?.[0];
                    const imagePart = candidate?.content?.parts?.find((p: any) => p.inlineData);
                    if (imagePart) return [`data:${imagePart.inlineData.mimeType};base64,${imagePart.inlineData.data}`];
                    return [];
                } else {
                    const baseUrl = config.baseUrl || 'https://api.openai.com/v1';
                    const url = `${baseUrl.replace(/\/$/, '')}/images/edits`;
                    
                    let size = "1024x1024";
                    if (aspectRatio === '16:9') size = "1792x1024"; 
                    else if (aspectRatio === '9:16') size = "1024x1792";
                    else if (aspectRatio === '4:3') size = "1024x768";
                    else if (aspectRatio === '3:4') size = "768x1024";

                    const imgBlob = base64ToBlob(image);
                    const formData = new FormData();
                    formData.append('image', imgBlob, 'image.png');
                    formData.append('prompt', prompt);
                    formData.append('model', config.modelName || 'dall-e-2');
                    formData.append('n', String(count || 1));
                    formData.append('response_format', 'b64_json');
                    
                    const modelLower = (config.modelName || '').toLowerCase();
                    if (modelLower.includes('nano-banana')) {
                        formData.append('aspect_ratio', aspectRatio || '16:9');
                        if (modelLower.includes('2')) formData.append('image_size', '1K');
                    } else if (modelLower.includes('gpt-image')) {
                        if (aspectRatio === '16:9') size = "1536x1024";
                        else if (aspectRatio === '9:16') size = "1024x1536";
                        else size = "1024x1024";
                        formData.append('size', size);
                    } else {
                        formData.append('size', size);
                    }
                    
                    const result = await fetchCustom(url, apiKey, formData);
                    
                    if (result.data && result.data.length > 0) {
                        const item = result.data[0];
                        if (item.b64_json) {
                            let cleanB64 = item.b64_json.replace(/[\r\n\s]+/g, '');
                            if (!cleanB64.startsWith('data:image')) cleanB64 = `data:image/png;base64,${cleanB64}`;
                            return [cleanB64];
                        }
                        if (item.url) return [item.url];
                    }
                    return [];
                }
            } else {
                const parts: any[] = [{ text: prompt }];
                const match = image.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
                const body = { contents: [{ parts }] };
                
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.modelName || 'gemini-2.5-flash-image'}:generateContent`;
                const result = await fetchGoogle(url, apiKey, body);
                const candidate = result.candidates?.[0];
                const imagePart = candidate?.content?.parts?.find((p: any) => p.inlineData);
                if (imagePart) return [`data:${imagePart.inlineData.mimeType};base64,${imagePart.inlineData.data}`];
                return [];
            }
        });
    }

    // --- 4. 视频生成 (Video Generation) - SYNC ---
    else if (action === 'generate_video') {
        const { prompt, aspectRatio, resolution, referenceImageUrl, duration } = payload;
        let resultData;

        if (config.provider === 'custom') {
            const baseUrl = config.baseUrl || 'https://your-ai-gateway.example.com/v1';
            let url = '';
            let body: any = {};

            if (config.isZhenzhen) {
                const rootUrl = baseUrl.replace(/\/v1\/?$/, '');
                url = `${rootUrl}/v2/videos/generations`;
                
                body = {
                    model: config.modelName,
                    prompt: prompt,
                    duration: duration || 5,
                    aspect_ratio: aspectRatio || '16:9',
                    resolution: resolution === '1080p' ? '1080P' : '780P', 
                    watermark: false,
                    images: referenceImageUrl ? [referenceImageUrl] : [], 
                    videos: []
                };
            } else {
                url = `${baseUrl.replace(/\/$/, '')}/videos/generations`;
                body = {
                    model: config.modelName,
                    prompt: prompt,
                    aspect_ratio: aspectRatio, 
                    size: resolution === '1080p' ? "1920x1080" : "1280x720",
                    image_url: referenceImageUrl,
                    image: referenceImageUrl
                };
            }
            
            const result = await fetchCustom(url, apiKey, body);
            
            if (result.task_id) { resultData = { task_id: result.task_id }; }
            else if (result.id) { resultData = { task_id: result.id }; }
            else if (result.data && result.data.length > 0 && result.data[0].url) { 
                const externalUrl = result.data[0].url;
                if (authHeader && externalUrl && externalUrl.startsWith('http')) {
                    try {
                        const key = await transferToPrivateStorage(externalUrl, authHeader);
                        resultData = { videoUrl: key };
                    } catch (transferErr) {
                        console.error("[Proxy] Transfer failed for video URL:", transferErr);
                        resultData = { videoUrl: externalUrl };
                    }
                } else {
                    resultData = { videoUrl: externalUrl }; 
                }
            }
            else { resultData = result; }
        } else {
            const modelName = config.modelName || 'veo-3.1-fast-generate-preview';
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:predict`;
            
            const veoBody: any = {
                prompt: prompt,
                video_config: { aspectRatio: aspectRatio, resolution: resolution }
            };
            if (referenceImageUrl) {
                const match = referenceImageUrl.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                if (match) { veoBody.image = { mimeType: match[1], imageBytes: match[2] }; }
            }
            const result = await fetchGoogle(url, apiKey, veoBody);
            if (result.generatedVideos && result.generatedVideos.length > 0) {
                const externalUrl = result.generatedVideos[0].video.uri;
                const fetchUrl = `${externalUrl}${externalUrl.includes('?') ? '&' : '?'}key=${apiKey}`;
                
                if (authHeader) {
                    try {
                        const key = await transferToPrivateStorage(fetchUrl, authHeader);
                        resultData = { videoUrl: key };
                    } catch (e) {
                        resultData = { videoUrl: fetchUrl }; 
                    }
                } else {
                    resultData = { videoUrl: fetchUrl };
                }
            } else { resultData = result; }
        }
        
        return new Response(JSON.stringify({ success: true, data: resultData }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    // --- 5. 任务查询 (Check Task Status - Standard) ---
    else if (action === 'check_task') {
        const { taskId } = payload;
        if (config.provider === 'custom') {
            const baseUrl = config.baseUrl || 'https://your-ai-gateway.example.com/v1';
            let url = '';
            
            if (config.isZhenzhen) {
                const rootUrl = baseUrl.replace(/\/v1\/?$/, '');
                url = `${rootUrl}/v2/videos/generations/${taskId}`;
            } else {
                url = `${baseUrl.replace(/\/$/, '')}/generations/${taskId}`;
            }
            
            const result = await fetchCustom(url, apiKey, null, 'GET');
            const status = (result.status || result.state || result.task_status || '').toUpperCase();
            
            if (status === 'SUCCESS' || status === 'SUCCEEDED' || status === 'COMPLETED') {
                let externalUrl = "";
                if (result.data) {
                    externalUrl = result.data.output || (result.data.outputs && result.data.outputs[0]);
                }
                if (!externalUrl) externalUrl = result.output?.video?.url || result.output?.video || (Array.isArray(result.data) && result.data[0]?.url) || result.videoUrl || result.url;

                if (externalUrl && externalUrl.startsWith('http') && authHeader) {
                    try {
                        const r2Key = await transferToPrivateStorage(externalUrl, authHeader);
                        if (result.data) {
                            if (result.data.output) result.data.output = r2Key;
                            if (result.data.outputs && result.data.outputs[0]) result.data.outputs[0] = r2Key;
                            if (Array.isArray(result.data) && result.data[0]?.url) result.data[0].url = r2Key;
                        }
                        if (result.output?.video?.url) result.output.video.url = r2Key;
                        if (result.videoUrl) result.videoUrl = r2Key;
                        if (result.url) result.url = r2Key;
                        result.is_transferred_to_r2 = true;
                    } catch (e) {
                        console.error("[Proxy] Async transfer failed:", e);
                    }
                }
            }

            return new Response(JSON.stringify({ success: true, data: result }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
        } else {
            throw new Error("Task checking only supported for Custom providers");
        }
    }

    // --- 6. 角色注册 (Register Character - Sora) - ASYNC ---
    else if (action === 'register_character') {
        return handleAsyncExecution(async () => {
            const { videoUrl, start, end } = payload;
            
            if (config.provider === 'custom') {
                const baseUrl = config.baseUrl || 'https://your-ai-gateway.example.com/v1';
                let url = '';
                if (config.isZhenzhen) {
                    const rootUrl = baseUrl.replace(/\/v1\/?$/, '');
                    url = `${rootUrl}/sora/v1/characters`;
                } else {
                    url = `${baseUrl.replace(/\/$/, '')}/characters`; 
                }

                const cleanStart = typeof start === 'number' ? start : parseFloat(start);
                const cleanEnd = typeof end === 'number' ? end : parseFloat(end);
                
                const body = {
                    url: videoUrl,
                    video_url: videoUrl, 
                    timestamps: `${cleanStart},${cleanEnd}`
                };

                return await fetchCustom(url, apiKey, body);
            } else {
                throw new Error("Character registration only supported for Custom/Zhenzhen providers");
            }
        });
    }

    // --- 7. 异步任务查询 (Check DB Task - Proxy Polling) ---
    else if (action === 'check_async_task') {
        const { taskId } = payload;
        
        const supabaseClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        );

        const { data, error } = await supabaseClient
            .from('async_tasks')
            .select('*')
            .eq('id', taskId)
            .single();

        let responseData;
        if (error) {
            responseData = { status: 'processing', error: 'Task not found yet' };
        } else {
            if (data.status === 'completed') {
                if (Array.isArray(data.result)) {
                     responseData = { results: data.result, status: 'SUCCEEDED' };
                } else if (typeof data.result === 'object' && data.result !== null) {
                     responseData = data.result;
                     responseData.status = 'SUCCEEDED';
                } else {
                     responseData = { result: data.result, status: 'SUCCEEDED' };
                }
            } else if (data.status === 'failed') {
                responseData = { status: 'FAILED', fail_reason: data.error };
            } else {
                responseData = { status: 'processing' };
            }
        }
        return new Response(JSON.stringify({ success: true, data: responseData }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }

    // Default Fallback
    else if (action === 'refine_prompt' || action === 'translate_text' || action === 'apply_camera' || action === 'generate_audio') {
        const { prompt, originalPrompt, style, language, text, styleName } = payload;
        let userPrompt = "";
        if (action === 'refine_prompt') userPrompt = `Refine this video prompt for ${style} style in ${language}: ${originalPrompt}`;
        if (action === 'translate_text') userPrompt = `Translate to ${language === 'zh' ? 'Chinese' : 'English'}: ${text}`;
        if (action === 'apply_camera') userPrompt = `Rewrite this prompt applying ${styleName} camera movement in ${language}: ${prompt}`;
        
        let resultData;
        if (config.provider === 'custom') {
            const url = `${(config.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
            const body = { model: config.modelName, messages: [{ role: 'user', content: userPrompt }] };
            const json = await fetchCustom(url, apiKey, body);
            resultData = { text: json.choices[0].message.content };
        } else {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.modelName || 'gemini-1.5-flash'}:generateContent`;
            const result = await fetchGoogle(url, apiKey, { contents: [{ parts: [{ text: userPrompt }] }] });
            resultData = { text: result.candidates[0].content.parts[0].text };
        }
        return new Response(JSON.stringify({ success: true, data: resultData }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ success: false, error: "Unknown Action" }), {
      status: 400, 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error("Proxy Error:", error);
    return new Response(JSON.stringify({ success: false, error: error.message }), {
      status: 200, 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
