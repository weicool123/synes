
import React, { useState, useEffect } from 'react';
import { X, Calendar, Play, Settings, Bot, Clock, ChevronRight, Check, Video, Image as ImageIcon, FileText, Zap, Sparkles } from 'lucide-react';
import { ProjectSettings, AppSettings, ProjectMetadata } from '../types';

interface ProjectConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectMetadata;
  settings: ProjectSettings; // Current project settings
  appSettings: AppSettings;
  onSave: (newSettings: ProjectSettings) => void;
  onRunAutomation?: (projectId: string) => void; // NEW PROP
  language?: 'en' | 'zh';
}

const ProjectConfigModal: React.FC<ProjectConfigModalProps> = ({
  isOpen,
  onClose,
  project,
  settings,
  appSettings,
  onSave,
  onRunAutomation,
  language = 'en'
}) => {
  const [localSettings, setLocalSettings] = useState<ProjectSettings>(settings);
  const [activeTab, setActiveTab] = useState<'models' | 'automation' | 'schedule'>('models');
  
  // Date time for schedule
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');

  useEffect(() => {
    if (isOpen) {
      setLocalSettings(settings);
      
      // Initialize schedule inputs if exists
      if (settings.scheduledExecutionTime) {
          const date = new Date(settings.scheduledExecutionTime);
          setScheduleDate(date.toISOString().split('T')[0]);
          setScheduleTime(date.toTimeString().slice(0, 5));
      } else {
          setScheduleDate('');
          setScheduleTime('');
      }
    }
  }, [isOpen, settings]);

  const handleSave = () => {
    let updatedSettings = { ...localSettings };
    
    // Handle Schedule
    if (scheduleDate && scheduleTime) {
        const timestamp = new Date(`${scheduleDate}T${scheduleTime}`).getTime();
        updatedSettings.scheduledExecutionTime = timestamp;
    } else {
        updatedSettings.scheduledExecutionTime = undefined;
    }

    onSave(updatedSettings);
    onClose();
  };

  const handleRunNow = () => {
      if (onRunAutomation) {
          onRunAutomation(project.id);
          onClose(); // Close modal to show dashboard/editor transition
      }
  };

  // Helper lists
  const getScriptModels = () => {
    if (localSettings.scriptProvider === 'custom') {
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
    if (localSettings.imageProvider === 'custom') {
        const customList = appSettings.customModels?.image || [];
        if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
        return customList.map(model => ({ value: model, label: model }));
    }
    if (localSettings.imageProvider === 'local-comfy') {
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
    if (localSettings.videoProvider === 'custom') {
        const customList = appSettings.customModels?.video || [];
        if (customList.length === 0) return [{ value: '', label: language === 'zh' ? '(请在设置中添加模型)' : '(Add models in Settings)' }];
        return customList.map(model => ({ value: model, label: model }));
    }
    if (localSettings.videoProvider === 'local-comfy') {
        const workflows = appSettings.comfyWorkflows?.img2video || [];
        if (workflows.length === 0) return [{ value: '', label: language === 'zh' ? '(请先在设置中上传 Workflow)' : '(Upload Workflow in Settings)' }];
        return workflows.map(wf => ({ value: wf.id, label: wf.name }));
    }
    return [
        { value: 'veo-3.1-fast-generate-preview', label: 'Veo Fast (Preview)' },
        { value: 'veo-3.1-generate-preview', label: 'Veo High Quality' }
    ];
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50/50 dark:bg-gray-900/50">
            <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Bot size={20} className="text-indigo-500" />
                    {language === 'zh' ? '项目自动化与配置' : 'Automation & Settings'}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {project.title}
                </p>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-full transition text-gray-500">
                <X size={20} />
            </button>
        </div>

        {/* Content */}
        <div className="flex flex-1 overflow-hidden">
            {/* Sidebar */}
            <div className="w-48 bg-gray-50 dark:bg-gray-850/50 border-r border-gray-200 dark:border-gray-800 p-4 space-y-2 flex-shrink-0">
                <button 
                    onClick={() => setActiveTab('models')}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all ${activeTab === 'models' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                >
                    <Settings size={14} /> {language === 'zh' ? '模型选择' : 'Model Selection'}
                </button>
                <button 
                    onClick={() => setActiveTab('automation')}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all ${activeTab === 'automation' ? 'bg-white dark:bg-gray-800 text-purple-600 dark:text-purple-400 shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                >
                    <Zap size={14} /> {language === 'zh' ? '一键自动化' : 'Automation'}
                </button>
                <button 
                    onClick={() => setActiveTab('schedule')}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all ${activeTab === 'schedule' ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                >
                    <Calendar size={14} /> {language === 'zh' ? '预约执行' : 'Scheduling'}
                </button>
            </div>

            {/* Main Panel */}
            <div className="flex-1 p-6 overflow-y-auto custom-scrollbar bg-white dark:bg-gray-900">
                
                {/* TAB 1: MODELS */}
                {activeTab === 'models' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-2">
                        <div className="space-y-3">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-2">
                                <FileText size={14} /> {language === 'zh' ? '剧本分析模型' : 'Script Model'}
                            </label>
                            <select 
                                value={localSettings.scriptModel}
                                onChange={(e) => setLocalSettings({...localSettings, scriptModel: e.target.value})}
                                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-indigo-500"
                            >
                                {getScriptModels().map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                        </div>

                        <div className="space-y-3">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-2">
                                <ImageIcon size={14} /> {language === 'zh' ? '分镜/绘图模型' : 'Image Model'}
                            </label>
                            <select 
                                value={localSettings.imageModel}
                                onChange={(e) => setLocalSettings({...localSettings, imageModel: e.target.value})}
                                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-indigo-500"
                            >
                                {getImageModels().map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                        </div>

                        <div className="space-y-3">
                            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-2">
                                <Video size={14} /> {language === 'zh' ? '视频生成模型' : 'Video Model'}
                            </label>
                            <select 
                                value={localSettings.videoModel}
                                onChange={(e) => setLocalSettings({...localSettings, videoModel: e.target.value})}
                                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-indigo-500"
                            >
                                {getVideoModels().map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                        </div>
                    </div>
                )}

                {/* TAB 2: AUTOMATION */}
                {activeTab === 'automation' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-2">
                        {/* New Run Now Section */}
                        <div className="p-4 bg-gradient-to-r from-indigo-500 to-purple-600 rounded-xl shadow-lg flex items-center justify-between text-white">
                            <div>
                                <h3 className="font-bold text-sm flex items-center gap-2">
                                    <Sparkles size={16} />
                                    {language === 'zh' ? '立即执行自动化' : 'Execute Now'}
                                </h3>
                                <p className="text-xs opacity-90 mt-1">
                                    {language === 'zh' ? '根据当前配置，一键生成所有缺失资源。' : 'Generate all missing assets based on config.'}
                                </p>
                            </div>
                            <button 
                                onClick={handleRunNow}
                                className="px-4 py-2 bg-white text-indigo-600 rounded-lg text-xs font-bold hover:bg-gray-100 transition shadow-sm flex items-center gap-2"
                            >
                                <Play size={12} fill="currentColor" />
                                {language === 'zh' ? '开始执行' : 'Start Run'}
                            </button>
                        </div>

                        <div className="bg-purple-50 dark:bg-purple-900/10 p-4 rounded-xl border border-purple-100 dark:border-purple-800">
                            <h3 className="text-sm font-bold text-purple-800 dark:text-purple-300 mb-2">
                                {language === 'zh' ? '自动补全配置' : 'Auto-Completion Config'}
                            </h3>
                            <p className="text-xs text-purple-600 dark:text-purple-400 mb-4 leading-relaxed">
                                {language === 'zh' 
                                    ? '启用此选项后，当您打开项目时，系统将尝试自动补全所有未生成的资源（分镜图、视频等）。' 
                                    : 'Enable this to automatically generate missing assets (storyboards, videos) when the project is opened.'}
                            </p>
                            
                            <label className="flex items-center gap-3 p-3 bg-white dark:bg-gray-800 rounded-lg border border-purple-200 dark:border-purple-800/50 cursor-pointer hover:border-purple-400 transition-colors">
                                <input 
                                    type="checkbox" 
                                    className="w-5 h-5 text-purple-600 rounded focus:ring-purple-500"
                                    checked={localSettings.autoGenerationEnabled || false}
                                    onChange={(e) => setLocalSettings({...localSettings, autoGenerationEnabled: e.target.checked})}
                                />
                                <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                                    {language === 'zh' ? '开启自动补全生成' : 'Enable Auto-Completion'}
                                </span>
                            </label>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className={`p-4 rounded-xl border-2 transition-all ${localSettings.enableStoryboardGen !== false ? 'border-green-500 bg-green-50 dark:bg-green-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
                                <div className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mb-2">Auto Step 1</div>
                                <div className="font-bold text-gray-800 dark:text-white">Generate Images</div>
                                <div className="text-xs text-gray-500 mt-1">Storyboards & Characters</div>
                            </div>
                            <div className={`p-4 rounded-xl border-2 transition-all ${localSettings.autoGenerationEnabled ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20' : 'border-gray-200 dark:border-gray-700 opacity-50'}`}>
                                <div className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mb-2">Auto Step 2</div>
                                <div className="font-bold text-gray-800 dark:text-white">Generate Videos</div>
                                <div className="text-xs text-gray-500 mt-1">Run selected video model</div>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB 3: SCHEDULE */}
                {activeTab === 'schedule' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-2">
                        <div className="bg-blue-50 dark:bg-blue-900/10 p-4 rounded-xl border border-blue-100 dark:border-blue-800">
                            <h3 className="text-sm font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-2">
                                <Clock size={16} /> {language === 'zh' ? 'Sora 视频生成预约' : 'Schedule Video Generation'}
                            </h3>
                            <p className="text-xs text-blue-600 dark:text-blue-400 mb-4 leading-relaxed">
                                {language === 'zh' 
                                    ? '设置一个未来的时间点。系统将在该时间自动启动视频生成任务（主要用于 Sora 等高耗时模型）。' 
                                    : 'Set a future time. The system will auto-start video generation tasks at that time (ideal for Sora).'}
                            </p>
                            
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-gray-500 uppercase">{language === 'zh' ? '日期' : 'Date'}</label>
                                    <input 
                                        type="date" 
                                        className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
                                        value={scheduleDate}
                                        onChange={(e) => setScheduleDate(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-gray-500 uppercase">{language === 'zh' ? '时间' : 'Time'}</label>
                                    <input 
                                        type="time" 
                                        className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
                                        value={scheduleTime}
                                        onChange={(e) => setScheduleTime(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>

                        {scheduleDate && scheduleTime && (
                            <div className="p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center gap-3">
                                <Check size={20} className="text-green-500" />
                                <div className="text-sm">
                                    <span className="text-gray-500">{language === 'zh' ? '任务将于以下时间执行：' : 'Task scheduled for:'}</span>
                                    <div className="font-mono font-bold text-gray-800 dark:text-white mt-0.5">
                                        {scheduleDate} {scheduleTime}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

            </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 flex justify-end gap-3">
            <button 
                onClick={onClose}
                className="px-4 py-2 text-sm font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition"
            >
                {language === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button 
                onClick={handleSave}
                className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-bold shadow-md transition flex items-center gap-2"
            >
                <Save size={16} className={undefined} />
                {language === 'zh' ? '保存配置' : 'Save Config'}
            </button>
        </div>

      </div>
    </div>
  );
};

// Simple internal Save Icon component to resolve linter
const Save = ({ size, className }: { size?: number, className?: string }) => (
    <svg width={size || 24} height={size || 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
        <polyline points="17 21 17 13 7 13 7 21"></polyline>
        <polyline points="7 3 7 8 15 8"></polyline>
    </svg>
);

export default ProjectConfigModal;
