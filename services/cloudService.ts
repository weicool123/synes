
import { supabase, supabaseUrl } from './supabaseClient';
import { Asset, ProjectMetadata, Scene, StoryContext, ProjectSettings } from '../types';
import { saveProjectToDB, saveAssetToDB, saveFileToCache, getFileFromCache } from './storageService';

// --- Concurrency Control (Semaphore) ---
class Semaphore {
    private tasks: (() => void)[] = [];
    constructor(private count: number) {}

    async acquire() {
        if (this.count > 0) {
            this.count--;
            return;
        }
        await new Promise<void>(resolve => this.tasks.push(resolve));
    }

    release() {
        if (this.tasks.length > 0) {
            const next = this.tasks.shift();
            if (next) next();
        } else {
            this.count++;
        }
    }
}
// Limit concurrent uploads to 3
const uploadSemaphore = new Semaphore(3);

// In-memory runtime cache for Blob URLs to avoid memory leaks/re-creation
const blobUrlCache = new Map<string, string>();
// REVERSE MAP: BlobURL/HttpURL -> Storage Key (Crucial for saving back to DB and Refreshing)
const urlToKeyMap = new Map<string, string>();

// Helper: Convert URL (Base64/Data/Http) to Blob
const urlToBlob = async (url: string): Promise<Blob> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch blob from ${url}: ${res.statusText}`);
    return await res.blob();
}

// Helper: Calculate SHA-256 Hash of a Blob
const calculateBlobHash = async (blob: Blob): Promise<string> => {
    const buffer = await blob.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

/**
 * 核心：智能资源解析器 (Smart Asset Resolver)
 * 逻辑：
 * 1. 如果是 HTTP URL -> 直接返回 (Legacy/External)
 * 2. 如果是 Blob/Data URL -> 直接返回 (Runtime)
 * 3. 如果是 存储路径 (Path/Key) -> 
 *    a. 查 IndexedDB 缓存 -> 命中 -> 创建 blobURL
 *    b. 未命中 -> 请求 Presigned GET -> 下载 -> 存 IndexedDB -> 创建 blobURL
 * 
 * @param pathOrUrl 资源路径或URL
 * @param forceRefresh 是否强制刷新（忽略内存缓存，重新从DB/Cloud加载）
 */
export const resolveSmartPath = async (pathOrUrl: string, forceRefresh: boolean = false): Promise<string> => {
    if (!pathOrUrl) return '';
    
    let storageKey = pathOrUrl;

    // 1. Check if input is a URL (Http/Blob/Data)
    if (pathOrUrl.startsWith('http') || pathOrUrl.startsWith('data:') || pathOrUrl.startsWith('blob:')) {
        if (!forceRefresh) {
            return pathOrUrl;
        }
        
        // If forcing refresh on a URL, we MUST find the original storage Key.
        // Try map first
        let mappedKey = urlToKeyMap.get(pathOrUrl);
        
        // RECOVERY: If map fails (e.g. page reload), try to extract key from R2 URL structure
        if (!mappedKey && pathOrUrl.includes('r2.cloudflarestorage.com')) {
             try {
                 const u = new URL(pathOrUrl);
                 // Pathname usually starts with /KEY (or /BUCKET/KEY, but for custom domains/workers usually just /KEY)
                 // Based on logs: /user_id/projects/file.png
                 const path = u.pathname.startsWith('/') ? u.pathname.substring(1) : u.pathname;
                 
                 // Heuristic: Valid keys usually look like "uuid/folder/filename"
                 if (path.split('/').length >= 2) {
                     mappedKey = decodeURIComponent(path);
                     console.log(`[Cloud] Recovered key from expired URL: ${mappedKey}`);
                     // Re-register to map for future use
                     urlToKeyMap.set(pathOrUrl, mappedKey);
                 }
             } catch (e) {
                 // ignore parsing errors
             }
        }

        if (mappedKey) {
            // Found the original key! Proceed to refresh using this key.
            storageKey = mappedKey;
            // Clear up old cache entry since we are refreshing
            blobUrlCache.delete(storageKey); 
        } else {
            // Cannot recover key. Return original URL to avoid breaking external links that might still work.
            console.warn(`[Cloud] Cannot refresh URL without known storage key: ${pathOrUrl}`);
            return pathOrUrl;
        }
    }

    // 2. Now 'storageKey' is treated as the R2 Key (e.g. "user_id/projects/video.mp4")
    
    // SAFETY CHECK: CRITICAL
    // Never send a full URL as a key to the backend. This prevents the "nested URL" 404 error.
    if (storageKey.startsWith('http://') || storageKey.startsWith('https://') || storageKey.startsWith('blob:') || storageKey.startsWith('data:')) {
        return storageKey;
    }

    // Check runtime memory cache first (Skip if forceRefresh)
    if (!forceRefresh && blobUrlCache.has(storageKey)) {
        return blobUrlCache.get(storageKey)!;
    }

    // If forcing refresh, clear the old memory cache entry
    if (forceRefresh) {
        console.log(`[Cloud] Forcing refresh for asset: ${storageKey}`);
        blobUrlCache.delete(storageKey);
    }

    // Check IndexedDB
    try {
        const cachedBlob = await getFileFromCache(storageKey);
        if (cachedBlob) {
            // Found in local DB, generate NEW Blob URL
            const objectUrl = URL.createObjectURL(cachedBlob);
            blobUrlCache.set(storageKey, objectUrl);
            urlToKeyMap.set(objectUrl, storageKey); // Register reverse mapping
            return objectUrl;
        }

        // Cache Miss (or DB empty) -> Fetch from Cloud
        console.log(`[Cloud] Local cache miss for ${storageKey}, downloading from Cloud...`);
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("No session for download");

        // Get Presigned URL for Download
        const { data, error } = await supabase.functions.invoke('r2-presign', {
            body: { action: 'download', filename: storageKey }
        });

        if (error || !data?.url) throw new Error("Failed to sign download url");

        const presignedUrl = data.url;

        // Try to Download Binary for Caching (Handles CORS issues gracefully)
        try {
            const res = await fetch(presignedUrl);
            if (!res.ok) throw new Error(`Download failed ${res.status}`);
            
            const blob = await res.blob();
            
            // Save to IndexedDB Cache
            await saveFileToCache(storageKey, blob);
            
            // Return URL
            const objectUrl = URL.createObjectURL(blob);
            blobUrlCache.set(storageKey, objectUrl);
            urlToKeyMap.set(objectUrl, storageKey); // Register reverse mapping
            return objectUrl;

        } catch (fetchError) {
            console.warn(`[Cloud] Blob fetch failed for ${storageKey} (likely CORS), falling back to Presigned URL.`, fetchError);
            // Fallback: Return the presigned URL directly. 
            // Browsers can often display these in <img>/video tags even if fetch/XHR fails due to CORS.
            // We cache it in memory to avoid repeated signing requests in this session.
            blobUrlCache.set(storageKey, presignedUrl);
            urlToKeyMap.set(presignedUrl, storageKey); // Register reverse mapping
            return presignedUrl;
        }

    } catch (e) {
        console.error(`[Cloud] Failed to resolve asset completely: ${storageKey}`, e);
        return ''; // Return empty to indicate failure, UI should handle placeholder
    }
};

// --- Hydration Whitelist ---
// List of all keys in the state object that might contain an asset URL/Key requiring resolution.
const ASSET_KEYS_TO_HYDRATE = [
    'url', 
    'videoUrl', 
    'audioUrl', 
    'imageUrl', 
    'referenceImageUrl', 
    'thumbnailUrl', 
    // Collections to recurse into
    'scenes', 
    'characters', 
    'locations', 
    'subtitles', 
    'dubHistory',
    'voiceModels',
    'history',
    'generatedVariants',
    // Audio specific
    'vocalTrackUrl', 
    'backgroundTrackUrl', 
    'dubAudioUrl', 
    'previewUrl',
    // Configs
    'cameoConfig'
];

// Helper: Recursive processor to hydrate assets in a project object
// NOW EXPORTED for App.tsx to use on load
export const hydrateProjectAssets = async (obj: any): Promise<any> => {
    if (typeof obj === 'string') {
        // 1. If it looks like a Storage Key (contains / but not http), resolve it
        if (obj.includes('/') && !obj.startsWith('http') && !obj.startsWith('data:') && !obj.startsWith('blob:')) {
             // Relaxed Regex for Key Detection - Updated to include 'generated' folder for server-side gens
             const isLikelyKey = obj.match(/^[a-zA-Z0-9-]+\/(projects|library|generated)\/.*\.[a-zA-Z0-9]+$/i);
             if (isLikelyKey) {
                 return await resolveSmartPath(obj);
             }
        }
        
        // 2. PROACTIVE MAPPING: If it looks like an R2 URL (e.g. loaded from DB state that had raw URLs)
        // We register it in urlToKeyMap immediately so subsequent forceRefresh calls can succeed.
        if (obj.includes('r2.cloudflarestorage.com') && obj.startsWith('http')) {
             try {
                 const u = new URL(obj);
                 const key = decodeURIComponent(u.pathname.substring(1));
                 // Basic check if it looks like a key
                 if (key.split('/').length >= 2) {
                     urlToKeyMap.set(obj, key);
                 }
             } catch(e){}
        }

        return obj;
    }
    if (Array.isArray(obj)) {
        return Promise.all(obj.map(item => hydrateProjectAssets(item)));
    }
    if (obj !== null && typeof obj === 'object') {
        const newObj: any = {};
        for (const key of Object.keys(obj)) {
            // Optimization: Only traverse fields likely to contain assets or are numeric indices
            if (ASSET_KEYS_TO_HYDRATE.includes(key) || !isNaN(Number(key))) {
                newObj[key] = await hydrateProjectAssets(obj[key]);
            } else {
                newObj[key] = obj[key];
            }
        }
        return newObj;
    }
    return obj;
};

// NEW: Dehydrate function (BlobURL -> Key) for saving to DB
// This ensures we never save temporary blob URLs to IndexedDB
export const dehydrateProjectAssets = (obj: any): any => {
    if (typeof obj === 'string') {
        if (obj.startsWith('blob:') || obj.startsWith('http')) {
            const key = urlToKeyMap.get(obj);
            if (key) return key; // Restore original key if known
            // If unknown (e.g. newly created local blob not yet uploaded), we keep the blob temporarily
            // ideally we should force upload here, but syncProject handles that.
        }
        return obj;
    }
    if (Array.isArray(obj)) {
        return obj.map(item => dehydrateProjectAssets(item));
    }
    if (obj !== null && typeof obj === 'object') {
        const newObj: any = {};
        for (const key of Object.keys(obj)) {
            newObj[key] = dehydrateProjectAssets(obj[key]);
        }
        return newObj;
    }
    return obj;
};


// Helper: Generic Upload Logic -> Returns KEY (Path) not URL
// Deduplicates uploads using SHA-256 hash check against Supabase 'assets' metadata
const uploadToR2Key = async (blob: Blob, folderPath: string): Promise<{ key: string, hash: string }> => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("No active session.");
    const userId = session.user.id;

    // 1. Calculate Hash
    const hash = await calculateBlobHash(blob);

    // 2. Check for Duplicate (Deduplication)
    try {
        // Find any existing asset for this user with the same contentHash
        const { data: existingAssets } = await supabase
            .from('assets')
            .select('url')
            .eq('user_id', userId)
            .contains('metadata', { contentHash: hash })
            .limit(1);

        if (existingAssets && existingAssets.length > 0) {
            console.log(`[Cloud] Deduplication: Reusing existing asset ${existingAssets[0].url}`);
            // Ensure local cache is populated even if we skipped upload
            await saveFileToCache(existingAssets[0].url, blob);
            return { key: existingAssets[0].url, hash };
        }
    } catch (checkError) {
        console.warn("[Cloud] Deduplication check failed, proceeding to upload...", checkError);
    }

    // 3. Proceed with Upload if unique
    await uploadSemaphore.acquire();
    try {
        let mime = blob.type || 'application/octet-stream';
        if (!mime || mime === 'application/octet-stream') {
             // Basic fallback
        }

        let ext = 'bin';
        if (mime.includes('image')) ext = 'png'; 
        else if (mime.includes('video')) ext = 'mp4';
        else if (mime.includes('audio')) ext = 'wav';
        else if (mime.includes('text')) ext = 'txt';
        
        const rawFilename = `${folderPath}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;

        // Get Presigned URL & Key
        const { data, error } = await supabase.functions.invoke('r2-presign', {
            body: { action: 'upload', filename: rawFilename, fileType: mime }
        });

        if (error || !data?.url) throw new Error("Presign failed");

        const uploadUrl = data.url;
        const storageKey = data.key; 

        // Perform Upload
        const uploadRes = await fetch(uploadUrl, {
            method: 'PUT',
            body: blob,
            headers: { 'Content-Type': mime }
        });

        if (!uploadRes.ok) throw new Error(`R2 PUT Failed: ${uploadRes.status}`);

        // Save to Local Cache immediately
        await saveFileToCache(storageKey, blob);
        
        console.log(`[Cloud] Uploaded & Cached: ${storageKey}`);
        return { key: storageKey, hash };

    } catch (e: any) {
        console.error("[Cloud] Upload Error:", e.message);
        throw e;
    } finally {
        uploadSemaphore.release();
    }
};

