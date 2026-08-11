
import React from 'react';
import { Loader2, FileText, Video, Image as ImageIcon, Mic, CheckCircle2, AlertCircle, Layers } from 'lucide-react';

interface GlobalStatusBarProps {
  isVisible: boolean;
  projectTitle?: string;
  statusType: 'idle' | 'analyzing' | 'batch' | 'video' | 'image' | 'audio' | 'error' | 'success';
  progress?: number; // 0-100
  message?: string;
  detail?: string;
  language: 'en' | 'zh';
  onCancel?: () => void;
}

const GlobalStatusBar: React.FC<GlobalStatusBarProps> = ({
  isVisible,
  projectTitle,
  statusType,
  progress,
  message,
  detail,
  language,
  onCancel
}) => {
  if (!isVisible && statusType === 'idle') return null;

  const t = {
    zh: {
      analyzing: '正在分析剧本...',
      batch: '批量生成中...',
      video: '正在生成视频...',
      image: '正在生成图片...',
      audio: '正在生成音频...',
      idle: '就绪',
      project: '当前项目',
      step: '执行进度',
      cancel: '中止'
    },
    en: {
      analyzing: 'Analyzing Script...',
      batch: 'Batch Processing...',
      video: 'Generating Video...',
      image: 'Generating Image...',
      audio: 'Generating Audio...',
      idle: 'Ready',
      project: 'Project',
      step: 'Current Step',
      cancel: 'Stop'
    }
  };

  const text = t[language];

  const getIcon = () => {
    switch (statusType) {
      case 'analyzing': return <FileText size={18} className="animate-pulse text-blue-500" />;
      case 'batch': return <Layers size={18} className="animate-bounce text-purple-500" />;
      case 'video': return <Video size={18} className="animate-pulse text-indigo-500" />;
      case 'image': return <ImageIcon size={18} className="animate-pulse text-pink-500" />;
      case 'audio': return <Mic size={18} className="animate-pulse text-green-500" />;
      case 'success': return <CheckCircle2 size={18} className="text-green-500" />;
      case 'error': return <AlertCircle size={18} className="text-red-500" />;
      default: return <Loader2 size={18} className="animate-spin text-gray-500" />;
    }
  };

  const getStatusLabel = () => {
    if (message) return message;
    switch (statusType) {
      case 'analyzing': return text.analyzing;
      case 'batch': return text.batch;
      case 'video': return text.video;
      case 'image': return text.image;
      case 'audio': return text.audio;
      default: return text.idle;
    }
  };

  return (
    <div className={`fixed bottom-6 right-6 z-[100] transition-all duration-500 transform ${isVisible ? 'translate-y-0 opacity-100' : 'translate-y-20 opacity-0 pointer-events-none'}`}>
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl p-4 w-96 backdrop-blur-md bg-opacity-95 dark:bg-opacity-95 flex flex-col gap-3">
        
        {/* Header: Project & Icon */}
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 pb-2">
            <div className="flex items-center gap-2 overflow-hidden">
                <div className="bg-gray-100 dark:bg-gray-700 p-1.5 rounded-lg shrink-0">
                    {getIcon()}
                </div>
                <div className="flex flex-col min-w-0">
                    <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">{text.project}</span>
                    <span className="text-sm font-bold text-gray-800 dark:text-gray-200 truncate max-w-[200px]" title={projectTitle}>
                        {projectTitle || 'Untitled'}
                    </span>
                </div>
            </div>
            {statusType !== 'idle' && (
                <div className="flex items-center gap-2">
                    {statusType === 'batch' && onCancel && (
                        <button onClick={onCancel} className="text-[10px] text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 px-3 py-1 rounded-full font-bold border border-red-100 dark:border-red-900/30 transition">
                            {text.cancel}
                        </button>
                    )}
                </div>
            )}
        </div>

        {/* Body: Status & Progress */}
        <div className="space-y-2">
            <div className="flex justify-between items-end gap-4">
                <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-0.5">{text.step}</span>
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5 truncate" title={getStatusLabel()}>
                        {statusType === 'batch' && <Loader2 size={10} className="animate-spin shrink-0" />}
                        {getStatusLabel()}
                    </span>
                </div>
                {detail && (
                    <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 px-2 py-0.5 rounded whitespace-nowrap">
                        {detail}
                    </span>
                )}
            </div>

            {/* Progress Bar */}
            {typeof progress === 'number' && (
                <div className="h-1.5 w-full bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div 
                        className={`h-full transition-all duration-300 ease-out rounded-full ${statusType === 'error' ? 'bg-red-500' : 'bg-gradient-to-r from-indigo-500 to-purple-500'}`}
                        style={{ width: `${Math.max(5, Math.min(100, progress))}%` }}
                    />
                </div>
            )}
        </div>

      </div>
    </div>
  );
};

export default GlobalStatusBar;
