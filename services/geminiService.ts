
import { ProjectSettings, Scene, StoryContext, ServiceConfig, Character, SceneLocation } from "../types";
import { supabase, supabaseUrl, supabaseAnonKey } from "./supabaseClient";
import { generateComfyImage, generateComfyImageEdit, generateComfyVideo } from "./comfyService";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// --- 辅助：直接请求 Google API (Browser Side) ---
const fetchGoogleDirect = async (baseUrl: string, apiKey: string, model: string, action: string, body: any) => {
    // Default Google Endpoint
    const rootUrl = baseUrl || 'https://generativelanguage.googleapis.com';
    const cleanRoot = rootUrl.replace(/\/$/, '');
    const url = `${cleanRoot}/v1beta/models/${model}:${action}?key=${apiKey}`;
    
    console.log(`[Direct API] Calling Google ${model}...`);
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    const data = await response.json();
    if (!response.ok) {
        const errorMsg = data.error?.message || response.statusText;
        throw new Error(`Google API Error (${response.status}): ${errorMsg}`);
    }
    return data;
};

// --- 辅助：直接请求 Custom API (Browser Side) ---
const fetchCustomDirect = async (baseUrl: string, apiKey: string, path: string, body: any, method: string = 'POST') => {
    const cleanBase = baseUrl.replace(/\/$/, '');
    const url = `${cleanBase}${path}`;
    
    console.log(`[Direct API] Calling Custom ${url}...`);
    const options: any = {
        method: method,
        headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        }
    };
    if (body) options.body = JSON.stringify(body);

    const response = await fetch(url, options);
    const text = await response.text();
    
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        // If not JSON, check status
        if (!response.ok) throw new Error(`API Error ${response.status}: ${text}`);
        return text; // Return raw text if not JSON but success
    }

    if (!response.ok) {
        const errorMsg = data.error?.message || JSON.stringify(data) || response.statusText;
        throw new Error(`Custom API Error (${response.status}): ${errorMsg}`);
    }
    return data;
};

// --- 辅助函数：深度错误解析 ---
const extractErrorMessage = (error: any): string => {
    if (!error) return "Unknown Error";
    if (typeof error === 'string') {
        let clean = error.replace(/^Custom API Error \(\d+\): /, '');
        const jsonMatch = clean.match(/(\{.*\})/); 
        if (jsonMatch) {
            try { return extractErrorMessage(JSON.parse(jsonMatch[1])); } catch (e) {}
        }
        return clean;
    }
    if (typeof error === 'object') {
        if (error.upstream_message) return extractErrorMessage(error.upstream_message);
        if (error.message) return extractErrorMessage(error.message);
        if (error.error) return extractErrorMessage(error.error);
        if (error.code) return `Error Code: ${error.code}`;
        return JSON.stringify(error);
    }
    return String(error);
};

