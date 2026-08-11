
import { v4 as uuidv4 } from 'uuid';

// --- HELPER: Upload Image to ComfyUI Server ---
export const uploadImageToComfy = async (
    base64Data: string,
    baseUrl: string
): Promise<string> => {
    const cleanBase = baseUrl.replace(/\/$/, '');
    
    // Create FormData
    const formData = new FormData();
    const blob = await (await fetch(base64Data)).blob();
    const filename = `upload_${Date.now()}.png`;
    formData.append("image", blob, filename);
    formData.append("overwrite", "true");

    try {
        const res = await fetch(`${cleanBase}/upload/image`, {
            method: 'POST',
            body: formData
        });
        
        if (!res.ok) throw new Error(`Image upload failed: ${res.statusText}`);
        
        const data = await res.json();
        // Return the filename or subfolder path used by Comfy
        return data.name; 
    } catch (e) {
        console.error("ComfyUI Image Upload Error:", e);
        throw e;
    }
};

// --- HELPER: Get Image Dimensions from Base64 ---
const getImageDimensions = (base64: string): Promise<{ w: number, h: number }> => {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.width, h: img.height });
        img.onerror = () => resolve({ w: 1024, h: 1024 }); // Fallback
        img.src = base64;
    });
};

// --- CORE GENERATION FUNCTION ---
const executeComfyWorkflow = async (
    workflow: any,
    baseUrl: string
): Promise<string> => {
    const clientId = uuidv4();
    const cleanBase = baseUrl.replace(/\/$/, '');
    const wsProtocol = cleanBase.startsWith('https') ? 'wss://' : 'ws://';
    const wsHost = cleanBase.replace(/^https?:\/\//, '');
    const wsUrl = `${wsProtocol}${wsHost}/ws?clientId=${clientId}`;

    return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl);
        let promptId = '';

        socket.onopen = async () => {
            try {
                const res = await fetch(`${cleanBase}/prompt`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        prompt: workflow,
                        client_id: clientId
                    })
                });
                
                if (!res.ok) throw new Error(`ComfyUI Error: ${res.statusText}`);
                const data = await res.json();
                promptId = data.prompt_id;
                console.log("ComfyUI Task Queued:", promptId);
            } catch (e) {
                socket.close();
                reject(e);
            }
        };

        socket.onmessage = async (event) => {
            if (event.data instanceof Blob || event.data instanceof ArrayBuffer) return;

            let msg;
            try { msg = JSON.parse(event.data); } catch (e) { return; }
            
            if (msg.type === 'executing' && msg.data.node === null && msg.data.prompt_id === promptId) {
                console.log("ComfyUI Execution Finished. Fetching history...");
                try {
                    const historyRes = await fetch(`${cleanBase}/history/${promptId}`);
                    const historyData = await historyRes.json();
                    const promptHistory = historyData[promptId];
                    const outputs = promptHistory.outputs;
                    
                    // Scan outputs for images (Video nodes also output images/gifs usually in SaveImage)
                    for (const nodeId in outputs) {
                        const output = outputs[nodeId];

                        // 1. Check Images / Videos
                        if (output.images && output.images.length > 0) {
                            const imgInfo = output.images[0];
                            const filename = imgInfo.filename;
                            const subfolder = imgInfo.subfolder;
                            const type = imgInfo.type;
                            let url = `${cleanBase}/view?filename=${encodeURIComponent(filename)}&type=${type}`;
                            if (subfolder) url += `&subfolder=${encodeURIComponent(subfolder)}`;
                            
                            if (filename.match(/\.(mp4|webm|mov)$/i)) {
                                socket.close();
                                resolve(url);
                                return;
                            } else {
                                const imgBlobRes = await fetch(url);
                                const imgBlob = await imgBlobRes.blob();
                                const blobUrl = URL.createObjectURL(imgBlob);
                                socket.close();
                                resolve(blobUrl);
                                return;
                            }
                        }
                        
                        // 2. Check GIFs / Video Combine
                        if (output.gifs && output.gifs.length > 0) {
                             const gifInfo = output.gifs[0];
                             const url = `${cleanBase}/view?filename=${encodeURIComponent(gifInfo.filename)}&type=${gifInfo.type}&subfolder=${encodeURIComponent(gifInfo.subfolder)}`;
                             socket.close();
                             resolve(url);
                             return;
                        }

                        // 3. Check Audio (NEW)
                        if (output.audio && output.audio.length > 0) {
                            const audioInfo = output.audio[0];
                            const filename = audioInfo.filename;
                            const subfolder = audioInfo.subfolder;
                            const type = audioInfo.type;
                            let url = `${cleanBase}/view?filename=${encodeURIComponent(filename)}&type=${type}`;
                            if (subfolder) url += `&subfolder=${encodeURIComponent(subfolder)}`;
                            
                            // Audio usually doesn't need Blob conversion for immediate playback, but consistent URL is good
                            socket.close();
                            resolve(url);
                            return;
                        }
                    }
                    throw new Error("No output found in ComfyUI history");
                } catch (e) {
                    socket.close();
                    reject(e);
                }
            }
        };

        socket.onerror = (err) => {
            console.error("ComfyUI WS Error", err);
            reject(new Error("WebSocket connection to ComfyUI failed."));
        };
    });
};

