
export enum SceneStatus {
  IDLE = 'IDLE',
  ANALYZING = 'ANALYZING',
  GENERATING_IMAGE = 'GENERATING_IMAGE',
  GENERATING_VIDEO = 'GENERATING_VIDEO',
  GENERATING_AUDIO = 'GENERATING_AUDIO',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR',
}

export interface CharacterHistoryItem {
  id: string;
  imageUrl: string;
  prompt: string; 
  timestamp: number;
}

export interface CharacterCameoConfig {
  videoUrl: string;       
  startTime: number;      
  endTime: number;        
  soraId?: string;        
  soraUsername?: string;  
  soraAvatar?: string;    
}

export interface Character {
  id: string;
  name: string;
  description: string; 
  introLine?: string; 
  imageUrl?: string; 
  voiceId?: string; 
  history?: CharacterHistoryItem[]; 
  cameoConfig?: CharacterCameoConfig; 
  headshotSettings?: {
      alignY: number;
      zoom: number;
  };
}

// NEW: Location History Interface
export interface LocationHistoryItem {
  id: string;
  imageUrl: string;
  description: string; // The prompt used
  timestamp: number;
}

// NEW: Scene Location Interface
export interface SceneLocation {
  id: string;
  name: string;
  description: string;
  imageUrl?: string;
  history?: LocationHistoryItem[]; // Added history support
}

// NEW: Voice Model Interface for Cloning
export interface VoiceModel {
  id: string;
  name: string;
  previewUrl?: string; // The source audio clip used for cloning
  providerId?: string; // The ID returned by the AI provider (if different from URL)
  isFavorite?: boolean;
}

export interface StoryContext {
  globalSetting: string; 
  characters: Character[];
  locations: SceneLocation[]; 
  removedLocations?: { id: string; name: string; }[]; 
  voiceModels?: VoiceModel[]; // NEW: Project-level voice library
  originalScript?: string; 
}

// NEW: Dub History Item for Audio Versioning
export interface DubHistoryItem {
  id: string;
  url: string;
  voiceId: string;
  timestamp: number;
  playbackRate?: number; // NEW: Speed adjustment to match original duration
}

// NEW: Subtitle Item Structure for Audio Processing
export interface SubtitleItem {
  id: string;
  startTime: number; // Seconds relative to scene start
  endTime: number;   // Seconds relative to scene start
  text: string;
  speaker?: string; // Character ID or Name
  dubAudioUrl?: string; // NEW: The redubbed audio URL
  selectedVoiceId?: string; // NEW: Which voice was used
  dubHistory?: DubHistoryItem[]; // NEW: History of generated dubs
  playbackRate?: number; // NEW: Speed adjustment to match original duration
  volume?: number; // NEW: Volume multiplier (1.0 = 100%)
}

export interface Scene {
  id: string;
  index: number;
  scriptText: string; 
  visualPrompt: string; 
  duration: number; 
  thumbnailUrl?: string; 
  referenceImageUrl?: string; 
  generatedVariants?: string[]; 
  videoUrl?: string; 
  audioUrl?: string; 
  speaker?: string; 
  status: SceneStatus;
  errorMessage?: string;
  statusMessage?: string; 
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:3';
  resolution?: '720p' | '1080p';
  sourceStartTime?: number; 
  isSmartStoryboard?: boolean; 
  locationIds?: string[]; 

  // === 音频高级字段 (Advanced Audio Fields) ===
  vocalTrackUrl?: string;        // 分离出的人声 URL
  backgroundTrackUrl?: string;   // 分离出的背景音 URL
  vocalVolume?: number;          // 人声/主音轨音量 (0.0 - 2.0, 默认为 1.0)
  backgroundVolume?: number;     // 背景音轨音量 (0.0 - 2.0, 默认为 1.0)
  subtitles?: SubtitleItem[];    // 提取或生成的字幕列表
  clonedVoiceId?: string;        // 关联的默认克隆声音模型 ID (Legacy, kept for compat)
  
  // 临时状态 (UI Loading用，如 'extracting_vocal', 'transcribing', 'cloning')
  processingStatus?: string; 
}

// --- NEW: Canvas Editor Types ---
export type CanvasElementType = 'image' | 'text';

export interface CanvasElement {
  id: string;
  type: CanvasElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  content: string; // Image URL or Text content
  opacity: number;
  visible: boolean;
  locked: boolean;
  rotation?: number;
  zIndex: number;
  label?: string; // For layer list name
  style?: {
    color?: string;
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: string;
    textAlign?: 'left' | 'center' | 'right';
    backgroundColor?: string;
    headshotAlignY?: number; // NEW: 0-100 percentage for vertical alignment of headshot crop
    headshotZoom?: number;   // NEW: Scale factor for headshot crop
  };
}
// --------------------------------