// --- 核心代理函数 (Fallback with Polling) ---
const callAIProxy = async (action: string, payload: any, config: ServiceConfig) => {
    console.log(`[AI Proxy] Requesting action: ${action} via ${config.provider}...`);

    const requestConfig = {
        provider: config.provider,
        modelName: config.modelName,
        baseUrl: config.baseUrl, 
        apiKey: config.apiKey,   
        isZhenzhen: config.isZhenzhen,
        isZhenzhenImageGen: config.isZhenzhenImageGen,
        isZhenzhenImageEdit: config.isZhenzhenImageEdit
    };

    try {
        const { data, error } = await supabase.functions.invoke('ai-director-proxy', {
            body: { action, payload, config: requestConfig }
        });

        if (error) {
            console.warn("[AI Proxy] Supabase Invoke Error, trying fallback...", error);
            throw error; 
        }

        if (!data || !data.success) {
            console.error("[AI Proxy] API Error Raw:", data?.error);
            const cleanMsg = extractErrorMessage(data?.error);
            throw new Error(cleanMsg || "AI Service returned an unknown error.");
        }
        return data.data;

    } catch (invokeError: any) {
        console.log("[AI Proxy] Attempting direct fetch fallback...");
        try {
            const functionUrl = `${supabaseUrl}/functions/v1/ai-director-proxy`;
            const response = await fetch(functionUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${supabaseAnonKey}`
                },
                body: JSON.stringify({ action, payload, config: requestConfig })
            });

            if (!response.ok) {
                const text = await response.text();
                throw new Error(`Direct Fetch Failed (${response.status}): ${text}`);
            }
            const data = await response.json();
            if (!data || !data.success) {
                const cleanMsg = extractErrorMessage(data?.error);
                throw new Error(cleanMsg || "AI Service returned an unknown error (Fallback).");
            }
            return data.data;
        } catch (fallbackError: any) {
            console.error("[AI Proxy] All attempts failed.");
            throw new Error(`Connection failed: ${fallbackError.message || invokeError.message} (Check payload size or API Key)`);
        }
    }
};

// Helper: Proxy Polling (For Async Tasks stored in DB)
async function pollProxyTask(taskId: string, config: ServiceConfig): Promise<any> {
    const MAX = 120; // 6 mins max (3s interval)
    console.log(`[Proxy Polling] Started polling for task ${taskId}...`);
    
    for (let i = 0; i < MAX; i++) {
        await new Promise(resolve => setTimeout(resolve, 3000)); // Poll every 3s
        try {
            // The check_async_task action reads from the DB
            const check = await callAIProxy('check_async_task', { taskId }, config);
            const status = (check.status || check.state || check.task_status || '').toUpperCase();
            
            if (['SUCCEEDED', 'SUCCESS', 'COMPLETED', 'DONE'].includes(status)) {
                console.log(`[Proxy Polling] Task ${taskId} completed!`);
                return check; // Return full result object
            }
            if (['FAILED', 'ERROR', 'FAILURE'].includes(status)) {
                const failReason = check.fail_reason || check.error || "Task Failed via Proxy";
                const error = new Error(failReason);
                (error as any).stopPolling = true; // Mark as fatal to stop retries
                throw error;
            }
            // Otherwise, it's still processing, loop continues
        } catch(e: any) { 
            // If explicit stopPolling flag is set, rethrow immediately
            if (e.stopPolling) throw e;
            
            // Otherwise treat as transient network error and retry
            console.warn(`[Proxy Polling] Retry ${i}/${MAX}:`, e.message);
            if(i===MAX-1) throw e; 
        }
    }
    throw new Error("Task Timed Out (Proxy Polling)");
}

// 辅助：强力压缩图片 & 远程图片转本地 Base64
// UPDATED: 现在若远程图片获取失败，返回 null，避免返回原始 URL 导致 Canvas 污染
const resizeBase64Image = async (base64Str: string, maxWidth = 800, quality = 0.7): Promise<string | null> => {
    if (!base64Str) return null;

    let src = base64Str;

    // 1. 如果是远程 URL，先 Fetch 下来转 Blob，再转 DataURL
    // 这解决了 "http" 链接传给某些只接受 Base64 的接口（如 Gemini inlineData）时失效的问题
    if (base64Str.startsWith('http')) {
        try {
            const response = await fetch(base64Str);
            if (!response.ok) throw new Error(`Failed to fetch remote image: ${response.statusText}`);
            const blob = await response.blob();
            src = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
            });
        } catch (e) {
            console.error("[ImageUtils] Failed to fetch remote image for processing:", e);
            // 失败时返回 null，不要返回原始 URL，否则会导致 Canvas Tainted 错误
            return null;
        }
    }

    // 2. 使用 Canvas 压缩/标准化本地 Data URL
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                let width = img.width;
                let height = img.height;
                if (width > maxWidth || height > maxWidth) {
                    const ratio = Math.min(maxWidth / width, maxWidth / height);
                    width = Math.round(width * ratio);
                    height = Math.round(height * ratio);
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, width, height);
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                } else { resolve(null); }
            } catch (e) { resolve(null); }
        };
        img.onerror = () => { resolve(null); };
        img.src = src;
    });
};

// 辅助：创建参考图拼贴 (角色 + 场景)
const createReferenceCollage = async (
    characters: Character[], 
    locationImageUrls?: string[]
): Promise<{ image: string, description: string } | null> => {
    
    if ((!characters || characters.length === 0) && (!locationImageUrls || locationImageUrls.length === 0)) return null;
    
    // Config
    const targetHeight = 720;
    const charSliceWidth = 400; 
    const locSliceWidth = 600;  
    
    // Load Character Images
    const loadedChars = await Promise.all(characters.map(char => {
        return new Promise<{ img: HTMLImageElement, char: Character } | null>((resolve) => {
            if (!char.imageUrl) { resolve(null); return; }
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.onload = () => resolve({ img, char });
            img.onerror = () => resolve(null);
            img.src = char.imageUrl!;
        });
    }));
    
    const validChars = loadedChars.filter(item => item !== null) as { img: HTMLImageElement, char: Character }[];

    // Load Location Images
    const loadedLocs = await Promise.all((locationImageUrls || []).map(url => {
        return new Promise<HTMLImageElement | null>((resolve) => {
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = url;
        });
    }));
    const validLocs = loadedLocs.filter(img => img !== null) as HTMLImageElement[];

    if (validChars.length === 0 && validLocs.length === 0) return null;

    // Calculate Canvas Dimensions
    let totalWidth = 0;
    totalWidth += validChars.length * charSliceWidth;
    // Add width for each valid location
    totalWidth += validLocs.length * locSliceWidth;

    const canvas = document.createElement('canvas');
    canvas.width = totalWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, totalWidth, targetHeight);

    let currentX = 0;
    let descParts: string[] = [];

    // Draw Characters (Left to Right)
    validChars.forEach((item, index) => {
        const { img, char } = item;
        
        // Draw Image (Cover Mode in slice)
        const imgRatio = img.width / img.height;
        const targetRatio = charSliceWidth / targetHeight;
        
        let sWidth, sHeight, sx, sy;
        
        if (imgRatio > targetRatio) {
            sHeight = img.height;
            sWidth = img.height * targetRatio;
            sy = 0;
            sx = (img.width - sWidth) / 2;
        } else {
            sWidth = img.width;
            sHeight = img.width / targetRatio;
            sx = 0;
            sy = (img.height - sHeight) / 2;
        }

        ctx.drawImage(img, sx, sy, sWidth, sHeight, currentX, 0, charSliceWidth, targetHeight);
        
        // Add Divider
        if (index > 0 || validLocs.length > 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.2)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(currentX, 0);
            ctx.lineTo(currentX, targetHeight);
            ctx.stroke();
        }

        descParts.push(`${char.name} (Position: ${index + 1} from left)`);
        currentX += charSliceWidth;
    });

    // Draw Locations (Sequentially to Right)
    validLocs.forEach((img, index) => {
        // Divider before each location if needed
        if (validChars.length > 0 || index > 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.2)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(currentX, 0);
            ctx.lineTo(currentX, targetHeight);
            ctx.stroke();
        }

        const imgRatio = img.width / img.height;
        const targetRatio = locSliceWidth / targetHeight;
        let sWidth, sHeight, sx, sy;
        
        if (imgRatio > targetRatio) {
            sHeight = img.height;
            sWidth = img.height * targetRatio;
            sy = 0;
            sx = (img.width - sWidth) / 2;
        } else {
            sWidth = img.width;
            sHeight = img.width / targetRatio;
            sx = 0;
            sy = (img.height - sHeight) / 2;
        }

        ctx.drawImage(img, sx, sy, sWidth, sHeight, currentX, 0, locSliceWidth, targetHeight);
        descParts.push(`Location ${index + 1} (Environment Background)`);
        currentX += locSliceWidth;
    });

    const description = `(Reference Image Layout: From left to right: ${descParts.join(', ')}).`;
    return { image: canvas.toDataURL('image/jpeg', 0.85), description };
};

// Clean Base64 String
const cleanBase64Response = (data: any): any => {
    if (typeof data === 'string') {
        if (data.startsWith('data:image')) {
            return data.replace(/[\r\n\s]+/g, '');
        }
        return data;
    }
    return data;
};

// --- 业务功能实现 ---

export const analyzeScriptToScenes = async (
    script: string, 
    config: ServiceConfig, 
    language: 'en' | 'zh', 
    pace: 'normal' | 'fast' | 'slow' = 'normal',
    manualCharDesc?: string
): Promise<{ scenes: any[], context: any }> => {
    const payload = { script, language, pace, manualCharDesc, analysisRules: config.analysisRules };
    const result = await callAIProxy('analyze_script', payload, config);
    
    if (result.is_proxy_task && result.task_id) {
        return await pollProxyTask(result.task_id, config);
    }
    return result;
};

export const generateSceneVideo = async (
    scene: Scene, 
    settings: ProjectSettings,
    context: StoryContext,
    config: ServiceConfig,
    onProgress?: (msg: string) => void,
    locationImageUrls?: string[]
): Promise<string> => {
    
    if (config.provider === 'local-comfy') {
        if (!config.baseUrl) throw new Error("ComfyUI URL not configured");
        onProgress?.("Sending to Local ComfyUI...");
        const prompt = `${scene.visualPrompt}. ${context.globalSetting || ''}`;
        let refImage = scene.referenceImageUrl;
        // Local Comfy needs base64
        if (refImage && !refImage.startsWith('http')) {
             const resized = await resizeBase64Image(refImage, 1024, 0.8);
             if (resized) refImage = resized;
        }
        return await generateComfyVideo(prompt, config.baseUrl, refImage, config.comfyWorkflow);
    }

    onProgress?.("Preparing assets...");
    let finalRefImage: string | undefined = undefined;
    let characterImages: string[] = [];
    let promptAugmentation = "";

    // 1. Gather involved characters for this scene
    const textToScan = (scene.visualPrompt + " " + scene.scriptText + " " + (scene.speaker || "")).toLowerCase();
    const involvedCharacters = context.characters.filter(c => textToScan.includes(c.name.toLowerCase()) && c.imageUrl);
    
    // Resize character images (Convert blobs to base64 for API if needed)
    for (const char of involvedCharacters) {
        if (char.imageUrl) {
            let processed = char.imageUrl;
            // Process both local keys (if any) and Blobs via resize helper
            const resized = await resizeBase64Image(processed, 1024, 0.7);
            if (resized) characterImages.push(resized);
        }
    }

    // Process Location Images
    let finalLocationImages: string[] = [];
    if (locationImageUrls && locationImageUrls.length > 0) {
        for (const url of locationImageUrls) {
            const resizedLoc = await resizeBase64Image(url, 1024, 0.7);
            if (resizedLoc) finalLocationImages.push(resizedLoc);
        }
    }

    // 2. Determine Primary Reference Image
    if (scene.referenceImageUrl) {
        onProgress?.("Processing storyboard image...");
        // Always force local processing to ensure valid Base64 for API
        const resized = await resizeBase64Image(scene.referenceImageUrl, 1024, 0.7);
        if (resized) finalRefImage = resized;
    } else {
        // Create collage if no storyboard
        if (involvedCharacters.length > 0 || finalLocationImages.length > 0) {
            onProgress?.(`Collaging ${involvedCharacters.length} chars + ${finalLocationImages.length} locs...`);
            const collageResult = await createReferenceCollage(involvedCharacters, finalLocationImages);
            if (collageResult) {
                finalRefImage = collageResult.image;
                promptAugmentation = collageResult.description;
            }
        }
    }

    // 3. Construct Final Image Array
    let imagesPayload: string[] = [];
    
    if (scene.referenceImageUrl && finalRefImage) {
        imagesPayload.push(finalRefImage);
        if (!scene.isSmartStoryboard) {
            characterImages.forEach(img => {
                if (img !== finalRefImage) imagesPayload.push(img);
            });
        }
    } else {
        if (finalRefImage) {
            imagesPayload = [finalRefImage];
        } else {
            imagesPayload = characterImages;
            imagesPayload.push(...finalLocationImages);
        }
    }

    onProgress?.("Requesting Video Generation...");
    let fullPrompt = promptAugmentation 
        ? `${promptAugmentation} ${scene.visualPrompt}. ${context.globalSetting || ''}`
        : `${scene.visualPrompt}. ${context.globalSetting || ''}`;

    const isSoraModel = config.modelName?.toLowerCase().includes('sora') || !!config.isZhenzhen;
    
    if (isSoraModel) {
        const sortedChars = [...context.characters].sort((a, b) => b.name.length - a.name.length);
        sortedChars.forEach(char => {
            const username = char.cameoConfig?.soraUsername;
            if (username && fullPrompt.toLowerCase().includes(char.name.toLowerCase())) {
                const cameoTag = `@{${username}}`;
                const regex = new RegExp(char.name, 'gi');
                fullPrompt = fullPrompt.replace(regex, cameoTag);
                console.log(`[Sora Cameo] Replaced "${char.name}" with "${cameoTag}"`);
            }
        });
    }

    // --- PROXY STRATEGY (Forced for all non-local video gen) ---
    // This ensures we always use the backend's ability to transfer the resulting file to private R2 storage.
    // We pass 'imagesPayload[0]' as the primary referenceImageUrl for models that only take one.
    const proxyRefImage = imagesPayload.length > 0 ? imagesPayload[0] : undefined;

    const payload = {
        prompt: fullPrompt,
        referenceImageUrl: proxyRefImage,
        aspectRatio: scene.aspectRatio || settings.aspectRatio || '16:9',
        duration: scene.duration || settings.defaultDuration || 5, 
        resolution: scene.resolution || settings.resolution || '720p'
    };

    const result = await callAIProxy('generate_video', payload, config);
    
    if (result.is_proxy_task && result.task_id) {
        onProgress?.("Processing (Async)...");
        const finalResult = await pollProxyTask(result.task_id, config);
        let url = finalResult.videoUrl || finalResult.url || (finalResult.data && finalResult.data.output) || (finalResult.data && finalResult.data[0]?.url);
        if (finalResult.task_id && !url) {
             url = finalResult.output?.video?.url || (finalResult.data && finalResult.data[0]?.url);
        }
        if (url) return url;
    }

    if (typeof result === 'string') return result;
    if (result && result.videoUrl) return result.videoUrl;
    
    const taskId = result.task_id || result.id;
    if (taskId) {
        onProgress?.(`Task queued: ${taskId}. Polling Upstream...`);
        const MAX = 120;
        for (let i = 0; i < MAX; i++) {
            await new Promise(resolve => setTimeout(resolve, 5000));
            try {
                const check = await callAIProxy('check_task', { taskId }, config);
                const status = (check.status || check.state || '').toUpperCase();
                onProgress?.(`Status: ${status} (${Math.round((i/MAX)*100)}%)`);
                
                if (['SUCCEEDED', 'SUCCESS', 'COMPLETED', 'DONE'].includes(status)) {
                    let url = (check.data && check.data.output) || check.videoUrl || check.output?.video?.url || (check.data && check.data[0]?.url);
                    if (check.data && check.data.outputs && check.data.outputs.length > 0) url = check.data.outputs[0]; 
                    if (url) return url;
                }
                if (['FAILED', 'ERROR', 'FAILURE'].includes(status)) throw new Error(check.fail_reason || "Task Failed");
            } catch(e) { if(i===MAX-1) throw e; }
        }
    }
    throw new Error("Video generation failed or timed out.");
};

async function pollTask(baseUrl: string, apiKey: string, path: string, onProgress?: (msg: string) => void): Promise<string> {
    const MAX_RETRIES = 100;
    let delay = 2000;

    for (let i = 0; i < MAX_RETRIES; i++) {
        await new Promise(r => setTimeout(r, delay));
        delay = Math.min(delay * 2, 10000);

        try {
            const res = await fetchCustomDirect(baseUrl, apiKey, path, null, 'GET');
            const status = (res.status || res.state || res.task_status || '').toUpperCase();
            
            onProgress?.(`Status: ${status} (Progress: ${res.progress || '...'})`);
            
            if (status === 'SUCCESS') {
                let url = "";
                if (res.data) {
                    url = res.data.output || (res.data.outputs && res.data.outputs[0]);
                }
                if (!url) url = res.output?.video?.url || res.output?.video || (Array.isArray(res.data) && res.data[0]?.url) || res.videoUrl || res.url;
                
                if (url) return url;
                throw new Error("Task Succeeded but no output URL found.");
            }
            
            if (status === 'FAILURE') {
                const failReason = res.fail_reason || "Unknown Task Failure";
                const error = new Error(`Task Failed: ${failReason}`);
                (error as any).stopPolling = true; 
                throw error;
            }
        } catch (e: any) { 
            if (e.stopPolling) throw e; 
            console.warn("Polling network error, retrying...", e);
            if (i === MAX_RETRIES - 1) throw e;
        }
    }
    throw new Error("Video Timeout: Task did not complete in time.");
}

export const generateStoryboardImage = async (
    prompt: string, 
    config: ServiceConfig,
    aspectRatio: string,
    refImagesOrCharacters?: string[] | Character[],
    locationImageUrls?: string[] 
): Promise<string> => {
    
    // --- FORCE PRE-PROCESS LOCATIONS ---
    // Ensure all location URLs (whether remote or blob) are converted to local Base64
    let processedLocationImages: string[] = [];
    if (locationImageUrls && locationImageUrls.length > 0) {
        console.log("Processing location images...");
        const locPromises = locationImageUrls.map(url => resizeBase64Image(url, 1024, 0.7));
        const results = await Promise.all(locPromises);
        processedLocationImages = results.filter((img): img is string => img !== null);
    }
    // -----------------------------------

    let processedRefImages: string[] = [];
    let promptAugmentation = "";

    const isNanoBanana = config.provider === 'custom' && config.modelName?.toLowerCase().includes('nano-banana');
    const isGemini = (config.modelName || '').toLowerCase().includes('gemini');

    // === GEMINI SPECIAL HANDLING: INTERLEAVED PROMPTING ===
    // If using Gemini, we construct the request specially to maintain character/location identity
    if (isGemini) {
        // Collect all parts here directly to bypass generic processing
        const parts: any[] = [];
        
        // Prepare separate arrays for Proxy Hand-off
        const charBase64List: string[] = [];
        const locBase64List: string[] = processedLocationImages;

        // 1. Process Characters
        if (refImagesOrCharacters && refImagesOrCharacters.length > 0) {
            if (typeof refImagesOrCharacters[0] !== 'string') {
                // It is Character[]
                const chars = refImagesOrCharacters as Character[];
                for (const char of chars) {
                    if (char.imageUrl) {
                        const b64 = await resizeBase64Image(char.imageUrl, 1024, 0.7);
                        if (b64) charBase64List.push(b64);
                    }
                }
            } else {
                 // Fallback for string array (treat as generic chars)
                 for (const imgUrl of (refImagesOrCharacters as string[])) {
                     const b64 = await resizeBase64Image(imgUrl, 1024, 0.7);
                     if (b64) charBase64List.push(b64);
                 }
            }
        }

        // 2. Direct Call Strategy (Frontend Construction)
        if (config.apiKey) {
            // Construct interleaved prompt locally for Direct Call
            // Docs pattern: [ { text }, { inlineData }, { text }, ... ]
            
            // Add Characters
            charBase64List.forEach((b64, idx) => {
                const m = b64.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                if (m) {
                    parts.push({ text: `Character Reference ${idx + 1}:` });
                    parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
                }
            });
            
            // Add Locations
            locBase64List.forEach((b64, idx) => {
                const m = b64.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                if (m) {
                    parts.push({ text: `Location/Background Reference ${idx + 1}:` });
                    parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
                }
            });
            
            // Final Prompt
            const finalPromptText = `[STRICT VISUAL INSTRUCTION]: Generate a scene based on the references above.
            
            Scene Description: ${prompt}
            
            Maintain consistent character facial features/clothing from Character References.
            Use the environment style and details from Location References.`;
            
            parts.push({ text: finalPromptText });

            // Execute Gemini Call
            try {
                const modelName = config.modelName || 'gemini-3-pro-image-preview';
                let safeRatio = aspectRatio;
                // Supported ratios: "1:1", "3:4", "4:3", "9:16", "16:9"
                if (!["1:1", "3:4", "4:3", "9:16", "16:9"].includes(safeRatio)) safeRatio = '16:9';
                
                // Use correct config structure for Gemini 3 Pro / 2.5 Flash Image
                // generationConfig -> imageConfig -> { aspectRatio, imageSize? }
                const genConfig: any = {
                    imageConfig: { aspectRatio: safeRatio }
                };
                
                // Add imageSize for Gemini 3 Pro if needed (default 1K, supports 2K)
                if (modelName.includes('gemini-3-pro')) {
                    // Default to 1K for speed, or allow config override if provided
                    genConfig.imageConfig.imageSize = config.comfyImageSize && config.comfyImageSize > 1500 ? "2K" : "1K";
                }

                const body = { 
                    contents: [{ parts }], 
                    generationConfig: genConfig 
                };

                // Use direct fetch helper
                const data = await fetchGoogleDirect(config.baseUrl || '', config.apiKey!, modelName, 'generateContent', body);
                
                // Gemini returns parts. Iterate to find image.
                const candidates = data.candidates || [];
                if (candidates.length > 0) {
                    const contentParts = candidates[0].content?.parts || [];
                    for (const part of contentParts) {
                        if (part.inlineData) {
                            return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
                        }
                    }
                }
                throw new Error("No image returned from Gemini Direct Call");
            } catch (e: any) {
                console.warn("Direct Gemini Storyboard failed, trying proxy...", e);
                // Fallback to Proxy below
            }
        }

        // 3. PROXY STRATEGY (If direct failed or no key)
        // We pass structured lists to the proxy so IT can build the interleaved prompt
        const payload = {
            prompt: prompt,
            aspectRatio,
            characterReferenceImages: charBase64List,
            locationReferenceImages: locBase64List // New Field supported by updated Proxy
        };

        const result = await callAIProxy('generate_image', payload, config);
        
        if (result.is_proxy_task && result.task_id) {
            const finalResult = await pollProxyTask(result.task_id, config);
            let finalUrl = finalResult.url || finalResult.base64;
            return cleanBase64Response(finalUrl);
        }

        let finalUrl = result.url || result.base64 || result;
        return cleanBase64Response(finalUrl);
    }
    // === END GEMINI SPECIAL ===

    // ... (Legacy/Generic Logic for other models) ...
    if (refImagesOrCharacters && refImagesOrCharacters.length > 0) {
        if (typeof refImagesOrCharacters[0] !== 'string') {
            const characters = refImagesOrCharacters as Character[];
            // Collage for older models/custom models
            const collage = await createReferenceCollage(characters, processedLocationImages);
            if (collage) { processedRefImages = [collage.image]; promptAugmentation = collage.description; }
            else { 
                processedRefImages = characters.map(c => c.imageUrl).filter(u => !!u) as string[]; 
                if(processedLocationImages.length > 0) processedRefImages.push(...processedLocationImages);
            }
        } else { processedRefImages = refImagesOrCharacters as string[]; }
    } else if (processedLocationImages.length > 0) {
        // Location Only logic
        if (!isNanoBanana && processedLocationImages.length > 1) {
             const collage = await createReferenceCollage([], processedLocationImages);
             if (collage) { processedRefImages = [collage.image]; promptAugmentation = collage.description; }
             else processedRefImages = processedLocationImages;
        } else {
             processedRefImages = processedLocationImages;
             promptAugmentation = "Location Environment Reference.";
        }
    }

    // Force fetch all URLs to Base64 to ensure they are transmitted correctly
    const resizePromises = processedRefImages.map(img => resizeBase64Image(img, 1024, 0.7));
    const validResized = await Promise.all(resizePromises);
    const finalRefImages = validResized.filter((img): img is string => img !== null);

    if (config.provider === 'local-comfy') {
        const fullPrompt = promptAugmentation ? `${promptAugmentation} ${prompt}` : prompt;
        return await generateComfyImage(fullPrompt, config.baseUrl!, aspectRatio, config.comfyWorkflow, finalRefImages[0], config.comfyImageSize);
    }

    // DIRECT FETCH STRATEGY (Non-Gemini)
    if (config.apiKey) {
        try {
            if (isNanoBanana) {
                const rootUrl = config.baseUrl || 'https://your-ai-gateway.example.com/v1';
                const url = `${rootUrl.replace(/\/$/, '')}/images/edits`;

                const formData = new FormData();
                formData.append('model', config.modelName || 'nano-banana');
                formData.append('prompt', promptAugmentation ? `${promptAugmentation} ${prompt}` : prompt);
                formData.append('response_format', 'b64_json');
                formData.append('aspect_ratio', aspectRatio || '16:9');

                if (config.modelName?.toLowerCase().includes('nano-banana-2')) {
                    formData.append('image_size', '1K'); 
                }

                if (finalRefImages.length > 0) {
                    for (const b64 of finalRefImages) {
                        // Base64 -> Blob for FormData
                        const fetchRes = await fetch(b64);
                        const blob = await fetchRes.blob();
                        formData.append('image', blob, 'ref.png');
                    }
                }

                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${config.apiKey}` },
                    body: formData
                });

                if (!response.ok) {
                    const errText = await response.text();
                    throw new Error(`Nano-Banana Error (${response.status}): ${errText}`);
                }

                const data = await response.json();
                if (data.data && data.data[0]) {
                    const item = data.data[0];
                    if (item.b64_json) {
                        const clean = item.b64_json.replace(/[\r\n\s]+/g, '');
                        return clean.startsWith('data:image') ? clean : `data:image/png;base64,${clean}`;
                    }
                    if (item.url) return item.url;
                }
            }
            
            else if (config.provider === 'custom') {
                const rootUrl = config.baseUrl || 'https://api.openai.com/v1';
                const fullPrompt = promptAugmentation ? `[STRICT VISUAL REFERENCE] ${promptAugmentation} ${prompt}` : prompt;
                
                let size = "1024x1024";
                if (aspectRatio === '16:9') size = "1792x1024"; 
                else if (aspectRatio === '9:16') size = "1024x1792";
                
                const body: any = {
                    model: config.modelName,
                    prompt: fullPrompt,
                    n: 1,
                    size: size,
                    response_format: "b64_json"
                };
                if (aspectRatio) body.aspect_ratio = aspectRatio;

                const data = await fetchCustomDirect(rootUrl, config.apiKey, '/images/generations', body);
                if (data.data && data.data[0]) {
                    const item = data.data[0];
                    if (item.b64_json) return `data:image/png;base64,${cleanBase64Response(item.b64_json)}`;
                    if (item.url) return item.url;
                }
            } 
            else if (config.provider === 'google') {
                // Non-Gemini Google Models (Imagen)
                const fullPrompt = promptAugmentation 
                    ? `[STRICT VISUAL REFERENCE] ${promptAugmentation} ${prompt}` 
                    : `[STRICT VISUAL REFERENCE] Follow the character appearance in the reference image. ${prompt}`;
                
                const modelName = config.modelName || 'imagen-3.0-generate-001';
                const urlAction = 'predict';
                let safeRatio = aspectRatio;
                if (!["1:1", "3:4", "4:3", "9:16", "16:9"].includes(safeRatio)) safeRatio = '16:9';

                const body = { instances: [{ prompt: fullPrompt }], parameters: { aspectRatio: safeRatio, sampleCount: 1 } };

                const data = await fetchGoogleDirect(config.baseUrl || '', config.apiKey, modelName, urlAction, body);
                
                const p = data.predictions?.[0];
                const b64 = p?.bytesBase64Encoded || p?.image?.imageBytes;
                if (b64) return `data:image/png;base64,${b64}`;
            }
        } catch (e) {
            console.warn("Direct Image Gen failed, attempting proxy fallback...", e);
        }
    }

    // PROXY FALLBACK
    const fullPrompt = promptAugmentation 
        ? `[STRICT VISUAL REFERENCE] ${promptAugmentation} ${prompt}`
        : `[STRICT VISUAL REFERENCE] Follow the character appearance in the reference image. ${prompt}`;

    const payload = {
        prompt: fullPrompt,
        aspectRatio,
        characterReferenceImages: finalRefImages 
    };

    const result = await callAIProxy('generate_image', payload, config);
    
    if (result.is_proxy_task && result.task_id) {
        const finalResult = await pollProxyTask(result.task_id, config);
        let finalUrl = finalResult.url || finalResult.base64;
        return cleanBase64Response(finalUrl);
    }

    let finalUrl = result.url || result.base64 || result;
    return cleanBase64Response(finalUrl);
};

