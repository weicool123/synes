import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// 防止编辑器报错
declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// 辅助：生成随机颜色
const randColor = (min = 60, max = 180) => {
  const r = Math.floor(Math.random() * (max - min) + min);
  const g = Math.floor(Math.random() * (max - min) + min);
  const b = Math.floor(Math.random() * (max - min) + min);
  return `rgb(${r},${g},${b})`;
};

serve(async (req) => {
  // 处理跨域预检
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    // 1. 初始化超级管理员客户端 (只有它能写入 captcha_codes 表)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // 2. 生成4位随机码 (去掉了易混淆字符)
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));

    // 3. 存入数据库
    const { data, error } = await supabaseAdmin
      .from('captcha_codes')
      .insert({ code })
      .select('id')
      .single();

    if (error) throw error;

    // 4. 手绘 SVG 图片 (极速、无依赖)
    const w = 120, h = 40;
    let svgInner = '';
    // 噪点
    for(let i=0; i<30; i++) svgInner += `<circle cx="${Math.random()*w}" cy="${Math.random()*h}" r="1" fill="${randColor(200,240)}"/>`;
    // 干扰线
    for(let i=0; i<5; i++) svgInner += `<line x1="${Math.random()*w}" y1="${Math.random()*h}" x2="${Math.random()*w}" y2="${Math.random()*h}" stroke="${randColor(200,230)}" stroke-width="1"/>`;
    // 文字
    for(let i=0; i<4; i++) {
        svgInner += `<text x="${20 + i*25}" y="${25 + (Math.random()-0.5)*8}" font-family="Arial" font-weight="bold" font-size="24" fill="${randColor(50,150)}" transform="rotate(${(Math.random()-0.5)*30}, ${20 + i*25}, 25)">${code[i]}</text>`;
    }
    const svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" style="background:#f9fafb;border-radius:4px">${svgInner}</svg>`;

    // 5. 返回 ID 和 SVG
    return new Response(
      JSON.stringify({ captchaId: data.id, svg }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: corsHeaders });
  }
});