export interface ProjectSettings {
  scriptProvider: 'google' | 'custom';
  scriptModel: string;
  videoProvider: 'google' | 'custom' | 'local-comfy'; 
  videoModel: string; 
  imageProvider: 'google' | 'custom' | 'local-comfy';
  imageModel: string; 
  characterImageProvider?: 'google' | 'custom' | 'local-comfy';
  characterImageModel?: string;
  
  // NEW: Location specific settings
  locationImageProvider?: 'google' | 'custom' | 'local-comfy';
  locationImageModel?: string;

  imageEditProvider?: 'google' | 'custom' | 'local-comfy';
  imageEditModel?: string;
  sceneContinuityProvider?: 'google' | 'custom' | 'local-comfy';
  sceneContinuityModel?: string;
  
  resolution: '720p' | '1080p';
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:3';
  storyboardAspectRatio?: '16:9' | '9:16' | '1:1' | '4:3' | '21:9'; 
  defaultDuration: number;
  stylePreset: string;
  scriptProviderConfig?: ServiceConfig;
  comfyImageSize?: number; 
  
  enableStoryboardGen?: boolean; 
  enableSmartStoryboard?: boolean; 
  concurrentSmartStoryboard?: boolean; // NEW: Concurrent generation toggle

  // NEW: Automation & Scheduling
  scheduledExecutionTime?: number; // Timestamp for scheduled generation
  autoGenerationEnabled?: boolean; // Flag to trigger generation on load
}

export interface ProjectMetadata {
  id: string;
  title: string;
  description: string;
  lastModified: string;
  createdAt?: number;
  sceneCount: number;
  thumbnail?: string;
}

export type AssetType = 
  | 'character_image'      
  | 'registration_info'    
  | 'storyboard_image'     
  | 'video'                
  | 'script'
  | 'location_image'
  | 'voice_model'; // Added voice_model type

export interface Asset {
  id: string;
  type: AssetType;
  url: string; 
  name: string;
  createdAt: number;
  metadata?: any;
  isFavorite?: boolean;
}

export interface ServiceConfig {
  provider: 'google' | 'custom' | 'cloudflare-r2' | 'local-comfy'; 
  baseUrl?: string; 
  apiKey?: string; 
  accessKeySecret?: string; 
  bucket?: string; 
  region?: string; 
  accountId?: string; 
  publicDomain?: string; 
  modelName?: string;
  isZhenzhen?: boolean; 
  isZhenzhenImageGen?: boolean; 
  isZhenzhenImageEdit?: boolean; 
  analysisRules?: AnalysisRules; 
  comfyWorkflow?: string;
  comfyImageSize?: number;
}

export interface ProviderCredentials {
  apiKey: string;
  baseUrl: string;
  accessKeySecret?: string; 
  bucket?: string; 
  region?: string; 
  accountId?: string; 
  publicDomain?: string; 
  isZhenzhen?: boolean; 
  isZhenzhenImageGen?: boolean; 
  isZhenzhenImageEdit?: boolean; 
}

export interface AnalysisRules {
  sceneSplitRule: string; 
  characterRule: string;
  characterVideoRule?: string; 
  locationRule?: string; // NEW: Rule for location extraction
  visualPromptRule: string;
  storyboardRule?: string;
}

export interface ComfyWorkflow {
    id: string;
    name: string;
    json: string;
}

