import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import md5 from "https://esm.sh/blueimp-md5@2.19.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.26.0";

declare const Deno: any;

serve(async (req) => {
  try {
    // 1. 解析表单数据
    const formData = await req.formData();
    const data: Record<string, string> = {};
    formData.forEach((value, key) => data[key] = value.toString());

    console.log("[Notify] 收到回调:", JSON.stringify(data));

    const clientSign = data.hash;
    const appsecret = Deno.env.get('XUNHU_APPSECRET')!;

    // 2. 验证签名
    const verifyParams = { ...data };
    delete verifyParams.hash; // 移除 hash 本身

    const sortedKeys = Object.keys(verifyParams).sort();
    let signStr = '';
    for (const key of sortedKeys) {
      const val = verifyParams[key];
      if (val !== null && val !== undefined && val !== '') {
        if (signStr) signStr += '&';
        signStr += `${key}=${val}`;
      }
    }
    signStr += appsecret;

    if (md5(signStr) !== clientSign) {
      console.error("[Notify] 签名验证失败");
      // 签名不对，拒绝处理
      return new Response('fail', { status: 400 });
    }

    // 3. 业务处理 (支付成功)
    if (data.status === 'OD') {
      // ⚠️ 必须使用 Service Role Key 才能写入数据库
      // 请确保在 Secrets 里配置了 SERVICE_ROLE_KEY
      const supabaseAdmin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SERVICE_ROLE_KEY')! 
      );

      // 调用我们在 SQL 里写的 RPC 函数
      const { error } = await supabaseAdmin.rpc('handle_payment_success', {
        order_id_input: data.trade_order_id,
        transaction_id_input: data.transaction_id || ''
      });

      if (error) {
        console.error("[Notify] 数据库更新失败:", error);
        return new Response('fail', { status: 500 });
      }

      console.log(`[Notify] 订单 ${data.trade_order_id} 处理成功`);
    }

    // 4. 返回 success
    return new Response('success', { headers: { "Content-Type": "text/plain" } });

  } catch (error) {
    console.error("[Notify] Error:", error);
    return new Response('fail', { status: 500 });
  }
});