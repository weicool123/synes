
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { SubtitleItem } from '../types';

export interface SceneExportData {
    url: string; // Video URL
    duration: number;
    vocalUrl?: string;
    backgroundUrl?: string;
    dubs?: { url: string; startTime: number; volume: number }[];
    volumes?: { vocal: number; background: number };
    isMuted?: boolean; // NEW: Explicit mute flag
}

class FFmpegService {
    private ffmpeg: FFmpeg | null = null;
    private loaded: boolean = false;
    private loadingPromise: Promise<FFmpeg> | null = null;

    async load() {
        if (this.loaded && this.ffmpeg) return this.ffmpeg;
        if (this.loadingPromise) return this.loadingPromise;

        this.loadingPromise = (async () => {
            try {
                const ffmpeg = new FFmpeg();

                // --- 核心配置：锁定使用单线程 (Single Threaded) 版本 ---
                const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
                
                console.log('[FFmpeg] Downloading Single-Threaded Core...');
                
                // 加载事件监听 (调试用)
                ffmpeg.on('log', ({ message }) => {
                    console.log('[FFmpeg Core]', message);
                });

                await ffmpeg.load({
                    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
                    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
                });

                this.ffmpeg = ffmpeg;
                this.loaded = true;
                console.log('[FFmpeg] Loaded Successfully (Single Threaded)');
                return ffmpeg;
            } catch (e: any) {
                this.loadingPromise = null;
                console.error('[FFmpeg] Load Failed:', e);
                throw new Error(`FFmpeg load failed: ${e.message}`);
            }
        })();

        return this.loadingPromise;
    }

    // 单镜头混音 (用于 AudioEditor)
    async mergeVideoAudio(
        videoUrl: string, 
        subtitles: SubtitleItem[], 
        backgroundUrl?: string,
        vocalUrl?: string,
        volumes?: { vocal: number, background: number }
    ): Promise<Blob> {
        if (!this.loaded) await this.load();
        const ffmpeg = this.ffmpeg!;

        const videoName = 'input.mp4';
        const outputName = 'output.mp4';
        const writtenFiles: string[] = []; 

        const writeFile = async (name: string, url: string) => {
            try {
                const data = await fetchFile(url);
                await ffmpeg.writeFile(name, data);
                writtenFiles.push(name);
            } catch (e: any) {
                console.error(`Error loading ${name} from ${url}`, e);
                throw new Error(`无法加载资源 (CORS 或 链接失效): ${url}`);
            }
        };

        try {
            console.log('[FFmpeg] Downloading assets for merge...');
            await writeFile(videoName, videoUrl);

            const inputs = ['-i', videoName];
            let inputIndex = 1; 
            
            let bgmIndex = -1;
            let vocalIndex = -1;

            if (backgroundUrl) {
                await writeFile('bgm.mp3', backgroundUrl);
                inputs.push('-i', 'bgm.mp3');
                bgmIndex = inputIndex++;
            }

            if (vocalUrl) {
                await writeFile('vocal.wav', vocalUrl);
                inputs.push('-i', 'vocal.wav');
                vocalIndex = inputIndex++;
            }

            const dubsToProcess: {id: string, index: number, startTime: number, volume: number}[] = [];

            for (const sub of subtitles) {
                if (sub.dubAudioUrl) {
                    const dubName = `dub_${sub.id}.wav`;
                    try {
                        await writeFile(dubName, sub.dubAudioUrl);
                        inputs.push('-i', dubName);
                        dubsToProcess.push({
                            id: sub.id,
                            index: inputIndex++,
                            startTime: sub.startTime,
                            volume: sub.volume ?? 1.0 
                        });
                    } catch (e) {
                        console.warn(`Skipping dub ${sub.id} due to load error`, e);
                    }
                }
            }

            let filterChain = '';
            const mixInputs: string[] = [];
            const useSeparatedTracks = vocalIndex !== -1 || bgmIndex !== -1;

            if (useSeparatedTracks) {
                if (bgmIndex !== -1) {
                    const vol = volumes?.background ?? 1.0;
                    filterChain += `[${bgmIndex}:a]volume=${vol}[bg_out];`;
                    mixInputs.push('[bg_out]');
                }
                if (vocalIndex !== -1) {
                    const vol = volumes?.vocal ?? 1.0;
                    filterChain += `[${vocalIndex}:a]volume=${vol}[vocal_out];`;
                    mixInputs.push('[vocal_out]');
                }
            } else {
                // 原音
                const vol = volumes?.vocal ?? 1.0; 
                filterChain += `[0:a]volume=${vol}[orig_out];`;
                mixInputs.push('[orig_out]');
            }

            for (const dub of dubsToProcess) {
                const delayMs = Math.round(dub.startTime * 1000);
                const label = `dub_out_${dub.id}`;
                filterChain += `[${dub.index}:a]volume=${dub.volume},adelay=${delayMs}|${delayMs}[${label}];`;
                mixInputs.push(`[${label}]`);
            }

            const outputMap = ['-map', '0:v']; 

            if (mixInputs.length > 0) {
                filterChain += `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0[aout]`;
                outputMap.push('-map', '[aout]');
            }

            const args = ['-y', ...inputs];
            if (filterChain) args.push('-filter_complex', filterChain);
            args.push(...outputMap);
            args.push('-c:v', 'copy');
            if (mixInputs.length > 0) args.push('-c:a', 'aac');
            args.push('-shortest', outputName);

            console.log('[FFmpeg] Executing:', args.join(' '));
            await ffmpeg.exec(args);

            const data = await ffmpeg.readFile(outputName);
            try { await ffmpeg.deleteFile(outputName); } catch(e){}

            return new Blob([(data as Uint8Array).buffer], { type: 'video/mp4' });

        } catch (e: any) {
            console.error('[FFmpeg] Process Error:', e);
            throw e;
        } finally {
            for (const file of writtenFiles) {
                try { await ffmpeg.deleteFile(file); } catch (e) {}
            }
        }
    }