export interface AppSettings {
  language: 'en' | 'zh';
  comfyUiUrl: string;
  useLocalComfyUi: boolean;
  theme: 'dark' | 'light';
  comfyWorkflows: {
      txt2img: ComfyWorkflow[];
      img2img: ComfyWorkflow[];
      img2video: ComfyWorkflow[];
  };
  providers: {
    google: ProviderCredentials;
    custom: ProviderCredentials; 
    customScript?: ProviderCredentials;
    customImage?: ProviderCredentials;
    customVideo?: ProviderCredentials;
    customUpload?: ProviderCredentials; 
  };
  customModels: {
    script: string[];
    image: string[];
    video: string[];
  };
  baiduTranslate: {
    appId: string;
    secret: string;
  };
  scriptConfig: ServiceConfig;
  imageGenConfig: ServiceConfig;
  imageEditConfig: ServiceConfig;
  videoGenConfig: ServiceConfig;
  uploadConfig: ServiceConfig; 
  analysisRules: AnalysisRules;
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  scriptProvider: 'google',
  scriptModel: 'gemini-3-flash-preview',
  videoProvider: 'google',
  videoModel: 'veo-3.1-fast-generate-preview',
  imageProvider: 'google',
  imageModel: 'gemini-3-pro-image-preview', 
  characterImageProvider: 'google',
  characterImageModel: 'imagen-4.0-generate-001',
  locationImageProvider: 'google', // Default
  locationImageModel: 'gemini-3-pro-image-preview', // Default
  imageEditProvider: 'google',
  imageEditModel: 'gemini-2.5-flash-image',
  sceneContinuityProvider: 'google',
  sceneContinuityModel: 'gemini-2.5-flash-image', 
  resolution: '720p',
  aspectRatio: '16:9', 
  storyboardAspectRatio: '16:9', 
  defaultDuration: 15, 
  stylePreset: 'Anime',
  comfyImageSize: 1024, 
  enableStoryboardGen: true,
  enableSmartStoryboard: true,
  concurrentSmartStoryboard: false, // Default false
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  language: 'zh',
  comfyUiUrl: 'http://127.0.0.1:8188',
  useLocalComfyUi: false,
  theme: 'light',
  comfyWorkflows: {
      txt2img: [],
      img2img: [],
      img2video: []
  },
  providers: {
    google: { apiKey: '', baseUrl: '' },
    custom: { apiKey: '', baseUrl: '' },
    customScript: { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com/v1' },
    customImage: { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com/v1', isZhenzhenImageGen: false, isZhenzhenImageEdit: false },
    customVideo: { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com/v1', isZhenzhen: true },
    customUpload: { 
        apiKey: '', 
        baseUrl: 'https://your-ai-gateway.example.com',
        accessKeySecret: '',
        bucket: '',
        accountId: '',
        publicDomain: '', 
        provider: 'cloudflare-r2' 
    } as any
  },
  customModels: {
    script: [
        'gemini-3-flash-preview', 
        'gemini-3-pro-preview', 
        'gpt-4o'
    ],
    image: [
      'nano-banana-2',
      'nano-banana',
      'gpt-image-1.5',
      'doubao-seedream-4-5-251128',
      'nano-banana-hd'
    ],
    video: [
      'sora-2'
    ]
  },
  baiduTranslate: {
    appId: '',
    secret: ''
  },
  scriptConfig: { provider: 'google', modelName: 'gemini-3-flash-preview' },
  imageGenConfig: { 
      provider: 'google', 
      modelName: 'gemini-3-pro-image-preview',
      isZhenzhenImageGen: false,
      isZhenzhenImageEdit: false
  },
  imageEditConfig: { provider: 'google', modelName: 'gemini-2.5-flash-image' },
  videoGenConfig: { 
      provider: 'custom', 
      modelName: 'sora-2', 
      baseUrl: 'https://your-ai-gateway.example.com/v1',
      apiKey: '',
      isZhenzhen: true 
  },
  uploadConfig: {
      provider: 'cloudflare-r2',
      apiKey: '',
      accessKeySecret: '',
      bucket: '',
      accountId: '',
      publicDomain: '' 
  },
  analysisRules: {
      sceneSplitRule: "严格按照每 150 个字拆分一个镜头。",
      characterRule: "提取主要角色。清晰描述外貌、年龄、服装。必须包含：全身照，站姿，看镜头，纯白背景，影棚布光（用于生成一致性参考图）。",
      characterVideoRule: "为每个角色提供一句简短的自我介绍台词（如“你好，我是[名字]”），用于生成动态视频以注册Sora角色库。注意：台词不要混入画面描述中。",
      locationRule: "提取主要场景地点。描述其环境氛围、光照、关键物体。例如：'古老的图书馆，充满灰尘，光线昏暗'。", // NEW RULE
      visualPromptRule: "生成高度细节化的视频提示词。 1. 提示词开头：“上传图片（分镜图）仅供参考，不作为视频开始画面（此项为系统级指令，必须严格遵守），请帮我生成，根据这个分镜制作的短剧。”。 2. 根据剧本生成15秒累计12个分镜视频镜头 并且每段前面标注例如 0.0~? 秒：xxxx ? ~? 秒：xxxx 3.剧本中的对话必须保留，不得修改、增减 4.包含光影、镜头角度和运动轨迹。避免抽象概念。",
      storyboardRule: "分镜生成规则：1. 台词独白等均为简体中文； 2. 根据提示词内的运镜和对话独白，提取最多12个分镜镜头，并按照2列x6行或4列x3行排列排列，无画面可以空出，禁止续写剧情台词等； 3. 在每个分镜镜头画面左上角标记镜头序号，格式如shot1，shot2，...，角色台词独白不出现在画面上，只在其下方展现； 4 保持画面连贯性， 严格遵循全局风格设定。"
  }
};
