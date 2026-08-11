
import { supabase } from './supabaseClient';

// 1. 定义允许的动作类型
export type CreditActionType = 'analyze_script' | 'generate_image' | 'generate_video' | 'register_sora';

// 仅用于 UI 显示文字，不参与实际扣费逻辑
export const ESTIMATED_COSTS = {
    analyze_script: 5,
    generate_image: 2,
    generate_video: 15,
    register_sora: 5
};

export interface TransactionRecord {
  id: string;
  amount: number;
  type: 'recharge' | 'consumption' | 'refund';
  description: string;
  created_at: string;
}

/**
 * 获取用户的积分变动明细
 */
export const getTransactionHistory = async () => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false }) // 最新在前
    .limit(50); // 只取最近 50 条

  if (error) throw error;
  return data as TransactionRecord[];
};

/**
 * 执行扣费动作
 * @param actionType 动作名称
 * @param description 账单描述
 * @returns new_balance 最新余额
 */
export const performAction = async (actionType: CreditActionType, description: string) => {
  // 1. 检查登录状态
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
      throw new Error("请先登录以使用 AI 功能 (Please login to use AI features)");
  }

  // 2. 调用后端 RPC 函数 'perform_action'
  const { data, error } = await supabase.rpc('perform_action', {
    action_name: actionType,
    description: description
  });

  if (error) {
    console.error("扣费系统错误:", error);
    throw new Error("扣费请求失败: " + (error.message || "未知错误"));
  }

  // data 是后端返回的 JSON: { success: true, new_balance: 100, cost: 15 }
  
  if (!data || !data.success) {
    throw new Error(data?.message || "积分扣除失败"); 
  }

  return data.new_balance; // 返回扣费后的最新余额
};

/**
 * 失败自动退款
 */
export const refundAction = async (actionType: CreditActionType, reason: string) => {
  const { data, error } = await supabase.rpc('refund_action', {
    action_name: actionType,
    description: reason
  });

  if (error) {
    console.error("退款失败 (严重错误):", error);
  } else {
    console.log(`已自动退回积分: ${data.refunded}`);
  }
  
  return data?.new_balance;
};

/**
 * 获取当前余额
 */
export const getBalance = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return 0;

    const { data, error } = await supabase
        .from('profiles')
        .select('credits')
        .eq('id', user.id)
        .single();
    
    if (error) return 0;
    return data?.credits || 0;
};
