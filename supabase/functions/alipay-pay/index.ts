// supabase/functions/alipay-pay/index.ts

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createSign } from "node:crypto";

// Fix for Deno global types
declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * 通用格式化函数
 */
function formatKeyStr(key: string, type: 'pkcs1' | 'pkcs8'): string {
  // 1. 清洗：去掉所有现有的头尾、空格、换行
  let cleanKey = key
    .replace(/-----BEGIN.*?-----/g, '')
    .replace(/-----END.*?-----/g, '')
    .replace(/\s+/g, '');

  // 2. 切割：每64字符换行
  const chunked = cleanKey.match(/.{1,64}/g)?.join('\n');

  // 3. 根据类型加头尾
  if (type === 'pkcs1') {
    return `-----BEGIN RSA PRIVATE KEY-----\n${chunked}\n-----END RSA PRIVATE KEY-----`;
  } else {
    return `-----BEGIN PRIVATE KEY-----\n${chunked}\n-----END PRIVATE KEY-----`;
  }
}

/**
 * 获取北京时间
 */
function getAlipayTime() {
  const d = new Date();
  const offset = 8;
  const utc = d.getTime() + (d.getTimezoneOffset() * 60000);
  const bjDate = new Date(utc + (3600000 * offset));
  
  const pad = (n: number) => n < 10 ? `0${n}` : n;
  return `${bjDate.getFullYear()}-${pad(bjDate.getMonth() + 1)}-${pad(bjDate.getDate())} ${pad(bjDate.getHours())}:${pad(bjDate.getMinutes())}:${pad(bjDate.getSeconds())}`;
}

/**
 * 智能签名函数 (自动尝试 PKCS#1 和 PKCS#8)
 */
function sign(params: Record<string, string>, rawPrivateKey: string) {
  // 1. 排序参数
  const sortedKeys = Object.keys(params).sort();
  const contentParts = [];
  for (const key of sortedKeys) {
    const value = params[key];
    if (value && value !== "") {
      contentParts.push(`${key}=${value}`);
    }
  }
  const content = contentParts.join("&");

  // 2. 定义签名执行器
  const doSign = (formattedKey: string) => {
    const signer = createSign('RSA-SHA256');
    signer.update(content);
    signer.end();
    return signer.sign(formattedKey, 'base64');
  };

  // 3. 【核心修复】尝试两种格式
  try {
    // 优先尝试 PKCS#1 (带 RSA 字样)
    // console.log("尝试 PKCS#1 格式签名...");
    return doSign(formatKeyStr(rawPrivateKey, 'pkcs1'));
  } catch (e1) {
    // console.log("PKCS#1 失败，切换尝试 PKCS#8 (不带 RSA 字样)...");
    try {
      // 如果失败，尝试 PKCS#8 (不带 RSA 字样，支付宝默认往往是这个)
      return doSign(formatKeyStr(rawPrivateKey, 'pkcs8'));
    } catch (e2) {
      console.error("两种私钥格式都失败了。请检查 Secret 内容是否完整。", e2);
      throw new Error("私钥格式错误 (Invalid Private Key)");
    }
  }
}

serve(async (req) => {
  // 处理跨域预检
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { amount, orderId, subject } = await req.json();

    const commonParams: Record<string, string> = {
      app_id: Deno.env.get('ALIPAY_APP_ID') ?? '',
      method: 'alipay.trade.precreate',
      format: 'JSON',
      charset: 'utf-8',
      sign_type: 'RSA2',
      timestamp: getAlipayTime(),
      version: '1.0',
      biz_content: JSON.stringify({
        out_trade_no: orderId,
        total_amount: amount,
        subject: subject || '积分充值',
        qr_code_timeout_express: '10m'
      })
    };

    const privateKey = Deno.env.get('ALIPAY_PRIVATE_KEY') ?? '';
    if (!privateKey || privateKey.length < 100) {
      throw new Error("未找到有效的 ALIPAY_PRIVATE_KEY，请检查 Supabase Secrets");
    }

    // 计算签名
    const signature = sign(commonParams, privateKey);

    // 组合请求
    const requestParams = new URLSearchParams();
    for (const [key, value] of Object.entries(commonParams)) {
      requestParams.append(key, value);
    }
    requestParams.append('sign', signature);

    // 发送
    // ⚠️ 正式环境: openapi.alipay.com
    // ⚠️ 沙箱环境: openapi-sandbox.dl.alipaydev.com
    // 如果你在用沙箱，请改用下面的 URL
    const gateway = 'https://openapi.alipay.com/gateway.do';

    const alipayRes = await fetch(gateway, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: requestParams
    });

    const resultText = await alipayRes.text();
    let result;
    try {
        result = JSON.parse(resultText);
    } catch (e) {
        console.error("支付宝返回非 JSON 数据:", resultText);
        throw new Error(`支付宝响应格式错误: ${resultText.substring(0, 100)}`);
    }

    const responseNode = result.alipay_trade_precreate_response;

    if (responseNode && responseNode.code === '10000') {
      console.log("支付宝成功返回二维码:", responseNode.qr_code);
      return new Response(
        JSON.stringify({ qr_code: responseNode.qr_code }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    } else {
      console.error("支付宝接口返回错误:", result);
      const errorMsg = responseNode?.sub_msg || responseNode?.msg || '支付宝接口调用失败';
      throw new Error(errorMsg);
    }

  } catch (error: any) {
    console.error("Edge Function Error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});