// NEW: Server-Side Transfer Helper
// Note: Deduplication for server-side transfers is harder without downloading content first.
// We assume server transfers are fresh generations or external URLs.
const transferUrlToR2 = async (url: string, folder: string): Promise<string> => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("No session");

    let ext = 'mp4';
    if (url.match(/\.(png|jpg|jpeg|webp)$/i)) ext = 'png';
    else if (url.match(/\.(mp3|wav)$/i)) ext = 'wav';

    // UPDATED: Request transfer to PRIVATE bucket
    const { data, error } = await supabase.functions.invoke('ai-director-proxy', {
        body: { 
            action: 'save_url_to_r2', 
            payload: { 
                url, 
                path: `${folder}/${Date.now()}_transfer.${ext}`,
                bucketType: 'private' 
            } 
        }
    });
    
    if (error || !data?.success) throw new Error(data?.error || "Server transfer failed");
    return data.data.key;
};

// Helper: Traverse and Upload, replacing Blobs AND External HTTP with Keys
const processObjectForUpload = async (obj: any): Promise<any> => {
    if (typeof obj === 'string') {
        const isBlob = obj.startsWith('blob:');
        const isData = obj.startsWith('data:');
        const isExternalHttp = obj.startsWith('http') && !obj.match(/r2\.cloudflarestorage\.com/); 

        if (isBlob || isData || isExternalHttp) {
            // 1. Check if we already have a key for this blob (it's a hydrated cloud asset)
            const existingKey = urlToKeyMap.get(obj);
            if (existingKey) return existingKey;

            // 2. If no key, upload it.
            try {
                // Try Client-Side Upload First (Cheaper/Faster for direct access)
                const blob = await urlToBlob(obj);
                // Return only the KEY string for the project JSON structure
                const { key } = await uploadToR2Key(blob, `projects`);
                urlToKeyMap.set(obj, key);
                return key; 
            } catch (clientError) {
                // 3. Fallback: Server-Side Transfer (Bypass CORS)
                if (isExternalHttp) {
                    console.warn(`[Cloud] Client upload failed for ${obj}, trying server-side transfer...`);
                    try {
                        const key = await transferUrlToR2(obj, 'projects');
                        urlToKeyMap.set(obj, key);
                        return key;
                    } catch (serverError) {
                        console.error("[Cloud] All upload attempts failed:", serverError);
                        return obj; // Give up, keep original URL
                    }
                }
                console.warn("[Cloud] Upload skipped for field:", clientError);
                return obj; 
            }
        }
        return obj;
    }
    if (Array.isArray(obj)) {
        return Promise.all(obj.map(item => processObjectForUpload(item)));
    }
    if (obj !== null && typeof obj === 'object') {
        const newObj: any = {};
        for (const key of Object.keys(obj)) {
            newObj[key] = await processObjectForUpload(obj[key]);
        }
        return newObj;
    }
    return obj;
};

