
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import md5 from "https://esm.sh/blueimp-md5@2.19.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.26.0";

declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { price, user_id, payment_method, title, type } = await req.json();
    
    // 1. 检查环境变量
    const appid = Deno.env.get('XUNHU_APPID');
    const appsecret = Deno.env.get('XUNHU_APPSECRET');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');

    // 🔍 调试日志 1：检查 Key 是否存在 (注意不要打印 Key 的具体内容，只打印是否存在)
    console.log(`[Debug] 环境变量检查: URL=${!!supabaseUrl}, ServiceKey=${!!serviceRoleKey}, AppID=${!!appid}`);

    if (!supabaseUrl || !serviceRoleKey || !appid || !appsecret) {
      throw new Error("致命错误: 服务端配置缺失 (SUPABASE_URL, SERVICE_ROLE_KEY, XUNHU_APPID/SECRET)，无法处理请求！");
    }

    // 2. 使用 Service Role Key 初始化 (最高权限)
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const orderId = crypto.randomUUID();

    // 计算积分 (1 RMB = 10 积分)
    const points = Math.floor(Number(price) * 10);
    const methodStr = payment_method === 'alipay' ? 'alipay_official' : (payment_method === 'wechat' ? 'wechat_official' : 'official_pay');

    console.log(`[Debug] 准备创建订单: ${orderId}，用户: ${user_id}，金额: ${price} (积分: ${points})`);

    // 3. 写入数据库 (核心步骤 - 使用 recharge_requests 表)
    const { data: insertData, error: insertError } = await supabaseAdmin
      .from('recharge_requests')
      .insert({
        id: orderId,
        user_id: user_id,
        amount: price, // 修正：存储原始金额 (RMB)，而非积分
        status: 'pending',
        payment_method: methodStr
      })
      .select(); // 加上 select() 确保返回数据以便验证

    // 🔍 调试日志 2：数据库返回结果
    if (insertError) {
      console.error("[Fatal] 数据库写入失败:", JSON.stringify(insertError));
      throw new Error(`数据库拒绝写入: ${insertError.message} (Code: ${insertError.code})`);
    } else {
      console.log("[Success] 数据库写入成功，返回数据:", JSON.stringify(insertData));
    }

    // --- 以下是虎皮椒支付逻辑 ---
    const params: Record<string, string> = {
      version: '1.1',
      appid: appid,
      trade_order_id: orderId,
      total_fee: Number(price).toFixed(2),
      title: title || `Points Charge (${points})`,
      time: Math.floor(Date.now() / 1000).toString(),
      notify_url: `${supabaseUrl}/functions/v1/payment-notify`,
      nonce_str: Math.random().toString(36).substring(7),
      type: type || 'Wap',
    };

    const sortedKeys = Object.keys(params).sort();
    let signStr = '';
    for (const key of sortedKeys) {
      const val = params[key];
      if (val) {
        if (signStr) signStr += '&';
        signStr += `${key}=${val}`;
      }
    }
    signStr += appsecret;
    params.hash = md5(signStr);

    const bodyParams = new URLSearchParams();
    for (const key in params) bodyParams.append(key, params[key]);

    // 优先使用官方域名
    const upstreamUrl = 'https://api.xunhupay.com/payment/do.html';
    console.log(`[Payment] Requesting gateway: ${upstreamUrl}`);

    const response = await fetch(upstreamUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyParams
    });

    const responseText = await response.text();
    let result;
    try {
        result = JSON.parse(responseText);
    } catch (e) {
        console.error("[Fatal] 支付网关返回非 JSON:", responseText);
        throw new Error(`支付网关响应异常: ${responseText.substring(0, 100)}...`);
    }

    if (result.errcode !== 0) {
        console.error("[Fatal] 支付网关报错:", result);
        throw new Error(result.errmsg || `支付接口错误 (${result.errcode})`);
    }

    return new Response(JSON.stringify({ ...result, order_id: orderId }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });

  } catch (error: any) {
    console.error("[Global Error]:", error);
    // 返回 200 状态码但包含 error 字段，以便前端 RechargeModal 能捕获并显示 alert
    return new Response(JSON.stringify({ error: error.message }), { 
      status: 200, 
      headers: corsHeaders 
    });
  }
});