    /**
     * 多镜头拼接 (Sequence Export)
     * 支持每个镜头包含独立的 Vocal/BGM/Dub 轨道
     */
    async concatScenes(
        scenes: SceneExportData[],
        onProgress?: (progress: number) => void
    ): Promise<Blob> {
        if (!this.loaded) await this.load();
        const ffmpeg = this.ffmpeg!;
        const writtenFiles: string[] = [];
        const outputName = 'final_cut.mp4';

        try {
            const inputs: string[] = [];
            const filterParts: string[] = [];
            let fileIndex = 0;

            // 1. Prepare Inputs
            for (let i = 0; i < scenes.length; i++) {
                const scene = scenes[i];
                const sceneIndex = i;
                
                // Video Input
                const vidFilename = `clip_${i}.mp4`;
                console.log(`[FFmpeg] Loading clip ${i}: ${vidFilename}`);
                onProgress?.(10 + (i / scenes.length) * 30);
                
                try {
                    const data = await fetchFile(scene.url);
                    await ffmpeg.writeFile(vidFilename, data);
                    writtenFiles.push(vidFilename);
                    inputs.push('-i', vidFilename);
                    
                    const videoInputIdx = fileIndex++;
                    
                    // --- Audio Construction for this Scene ---
                    let audioInputs: string[] = [];
                    
                    // A. Background Track
                    if (scene.backgroundUrl) {
                        const bgName = `bg_${i}.mp3`;
                        await ffmpeg.writeFile(bgName, await fetchFile(scene.backgroundUrl));
                        writtenFiles.push(bgName);
                        inputs.push('-i', bgName);
                        const idx = fileIndex++;
                        // Apply volume and trim to video duration
                        // [idx:a]volume=X,atrim=0:D[bg_out]
                        const vol = scene.volumes?.background ?? 1.0;
                        filterParts.push(`[${idx}:a]volume=${vol},atrim=0:${scene.duration}[bg_${i}];`);
                        audioInputs.push(`[bg_${i}]`);
                    }

                    // B. Vocal Track
                    if (scene.vocalUrl) {
                        const vocName = `voc_${i}.wav`;
                        await ffmpeg.writeFile(vocName, await fetchFile(scene.vocalUrl));
                        writtenFiles.push(vocName);
                        inputs.push('-i', vocName);
                        const idx = fileIndex++;
                        const vol = scene.volumes?.vocal ?? 1.0;
                        filterParts.push(`[${idx}:a]volume=${vol},atrim=0:${scene.duration}[voc_${i}];`);
                        audioInputs.push(`[voc_${i}]`);
                    } else if (!scene.backgroundUrl && !scene.dubs?.length && !scene.isMuted) {
                        // Fallback: If no separated tracks, no dubs, AND NOT MUTED, use original video audio
                        filterParts.push(`[${videoInputIdx}:a]volume=1.0[orig_${i}];`);
                        audioInputs.push(`[orig_${i}]`);
                    }

                    // C. Dubs
                    if (scene.dubs && scene.dubs.length > 0) {
                        for (let d = 0; d < scene.dubs.length; d++) {
                            const dub = scene.dubs[d];
                            const dubName = `dub_${i}_${d}.wav`;
                            await ffmpeg.writeFile(dubName, await fetchFile(dub.url));
                            writtenFiles.push(dubName);
                            inputs.push('-i', dubName);
                            const idx = fileIndex++;
                            const delay = Math.round(dub.startTime * 1000);
                            filterParts.push(`[${idx}:a]volume=${dub.volume},adelay=${delay}|${delay},atrim=0:${scene.duration}[dub_${i}_${d}];`);
                            audioInputs.push(`[dub_${i}_${d}]`);
                        }
                    }

                    // D. Mix Audio for this Scene
                    // If multiple inputs, mix them. If one, pass through. If zero, generate silence.
                    if (audioInputs.length > 1) {
                        filterParts.push(`${audioInputs.join('')}amix=inputs=${audioInputs.length}:duration=first:dropout_transition=0[a${i}];`);
                    } else if (audioInputs.length === 1) {
                        // Rename label to match concat expectation
                        const lastLabel = audioInputs[0]; 
                        filterParts.push(`${lastLabel}anull[a${i}];`);
                    } else {
                        // No audio (Silent video or Muted)? Generate silent audio matching video duration
                        filterParts.push(`anullsrc=channel_layout=stereo:sample_rate=44100:d=${scene.duration}[a${i}];`);
                    }

                    // E. Process Video (Scale)
                    filterParts.push(`[${videoInputIdx}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[v${i}];`);

                } catch (e) {
                    console.error(`Failed to load clip ${i}`, e);
                    throw new Error(`Failed to load clip ${i}`);
                }
            }

            onProgress?.(50);

            // 2. Concat
            let concatStr = '';
            for (let i = 0; i < scenes.length; i++) {
                concatStr += `[v${i}][a${i}]`;
            }
            concatStr += `concat=n=${scenes.length}:v=1:a=1[outv][outa]`;
            
            const filterComplex = filterParts.join('') + concatStr;

            const args = [
                '-y',
                ...inputs,
                '-filter_complex', filterComplex,
                '-map', '[outv]',
                '-map', '[outa]',
                '-c:v', 'libx264',
                '-preset', 'ultrafast', 
                '-c:a', 'aac',
                outputName
            ];

            console.log('[FFmpeg] Executing Concat:', args.join(' '));
            onProgress?.(60);
            
            await ffmpeg.exec(args);
            onProgress?.(90);

            // 3. Read Output
            const data = await ffmpeg.readFile(outputName);
            onProgress?.(100);
            
            try { await ffmpeg.deleteFile(outputName); } catch(e){}
            
            return new Blob([(data as Uint8Array).buffer], { type: 'video/mp4' });

        } catch (e: any) {
            console.error('[FFmpeg] Concat Error:', e);
            throw e;
        } finally {
            for (const f of writtenFiles) {
                try { await ffmpeg.deleteFile(f); } catch(e) {}
            }
        }
    }
}

export const ffmpegService = new FFmpegService();