export const cloudService = {
    hydrateProjectAssets,
    dehydrateProjectAssets,

    // --- 1. Sync Project (Heavy Lifting) ---
    async syncProject(project: ProjectMetadata, fullData: { scenes: Scene[], context: StoryContext, settings: ProjectSettings, lastSaved?: number }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null; 

        console.log(`[Cloud] Syncing project: ${project.title}`);

        // 1. Upload Heavy Assets -> Get Keys (Clean Data)
        let cleanData;
        try {
            cleanData = await processObjectForUpload(fullData);
        } catch (e) {
            console.error("[Cloud] Error processing assets:", e);
            throw e;
        }

        // 2. Save Lightweight JSON to DB
        // Fix: Use numeric timestamp (bigint compatible)
        const payload = {
            id: project.id,
            user_id: user.id,
            title: project.title,
            data: cleanData, 
            updated_at: Date.now() 
        };

        const { error } = await supabase.from('projects').upsert(payload);
        if (error) console.error("[Cloud] DB Sync Error:", error);
        else console.log("[Cloud] Project Synced");
        
        return cleanData; // Return clean data so App can save Keys to local DB
    },

    // --- 1.1 NEW: Update Project Metadata (Lightweight) ---
    async updateProjectMetadata(projectId: string, updates: { title?: string }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        // Fix: Use numeric timestamp
        const { error } = await supabase
            .from('projects')
            .update({ ...updates, updated_at: Date.now() })
            .eq('id', projectId)
            .eq('user_id', user.id); // Security check

        if (error) console.error("[Cloud] Metadata Update Failed:", error);
        else console.log("[Cloud] Metadata Updated");
    },

    // --- 1.2 NEW: Delete Project ---
    async deleteProject(projectId: string) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        console.log(`[Cloud] Deleting project: ${projectId}`);
        const { error } = await supabase
            .from('projects')
            .delete()
            .eq('id', projectId)
            .eq('user_id', user.id);

        if (error) console.error("[Cloud] Delete Project Error:", error);
        else console.log("[Cloud] Project Deleted");
    },

    // --- 2. Sync Asset ---
    async syncAsset(asset: Asset) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        let finalUrl = asset.url;
        let contentHash = asset.metadata?.contentHash;

        const isBlob = asset.url.startsWith('blob:');
        const isData = asset.url.startsWith('data:');
        const isExternalHttp = asset.url.startsWith('http') && !urlToKeyMap.has(asset.url);

        // If local blob OR external HTTP (e.g. Generated Video), upload to R2 and get Key
        if (isBlob || isData || isExternalHttp) {
            try {
                // Check map first (for blobs/hydrated urls)
                const existingKey = urlToKeyMap.get(asset.url);
                if (existingKey) {
                    finalUrl = existingKey;
                    // Note: If cached in map, we assume hash is already handled or not available here. 
                    // To be robust, we could store hash in map too, but map just links BlobURL -> Key.
                } else {
                    // Try Client-Side Upload
                    try {
                        const blob = await urlToBlob(asset.url);
                        // Returns { key, hash }
                        const result = await uploadToR2Key(blob, `library`);
                        finalUrl = result.key;
                        contentHash = result.hash;
                    } catch (clientErr) {
                        // Fallback to Server-Side Transfer if it's an external URL
                        if (isExternalHttp) {
                            console.log("[Cloud] Asset client upload failed, trying server-side...");
                            finalUrl = await transferUrlToR2(asset.url, `library`);
                            // Server side transfer hash isn't returned currently, accept null
                        } else {
                            throw clientErr;
                        }
                    }
                    
                    // Update cache maps
                    urlToKeyMap.set(asset.url, finalUrl);
                    blobUrlCache.set(finalUrl, asset.url.startsWith('http') ? asset.url : asset.url); // Cache original as resolved URL
                }
            } catch (e) {
                console.error("[Cloud] Asset Upload Failed:", e);
                // Fallback: Save original URL to DB if upload fails
            }
        }

        // Fix: Use numeric timestamp
        const payload = {
            id: asset.id,
            user_id: user.id,
            type: asset.type,
            url: finalUrl, // This is now a Path (Key) if uploaded, or original URL if upload failed/not needed
            name: asset.name,
            // MERGE CONTENT HASH INTO METADATA
            metadata: { 
                ...asset.metadata, 
                isFavorite: asset.isFavorite,
                contentHash: contentHash // Store hash for future deduplication
            }, 
            created_at: asset.createdAt // Use numeric timestamp directly
        };

        const { error } = await supabase.from('assets').upsert(payload);
        if (error) console.error("[Cloud] Asset DB Sync Error:", error);
        
        return finalUrl;
    },

    // --- 2.1 NEW: Delete Asset ---
    async deleteAsset(assetId: string) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        console.log(`[Cloud] Deleting asset: ${assetId}`);
        // Only delete the record. We leave the R2 file as "orphaned" for now (safe approach).
        const { error } = await supabase
            .from('assets')
            .delete()
            .eq('id', assetId)
            .eq('user_id', user.id);

        if (error) console.error("[Cloud] Delete Asset Error:", error);
        else console.log("[Cloud] Asset Deleted");
    },

    // --- 3. Pull Data (Download & Hydrate) ---
    async pullAllData(): Promise<{ projects: any[], assets: any[] }> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { projects: [], assets: [] };

        console.log("[Cloud] Pulling data...");

        const { data: projects } = await supabase
            .from('projects')
            .select('*')
            .order('updated_at', { ascending: false });
        
        const { data: assets } = await supabase
            .from('assets')
            .select('*')
            .order('created_at', { ascending: false });

        // Save RAW keys to Local DB (do NOT hydrate here for DB storage)
        // Hydration happens at runtime in App.tsx
        if (projects) {
            for (const p of projects) {
                const rawContent = p.data || p.content;
                if (rawContent) {
                    await saveProjectToDB(p.id, rawContent); 
                }
            }
        }

        if (assets) {
            for (const a of assets) {
                // Save RAW Asset to DB
                const createdTime = typeof a.created_at === 'number' ? a.created_at : new Date(a.created_at).getTime();
                const localAsset: Asset = {
                    id: a.id,
                    type: a.type as any,
                    url: a.url, // Keep as KEY
                    name: a.name,
                    metadata: a.metadata,
                    isFavorite: a.metadata?.isFavorite || false,
                    createdAt: createdTime
                };
                await saveAssetToDB(localAsset, true); 
            }
        }

        return { projects: projects || [], assets: assets || [] };
    },

    // Expose resolver for on-demand use
    resolveAssetUrl: resolveSmartPath
};