// --- ROBUST WORKFLOW MODIFIERS ---

// Helper: Find KSampler to set seed
const updateWorkflowSeed = (workflow: any) => {
    const seed = Math.floor(Math.random() * 1000000000000);
    let found = false;
    for (const id in workflow) {
        const node = workflow[id];
        // Common Seed Fields
        if (node.inputs.seed !== undefined) { node.inputs.seed = seed; found = true; }
        if (node.inputs.noise_seed !== undefined) { node.inputs.noise_seed = seed; found = true; }
    }
    // if (!found) console.warn("ComfyService: No Seed input found.");
};

// Helper: Smart Prompt Updater
const updateWorkflowPrompt = (workflow: any, prompt: string) => {
    // Simplified strategy: Find any node with 'text' or 'prompt' inputs and inject
    // Prefer nodes connected to KSampler if possible, but basic scan is usually sufficient for single-purpose workflows
    let updated = false;
    for (const id in workflow) {
        const node = workflow[id];
        const type = node.class_type.toLowerCase();
        
        // Skip negative prompts if identifiable
        if (node._meta?.title?.toLowerCase().includes('negative')) continue;

        if (type.includes('textencode') || type.includes('cliptext') || type.includes('prompt')) {
            if (node.inputs.text !== undefined) { node.inputs.text = prompt; updated = true; break; }
            if (node.inputs.string !== undefined) { node.inputs.string = prompt; updated = true; break; }
        }
    }
    if (!updated) console.warn("ComfyService: Could not find prompt node.");
};

// Helper: Update EmptyLatent size with calculated dimensions
const updateWorkflowResolution = (workflow: any, aspectRatio: string, longEdge: number = 1024, explicitWidth?: number, explicitHeight?: number) => {
    let width = longEdge;
    let height = longEdge;

    if (explicitWidth && explicitHeight) {
        width = explicitWidth;
        height = explicitHeight;
    } else {
        if (aspectRatio === '16:9') { width = longEdge; height = Math.round(longEdge * (9/16)); } 
        else if (aspectRatio === '9:16') { height = longEdge; width = Math.round(longEdge * (9/16)); } 
        else if (aspectRatio === '4:3') { width = longEdge; height = Math.round(longEdge * (3/4)); } 
        else if (aspectRatio === '1:1') { width = longEdge; height = longEdge; } 
    }

    width = Math.round(width / 8) * 8;
    height = Math.round(height / 8) * 8;

    for (const id in workflow) {
        const type = workflow[id].class_type;
        if (type === 'EmptyLatentImage' || type === 'EmptySD3LatentImage') {
            if (workflow[id].inputs.width) workflow[id].inputs.width = width;
            if (workflow[id].inputs.height) workflow[id].inputs.height = height;
        }
    }
};

