
import React, { useState } from 'react';
import { X, Clapperboard, Scissors, Type, MapPin, Wand2, Users, ImageIcon, Video as VideoIcon, Palette, RotateCcw, Globe } from 'lucide-react';
import { AppSettings, AnalysisRules, DEFAULT_APP_SETTINGS } from '../types';

interface DirectorRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  appSettings: AppSettings;
  onAppSettingsChange: (newSettings: AppSettings) => void;
  language?: 'en' | 'zh';
}

const DirectorRulesModal: React.FC<DirectorRulesModalProps> = ({
  isOpen,
  onClose,
  appSettings,
  onAppSettingsChange,
  language = 'en'
}) => {
  const [charRuleTab, setCharRuleTab] = useState<'image' | 'video'>('image');

  if (!isOpen) return null;

  const updateAnalysisRule = (field: keyof AnalysisRules, value: string) => {
    const newSettings = {
        ...appSettings,
        analysisRules: {
            ...appSettings.analysisRules,
            [field]: value
        }
    };
    onAppSettingsChange(newSettings);
  };

  const getDefaultRule = (field: keyof AnalysisRules): string => {
      // 如果是中文，使用 types.ts 中定义的默认值
      // 如果是英文，提供英文默认值
      if (language === 'zh') {
           return (DEFAULT_APP_SETTINGS.analysisRules as any)[field] || "";
      } else {
           switch(field) {
               case 'sceneSplitRule': return "Strictly split shots EXACTLY every 150 words.";
               case 'characterRule': return "Extract main characters. Clearly describe appearance, age, clothing. Must include: Full body shot, standing pose, looking at camera, pure white background, studio lighting (for consistency reference).";
               case 'characterVideoRule': return "Provide a short self-introduction line for each character (e.g., 'Hello, I am [Name]'), used to generate dynamic video for Sora character registration. Note: Do not mix dialogue with visual descriptions.";
               case 'locationRule': return "Extract main scene locations. Describe atmosphere, lighting, key objects. E.g. 'Ancient library, dusty, dim lighting'.";
               case 'visualPromptRule': return "Generate highly detailed video prompts. 1. Prompt start: 'Uploaded image (storyboard) is for reference only, not as start frame. Please generate a short play based on this storyboard.' 2. Generate 12 storyboard shots for 15s total, marking segments like 0.0~?s: xxxx. 3. Dialogue must be preserved exactly. 4. Include lighting, camera angles, and motion paths. Avoid abstract concepts.";
               case 'storyboardRule': return "Storyboard Rules: 1. Dialogue/Monologue in language of script; 2. Extract max 12 shots based on prompts, arrange in 2x6 or 4x3 grid, leave empty if no visual; 3. Mark shot number (shot1, shot2...) in top-left of each frame; dialogue appears below frame, not on it; 4. Maintain visual continuity, strictly follow global style.";
               default: return "";
           }
      }
  };

  const resetRule = (field: keyof AnalysisRules) => {
      // 直接恢复默认值，不使用浏览器弹窗
      updateAnalysisRule(field, getDefaultRule(field));
  };

  const setPresetSplitRule = (type: 'word' | 'scene' | 'auto') => {
    let rule = "";
    if (type === 'word') {
        rule = language === 'zh' 
            ? "强制按照每 150 个字拆分一个镜头。忽略动作节拍，忽略剧情连贯性，必须严格执行机械拆分。禁止合并镜头。" 
            : "Strictly split shots EXACTLY every 150 words. Ignore action beats and narrative flow. Force mechanical splitting. Do NOT merge shots.";
    } else if (type === 'scene') {
        rule = language === 'zh'
            ? "仅在场景地点变换（如 INT./EXT.）时拆分镜头。保持单个场景为一个长镜头，不要在场景内切分。适用于连贯的长镜头风格。"
            : "Split shots ONLY when scene location changes (INT./EXT.). Keep each scene as one continuous long take. Do not cut within a scene.";
    } else if (type === 'auto') {
        rule = language === 'zh'
            ? "严格基于动作节拍和场景地点变换拆分镜头。除非视觉角度发生明显变化，否则严禁在连续的句子或对话中间切断。确保每个镜头对应 3-5 秒的连贯视觉片段。"
            : "Strictly split shots based on action beats and location changes. Do NOT cut in the middle of a continuous sentence or dialogue line unless the visual angle changes explicitly. Ensure each shot corresponds to a coherent visual segment of 3-5 seconds.";
    }
    updateAnalysisRule('sceneSplitRule', rule);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[60] flex items-center justify-center p-4" onClick={onClose}>
        <div 
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-8 animate-in fade-in zoom-in duration-200 custom-scrollbar"
            onClick={e => e.stopPropagation()}
        >
            <div className="flex items-center justify-between mb-6 border-b border-gray-100 dark:border-gray-800 pb-4">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400">
                        <Clapperboard size={24} />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                            {language === 'zh' ? 'AI 导演规则配置 (全局)' : "Director's Analysis Rules (Global)"}
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {language === 'zh' 
                                ? '自定义 AI 剧本分析的核心逻辑，这些规则将应用于所有新项目的分析过程。' 
                                : 'Customize the core logic for AI script analysis. These rules apply to all new project analyses.'}
                        </p>
                    </div>
                </div>
                <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 transition">
                    <X size={24}/>
                </button>
            </div>
            
            <div className="flex flex-col gap-8">
                {/* Rule 1 */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                            <Scissors size={16} className="text-indigo-500" /> 
                            {language === 'zh' ? '1. 分镜拆分逻辑' : '1. Scene Splitting Logic'}
                        </label>
                        <button onClick={() => resetRule('sceneSplitRule')} className="text-gray-400 hover:text-indigo-500 transition" title={language === 'zh' ? '恢复默认' : 'Reset to Default'}><RotateCcw size={14}/></button>
                    </div>
                    
                    <div className="flex gap-2">
                        <button onClick={() => setPresetSplitRule('word')} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-600 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 border border-gray-200 dark:border-gray-700 rounded text-xs font-medium transition">
                            <Type size={12} /> {language === 'zh' ? '按字数拆分' : 'By Word'}
                        </button>
                        <button onClick={() => setPresetSplitRule('scene')} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-600 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 border border-gray-200 dark:border-gray-700 rounded text-xs font-medium transition">
                            <MapPin size={12} /> {language === 'zh' ? '按场景拆分' : 'By Scene'}
                        </button>
                        <button onClick={() => setPresetSplitRule('auto')} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-600 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 border border-gray-200 dark:border-gray-700 rounded text-xs font-medium transition">
                            <Wand2 size={12} /> {language === 'zh' ? '自动拆分' : 'Auto'}
                        </button>
                    </div>

                    <textarea 
                        value={appSettings.analysisRules?.sceneSplitRule || ''}
                        onChange={(e) => updateAnalysisRule('sceneSplitRule', e.target.value)}
                        className="w-full min-h-[120px] bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 focus:border-indigo-500 outline-none leading-relaxed resize-y shadow-inner transition-colors font-mono"
                    />
                </div>

                {/* Rule 2 */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <label className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                                <Users size={16} className="text-pink-500" /> 
                                {language === 'zh' ? '2. 角色提取规则' : '2. Character Rules'}
                            </label>
                            <button onClick={() => resetRule(charRuleTab === 'image' ? 'characterRule' : 'characterVideoRule')} className="text-gray-400 hover:text-indigo-500 transition ml-2" title={language === 'zh' ? '恢复默认' : 'Reset to Default'}><RotateCcw size={14}/></button>
                        </div>
                        <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded p-0.5 border border-gray-200 dark:border-gray-700">
                            <button onClick={() => setCharRuleTab('image')} className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition-all ${charRuleTab === 'image' ? 'bg-white dark:bg-gray-700 text-pink-600 dark:text-pink-400 shadow-sm' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`}>
                                <ImageIcon size={12} /> {language === 'zh' ? '视觉画像' : 'Visual'}
                            </button>
                            <button onClick={() => setCharRuleTab('video')} className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition-all ${charRuleTab === 'video' ? 'bg-white dark:bg-gray-700 text-purple-600 dark:text-purple-400 shadow-sm' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`}>
                                <VideoIcon size={12} /> {language === 'zh' ? '视频客串' : 'Video Cameo'}
                            </button>
                        </div>
                    </div>

                    {charRuleTab === 'image' ? (
                        <textarea 
                            value={appSettings.analysisRules?.characterRule || ''}
                            onChange={(e) => updateAnalysisRule('characterRule', e.target.value)}
                            className="w-full min-h-[150px] bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 focus:border-pink-500 outline-none leading-relaxed resize-y shadow-inner transition-colors font-mono"
                            placeholder={language === 'zh' ? '视觉描述规则...' : 'Visual description rules...'}
                        />
                    ) : (
                        <textarea 
                            value={appSettings.analysisRules?.characterVideoRule || ''}
                            onChange={(e) => updateAnalysisRule('characterVideoRule', e.target.value)}
                            className="w-full min-h-[150px] bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 focus:border-purple-500 outline-none leading-relaxed resize-y shadow-inner transition-colors font-mono"
                            placeholder={language === 'zh' ? 'Sora 客串台词规则...' : 'Sora cameo rules...'}
                        />
                    )}
                </div>

                {/* Rule 2.5: Location Rule (New) */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                            <Globe size={16} className="text-green-500" /> 
                            {language === 'zh' ? '3. 场景提取规则' : '3. Location Rules'}
                        </label>
                        <button onClick={() => resetRule('locationRule')} className="text-gray-400 hover:text-indigo-500 transition" title={language === 'zh' ? '恢复默认' : 'Reset to Default'}><RotateCcw size={14}/></button>
                    </div>
                    <textarea 
                        value={appSettings.analysisRules?.locationRule || ''}
                        onChange={(e) => updateAnalysisRule('locationRule', e.target.value)}
                        className="w-full min-h-[100px] bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 focus:border-green-500 outline-none leading-relaxed resize-y shadow-inner transition-colors font-mono"
                    />
                </div>

                {/* Rule 3 */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                            <ImageIcon size={16} className="text-teal-500" /> 
                            {language === 'zh' ? '4. 画面/视频提示词规则' : '4. Visual/Video Prompt Rules'}
                        </label>
                        <button onClick={() => resetRule('visualPromptRule')} className="text-gray-400 hover:text-indigo-500 transition" title={language === 'zh' ? '恢复默认' : 'Reset to Default'}><RotateCcw size={14}/></button>
                    </div>
                    <textarea 
                        value={appSettings.analysisRules?.visualPromptRule || ''}
                        onChange={(e) => updateAnalysisRule('visualPromptRule', e.target.value)}
                        className="w-full min-h-[120px] bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 focus:border-indigo-500 outline-none leading-relaxed resize-y shadow-inner transition-colors font-mono"
                    />
                </div>

                {/* Rule 4 */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                            <Palette size={16} className="text-orange-500" /> 
                            {language === 'zh' ? '5. 智能分镜绘图规则' : '5. Smart Storyboard Rules'}
                        </label>
                        <button onClick={() => resetRule('storyboardRule')} className="text-gray-400 hover:text-indigo-500 transition" title={language === 'zh' ? '恢复默认' : 'Reset to Default'}><RotateCcw size={14}/></button>
                    </div>
                    <textarea 
                        value={appSettings.analysisRules?.storyboardRule || ''}
                        onChange={(e) => updateAnalysisRule('storyboardRule', e.target.value)}
                        className="w-full min-h-[120px] bg-gray-50 dark:bg-gray-950 border border-gray-300 dark:border-gray-700 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 focus:border-orange-500 outline-none leading-relaxed resize-y shadow-inner transition-colors font-mono"
                        placeholder={language === 'zh' ? '定义智能分镜模式下的绘图指令...' : 'Define instructions for smart storyboard generation...'}
                    />
                </div>
            </div>
            
            <div className="flex justify-end mt-8 pt-4 border-t border-gray-100 dark:border-gray-800">
                <button onClick={onClose} className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-bold shadow-lg transition transform active:scale-95">
                    {language === 'zh' ? '完成配置' : 'Complete'}
                </button>
            </div>
        </div>
    </div>
  );
};

export default DirectorRulesModal;
