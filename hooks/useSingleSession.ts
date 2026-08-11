
import { useEffect, useRef } from 'react';
import { supabase } from '../services/supabaseClient';

export const useSingleSession = (user: any) => {
  // 1. 给当前浏览器窗口生成一个唯一的“身份证”
  // 使用 useRef 保证组件重渲染时 ID 不变，但刷新页面会生成新的（符合预期）
  const myDeviceTag = useRef(crypto.randomUUID()); 

  useEffect(() => {
    // 只有已登录用户才需要检测
    if (!user) return;

    const userId = user.id;
    const myTag = myDeviceTag.current;

    // 引用 channel 以便在退出时清理
    let channel: any = null;

    // A. 【抢占高地】: 登录/加载时，告诉数据库“我是最新的”
    const claimSession = async () => {
      const { error } = await supabase
        .from('profiles')
        .update({ active_session_id: myTag })
        .eq('id', userId);
        
      if (error) {
          console.error('Session claim failed:', error);
      } else {
          console.log(`[Session] Claimed session as ${myTag}`);
      }
    };

    // B. 【设立哨兵】: 监听数据库变化
    const setupListener = () => {
        channel = supabase
          .channel(`session_guard_${userId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'profiles',
              filter: `id=eq.${userId}`, // 只监听自己的数据
            },
            async (payload: any) => {
              const newSessionId = payload.new.active_session_id;

              // C. 【核心判断】: 如果数据库里的 ID 变成了别人的，说明我在别处登录了
              if (newSessionId && newSessionId !== myTag) {
                console.warn('[Session] Concurrent login detected. Forcing logout...');
                
                // 1. 立即移除监听，防止后续事件触发（非常重要）
                if (channel) supabase.removeChannel(channel);

                // 2. 强制清除本地 Supabase Token
                // 这一步是为了防止页面 reload() 后，旧设备利用缓存的 Token 自动重新登录，
                // 导致旧设备生成新 ID 再次写入数据库，从而把新设备踢下线（形成互踢死循环）。
                for (const key in localStorage) {
                    if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
                        localStorage.removeItem(key);
                    }
                }
                
                // 3. 执行标准登出
                await supabase.auth.signOut();
                
                // 4. 刷新页面，此时应为未登录状态
                window.location.reload(); 
              }
            }
          )
          .subscribe();
    };

    claimSession();
    setupListener();

    // 清理监听
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [user]); // 当 user 变化（登录）时触发
};
