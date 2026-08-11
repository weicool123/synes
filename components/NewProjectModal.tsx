
import React from 'react';
import { X, Clapperboard, Sparkles, User } from 'lucide-react';
import { AppSettings, ProjectSettings } from '../types';
import { TRANSLATIONS } from '../utils/translations';

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'en' | 'zh';
  settings: ProjectSettings;
  onSettingsChange: (settings: ProjectSettings) => void;
  appSettings: AppSettings;
  projectName: string;
  onProjectNameChange: (name: string) => void;
  script: string;
  onScriptChange: (script: string) => void;
  characterDesc: string;
  onCharacterDescChange: (desc: string) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
  analysisProgress: number;
  analysisStepMessage: string;
  onOpenRules: () => void;
}

const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  onClose,
  language = 'en',
  settings,
  onSettingsChange,
  appSettings,
  projectName,
  onProjectNameChange,
  script,
  onScriptChange,
  characterDesc,
  onCharacterDescChange,
  onAnalyze,
  isAnalyzing,
  analysisProgress,
  analysisStepMessage,
  onOpenRules
}) => {
  if (!isOpen) return null;

  const t = TRANSLATIONS[language].modal;
  const commonT = TRANSLATIONS[language].editor;

  // --- Helper Functions to Get Models ---
  const getScriptModels = () => {
    if (settings.scriptProvider === 'custom') {
        const customList = appSettings.customModels?.script || [];
        if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
        return customList.map(model => ({ value: model, label: model }));
    }
    return [
        { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (Preview)' },
        { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
        { value: 'gemini-3-pro-preview', label: 'Gemini 3 Pro (Preview)' }
    ];
  };

  const getImageModels = () => {
    if (settings.imageProvider === 'custom') {
        const customList = appSettings.customModels?.image || [];
        if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
        return customList.map(model => ({ value: model, label: model }));
    }
    if (settings.imageProvider === 'local-comfy') {
        const workflows = appSettings.comfyWorkflows?.txt2img || [];
        if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
        return workflows.map(wf => ({ value: wf.id, label: wf.name }));
    }
    return [
        { value: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro (HQ)' },
        { value: 'imagen-4.0-generate-001', label: 'Imagen 4.0 (High Quality)' },
        { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash (Fast)' }
    ];
  };

  const getVideoModels = () => {
    if (settings.videoProvider === 'custom') {
        const customList = appSettings.customModels?.video || [];
        if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
        return customList.map(model => ({ value: model, label: model }));
    }
    if (settings.videoProvider === 'local-comfy') {
        const workflows = appSettings.comfyWorkflows?.img2video || [];
        if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
        return workflows.map(wf => ({ value: wf.id, label: wf.name }));
    }
    return [
        { value: 'veo-3.1-fast-generate-preview', label: 'Veo Fast (Preview)' },
        { value: 'veo-3.1-generate-preview', label: 'Veo High Quality' }
    ];
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-3xl p-6 animate-in zoom-in-95 duration-200 overflow-y-auto max-h-[90vh] custom-scrollbar">
        
        {/* Header */}
        <div className="flex justify-between items-center mb-6 pb-4 border-b border-gray-100 dark:border-gray-800">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t.newProject}</h2>
            <button 
                onClick={onOpenRules} 
                className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-lg text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-900/40 transition"
            >
                <Clapperboard size={14} />
                {language === 'zh' ? '配置导演规则' : 'Director Rules'}
            </button>
        </div>
        
        <div className="space-y-6">
            {/* Project Name */}
            <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">{t.projectName}</label>
                <input 
                    type="text" 
                    className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/50 transition-colors" 
                    placeholder={t.enterProjectName} 
                    value={projectName} 
                    onChange={(e) => onProjectNameChange(e.target.value)} 
                />
            </div>

            {/* Engine Configurations Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 bg-gray-50/50 dark:bg-gray-800/30 rounded-xl border border-gray-100 dark:border-gray-800">
                {/* Script Analysis */}
                <div className="space-y-3">
                     <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                        {language === 'zh' ? '剧本分析引擎 (Script)' : 'Script Engine'}
                     </label>
                     <div className="grid grid-cols-1 gap-2">
                        <select 
                            value={settings.scriptProvider || 'google'} 
                            onChange={(e) => { 
                                const provider = e.target.value as any; 
                                let defaultModel = 'gemini-3-flash-preview'; 
                                if (provider === 'custom') { 
                                    const customList = appSettings.customModels?.script || []; 
                                    defaultModel = customList.length > 0 ? customList[0] : 'gpt-4o'; 
                                } 
                                onSettingsChange({ ...settings, scriptProvider: provider, scriptModel: defaultModel }); 
                            }} 
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs outline-none focus:border-indigo-500"
                        > 
                            <option value="google">Google Gemini</option> 
                            <option value="custom">Custom (OpenAI)</option> 
                        </select>
                        <select 
                            value={settings.scriptModel} 
                            onChange={(e) => onSettingsChange({...settings, scriptModel: e.target.value})} 
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs outline-none focus:border-indigo-500"
                        > 
                            {getScriptModels().map(m => ( <option key={m.value} value={m.value}>{m.label}</option> ))} 
                        </select>
                     </div>
                </div>

                {/* Storyboard Generation */}
                <div className="space-y-3">
                     <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                        {language === 'zh' ? '分镜生成引擎 (Storyboard)' : 'Storyboard Engine'}
                     </label>
                     <div className="grid grid-cols-1 gap-2">
                        <select 
                            value={settings.imageProvider || 'google'} 
                            onChange={(e) => { 
                                const provider = e.target.value as any; 
                                let defaultModel = 'gemini-3-pro-image-preview'; 
                                if (provider === 'custom') { 
                                    const customList = appSettings.customModels?.image || []; 
                                    defaultModel = customList.length > 0 ? customList[0] : 'dall-e-3'; 
                                } else if (provider === 'local-comfy') { 
                                    defaultModel = appSettings.comfyWorkflows?.txt2img?.[0]?.id || ''; 
                                } 
                                onSettingsChange({ ...settings, imageProvider: provider, imageModel: defaultModel }); 
                            }} 
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs outline-none focus:border-indigo-500"
                        > 
                            <option value="google">Google Gemini/Imagen</option> 
                            <option value="custom">Custom (OpenAI)</option> 
                            {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>} 
                        </select>
                        <select 
                            value={settings.imageModel} 
                            onChange={(e) => onSettingsChange({...settings, imageModel: e.target.value})} 
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs outline-none focus:border-indigo-500"
                        > 
                            {getImageModels().map(m => ( <option key={m.value} value={m.value}>{m.label}</option> ))} 
                        </select>
                     </div>
                </div>

                {/* Video Generation */}
                <div className="space-y-3">
                     <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                        {language === 'zh' ? '视频生成引擎 (Video)' : 'Video Engine'}
                     </label>
                     <div className="grid grid-cols-1 gap-2">
                        <select 
                            value={settings.videoProvider || 'google'} 
                            onChange={(e) => { 
                                const provider = e.target.value as any; 
                                let defaultModel = 'veo-3.1-fast-generate-preview'; 
                                if (provider === 'custom') { 
                                    const customList = appSettings.customModels?.video || []; 
                                    defaultModel = customList.length > 0 ? customList[0] : 'luma-dream-machine'; 
                                } else if (provider === 'local-comfy') { 
                                    defaultModel = appSettings.comfyWorkflows?.img2video?.[0]?.id || ''; 
                                } 
                                onSettingsChange({ ...settings, videoProvider: provider, videoModel: defaultModel }); 
                            }} 
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs outline-none focus:border-indigo-500"
                        > 
                            <option value="google">Google Veo</option> 
                            <option value="custom">Custom (Sora/Luma)</option> 
                            {appSettings.useLocalComfyUi && <option value="local-comfy">Local ComfyUI</option>} 
                        </select>
                        <select 
                            value={settings.videoModel} 
                            onChange={(e) => onSettingsChange({...settings, videoModel: e.target.value})} 
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs outline-none focus:border-indigo-500"
                        > 
                            {getVideoModels().map(m => ( <option key={m.value} value={m.value}>{m.label}</option> ))} 
                        </select>
                     </div>
                </div>

                {/* Toggles */}
                <div className="space-y-3">
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
                        {language === 'zh' ? '生成选项' : 'Options'}
                    </label>
                    <div className="flex flex-col gap-2">
                        <label className="flex items-center justify-between p-2 rounded bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 cursor-pointer">
                            <span className="text-xs text-gray-700 dark:text-gray-300">{language === 'zh' ? '是否使用生成分镜图功能' : 'Generate Storyboard'}</span>
                            <input 
                                type="checkbox" 
                                checked={settings.enableStoryboardGen !== false}
                                onChange={(e) => onSettingsChange({...settings, enableStoryboardGen: e.target.checked})}
                                className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                            />
                        </label>
                        {settings.enableStoryboardGen !== false && (
                            <>
                                <label className="flex items-center justify-between p-2 rounded bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 cursor-pointer animate-in fade-in">
                                    <span className="text-xs text-gray-700 dark:text-gray-300">{language === 'zh' ? '是否使用智能分镜功能' : 'Use Smart Storyboard'}</span>
                                    <input 
                                        type="checkbox" 
                                        checked={settings.enableSmartStoryboard !== false}
                                        onChange={(e) => onSettingsChange({...settings, enableSmartStoryboard: e.target.checked})}
                                        className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                                    />
                                </label>
                                <label className="flex items-center justify-between p-2 rounded bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 cursor-pointer animate-in fade-in">
                                    <span className="text-xs text-gray-700 dark:text-gray-300">{language === 'zh' ? '是否并发生成智能分镜图' : 'Concurrent Generation'}</span>
                                    <input 
                                        type="checkbox" 
                                        checked={settings.concurrentSmartStoryboard === true}
                                        onChange={(e) => onSettingsChange({...settings, concurrentSmartStoryboard: e.target.checked})}
                                        className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                                    />
                                </label>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Visual Style */}
            <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">{language === 'zh' ? '视觉风格' : 'Visual Style'}</label>
                <select 
                    value={settings.stylePreset} 
                    onChange={(e) => onSettingsChange({ ...settings, stylePreset: e.target.value })} 
                    className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-indigo-500"
                > 
                    <option value="Anime">Anime (日系动漫)</option> 
                    <option value="Cinematic">Cinematic Film (电影质感)</option> 
                    <option value="Photorealistic">Photorealistic (真实摄影)</option> 
                    <option value="3D Animation">3D Animation (3D 动画)</option> 
                    <option value="Cyberpunk">Cyberpunk (赛博朋克)</option> 
                    <option value="Chinese Ink">Chinese Ink (中国水墨)</option> 
                    <option value="Watercolor">Watercolor (水彩艺术)</option> 
                    <option value="Noir">Noir (黑白电影)</option> 
                    <option value="Vintage">Vintage Film (复古胶片)</option> 
                    <option value="Concept Art">Concept Art (概念设计)</option> 
                    <option value="Pixar Style">Pixar Style (皮克斯风格)</option> 
                    <option value="Claymation">Claymation (黏土动画)</option> 
                    <option value="Documentary">Documentary (纪录片)</option> 
                </select>
            </div>

            {/* Characters */}
            <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5 flex items-center gap-1.5">
                   <User size={12} className="text-indigo-500" />
                   {language === 'zh' ? '角色描述 (优先于剧本提取)' : 'Character Descriptions'}
                </label>
                <textarea 
                    className="w-full h-20 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm outline-none resize-none focus:border-indigo-500 transition-all placeholder-gray-400" 
                    placeholder={language === 'zh' ? '例如：\n男主：25岁，黑色短发，穿着白色T恤，眼神坚定。\n女主：20岁，长发，红色连衣裙。' : 'E.g.:\nHero: 25yo, short black hair, white t-shirt.\nHeroine: 20yo, long hair, red dress.'} 
                    value={characterDesc} 
                    onChange={(e) => onCharacterDescChange(e.target.value)}
                ></textarea>
            </div>

            {/* Script */}
            <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">{t.scriptContent}</label>
                <textarea 
                    className="w-full h-40 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 text-sm outline-none resize-none focus:border-indigo-500 transition-all placeholder-gray-400" 
                    placeholder={t.placeholder} 
                    value={script} 
                    onChange={(e) => onScriptChange(e.target.value)}
                ></textarea>
            </div>

            {/* Analyzing Progress */}
            {isAnalyzing && (
                <div className="animate-in fade-in slide-in-from-bottom-2 bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-lg border border-indigo-100 dark:border-indigo-800">
                    <div className="flex justify-between text-xs font-medium text-indigo-700 dark:text-indigo-300 mb-2">
                        <span className="flex items-center gap-2"><Sparkles size={14} className="animate-pulse" />{t.analyzing}</span>
                        <span>{Math.round(analysisProgress)}%</span>
                    </div>
                    <div className="h-2 w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500 transition-all duration-300 ease-out relative" style={{ width: `${analysisProgress}%` }}>
                            <div className="absolute inset-0 bg-white/30 w-full h-full animate-[shimmer_1s_infinite] transform -skew-x-12" style={{ backgroundImage: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.5), transparent)' }}></div>
                        </div>
                    </div>
                    <p className="text-xs text-indigo-500 dark:text-indigo-400 mt-2 text-center animate-pulse font-medium">{analysisStepMessage || t.analyzingDesc}</p>
                </div>
            )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100 dark:border-gray-800 sticky bottom-0 bg-white dark:bg-gray-900 z-10">
            <button 
                onClick={onClose} 
                className="text-sm px-5 py-2.5 rounded-lg font-medium text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 transition"
            >
                {t.cancel}
            </button>
            <button 
                onClick={onAnalyze} 
                disabled={isAnalyzing || !script} 
                className="px-6 py-2.5 rounded-lg font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-500/30 transition transform active:scale-95 flex items-center gap-2"
            >
                {isAnalyzing ? t.analyzing : (language === 'zh' ? '开始分析 (生成分镜)' : t.create)}
            </button>
        </div>

      </div>
    </div>
  );
};

export default NewProjectModal;
