
import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { RefreshCw, Loader2 } from 'lucide-react';

interface CaptchaProps {
  onRefresh: (captchaId: string) => void;
}

const Captcha: React.FC<CaptchaProps> = ({ onRefresh }) => {
  const [svg, setSvg] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchCap = async () => {
    setLoading(true);
    try {
      // 调用生成函数
      const { data, error } = await supabase.functions.invoke('generate-captcha');
      if (error) throw error;
      if (data) {
        setSvg(data.svg);
        onRefresh(data.captchaId); // 把 ID 传出去给父组件
      }
    } catch (e) {
      console.error("验证码加载失败", e);
    } finally {
      setLoading(false);
    }
  };

  // 组件挂载时自动获取一次
  useEffect(() => { fetchCap(); }, []);

  return (
    <div className="flex items-center gap-2">
      <div 
        className="w-32 h-[42px] bg-gray-100 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center justify-center cursor-pointer overflow-hidden relative hover:opacity-80 transition-opacity"
        onClick={fetchCap}
        title="点击刷新 / Click to refresh"
      >
        {loading ? (
            <Loader2 size={20} className="animate-spin text-gray-400"/> 
        ) : (
            <div dangerouslySetInnerHTML={{__html: svg}} className="w-full h-full flex items-center justify-center" />
        )}
      </div>
      <button 
        type="button" 
        onClick={fetchCap} 
        className="p-2 text-gray-400 hover:text-indigo-500 transition-colors"
        disabled={loading}
      >
        <RefreshCw size={18} className={loading ? 'animate-spin' : ''}/>
      </button>
    </div>
  );
};

export default Captcha;
