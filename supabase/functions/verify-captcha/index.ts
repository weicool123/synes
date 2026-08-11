import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { captchaId, captchaValue } = await req.json();

    if (!captchaId || !captchaValue) throw new Error("缺少验证参数");

    // 1. 初始化超级管理员客户端
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // 2. 查库
    const { data: record, error } = await supabaseAdmin
      .from('captcha_codes')
      .select('code')
      .eq('id', captchaId)
      .single();

    if (error || !record) throw new Error("验证码失效或不存在");

    // 3. 阅后即焚 (无论对错，查过一次就删，防止重放攻击)
    await supabaseAdmin.from('captcha_codes').delete().eq('id', captchaId);

    // 4. 比对 (忽略大小写)
    if (record.code.toUpperCase() !== captchaValue.toUpperCase()) {
      throw new Error("验证码错误");
    }

    // 5. 成功
    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    // 返回 400 状态码，方便前端捕获
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});