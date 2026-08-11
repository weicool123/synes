
import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../services/supabaseClient';
import { Coins, Loader2, ArrowUpCircle, ArrowDownCircle, History } from 'lucide-react';
import CreditHistoryModal from './CreditHistoryModal';

const UserBalance: React.FC = () => {
  const [credits, setCredits] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  
  // 状态：增加(充值) 或 减少(消耗)
  const [isIncreasing, setIsIncreasing] = useState(false);
  const [isDecreasing, setIsDecreasing] = useState(false);
  
  const [showHistory, setShowHistory] = useState(false);
  
  // 使用 Ref 来在闭包中跟踪最新的 credits 值
  const creditsRef = useRef<number | null>(null);

  const fetchCredits = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
          setLoading(false);
          return;
      }
      
      const { data } = await supabase
        .from('profiles')
        .select('credits')
        .eq('id', user.id)
        .single();
      
      if (data) {
        updateBalanceState(data.credits);
      }
      setLoading(false);
  };

  const updateBalanceState = (newCredits: number) => {
      const oldCredits = creditsRef.current;
      
      if (oldCredits !== null) {
          if (newCredits > oldCredits) {
              setIsIncreasing(true);
              setIsDecreasing(false);
              setTimeout(() => setIsIncreasing(false), 2500);
          } else if (newCredits < oldCredits) {
              setIsDecreasing(true);
              setIsIncreasing(false);
              setTimeout(() => setIsDecreasing(false), 2500);
          }
      }
      
      setCredits(newCredits);
      creditsRef.current = newCredits;
  };

  useEffect(() => {
    // 1. Initial Fetch
    fetchCredits();

    // 2. Setup Realtime Subscription
    let channel: any;
    const setupSubscription = async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        channel = supabase
            .channel(`user-balance-${user.id}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'profiles',
                    filter: `id=eq.${user.id}`
                },
                (payload: any) => {
                    if (payload.new && typeof payload.new.credits === 'number') {
                        updateBalanceState(payload.new.credits);
                    }
                }
            )
            .subscribe();
    };
    setupSubscription();

    // 3. Listen for Global Credit Update Event (from RechargeModal)
    const handleGlobalUpdate = () => {
        console.log("Global credit update received, refreshing...");
        fetchCredits();
    };
    window.addEventListener('credit_update', handleGlobalUpdate);

    return () => {
      if (channel) supabase.removeChannel(channel);
      window.removeEventListener('credit_update', handleGlobalUpdate);
    };
  }, []);

  if (loading) return (
      <div className="w-12 h-6 flex items-center justify-center opacity-50">
          <Loader2 size={12} className="animate-spin text-gray-400" />
      </div>
  );

  // 动态样式计算
  let containerClass = "bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800/50 text-orange-600 dark:text-orange-400 hover:bg-orange-100 dark:hover:bg-orange-900/40 shadow-sm";
  
  if (isIncreasing) {
      containerClass = "bg-green-100 border-green-300 text-green-700 scale-105 shadow-md duration-300";
  } else if (isDecreasing) {
      containerClass = "bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 scale-105 shadow-md duration-300";
  }

  return (
    <>
      <div 
        className={`flex items-center gap-1.5 px-3 py-1 rounded-full border font-bold text-xs cursor-default transition-all select-none ${containerClass}`}
        title="当前可用积分"
      >
        {isIncreasing ? (
          <ArrowUpCircle size={14} className="animate-bounce text-green-600" />
        ) : isDecreasing ? (
          <ArrowDownCircle size={14} className="animate-bounce text-red-500" />
        ) : (
          <Coins size={14} className="fill-orange-500 text-orange-600" />
        )}
        
        <span className="font-mono pt-0.5 min-w-[20px] text-center">{credits ?? 0}</span>

        {/* Separator */}
        <div className="w-px h-3 bg-current opacity-20 mx-1"></div>

        {/* History Button */}
        <button 
          onClick={() => setShowHistory(true)}
          className="hover:bg-white/20 dark:hover:bg-black/10 rounded-full p-0.5 transition-colors"
          title="查看明细"
        >
          <History size={14} strokeWidth={2.5} />
        </button>
      </div>

      <CreditHistoryModal isOpen={showHistory} onClose={() => setShowHistory(false)} />
    </>
  );
};

export default UserBalance;