// Helper: Update LoadImage node
const updateWorkflowInputImage = (workflow: any, filename: string) => {
    for (const id in workflow) {
        if (workflow[id].class_type === 'LoadImage') {
            if (workflow[id].inputs.image !== undefined) {
                workflow[id].inputs.image = filename;
                break; 
            }
        }
    }
};

// --- EXPORTS ---

export const generateComfyImage = async (
    promptText: string,
    baseUrl: string,
    aspectRatio: string = '16:9',
    workflowJson?: string,
    inputImageBase64?: string, 
    longEdgeSize: number = 1024
): Promise<string> => {
    if (!workflowJson) throw new Error("No ComfyUI Workflow selected.");
    let workflow;
    try {
        workflow = JSON.parse(workflowJson);
        updateWorkflowSeed(workflow);
        updateWorkflowPrompt(workflow, promptText);
        updateWorkflowResolution(workflow, aspectRatio, longEdgeSize);
        if (inputImageBase64) {
            const filename = await uploadImageToComfy(inputImageBase64, baseUrl);
            updateWorkflowInputImage(workflow, filename);
        }
    } catch (e) { throw new Error("Invalid Custom Workflow JSON"); }
    return executeComfyWorkflow(workflow, baseUrl);
};

export const generateComfyImageEdit = async (
    base64Image: string,
    prompt: string,
    baseUrl: string,
    workflowJson?: string,
    longEdgeSize: number = 1024 
): Promise<string> => {
    if (!workflowJson) throw new Error("No Custom Img2Img Workflow defined.");
    const filename = await uploadImageToComfy(base64Image, baseUrl);
    let workflow;
    try { workflow = JSON.parse(workflowJson); } catch (e) { throw new Error("Invalid Workflow JSON"); }
    
    updateWorkflowSeed(workflow);
    updateWorkflowPrompt(workflow, prompt);
    updateWorkflowInputImage(workflow, filename);
    
    try {
        const { w, h } = await getImageDimensions(base64Image);
        updateWorkflowResolution(workflow, '', 0, w, h); 
    } catch (e) {}
    
    return executeComfyWorkflow(workflow, baseUrl);
};

export const generateComfyVideo = async (
    prompt: string,
    baseUrl: string,
    inputImageBase64: string | undefined,
    workflowJson?: string
): Promise<string> => {
    if (!workflowJson) throw new Error("No Custom Video Workflow defined.");
    let workflow;
    try { workflow = JSON.parse(workflowJson); } catch (e) { throw new Error("Invalid Workflow JSON"); }
    if (inputImageBase64) {
        const filename = await uploadImageToComfy(inputImageBase64, baseUrl);
        updateWorkflowInputImage(workflow, filename);
    }
    updateWorkflowSeed(workflow);
    updateWorkflowPrompt(workflow, prompt);
    return executeComfyWorkflow(workflow, baseUrl);
};

// NEW: Generic Audio Processor via Comfy
export const processComfyAudio = async (
    baseUrl: string,
    workflowJson: string,
    inputs: Record<string, any> = {}
): Promise<string> => {
    let workflow;
    try { workflow = JSON.parse(workflowJson); } catch (e) { throw new Error("Invalid Workflow JSON"); }
    
    // Generic Input Mapping
    updateWorkflowSeed(workflow);
    
    // Handle specific audio inputs if nodes match known types
    for (const id in workflow) {
        const node = workflow[id];
        if (node.class_type === 'LoadAudio' && inputs.audioFilename) {
             node.inputs.audio = inputs.audioFilename;
        }
        // Add more mappings as needed for UVR5 etc nodes
    }

    return executeComfyWorkflow(workflow, baseUrl);
};
