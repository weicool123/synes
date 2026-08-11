
import React, { useState, useEffect } from 'react';
import { X, Globe, Server, CheckCircle, AlertCircle, Key, Link as LinkIcon, FileText, Image as ImageIcon, Video, Lock, Activity, LayoutGrid, Cloud, Settings as SettingsIcon, Wifi, RotateCcw, Languages, Plus, Trash2, Moon, Sun, HardDrive, UploadCloud, Shield, AlertTriangle, FileJson, Upload, Eye, Edit2, Download, ChevronDown, ChevronRight, User } from 'lucide-react';
import { AppSettings, ServiceConfig, DEFAULT_APP_SETTINGS, ProviderCredentials, ComfyWorkflow } from '../types';
import { TRANSLATIONS } from '../utils/translations';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (newSettings: AppSettings) => void;
  userEmail?: string;
  onChangePassword?: () => void;
}

type TabType = 'basic' | 'account' | 'comfy' | 'script' | 'image' | 'video' | 'translation' | 'storage';

const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, settings, onSave, userEmail, onChangePassword }) => {
  const [activeTab, setActiveTab] = useState<TabType>('basic');
  // DEEP CLONE: Prevent object reference leakage between tabs/providers
  const [localSettings, setLocalSettings] = useState<AppSettings>(JSON.parse(JSON.stringify(settings)));
  
  // ComfyUI Test State
  const [isTestingComfy, setIsTestingComfy] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  
  const [newModelName, setNewModelName] = useState('');
  
  // Workflow Preview State
  const [previewWorkflow, setPreviewWorkflow] = useState<ComfyWorkflow | null>(null);
  
  // Collapsible Advanced Settings
  const [showAdvancedImage, setShowAdvancedImage] = useState(false);
  
  const t = TRANSLATIONS[localSettings.language];
  
  // Reset and Deep Clone ONLY when modal opens
  useEffect(() => {
    if (isOpen) {
        let initSettings = JSON.parse(JSON.stringify(settings));
        
        // Ensure provider buckets exist (migrations for old data)
        if (!initSettings.providers.customScript) initSettings.providers.customScript = { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com/v1' };
        if (!initSettings.providers.customImage) initSettings.providers.customImage = { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com/v1', isZhenzhenImageGen: false, isZhenzhenImageEdit: false };
        if (!initSettings.providers.customVideo) initSettings.providers.customVideo = { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com/v1', isZhenzhen: false };
        if (!initSettings.providers.customUpload) initSettings.providers.customUpload = { apiKey: '', baseUrl: 'https://your-ai-gateway.example.com' };
        
        if (!initSettings.customModels) initSettings.customModels = DEFAULT_APP_SETTINGS.customModels;
        if (!initSettings.uploadConfig) initSettings.uploadConfig = DEFAULT_APP_SETTINGS.uploadConfig;
        if (!initSettings.analysisRules) initSettings.analysisRules = DEFAULT_APP_SETTINGS.analysisRules;
        if (!initSettings.comfyWorkflows) initSettings.comfyWorkflows = DEFAULT_APP_SETTINGS.comfyWorkflows;

        // Force R2 Default if anything else is set (cleaning up legacy AliOSS)
        if (initSettings.uploadConfig.provider !== 'cloudflare-r2') {
             initSettings.uploadConfig.provider = 'cloudflare-r2';
        }

        setLocalSettings(initSettings);
        setActiveTab('basic'); // Always reset to basic tab on open
        setNewModelName('');
        setTestFeedback(null); // Reset feedback
        setPreviewWorkflow(null);
        setShowAdvancedImage(false); // Reset collapsed state
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]); 

  const handleTestComfy = async () => {
      setIsTestingComfy(true);
      setTestFeedback(null);
      
      try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 3000);
          
          // Clean URL to prevent double slashes
          const cleanUrl = localSettings.comfyUiUrl.replace(/\/$/, '');
          
          // Simple ping to common Comfy endpoint
          const res = await fetch(`${cleanUrl}/system_stats`, { 
              method: 'GET',
              signal: controller.signal
          });
          
          clearTimeout(timeoutId);
          
          if (res.ok) {
              setTestFeedback({
                  type: 'success',
                  message: localSettings.language === 'zh' ? '连接成功！ComfyUI 运行正常。' : 'Connection Successful! ComfyUI is running.'
              });
          } else {
              throw new Error(`HTTP ${res.status}`);
          }
      } catch (e: any) {
          let msg = e.message;
          if (e.name === 'AbortError') msg = 'Timeout';
          if (e.message.includes('Failed to fetch')) {
              msg = localSettings.language === 'zh' 
                  ? '无法连接。请检查：1. ComfyUI 是否已启动 2. 是否添加了 --listen --enable-cors-header "*" 启动参数'
                  : 'Connection failed. Ensure ComfyUI is running with --listen --enable-cors-header "*"';
          }
          setTestFeedback({
              type: 'error',
              message: msg
          });
      } finally {
          setIsTestingComfy(false);
      }
  };

  // AUTO SAVE HELPER
  const persistChanges = (newSettings: AppSettings) => {
      setLocalSettings(newSettings);
      onSave(newSettings);
  };

  // Helper to update global provider credentials directly
  const updateProviderConfig = (providerKey: 'google' | 'custom' | 'customScript' | 'customImage' | 'customVideo' | 'customUpload', field: string, value: string) => {
      const prev = localSettings;
      const newState = {
          ...prev,
          providers: {
              ...prev.providers,
              [providerKey]: {
                  ...prev.providers[providerKey],
                  [field]: value
              }
          }
      };
      persistChanges(newState);
  };

  const getCustomBucketKey = (category: 'scriptConfig' | 'imageGenConfig' | 'videoGenConfig' | 'uploadConfig'): 'customScript' | 'customImage' | 'customVideo' | 'customUpload' => {
      if (category === 'scriptConfig') return 'customScript';
      if (category === 'imageGenConfig') return 'customImage';
      if (category === 'videoGenConfig') return 'customVideo';
      return 'customUpload';
  };

  const updateConfig = (category: 'scriptConfig' | 'imageGenConfig' | 'videoGenConfig' | 'uploadConfig', field: keyof ServiceConfig, value: any) => {
      const prev = localSettings;
      const newState = { 
          ...prev,
          providers: { ...prev.providers } 
      };
      newState[category] = { ...prev[category], [field]: value };
      const currentProvider = newState[category].provider;
      if (field === 'apiKey' || field === 'baseUrl' || field === 'isZhenzhen' || field === 'isZhenzhenImageGen' || field === 'isZhenzhenImageEdit' || field === 'accessKeySecret' || field === 'bucket' || field === 'region' || field === 'accountId' || field === 'publicDomain') {
          if (currentProvider === 'custom' || currentProvider === 'cloudflare-r2') {
             const bucketKey = getCustomBucketKey(category);
             const creds = newState.providers[bucketKey] || { apiKey: '', baseUrl: '' };
             newState.providers[bucketKey] = { ...creds, [field]: value };
          } else {
             const creds = newState.providers[currentProvider as keyof typeof newState.providers] || { apiKey: '', baseUrl: '' };
             (newState.providers as any)[currentProvider] = { ...creds, [field]: value };
          }
      }
      persistChanges(newState);
  };

  const updateBaiduConfig = (field: 'appId' | 'secret', value: string) => {
      const prev = localSettings;
      const newState = {
          ...prev,
          baiduTranslate: { ...prev.baiduTranslate, [field]: value }
      };
      persistChanges(newState);
  };

  const handleProviderChange = (category: 'scriptConfig' | 'imageGenConfig' | 'videoGenConfig' | 'uploadConfig', newProvider: string) => {
      const prev = localSettings;
      const newState = { ...prev };
      let storedCreds: ProviderCredentials = { apiKey: '', baseUrl: '' };
      if (newProvider === 'custom' || newProvider === 'cloudflare-r2') {
          const bucketKey = getCustomBucketKey(category);
          storedCreds = prev.providers[bucketKey] || { apiKey: '', baseUrl: '' };
      } else {
          storedCreds = prev.providers[newProvider as keyof typeof prev.providers] || { apiKey: '', baseUrl: '' };
      }
      newState[category] = {
          ...prev[category],
          provider: newProvider as any,
          apiKey: storedCreds.apiKey,
          baseUrl: storedCreds.baseUrl,
          accessKeySecret: storedCreds.accessKeySecret,
          // Removed deprecated Aliyun fields from copy logic
          bucket: storedCreds.bucket,
          accountId: storedCreds.accountId,
          publicDomain: storedCreds.publicDomain,
          isZhenzhen: storedCreds.isZhenzhen,
          isZhenzhenImageGen: storedCreds.isZhenzhenImageGen,
          isZhenzhenImageEdit: storedCreds.isZhenzhenImageEdit
      };
      persistChanges(newState);
  };

  const addCustomModel = (category: 'script' | 'image' | 'video') => {
      if (!newModelName.trim()) return;
      const prev = localSettings;
      const newState = { ...prev, customModels: { ...prev.customModels } };
      if (!newState.customModels[category].includes(newModelName.trim())) {
           newState.customModels[category] = [...newState.customModels[category], newModelName.trim()];
           persistChanges(newState);
      }
      setNewModelName('');
  };

  const removeCustomModel = (category: 'script' | 'image' | 'video', model: string) => {
      const prev = localSettings;
      const newState = { ...prev, customModels: { ...prev.customModels } };
      newState.customModels[category] = newState.customModels[category].filter(m => m !== model);
      persistChanges(newState);
  };

  const handleLanguageChange = (lang: 'zh' | 'en') => {
      const newState = { ...localSettings, language: lang };
      persistChanges(newState);
  };
  
  const handleThemeChange = (theme: 'dark' | 'light') => {
      const newState = { ...localSettings, theme: theme };
      persistChanges(newState);
  };

  const handleComfyToggle = () => {
      const newState = { ...localSettings, useLocalComfyUi: !localSettings.useLocalComfyUi };
      persistChanges(newState);
  };

  const handleComfyUrlChange = (url: string) => {
      const newState = { ...localSettings, comfyUiUrl: url };
      persistChanges(newState);
  };

  // --- Workflow Management ---
  const handleWorkflowUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'txt2img' | 'img2img' | 'img2video') => {
      const file = e.target.files?.[0];
      if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
              const content = event.target?.result as string;
              try {
                  JSON.parse(content); // Validate JSON
                  const newWorkflow: ComfyWorkflow = {
                      id: `${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                      name: file.name.replace('.json', ''),
                      json: content
                  };
                  const currentList = localSettings.comfyWorkflows[type] || [];
                  const newState = { 
                      ...localSettings, 
                      comfyWorkflows: { 
                          ...localSettings.comfyWorkflows, 
                          [type]: [...currentList, newWorkflow] 
                      } 
                  };
                  persistChanges(newState);
              } catch (error) {
                  alert(localSettings.language === 'zh' ? '无效的 JSON 文件' : 'Invalid JSON file');
              }
          };
          reader.readAsText(file);
      }
      // Reset input
      e.target.value = '';
  };

  const handleDeleteWorkflow = (type: 'txt2img' | 'img2img' | 'img2video', id: string) => {
      const currentList = localSettings.comfyWorkflows[type] || [];
      const newState = { 
          ...localSettings, 
          comfyWorkflows: { 
              ...localSettings.comfyWorkflows, 
              [type]: currentList.filter(w => w.id !== id) 
          } 
      };
      persistChanges(newState);
  };

  const handleRenameWorkflow = (type: 'txt2img' | 'img2img' | 'img2video', id: string) => {
      const currentList = localSettings.comfyWorkflows[type] || [];
      const workflow = currentList.find(w => w.id === id);
      if (!workflow) return;
      
      const newName = prompt(localSettings.language === 'zh' ? '输入新名称:' : 'Enter new name:', workflow.name);
      if (newName && newName.trim()) {
          const newState = { 
              ...localSettings, 
              comfyWorkflows: { 
                  ...localSettings.comfyWorkflows, 
                  [type]: currentList.map(w => w.id === id ? { ...w, name: newName.trim() } : w) 
              } 
          };
          persistChanges(newState);
      }
  };

  // Provider Card Component
  const ProviderCard = ({ 
      id, 
      label, 
      subLabel, 
      isActive, 
      onClick 
  }: { 
      id: string, 
      label: string, 
      subLabel: string, 
      isActive: boolean, 
      onClick: () => void 
  }) => (
    <button 
        onClick={onClick}
        className={`relative flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all text-center h-full
            ${isActive 
                ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 shadow-sm' 
                : 'border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600'
            }`}
    >
        <span className="font-bold text-sm">{label}</span>
        <span className="text-[10px] text-gray-500 dark:text-gray-400 leading-tight">{subLabel}</span>
        {isActive && <div className="absolute top-2 right-2 text-indigo-600"><CheckCircle size={14} /></div>}
    </button>
  );

  // Reusable Workflow Manager UI
  const WorkflowManager = ({ label, type }: { label: string, type: 'txt2img' | 'img2img' | 'img2video' }) => {
      const workflows = localSettings.comfyWorkflows[type] || [];
      
      return (
      <div className="bg-gray-50 dark:bg-gray-850/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700 space-y-3">
          <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
                      <FileJson size={16} />
                  </div>
                  <h5 className="text-xs font-bold text-gray-800 dark:text-gray-200">{label}</h5>
              </div>
              <div className="flex gap-2">
                  <input 
                      type="file" 
                      id={`wf-upload-${type}`}
                      accept=".json" 
                      className="hidden" 
                      onChange={(e) => handleWorkflowUpload(e, type)}
                  />
                  <button 
                      onClick={() => document.getElementById(`wf-upload-${type}`)?.click()}
                      className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-xs font-medium rounded hover:bg-gray-50 dark:hover:bg-gray-700 transition flex items-center gap-1"
                  >
                      <Upload size={12} /> {localSettings.language === 'zh' ? '上传' : 'Upload'}
                  </button>
              </div>
          </div>
          
          <div className="space-y-2">
              {workflows.length === 0 && (
                  <div className="text-[10px] text-gray-400 italic text-center py-2 border border-dashed border-gray-200 dark:border-gray-700 rounded">
                      {localSettings.language === 'zh' ? '使用系统默认模板' : 'Using System Default Template'}
                  </div>
              )}
              {workflows.map((wf, idx) => (
                  <div key={wf.id} className="flex items-center justify-between bg-white dark:bg-gray-900 p-2 rounded border border-gray-200 dark:border-gray-700 group hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors">
                      <div className="flex items-center gap-2 overflow-hidden">
                          <span className="text-[10px] font-mono bg-gray-100 dark:bg-gray-800 px-1.5 rounded text-gray-500">{idx + 1}</span>
                          <span className="text-xs font-medium truncate max-w-[150px]" title={wf.name}>{wf.name}</span>
                          {idx === 0 && <span className="text-[9px] bg-green-100 dark:bg-green-900/30 text-green-600 px-1.5 rounded-full">{localSettings.language === 'zh' ? '默认' : 'Default'}</span>}
                      </div>
                      <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => setPreviewWorkflow(wf)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500" title="Preview JSON">
                              <Eye size={12} />
                          </button>
                          <button onClick={() => handleRenameWorkflow(type, wf.id)} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500" title="Rename">
                              <Edit2 size={12} />
                          </button>
                          <button onClick={() => handleDeleteWorkflow(type, wf.id)} className="p-1 hover:bg-red-50 dark:hover:bg-red-900/20 rounded text-red-500" title="Delete">
                              <Trash2 size={12} />
                          </button>
                      </div>
                  </div>
              ))}
          </div>
      </div>
      );
  };

  // Google Key Section
  const GoogleKeySection = () => (
    <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-100 dark:border-blue-800 flex flex-col gap-3">
        <div className="flex gap-3">
            <div className="mt-1"><AlertCircle size={18} className="text-blue-600 dark:text-blue-400"/></div>
            <div className="flex-1">
                <h5 className="text-sm font-semibold text-blue-800 dark:text-blue-300 mb-1">Gemini API</h5>
                
                {/* Manual Key Input */}
                <div className="space-y-1.5">
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                        <Key size={12} /> {t.settings.apiKey}
                    </label>
                    <div className="relative">
                        <input 
                            type="password" 
                            value={localSettings.providers.google?.apiKey || ''}
                            onChange={(e) => updateProviderConfig('google', 'apiKey', e.target.value)}
                            placeholder="AIzaSy..."
                            className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors pr-8 shadow-sm"
                        />
                        <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    </div>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                        {localSettings.language === 'zh' 
                            ? '请输入您的 Google API Key。' 
                            : 'Enter your Google API Key.'}
                    </p>
                </div>
            </div>
        </div>
    </div>
  );

  // Custom Models List Component
  const CustomModelManager = ({ type }: { type: 'script' | 'image' | 'video' }) => (
    <div className="mt-6 border-t border-gray-200 dark:border-gray-700 pt-4">
        <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2 block">
            {localSettings.language === 'zh' ? '自定义模型列表 (保存后在左侧栏可选)' : 'Custom Models List (Selectable in Sidebar)'}
        </label>
        <div className="flex gap-2 mb-3">
            <input 
                type="text"
                value={newModelName}
                onChange={(e) => setNewModelName(e.target.value)}
                placeholder="e.g. gpt-4-turbo, deepseek-chat"
                className="flex-1 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none"
                onKeyDown={(e) => e.key === 'Enter' && addCustomModel(type)}
            />
            <button 
                onClick={() => addCustomModel(type)}
                className="px-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md flex items-center justify-center transition"
            >
                <Plus size={16} />
            </button>
        </div>
        <div className="flex flex-wrap gap-2">
            {localSettings.customModels[type].length === 0 && (
                <span className="text-xs text-gray-400 italic">No custom models added.</span>
            )}
            {localSettings.customModels[type].map(model => (
                <div key={model} className="bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-xs flex items-center gap-2">
                    <span className="font-mono text-gray-700 dark:text-gray-300">{model}</span>
                    <button onClick={() => removeCustomModel(type, model)} className="text-gray-400 hover:text-red-500">
                        <X size={12} />
                    </button>
                </div>
            ))}
        </div>
    </div>
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 text-gray-900 dark:text-gray-100 font-sans">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl w-full max-w-5xl h-[700px] flex overflow-hidden animate-in fade-in zoom-in duration-200">
        
        {/* Sidebar */}
        <div className="w-64 bg-gray-50 dark:bg-gray-850/50 border-r border-gray-200 dark:border-gray-700 flex flex-col">
          <div className="p-6 pb-4 border-b border-gray-200 dark:border-gray-800 bg-gray-100/50 dark:bg-gray-800/50">
             <h2 className="text-gray-900 dark:text-white font-bold text-lg tracking-tight flex items-center gap-2">
                 <SettingsIcon size={20} className="text-gray-500" />
                 {t.settings.title}
             </h2>
          </div>
          
          <nav className="flex-1 overflow-y-auto p-4 space-y-6">
            {/* Group 1: System */}
            <div className="space-y-2">
                <div className="px-2 text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">System</div>
                <button onClick={() => setActiveTab('basic')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'basic' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <Globe size={16} className={activeTab === 'basic' ? 'text-indigo-500' : 'text-gray-400'} /> 
                  {t.settings.basic}
                </button>
                <button onClick={() => setActiveTab('account')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'account' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <User size={16} className={activeTab === 'account' ? 'text-indigo-500' : 'text-gray-400'} /> 
                  {localSettings.language === 'zh' ? '账户安全' : 'Account'}
                </button>
                <button onClick={() => setActiveTab('translation')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'translation' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <Languages size={16} className={activeTab === 'translation' ? 'text-indigo-500' : 'text-gray-400'} /> 
                  {t.settings.translationTab}
                </button>
            </div>

            {/* Group 2: Local Engine */}
            <div className="space-y-2">
                <div className="px-2 text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Local Engine</div>
                <button onClick={() => setActiveTab('comfy')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'comfy' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <Server size={16} className={activeTab === 'comfy' ? 'text-indigo-500' : 'text-gray-400'} /> 
                  {t.settings.comfyTab}
                  {localSettings.useLocalComfyUi && <span className="ml-auto w-1.5 h-1.5 bg-green-500 rounded-full"></span>}
                </button>
            </div>

            {/* Group 3: Cloud Services */}
            <div className="space-y-2">
                <div className="px-2 text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">Cloud Services</div>
                <button onClick={() => setActiveTab('script')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'script' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <FileText size={16} className={activeTab === 'script' ? 'text-indigo-500' : 'text-gray-400'} /> {t.settings.scriptTab}
                </button>
                <button onClick={() => setActiveTab('image')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'image' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <ImageIcon size={16} className={activeTab === 'image' ? 'text-indigo-500' : 'text-gray-400'} /> {t.settings.imageTab}
                </button>
                <button onClick={() => setActiveTab('video')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'video' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <Video size={16} className={activeTab === 'video' ? 'text-indigo-500' : 'text-gray-400'} /> {t.settings.videoTab}
                </button>
                <button onClick={() => setActiveTab('storage')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'storage' ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-white shadow-sm border border-gray-200 dark:border-gray-700' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>
                  <HardDrive size={16} className={activeTab === 'storage' ? 'text-indigo-500' : 'text-gray-400'} /> {localSettings.language === 'zh' ? '临时存储配置' : 'Temp Storage Config'}
                </button>
            </div>
          </nav>

          <div className="p-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/30">
            <div className="flex items-center gap-2 text-xs text-gray-400">
                <Activity size={12} />
                <span>v2.5.8 (Stable)</span>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 flex flex-col bg-white dark:bg-gray-900 relative">
          {/* Header */}
          <div className="h-20 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-8 bg-white dark:bg-gray-900 z-10">
             <div>
                 <h3 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    {/* ... (Header Icons) ... */}
                    {activeTab === 'basic' && <Globe size={20} className="text-indigo-500"/>}
                    {activeTab === 'account' && <User size={20} className="text-indigo-500"/>}
                    {activeTab === 'translation' && <Languages size={20} className="text-indigo-500"/>}
                    {activeTab === 'comfy' && <Server size={20} className="text-indigo-500"/>}
                    {activeTab === 'script' && <FileText size={20} className="text-indigo-500"/>}
                    {activeTab === 'image' && <ImageIcon size={20} className="text-indigo-500"/>}
                    {activeTab === 'video' && <Video size={20} className="text-indigo-500"/>}
                    {activeTab === 'storage' && <UploadCloud size={20} className="text-indigo-500"/>}
                    
                    {activeTab === 'basic' && t.settings.basic}
                    {activeTab === 'account' && (localSettings.language === 'zh' ? '账户安全' : 'Account Security')}
                    {activeTab === 'translation' && t.settings.translationTab}
                    {activeTab === 'comfy' && t.settings.comfyTab}
                    {activeTab === 'script' && t.settings.scriptTab}
                    {activeTab === 'image' && t.settings.imageTab}
                    {activeTab === 'video' && t.settings.videoTab}
                    {activeTab === 'storage' && (localSettings.language === 'zh' ? '公共/临时存储 (Public/Temp)' : 'Public/Temp Storage')}
                 </h3>
                 <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 ml-7">
                    {/* ... (Header Descs) ... */}
                    {activeTab === 'basic' && "Manage general application preferences and interface settings."}
                    {activeTab === 'account' && "Manage your login credentials and security settings."}
                    {activeTab === 'translation' && "Configure API keys for translation services like Baidu Translate."}
                    {activeTab === 'comfy' && "Configure your local Stable Diffusion server connection."}
                    {activeTab === 'script' && "Set up Large Language Models for script analysis and breakdown."}
                    {activeTab === 'image' && "Configure cloud-based image generation models (DALL-E, Imagen)."}
                    {activeTab === 'video' && "Set up video generation providers like Veo, Sora, or Zhenzhen."}
                    {activeTab === 'storage' && "Configure Public Bucket credentials for intermediate AI processing uploads."}
                 </p>
             </div>
             <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-700 transition"><X size={18} /></button>
          </div>

          {/* Content Body - USING KEY TO FORCE REMOUNT ON TAB CHANGE */}
          <div className="flex-1 overflow-y-auto p-8" key={activeTab}>
            
            {activeTab === 'basic' && (
              <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                <section className="space-y-3">
                  <label className="block text-sm font-bold text-gray-900 dark:text-white">{t.settings.language}</label>
                  <div className="grid grid-cols-2 gap-4">
                    {['zh', 'en'].map((lang) => (
                        <div 
                            key={lang}
                            onClick={() => handleLanguageChange(lang as any)}
                            className={`cursor-pointer border rounded-xl p-4 flex items-center gap-3 transition-all ${localSettings.language === lang ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 ring-1 ring-indigo-600 shadow-sm' : 'border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700'}`}
                        >
                             <div className={`w-5 h-5 rounded-full border flex items-center justify-center ${localSettings.language === lang ? 'border-indigo-600 bg-indigo-600' : 'border-gray-400'}`}>
                                 {localSettings.language === lang && <div className="w-2 h-2 bg-white rounded-full"></div>}
                             </div>
                             <span className="text-sm font-medium text-gray-900 dark:text-gray-200">{lang === 'zh' ? '中文 (Chinese)' : 'English'}</span>
                        </div>
                    ))}
                  </div>
                </section>
                <section className="space-y-3 pt-6 border-t border-gray-100 dark:border-gray-800">
                  <label className="block text-sm font-bold text-gray-900 dark:text-white">{t.settings.appearance}</label>
                  <div className="grid grid-cols-2 gap-4">
                        <div 
                            onClick={() => handleThemeChange('light')}
                            className={`cursor-pointer border rounded-xl p-4 flex items-center gap-3 transition-all ${localSettings.theme === 'light' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 ring-1 ring-indigo-600 shadow-sm' : 'border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700'}`}
                        >
                             <div className={`w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center text-orange-500`}>
                                 <Sun size={20} />
                             </div>
                             <div className="flex-1">
                                 <div className="text-sm font-medium text-gray-900 dark:text-gray-200">{t.settings.lightMode}</div>
                             </div>
                             {localSettings.theme === 'light' && <CheckCircle size={16} className="text-indigo-600" />}
                        </div>

                        <div 
                            onClick={() => handleThemeChange('dark')}
                            className={`cursor-pointer border rounded-xl p-4 flex items-center gap-3 transition-all ${localSettings.theme === 'dark' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 ring-1 ring-indigo-600 shadow-sm' : 'border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700'}`}
                        >
                             <div className={`w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-300`}>
                                 <Moon size={20} />
                             </div>
                             <div className="flex-1">
                                 <div className="text-sm font-medium text-gray-900 dark:text-gray-200">{t.settings.darkMode}</div>
                             </div>
                             {localSettings.theme === 'dark' && <CheckCircle size={16} className="text-indigo-600" />}
                        </div>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'account' && (
                <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                    {userEmail ? (
                        <div className="bg-white dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-6 space-y-6">
                            <div className="flex items-center gap-4 border-b border-gray-100 dark:border-gray-700 pb-6">
                                <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center text-white text-2xl font-bold">
                                    {userEmail.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                    <h4 className="text-lg font-bold text-gray-900 dark:text-white">
                                        {localSettings.language === 'zh' ? '当前登录账户' : 'Current Account'}
                                    </h4>
                                    <p className="text-sm text-gray-500 dark:text-gray-400">{userEmail}</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h5 className="text-sm font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                                    {localSettings.language === 'zh' ? '安全设置' : 'Security Settings'}
                                </h5>
                                
                                <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-850/50 rounded-lg border border-gray-200 dark:border-gray-700">
                                    <div>
                                        <div className="font-bold text-sm text-gray-800 dark:text-gray-200">
                                            {localSettings.language === 'zh' ? '登录密码' : 'Login Password'}
                                        </div>
                                        <div className="text-xs text-gray-500 mt-1">
                                            {localSettings.language === 'zh' ? '定期修改密码可以保护您的账户安全。' : 'Change password regularly to secure your account.'}
                                        </div>
                                    </div>
                                    <button 
                                        onClick={onChangePassword}
                                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition shadow-sm"
                                    >
                                        {localSettings.language === 'zh' ? '修改密码' : 'Change Password'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-xl bg-gray-50 dark:bg-gray-900/50">
                            <div className="w-16 h-16 bg-gray-200 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 mb-4">
                                <User size={32} />
                            </div>
                            <h4 className="text-lg font-bold text-gray-700 dark:text-gray-300">
                                {localSettings.language === 'zh' ? '未登录' : 'Not Logged In'}
                            </h4>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 max-w-sm">
                                {localSettings.language === 'zh' 
                                    ? '请登录以管理您的账户安全设置。' 
                                    : 'Please log in to manage your account security settings.'}
                            </p>
                        </div>
                    )}
                </div>
            )}
            
            {activeTab === 'translation' && (
              <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                  <div className="bg-white dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
                       <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                           <Languages size={16} className="text-indigo-500"/> {t.settings.baiduTranslate}
                       </h4>
                       <div className="space-y-4 bg-gray-50 dark:bg-gray-850/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                          <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                  {t.settings.baiduAppId}
                              </label>
                              <input 
                                  type="text" 
                                  autoComplete="off"
                                  value={localSettings.baiduTranslate?.appId || ''}
                                  onChange={(e) => updateBaiduConfig('appId', e.target.value)}
                                  className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors shadow-sm"
                              />
                          </div>
                          <div className="space-y-1.5">
                              <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                  <Key size={12} /> {t.settings.baiduSecret}
                              </label>
                              <div className="relative">
                                  <input 
                                      type="password" 
                                      autoComplete="new-password"
                                      value={localSettings.baiduTranslate?.secret || ''}
                                      onChange={(e) => updateBaiduConfig('secret', e.target.value)}
                                      className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors pr-8 shadow-sm"
                                  />
                                  <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                              </div>
                          </div>
                       </div>
                  </div>
              </div>
            )}

            {/* COMFYUI TAB - REDESIGNED */}
            {activeTab === 'comfy' && (
                <div className="max-w-2xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                    
                    {/* Toggle Card */}
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 flex items-center justify-between shadow-sm">
                        <div className="flex items-center gap-4">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${localSettings.useLocalComfyUi ? 'bg-indigo-100 text-indigo-600' : 'bg-gray-100 text-gray-500'}`}>
                                <Server size={24} />
                            </div>
                            <div>
                                <h4 className="text-base font-bold text-gray-900 dark:text-white">
                                    {localSettings.language === 'zh' ? '启用本地生成' : 'Enable Local Generation'}
                                </h4>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                    {localSettings.language === 'zh' ? '连接到本地 ComfyUI 后端使用自有显卡生成。' : 'Connect to local ComfyUI backend using own GPU.'}
                                </p>
                            </div>
                        </div>
                        {/* Toggle Switch */}
                        <button 
                            onClick={handleComfyToggle}
                            className={`w-14 h-7 rounded-full p-1 transition-colors duration-200 focus:outline-none ${localSettings.useLocalComfyUi ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'}`}
                        >
                            <div className={`w-5 h-5 bg-white rounded-full shadow transform transition-transform duration-200 ${localSettings.useLocalComfyUi ? 'translate-x-7' : 'translate-x-0'}`} />
                        </button>
                    </div>

                    {/* Configuration Area */}
                    <div className={`space-y-6 transition-all duration-300 ${localSettings.useLocalComfyUi ? 'opacity-100' : 'opacity-50 pointer-events-none grayscale'}`}>
                        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 space-y-4 shadow-sm">
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-gray-500 uppercase">
                                    {localSettings.language === 'zh' ? '服务器地址' : 'Server Address'}
                                </label>
                                <div className="flex gap-3">
                                    <input 
                                        type="text" 
                                        value={localSettings.comfyUiUrl}
                                        onChange={(e) => handleComfyUrlChange(e.target.value)}
                                        placeholder="http://127.0.0.1:8188"
                                        className="flex-1 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm font-mono focus:border-indigo-500 outline-none transition-all"
                                    />
                                    <button 
                                        onClick={handleTestComfy}
                                        disabled={isTestingComfy}
                                        className="px-5 py-2.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap min-w-[100px] justify-center"
                                    >
                                        {isTestingComfy ? <RotateCcw size={14} className="animate-spin"/> : <Wifi size={14}/>}
                                        {t.settings.testConnection}
                                    </button>
                                </div>
                            </div>
                            
                            {/* FEEDBACK SECTION */}
                            {testFeedback && (
                                <div className={`flex items-start gap-3 p-3 rounded-lg border ${testFeedback.type === 'success' ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300' : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'} animate-in slide-in-from-top-2`}>
                                    <div className="mt-0.5">
                                        {testFeedback.type === 'success' ? <CheckCircle size={16}/> : <AlertCircle size={16}/>}
                                    </div>
                                    <div className="text-xs leading-relaxed">
                                        <p className="font-bold">{testFeedback.type === 'success' ? 'Success' : 'Error'}</p>
                                        <p>{testFeedback.message}</p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* CUSTOM WORKFLOWS SECTION */}
                        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 space-y-4 shadow-sm">
                            <h4 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <FileJson size={16} className="text-indigo-500" />
                                {localSettings.language === 'zh' ? '自定义 Workflow (JSON)' : 'Custom Workflow (JSON)'}
                            </h4>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {localSettings.language === 'zh' 
                                    ? '上传 ComfyUI 导出的 API 格式 JSON 文件以覆盖默认工作流。' 
                                    : 'Upload API-format JSON files exported from ComfyUI to override defaults.'}
                            </p>
                            
                            <div className="space-y-4 pt-2">
                                <WorkflowManager 
                                    label={localSettings.language === 'zh' ? '文生图 Workflow' : 'Text to Image'} 
                                    type="txt2img" 
                                />
                                <WorkflowManager 
                                    label={localSettings.language === 'zh' ? '图生图/重绘 Workflow' : 'Image Editing (Img2Img)'} 
                                    type="img2img" 
                                />
                                <WorkflowManager 
                                    label={localSettings.language === 'zh' ? '图生视频 Workflow' : 'Image to Video'} 
                                    type="img2video" 
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}
            
            {/* ... Other Tabs ... */}
            {activeTab === 'script' && (
              <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                  {/* ... same script tab content ... */}
                  <div className="bg-white dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
                       <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                           <LayoutGrid size={16} className="text-indigo-500"/> {t.settings.selectProvider}
                       </h4>
                       <div className="grid grid-cols-2 gap-4">
                            <ProviderCard 
                                id="google" label="Google Gemini" subLabel="Native Integration"
                                isActive={localSettings.scriptConfig.provider === 'google'}
                                onClick={() => handleProviderChange('scriptConfig', 'google')}
                            />
                            <ProviderCard 
                                id="custom" label="Custom" subLabel="OpenAI Compatible"
                                isActive={localSettings.scriptConfig.provider === 'custom'}
                                onClick={() => handleProviderChange('scriptConfig', 'custom')}
                            />
                       </div>
                  </div>
                  {localSettings.scriptConfig.provider === 'google' ? (
                      <GoogleKeySection />
                  ) : (
                    <div className="relative group">
                        <div className="space-y-4 bg-gray-50 dark:bg-gray-850/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                            {/* Custom script config */}
                            <div className="flex items-center gap-2 mb-2 text-gray-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider">
                                <SettingsIcon size={12}/> Script API Config
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                    <LinkIcon size={12} /> {t.settings.baseUrl}
                                </label>
                                <input 
                                    type="text" 
                                    value={localSettings.scriptConfig.baseUrl || ''}
                                    readOnly
                                    className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono outline-none shadow-sm"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                    <Key size={12} /> {t.settings.apiKey}
                                </label>
                                <div className="relative">
                                    <input 
                                        type="password" 
                                        value={localSettings.scriptConfig.apiKey || ''}
                                        readOnly
                                        className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono outline-none pr-8 shadow-sm"
                                    />
                                    <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                </div>
                            </div>
                            <CustomModelManager type="script" />
                        </div>
                    </div>
                  )}
              </div>
            )}
            
            {/* Image Tab */}
            {activeTab === 'image' && (
              <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                  <div className="bg-white dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
                       <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                           <Cloud size={16} className="text-indigo-500"/> {t.settings.cloudProvider}
                       </h4>
                       <div className="grid grid-cols-2 gap-4">
                            <ProviderCard 
                                id="google" label="Google Imagen" subLabel="Native Integration"
                                isActive={localSettings.imageGenConfig.provider === 'google'}
                                onClick={() => handleProviderChange('imageGenConfig', 'google')}
                            />
                            <ProviderCard 
                                id="custom" label="Custom" subLabel="Compatible API"
                                isActive={localSettings.imageGenConfig.provider === 'custom'}
                                onClick={() => handleProviderChange('imageGenConfig', 'custom')}
                            />
                       </div>
                  </div>
                  {localSettings.imageGenConfig.provider === 'google' ? (
                      <GoogleKeySection />
                  ) : (
                    <div className="relative group">
                        <div className="space-y-4 bg-gray-50 dark:bg-gray-850/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                            {/* Custom Image Config */}
                            <div className="flex items-center gap-2 mb-2 text-gray-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider">
                                <SettingsIcon size={12}/> Image API Config
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                    <LinkIcon size={12} /> {t.settings.baseUrl}
                                </label>
                                <input 
                                    type="text" 
                                    value={localSettings.imageGenConfig.baseUrl || ''}
                                    readOnly
                                    className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono outline-none shadow-sm"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                    <Key size={12} /> {t.settings.apiKey}
                                </label>
                                <div className="relative">
                                    <input 
                                        type="password" 
                                        value={localSettings.imageGenConfig.apiKey || ''}
                                        readOnly
                                        className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono outline-none pr-8 shadow-sm"
                                    />
                                    <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                </div>
                            </div>
                            
                            {/* Zhenzhen Toggles (Collapsed by Default) */}
                            <div className="pt-2">
                                <div className="flex items-center gap-1 text-xs text-gray-500">
                                    <ChevronDown size={14} />
                                    {localSettings.language === 'zh' ? '高级设置 (Zhenzhen 兼容选项)' : 'Advanced Settings (Zhenzhen Compatibility)'}
                                </div>

                                <div className="mt-2 space-y-2 pl-2 border-l-2 border-gray-200 dark:border-gray-800">
                                    <div className="flex items-center justify-between bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 shadow-sm">
                                            <div>
                                                <div className="text-sm font-bold text-gray-800 dark:text-white">{t.settings.zhenzhenGen}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400">Force https://your-ai-gateway.example.com/v1/images/generations</div>
                                            </div>
                                            <div className={`w-10 h-6 rounded-full p-1 bg-gray-300 dark:bg-gray-600`}>
                                                <div className="w-4 h-4 bg-white rounded-full shadow-md"></div>
                                            </div>
                                    </div>
                                    {/* ... repeated toggle ... */}
                                </div>
                            </div>

                            <CustomModelManager type="image" />
                        </div>
                    </div>
                  )}
              </div>
            )}

            {/* Video Tab */}
            {activeTab === 'video' && (
              <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                  <div className="bg-white dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
                       <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                           <Video size={16} className="text-indigo-500"/> {t.settings.selectProvider}
                       </h4>
                       <div className="grid grid-cols-2 gap-4">
                            <ProviderCard 
                                id="google" label="Google Veo" subLabel="Native"
                                isActive={localSettings.videoGenConfig.provider === 'google'}
                                onClick={() => handleProviderChange('videoGenConfig', 'google')}
                            />
                             <ProviderCard 
                                id="custom" label="Custom" subLabel="OpenAI Compatible"
                                isActive={localSettings.videoGenConfig.provider === 'custom'}
                                onClick={() => handleProviderChange('videoGenConfig', 'custom')}
                            />
                       </div>
                  </div>
                  {localSettings.videoGenConfig.provider === 'google' ? (
                      <GoogleKeySection />
                  ) : (
                    <div className="relative group">
                        <div className="space-y-4 bg-gray-50 dark:bg-gray-850/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                            {/* Custom Video Config */}
                            <div className="flex items-center gap-2 mb-2 text-gray-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider">
                                <SettingsIcon size={12}/> Video API Config
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                    <LinkIcon size={12} /> {t.settings.baseUrl}
                                </label>
                                <input 
                                    type="text" 
                                    value={localSettings.videoGenConfig.baseUrl || ''}
                                    readOnly
                                    className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono outline-none shadow-sm"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                    <Key size={12} /> {t.settings.apiKey}
                                </label>
                                <div className="relative">
                                    <input 
                                        type="password" 
                                        value={localSettings.videoGenConfig.apiKey || ''}
                                        readOnly
                                        className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono outline-none pr-8 shadow-sm"
                                    />
                                    <Lock size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                </div>
                            </div>
                            <div className="flex items-center justify-between bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 shadow-sm">
                                <div>
                                    <div className="text-sm font-bold text-gray-800 dark:text-white">zhenzhen视频统一格式接口</div>
                                    <div className="text-xs text-gray-500 dark:text-gray-400">Force use of custom gateway V2 endpoint</div>
                                </div>
                                <div className={`w-10 h-6 rounded-full p-1 bg-gray-300 dark:bg-gray-600`}>
                                    <div className="w-4 h-4 bg-white rounded-full shadow-md"></div>
                                </div>
                            </div>
                            <CustomModelManager type="video" />
                        </div>
                    </div>
                  )}
              </div>
            )}

             {/* STORAGE / UPLOAD TAB - SIMPLIFIED FOR R2 ONLY */}
             {activeTab === 'storage' && (
              <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                  {/* CORS Warning Alert */}
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-xl p-4 flex items-start gap-3">
                      <AlertTriangle className="text-yellow-600 dark:text-yellow-500 shrink-0 mt-0.5" size={18} />
                      <div>
                          <h4 className="text-sm font-bold text-yellow-800 dark:text-yellow-200 mb-1">
                              {localSettings.language === 'zh' ? '关于公共/临时存储' : 'About Public/Temp Storage'}
                          </h4>
                          <p className="text-xs text-yellow-700 dark:text-yellow-300 leading-relaxed">
                              {localSettings.language === 'zh' 
                                ? '此配置用于 AI 任务中转（如视频合并、音频分离）的临时文件存储。私人项目数据通过系统自动同步到私有存储桶，无需在此配置。如果需要使用自己的 R2 作为中转桶，请在此填入信息并确保 CORS 允许 PUT 方法。' 
                                : 'This config is for temporary storage used in AI tasks (merges, separation). Private project data is synced automatically to a secure system bucket. Configure this only if you want to bring your own Public R2 bucket for intermediate files. Ensure CORS allows PUT.'}
                          </p>
                      </div>
                  </div>

                  <div className="bg-white dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-6">
                       <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                           <UploadCloud size={16} className="text-indigo-500"/> {localSettings.language === 'zh' ? '公共/临时存储配置 (Public Cloudflare R2)' : 'Public/Temp Storage Config (Cloudflare R2)'}
                       </h4>
                       
                       {/* Cloudflare R2 Config Form (Always visible as it is the only option) */}
                       <div className="space-y-4 bg-gray-50 dark:bg-gray-850/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700 animate-in fade-in">
                           <div className="space-y-1.5">
                               <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                   Account ID
                               </label>
                               <input 
                                   type="text" 
                                   value={localSettings.uploadConfig.accountId || ''}
                                   onChange={(e) => updateConfig('uploadConfig', 'accountId', e.target.value)}
                                   placeholder="e.g. 7b69b2545b2d1ae9..."
                                   className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors shadow-sm"
                               />
                           </div>
                           <div className="grid grid-cols-2 gap-4">
                               <div className="space-y-1.5">
                                   <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                       AccessKey ID
                                   </label>
                                   <input 
                                       type="text" 
                                       autoComplete="off"
                                       value={localSettings.uploadConfig.apiKey || ''}
                                       onChange={(e) => updateConfig('uploadConfig', 'apiKey', e.target.value)}
                                       placeholder="AWS_ACCESS_KEY_ID"
                                       className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors shadow-sm"
                                   />
                               </div>
                               <div className="space-y-1.5">
                                   <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                       Secret Access Key
                                   </label>
                                   <input 
                                       type="password" 
                                       autoComplete="new-password"
                                       value={localSettings.uploadConfig.accessKeySecret || ''}
                                       onChange={(e) => updateConfig('uploadConfig', 'accessKeySecret', e.target.value)}
                                       placeholder="AWS_SECRET_ACCESS_KEY"
                                       className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors shadow-sm"
                                   />
                               </div>
                           </div>
                           <div className="grid grid-cols-2 gap-4">
                               <div className="space-y-1.5">
                                   <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                       Bucket Name
                                   </label>
                                   <input 
                                       type="text" 
                                       value={localSettings.uploadConfig.bucket || ''}
                                       onChange={(e) => updateConfig('uploadConfig', 'bucket', e.target.value)}
                                       placeholder="my-public-bucket"
                                       className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors shadow-sm"
                                   />
                               </div>
                               <div className="space-y-1.5">
                                   <label className="text-xs font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1.5 uppercase tracking-wider">
                                       Public Domain (Optional)
                                   </label>
                                   <input 
                                       type="text" 
                                       value={localSettings.uploadConfig.publicDomain || ''}
                                       onChange={(e) => updateConfig('uploadConfig', 'publicDomain', e.target.value)}
                                       placeholder="https://pub-xxxx.r2.dev"
                                       className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md px-3 py-2 text-sm font-mono focus:border-indigo-500 outline-none transition-colors shadow-sm"
                                   />
                               </div>
                           </div>
                       </div>
                  </div>
              </div>
            )}

          </div>

          <div className="h-20 border-t border-gray-200 dark:border-gray-800 flex items-center justify-end px-8 bg-white dark:bg-gray-900 gap-3 z-20">
             <button onClick={onClose} className="px-6 py-2.5 rounded-lg text-sm font-bold text-white bg-gray-800 hover:bg-gray-700 dark:bg-gray-700 dark:hover:bg-gray-600 shadow-lg transition flex items-center gap-2 transform active:scale-95">
                 {t.settings.close}
             </button>
          </div>
        </div>
      </div>
      
      {/* Workflow Preview Modal */}
      {previewWorkflow && (
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 z-[60]" onClick={() => setPreviewWorkflow(null)}>
              <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
                  <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
                      <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                          <FileJson size={16} /> {previewWorkflow.name}
                      </h3>
                      <div className="flex gap-2">
                          <a 
                              href={URL.createObjectURL(new Blob([previewWorkflow.json], {type: 'application/json'}))} 
                              download={`${previewWorkflow.name}.json`}
                              className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500"
                              title="Download"
                          >
                              <Download size={16} />
                          </a>
                          <button onClick={() => setPreviewWorkflow(null)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500">
                              <X size={16} />
                          </button>
                      </div>
                  </div>
                  <div className="flex-1 overflow-auto p-0 bg-gray-50 dark:bg-gray-950">
                      <pre className="text-xs font-mono p-4 text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                          {previewWorkflow.json}
                      </pre>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};

export default SettingsModal;
