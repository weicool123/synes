
import React, { useState } from 'react';
import { X, Sparkles, PlusSquare } from 'lucide-react';

interface AddScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAnalyze: (script: string) => void;
  onAddBlank?: () => void; // New optional prop
  isAnalyzing: boolean;
  language?: 'en' | 'zh';
}

const AddScriptModal: React.FC<AddScriptModalProps> = ({ 
    isOpen, 
    onClose, 
    onAnalyze, 
    onAddBlank,
    isAnalyzing,
    language = 'en'
}) => {
  const [script, setScript] = useState('');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-lg p-6 animate-in zoom-in-95 duration-200">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            {language === 'zh' ? '追加剧本' : 'Add Scenes from Script'}
          </h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition text-gray-500">
            <X size={20} />
          </button>
        </div>
        
        <div className="mb-4">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                {language === 'zh' 
                    ? '在此输入新的剧本段落，AI 将分析并将其作为新镜头追加到当前项目末尾。' 
                    : 'Enter new script segments here. AI will analyze and append them as new shots to the end of your project.'}
            </p>
            <textarea 
                className="w-full h-48 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-4 text-sm outline-none resize-none focus:border-indigo-600 transition-all placeholder-gray-400" 
                placeholder={language === 'zh' ? '输入剧本...' : 'Enter script...'} 
                value={script} 
                onChange={(e) => setScript(e.target.value)}
                autoFocus
            ></textarea>
        </div>

        <div className="flex justify-between items-center pt-2 border-t border-gray-200 dark:border-gray-800">
          <div>
            {onAddBlank && (
                <button 
                    onClick={onAddBlank}
                    className="flex items-center gap-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition py-2 px-1"
                    title={language === 'zh' ? '不进行分析，直接添加一个空白镜头' : 'Skip analysis and add one empty shot'}
                >
                    <PlusSquare size={14} />
                    {language === 'zh' ? '仅添加空白镜头' : 'Add Empty Shot'}
                </button>
            )}
          </div>
          <div className="flex gap-3">
            <button 
                onClick={onClose} 
                className="text-sm px-4 py-2 rounded hover:bg-gray-200 dark:hover:bg-gray-800 transition text-gray-500 dark:text-gray-400"
            >
                {language === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button 
                onClick={() => onAnalyze(script)} 
                disabled={isAnalyzing || !script.trim()} 
                className="px-6 py-2 rounded-lg font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 flex items-center gap-2"
            >
                {isAnalyzing ? (
                    <>
                        <Sparkles size={16} className="animate-spin" />
                        {language === 'zh' ? '分析中...' : 'Analyzing...'}
                    </>
                ) : (
                    <>
                        <Sparkles size={16} />
                        {language === 'zh' ? '分析并添加' : 'Analyze & Add'}
                    </>
                )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddScriptModal;
