
import React, { useState } from 'react';
import { X, Minus, Maximize2, ChevronLeft, Play, Pause, Sun, Moon, UserCircle, LogOut, Layout, Film, Plus, Cloud, Check, Loader2, AlertCircle } from 'lucide-react';
import { TRANSLATIONS } from '../utils/translations';
import Logo from './Logo';
import RechargeModal from './RechargeModal';
import UserBalance from './UserBalance';

interface HeaderProps {
  onGoHome?: () => void;
  projectTitle?: string;
  onBatchStart?: () => void;
  onBatchStop?: () => void;
  onSave?: () => void;
  isBatchProcessing?: boolean;
  batchProgress?: { current: number; total: number };
  language?: 'en' | 'zh';
  currentMode?: 'storyboard' | 'sequencer';
  onSwitchMode?: (mode: 'storyboard' | 'sequencer') => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  user?: any;
  onLoginClick?: () => void;
  onLogout?: () => void;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error'; // NEW PROP
}

const Header: React.FC<HeaderProps> = ({ 
  onGoHome, 
  projectTitle = "UNTITLED", 
  onBatchStart, 
  onBatchStop, 
  onSave,
  isBatchProcessing = false, 
  batchProgress = { current: 0, total: 0 },
  language = 'en',
  currentMode = 'storyboard',
  onSwitchMode,
  theme = 'dark',
  onToggleTheme,
  user,
  onLoginClick,
  onLogout,
  cloudSyncStatus = 'idle'
}) => {
  const t = TRANSLATIONS[language].header;
  const [showRecharge, setShowRecharge] = useState(false);

  // Helper to render cloud status icon
  const renderCloudStatus = () => {
      if (!user) return null; // Don't show if not logged in
      
      switch (cloudSyncStatus) {
          case 'syncing':
              return (
                  <div className="flex items-center gap-1.5 text-blue-500 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded-full text-[10px] font-medium border border-blue-100 dark:border-blue-800 transition-all" title={language === 'zh' ? '正在同步到云端...' : 'Syncing to Cloud...'}>
                      <Loader2 size={12} className="animate-spin" />
                      <span className="hidden sm:inline">{language === 'zh' ? '同步中' : 'Syncing'}</span>
                  </div>
              );
          case 'synced':
              return (
                  <div className="flex items-center gap-1.5 text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 px-2 py-1 rounded-full text-[10px] font-medium border border-green-100 dark:border-green-800 transition-all" title={language === 'zh' ? '所有更改已保存到云端' : 'All changes saved to Cloud'}>
                      <Cloud size={12} className="fill-green-100 dark:fill-green-900" />
                      <Check size={8} className="absolute ml-[3px] mt-[1px] text-green-700 dark:text-green-300 font-bold" strokeWidth={4} />
                      <span className="hidden sm:inline ml-1">{language === 'zh' ? '已同步' : 'Synced'}</span>
                  </div>
              );
          case 'error':
              return (
                  <div className="flex items-center gap-1.5 text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded-full text-[10px] font-medium border border-red-100 dark:border-red-800 transition-all" title={language === 'zh' ? '云端同步失败' : 'Cloud Sync Failed'}>
                      <AlertCircle size={12} />
                      <span className="hidden sm:inline">{language === 'zh' ? '同步失败' : 'Error'}</span>
                  </div>
              );
          default:
              return (
                  <div className="text-gray-400 dark:text-gray-600 px-2 py-1" title={language === 'zh' ? '云端服务就绪' : 'Cloud Ready'}>
                      <Cloud size={14} />
                  </div>
              );
      }
  };

  return (
    <div className="h-16 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-4 select-none drag-region z-50 relative transition-colors duration-200 shadow-sm">
      <div className="flex items-center gap-4">
        {onGoHome ? (
           <button onClick={onGoHome} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition">
              <ChevronLeft size={22} />
           </button>
        ) : (
           <div className="pl-1">
              {/* Brand Logo in Header - Compact Mode */}
              <Logo size="small" language={language} />
           </div>
        )}
        
        <div className="h-8 w-px bg-gray-200 dark:bg-gray-800 hidden md:block"></div>

        <div className="flex items-center gap-3">
            {projectTitle && (
                 <div className="flex flex-col">
                     <span className="text-[10px] text-gray-400 uppercase tracking-wider font-bold">Project</span>
                     <div className="text-sm font-bold text-gray-800 dark:text-gray-200 max-w-[150px] md:max-w-xs truncate">
                         {projectTitle}
                     </div>
                 </div>
            )}
            {/* Cloud Status Indicator */}
            <div className="ml-2">
                {renderCloudStatus()}
            </div>
        </div>
      </div>

      {/* Central View Switcher */}
      {onSwitchMode && (
          <div className="absolute left-1/2 top-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl flex items-center gap-1 border border-gray-200 dark:border-gray-700 shadow-inner">
               <button 
                   onClick={() => onSwitchMode('storyboard')}
                   className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${currentMode === 'storyboard' ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-sm ring-1 ring-black/5 dark:ring-white/10' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}`}
               >
                   <Layout size={14} />
                   <span className="hidden md:inline">{t.modeStoryboard}</span>
               </button>
               <button 
                   onClick={() => onSwitchMode('sequencer')}
                   className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${currentMode === 'sequencer' ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-white shadow-sm ring-1 ring-black/5 dark:ring-white/10' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}`}
               >
                   <Film size={14} />
                   <span className="hidden md:inline">{t.modeSequencer}</span>
               </button>
          </div>
      )}

      {/* Right Actions */}
      <div className="flex items-center gap-3">
        
        {/* Batch Controls */}
        {onBatchStart && currentMode === 'storyboard' && (
          <div className="flex items-center bg-gray-50 dark:bg-gray-800 rounded-lg p-0.5 border border-gray-200 dark:border-gray-700">
             {!isBatchProcessing ? (
               <button 
                 onClick={onBatchStart}
                 className="flex items-center gap-1.5 text-xs font-bold text-white bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 px-3 py-1.5 rounded-md transition shadow-sm"
                 title={t.startBatch}
               >
                 <Play size={12} fill="currentColor" /> <span className="hidden xl:inline">{t.startBatch}</span>
               </button>
             ) : (
               <button 
                 onClick={onBatchStop}
                 className="flex items-center gap-1.5 text-xs font-bold text-white bg-yellow-600 hover:bg-yellow-500 px-3 py-1.5 rounded-md transition shadow-sm"
                 title={t.pauseBatch}
               >
                 <Pause size={12} fill="currentColor" /> {t.processing} ({batchProgress.current}/{batchProgress.total})
               </button>
             )}
          </div>
        )}

        {/* User Account Section */}
        <div className="h-6 w-px bg-gray-200 dark:bg-gray-800 mx-1 hidden md:block"></div>
        
        {user ? (
          <div className="flex items-center gap-3">
            {/* Balance Component */}
            <UserBalance />
            
            <div className="hidden lg:flex flex-col items-end mr-1">
              <span className="text-[10px] font-bold text-gray-900 dark:text-white leading-none truncate max-w-[80px]">{user.user_metadata?.full_name || user.email?.split('@')[0]}</span>
              <button 
                onClick={() => setShowRecharge(true)}
                className="text-[9px] text-green-600 dark:text-green-400 font-bold leading-none mt-1 hover:underline flex items-center gap-0.5"
                title={language === 'zh' ? '点击充值' : 'Click to Recharge'}
              >
                Pro Plan 💎 {language === 'zh' ? '充值' : 'Top Up'}
              </button>
            </div>
            <button 
              onClick={onLogout}
              className="p-1.5 rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 transition-colors"
              title={language === 'zh' ? '退出登录' : 'Logout'}
            >
              <LogOut size={18} />
            </button>
          </div>
        ) : (
          <button 
            onClick={onLoginClick}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-bold transition-all"
          >
            <UserCircle size={16} />
            <span className="hidden sm:inline">{language === 'zh' ? '登录' : 'Login'}</span>
          </button>
        )}

        {/* Theme Toggle */}
        <button 
          onClick={onToggleTheme}
          className="p-2 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors"
          title={t.switchTheme}
        >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="flex items-center gap-3 text-gray-400 hidden md:flex ml-1">
             <Minus size={16} className="hover:text-gray-900 dark:hover:text-white cursor-pointer" />
             <Maximize2 size={14} className="hover:text-gray-900 dark:hover:text-white cursor-pointer" />
             <X size={16} className="hover:text-red-500 dark:hover:text-red-400 cursor-pointer" />
        </div>
      </div>
      
      {/* Recharge Modal */}
      <RechargeModal isOpen={showRecharge} onClose={() => setShowRecharge(false)} />
    </div>
  );
};

export default Header;