// ... (Rest of exports unchanged) ...
export const editSceneImage = async (
    base64Image: string, 
    prompt: string, 
    count: number,
    config: ServiceConfig,
    aspectRatio?: string 
): Promise<string[]> => {
    // ... same as before but use update resizeBase64Image ...
    const targetSize = config.comfyImageSize || 1024;
    const resizeMax = config.provider === 'local-comfy' ? targetSize : 1024;
    // Updated resizeBase64Image handles blobs now
    const resizedBase64 = await resizeBase64Image(base64Image, resizeMax, 0.8);
    
    if (!resizedBase64) throw new Error("Failed to process source image for editing.");

    // ... (rest of editSceneImage logic remains similar, calling fetchCustomDirect/fetchGoogleDirect/proxy)
    // NOTE: For brevity, assuming the rest of editSceneImage is standard. 
    // I will include the full implementation to be safe.

    if (config.provider === 'local-comfy') {
        if (!config.baseUrl) throw new Error("ComfyUI URL not configured");
        const img = await generateComfyImageEdit(resizedBase64, prompt, config.baseUrl, config.comfyWorkflow, targetSize);
        return [img];
    }

    if (config.apiKey) {
        try {
            const isGemini = config.modelName?.toLowerCase().includes('gemini');
            
            if (isGemini) {
                const parts: any[] = [{ text: prompt }];
                const match = resizedBase64.match(/^data:(image\/[a-z]+);base64,(.+)$/);
                if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
                const body = { contents: [{ parts }] };

                let data;
                if (config.provider === 'custom') {
                    const rootUrl = config.baseUrl || 'https://your-ai-gateway.example.com/v1';
                    const cleanBase = rootUrl.replace(/\/v1\/?$/, ''); 
                    const path = `/v1beta/models/${config.modelName}:generateContent`;
                    data = await fetchCustomDirect(cleanBase, config.apiKey, path, body);
                } else {
                    data = await fetchGoogleDirect(config.baseUrl || '', config.apiKey, config.modelName || 'gemini-2.5-flash-image', 'generateContent', body);
                }

                const candidate = data.candidates?.[0];
                const imagePart = candidate?.content?.parts?.find((p: any) => p.inlineData);
                if (imagePart) return [`data:${imagePart.inlineData.mimeType};base64,${imagePart.inlineData.data}`];
            } else if (config.provider === 'custom') {
                const rootUrl = config.baseUrl || 'https://your-ai-gateway.example.com/v1';
                const url = `${rootUrl.replace(/\/$/, '')}/images/edits`;
                
                // Fetch to blob for FormData
                const imgResponse = await fetch(resizedBase64);
                const imgBlob = await imgResponse.blob();
                
                const formData = new FormData();
                formData.append('image', imgBlob, 'image.png');
                formData.append('prompt', prompt);
                formData.append('model', config.modelName || 'dall-e-2');
                formData.append('n', String(count || 1));
                formData.append('response_format', 'b64_json');

                const modelLower = (config.modelName || '').toLowerCase();
                if (modelLower.includes('nano-banana')) {
                    formData.append('aspect_ratio', aspectRatio || '16:9');
                } else {
                    let size = "1024x1024";
                    if (modelLower.includes('gpt-image')) {
                         if (aspectRatio === '16:9') size = "1536x1024";
                         else if (aspectRatio === '9:16') size = "1024x1536";
                         else size = "1024x1024";
                    } else {
                         if (aspectRatio === '16:9') size = "1792x1024"; 
                         else if (aspectRatio === '9:16') size = "1024x1792";
                         else if (aspectRatio === '4:3') size = "1024x768";
                         else if (aspectRatio === '3:4') size = "768x1024";
                    }
                    formData.append('size', size);
                }
                
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${config.apiKey}` },
                    body: formData
                });
                
                if (!response.ok) {
                    const errText = await response.text();
                    throw new Error(`Custom Edit Error (${response.status}): ${errText}`);
                }
                
                const data = await response.json();
                if (data.data && data.data.length > 0) {
                    const item = data.data[0];
                    if (item.b64_json) {
                        let cleanB64 = item.b64_json.replace(/[\r\n\s]+/g, '');
                        if (!cleanB64.startsWith('data:image')) cleanB64 = `data:image/png;base64,${cleanB64}`;
                        return [cleanB64];
                    }
                    if (item.url) return [item.url];
                }
                throw new Error("No image data in response");
            }
        } catch (e) {
            console.warn("Direct Edit failed, falling back to proxy...", e);
        }
    }

    const payload = { image: resizedBase64, prompt, count, aspectRatio };
    const result = await callAIProxy('edit_image', payload, config);
    
    if (result.is_proxy_task && result.task_id) {
        const finalResult = await pollProxyTask(result.task_id, config);
        let results: string[] = [];
        if (Array.isArray(finalResult)) results = finalResult;
        else if (finalResult.results && Array.isArray(finalResult.results)) results = finalResult.results;
        else if (typeof finalResult === 'string') results = [finalResult];
        else if (finalResult.url) results = [finalResult.url];
        else if (finalResult.base64) results = [finalResult.base64];
        return results.map(cleanBase64Response);
    }

    let results: string[] = [];
    if (Array.isArray(result)) results = result;
    else if (typeof result === 'string') results = [result];
    return results.map(cleanBase64Response);
};

export const generateSceneAudio = async (text: string, voice: string, apiKey?: string, baseUrl?: string): Promise<string> => {
    const config: ServiceConfig = { provider: 'google', apiKey: apiKey, baseUrl: baseUrl };
    const payload = { text, voice };
    const result = await callAIProxy('generate_audio', payload, config);
    if (result.audioBase64) {
        const cleanB64 = result.audioBase64.replace(/[\r\n\s]+/g, '');
        const binaryString = window.atob(cleanB64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) { bytes[i] = binaryString.charCodeAt(i); }
        return createWavUrlFromPcm(bytes);
    }
    if (typeof result === 'string' && result.startsWith('http')) return result;
    throw new Error("Failed to generate audio");
};

function createWavUrlFromPcm(pcmData: Uint8Array, sampleRate: number = 24000): string {
    const header = new ArrayBuffer(44);
    const view = new DataView(header);
    const numChannels = 1;
    const bitDepth = 16;
    const byteRate = sampleRate * numChannels * (bitDepth / 8);
    const blockAlign = numChannels * (bitDepth / 8);
    const dataSize = pcmData.length;

    const writeString = (offset: number, string: string) => {
        for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); 
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    const blob = new Blob([header, pcmData], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
}

export const refinePrompt = async (originalPrompt: string, style: string, config: ServiceConfig, language: 'en' | 'zh'): Promise<string> => {
    const payload = { originalPrompt, style, language };
    const result = await callAIProxy('refine_prompt', payload, config);
    return result.text || result;
};

export const translateText = async (text: string, config: ServiceConfig): Promise<string> => {
    const payload = { text };
    const result = await callAIProxy('translate_text', payload, config);
    return result.text || result;
};

export const applyCameraStyle = async (prompt: string, styleName: string, config: ServiceConfig, language: 'en' | 'zh'): Promise<string> => {
    const payload = { prompt, styleName, language };
    const result = await callAIProxy('apply_camera', payload, config);
    return result.text || result;
};

export const generateCharacterImage = async (name: string, description: string, style: string, config: ServiceConfig, globalContext: string): Promise<string> => {
    const prompt = `Character Reference Sheet for "${name}". Description: ${description}. Style: ${style}. World context: ${globalContext}. REQUIREMENTS: Full body shot, standing pose, looking at camera. Pure white background, isolated on white, clean studio lighting. No background scenery. High detail face.`;
    return generateStoryboardImage(prompt, config, '9:16', undefined);
};

export const generateLocationImage = async (name: string, description: string, style: string, config: ServiceConfig, globalContext: string): Promise<string> => {
    const prompt = `Location/Background Reference for "${name}". Description: ${description}. Style: ${style}. World context: ${globalContext}. REQUIREMENTS: Wide angle environmental shot. High detailed background. Cinematic lighting. No characters in the foreground.`;
    return generateStoryboardImage(prompt, config, '16:9', undefined);
};

export const registerSoraCharacter = async (videoUrl: string, start: number, end: number, config: ServiceConfig): Promise<{ id: string, username: string, avatar?: string, raw?: any }> => {
    // ... (unchanged) ...
    console.log("[Register] Starting registration...");
    const body = { url: videoUrl, video_url: videoUrl, timestamps: `${start},${end}` };
    const rootUrl = config.baseUrl || 'https://your-ai-gateway.example.com';
    let path = '/characters';
    if (config.isZhenzhen) path = '/sora/v1/characters';

    if (config.apiKey) {
        try {
            const cleanBase = config.baseUrl ? config.baseUrl.replace(/\/v1\/?$/, '') : rootUrl;
            const res = await fetchCustomDirect(cleanBase, config.apiKey!, path, body);
            if (res.task_id || (res.id && !res.username)) {
                const taskId = res.task_id || res.id;
                let checkPath = `/generations/${taskId}`;
                if (config.isZhenzhen) checkPath = `/v2/videos/generations/${taskId}`; 
                const finalRes = await pollTask(cleanBase, config.apiKey!, checkPath);
                return parseRegistrationResult(finalRes);
            }
            return parseRegistrationResult(res);
        } catch (e) { console.warn("[Register] Direct API failed, trying proxy...", e); }
    }

    const proxyRes = await callAIProxy('register_character', { videoUrl, start, end }, config);
    if (proxyRes.is_proxy_task && proxyRes.task_id) {
        const finalRes = await pollProxyTask(proxyRes.task_id, config);
        return parseRegistrationResult(finalRes);
    }
    return parseRegistrationResult(proxyRes);
};

function parseRegistrationResult(res: any): { id: string, username: string, avatar?: string, raw?: any } {
    let dataObj = res;
    if (Array.isArray(res)) dataObj = res[0];
    else if (res.data && Array.isArray(res.data)) dataObj = res.data[0];
    else if (res.data && typeof res.data === 'object') dataObj = res.data;
    else if (res.result && typeof res.result === 'object') dataObj = res.result;
    
    if (dataObj.output) {
        const output = dataObj.output;
        if (output.role_id || output.id) dataObj = output;
    }

    return {
        id: dataObj.id || dataObj.role_id || dataObj.character_id,
        username: dataObj.username || dataObj.name || dataObj.role_name || dataObj.character_name,
        avatar: dataObj.profile_picture_url || dataObj.avatar_url || dataObj.avatar,
        raw: res 
    };
}

/**
 * Upload File to Public/Temp Bucket via Proxy
 * Used for intermediate files (e.g. video for Sora registration, audio for separation).
 * Uses 'ai-director-proxy' to get signed URL for the Public Bucket.
 */
export const uploadFileToOSS = async (file: File, config: ServiceConfig): Promise<string> => {
    // If user provided custom R2 credentials in UI (config), use direct client upload (Still to Public bucket if configured so)
    if (config.apiKey && config.accessKeySecret && config.accountId) {
        const s3Client = new S3Client({
            region: 'auto',
            endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
            credentials: { accessKeyId: config.apiKey, secretAccessKey: config.accessKeySecret }
        });
        const key = `${Date.now()}_${file.name.replace(/\s+/g, '_')}`;
        const command = new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: file.type });
        const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
        await fetch(signedUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
        if (config.publicDomain) return `${config.publicDomain.replace(/\/$/, '')}/${key}`;
        return `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${key}`;
    }
    
    // Default: Use Proxy to get Upload URL for System Public Bucket
    try {
        const { uploadUrl, publicUrl } = await callAIProxy('get_upload_url', { filename: file.name, fileType: file.type }, config);
        await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
        return publicUrl;
    } catch (e: any) { throw new Error(`Secure upload failed: ${e.message}`); }
};

export const ensureApiKey = async () => true;
