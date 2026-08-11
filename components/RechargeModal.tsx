import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../services/supabaseClient';
import { QRCodeSVG } from 'qrcode.react'; 
import jsQR from 'jsqr';
import { X, Loader2, Zap, User, CheckCircle, MessageCircle, AlertTriangle } from 'lucide-react';

interface RechargeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const RechargeModal: React.FC<RechargeModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  // === 状态管理 ===
  const [activeTab, setActiveTab] = useState<'official' | 'manual'>('manual');
  const [officialMethod, setOfficialMethod] = useState<'alipay' | 'wechat'>('alipay');
  const [canUseOfficial, setCanUseOfficial] = useState(false);
  const [amount, setAmount] = useState(10); 
  const [loading, setLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  
  const [rawQrString, setRawQrString] = useState(''); // 原始返回
  const [finalQrContent, setFinalQrContent] = useState(''); // 最终用于展示的内容
  const [isFinalContentImage, setIsFinalContentImage] = useState(false); // 是否直接展示图片
  
  const [orderId, setOrderId] = useState('');
  const [transId, setTransId] = useState('');
  const [manualQrUrl, setManualQrUrl] = useState(''); 

  // 防止成功状态重复触发
  const successTriggered = useRef(false);

  useEffect(() => {
    const fetchConfig = async () => {
      const { data } = await supabase
        .from('app_config')
        .select('key, value')
        .in('key', ['payment_qr_url', 'enable_official_payment']);

      if (data) {
        const urlItem = data.find(d => d.key === 'payment_qr_url');
        const enableItem = data.find(d => d.key === 'enable_official_payment');
        if (urlItem) setManualQrUrl(urlItem.value);
        const isOfficialOpen = enableItem?.value === 'true';
        setCanUseOfficial(isOfficialOpen);
        if (isOfficialOpen) setActiveTab('official');
        else setActiveTab('manual');
      }
    };

    if (isOpen) {
        fetchConfig();
        setIsSuccess(false);
        setSuccessMessage('');
        successTriggered.current = false;
        setRawQrString('');
        setFinalQrContent('');
        setIsFinalContentImage(false);
        setOrderId('');
        setTransId('');
        setLoading(false);
        setOfficialMethod('alipay');
        setAmount(10); 
    }
  }, [isOpen]);

  // --- 核心：智能 QR 转换逻辑 ---
  useEffect(() => {
      if (!rawQrString) return;

      const processQr = async () => {
          let candidate = rawQrString;
          
          // 1. 深度正则提取 (Deep Regex Extraction)
          try {
              const decodedFull = decodeURIComponent(candidate);
              const regex = new RegExp('(weixin:\/\/|alipays:\/\/|alipayqr:\/\/)[a-zA-Z0-9\\-\\._~:/?#[\\]@!$&\'()*+,;=%]+');
              const match = decodedFull.match(regex);
              if (match) {
                  console.log('Deep link extracted via Regex:', match[0]);
                  setFinalQrContent(match[0]);
                  setIsFinalContentImage(false);
                  return; 
              }
          } catch (e) {}

          // 2. 判断是否为原生协议
          if (candidate.startsWith('weixin://') || candidate.startsWith('alipays://')) {
              setFinalQrContent(candidate);
              setIsFinalContentImage(false);
              return;
          }

          // 3. 判断是否看起来像图片 URL
          const lower = candidate.toLowerCase();
          const looksLikeImage = lower.includes('qrcode') || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.jpeg') || lower.includes('get_code');

          if (looksLikeImage && candidate.startsWith('http')) {
              setFinalQrContent(candidate);
              setIsFinalContentImage(true);
          } else {
              setFinalQrContent(candidate);
              setIsFinalContentImage(false);
          }
      };

      processQr();
  }, [rawQrString]);


  const handleOfficialPay = async () => {
    if (amount <= 0) {
        alert("请输入有效的充值金额");
        return;
    }
    setLoading(true);
    setRawQrString(''); 
    setFinalQrContent('');
    
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
          alert("请先登录");
          setLoading(false);
          return;
      }

      // --- 调用后端接口 ---
      let funcName = 'create-payment';
      let body: any = { 
          price: amount, 
          user_id: user.id,
          payment_method: officialMethod,
          title: `Points Charge (${Math.floor(amount * 10)})`,
          type: 'Wap' 
      };

      const { data: funcData, error: funcError } = await supabase.functions.invoke(funcName, { body });
      
      if (funcError) throw new Error(`支付网关连接失败: ${funcError.message}`);
      if (funcData && funcData.error) throw new Error(`支付服务返回错误: ${funcData.error}`);

      if (funcData) {
          if (funcData.order_id) {
              setOrderId(funcData.order_id);
              successTriggered.current = false;
          }
          const code = funcData.url_qrcode || funcData.qr_code || funcData.url;
          if (code) setRawQrString(code); 
          else throw new Error("支付接口未返回有效的支付链接");
      } else {
        throw new Error("支付服务响应为空");
      }

    } catch (e: any) {
      console.error("Payment Flow Error:", e);
      alert("支付发起失败: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = async () => {
    if (!transId.trim()) return alert("请填写单号后4位");
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      const { error } = await supabase.from('recharge_requests').insert({
        user_id: user.id,
        amount: Math.floor(amount * 10),
        payment_method: 'manual_alipay', 
        transaction_id: transId,
        status: 'pending'
      });
      if (error) throw error;
      
      // 不再使用 alert 弹窗，而是通过 state 改变内部 UI
      setSuccessMessage('请联系管理员客服QQ：2131972653');
      setIsSuccess(true); 
    } catch (e: any) {
      alert("提交失败: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  // --- 支付状态监听 (Realtime) ---
  useEffect(() => {
    if (!orderId || isSuccess) return;

    const handleOrderSuccess = () => {
        if (successTriggered.current) return;
        successTriggered.current = true;
        setSuccessMessage('积分已自动充值到您的账户');
        setIsSuccess(true);
        window.dispatchEvent(new Event('credit_update'));
    };

    const channel = supabase.channel(`order-watch-${orderId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'recharge_requests', filter: `id=eq.${orderId}` },
        (payload) => {
          if (payload.new.status === 'paid' || payload.new.status === 'approved') {
            handleOrderSuccess();
          }
        }
      ).subscribe();

    const timer = setInterval(async () => {
        if (successTriggered.current) return;
        const { data } = await supabase
            .from('recharge_requests')
            .select('status')
            .eq('id', orderId)
            .single();
        
        if (data && (data.status === 'paid' || data.status === 'approved')) {
            handleOrderSuccess();
        }
    }, 3000);

    return () => { 
        supabase.removeChannel(channel); 
        clearInterval(timer);
    };
  }, [orderId, isSuccess]);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-sm w-full p-6 shadow-2xl relative overflow-hidden border border-gray-100 dark:border-gray-700" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"><X size={20} /></button>

        {!isSuccess ? (
          <>
            <h2 className="text-lg font-bold mb-5 dark:text-white flex items-center gap-2">💎 积分充值</h2>
            
            <div className="mb-5">
                <div className="grid grid-cols-3 gap-3 mb-3">
                  {[10, 50, 100].map(val => (
                    <button key={val} onClick={() => { setAmount(val); setRawQrString(''); setFinalQrContent(''); }} className={`py-2.5 rounded-lg border text-sm font-bold transition-all ${amount === val ? 'border-blue-500 bg-blue-50 text-blue-600 ring-2 ring-blue-500/20' : 'border-gray-200 dark:border-gray-700 dark:text-gray-300 hover:border-blue-300'}`}>
                      ¥ {val} <div className="text-[10px] font-normal opacity-70">{val * 10} 积分</div>
                    </button>
                  ))}
                </div>
                
                <div className="relative group">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <span className="text-gray-500 font-bold">¥</span>
                    </div>
                    <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={amount}
                        onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setAmount(isNaN(val) ? 0 : val);
                            setRawQrString('');
                            setFinalQrContent('');
                        }}
                        onFocus={(e) => e.target.select()}
                        className="block w-full pl-7 pr-20 py-2.5 text-sm font-bold border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all placeholder-gray-400"
                        placeholder="输入任意金额"
                    />
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                        <span className="text-gray-400 text-xs font-mono">
                            = {Math.floor((amount || 0) * 10)} 积分
                        </span>
                    </div>
                </div>
            </div>

            {canUseOfficial && (
              <div className="flex bg-gray-100 dark:bg-gray-700 p-1 rounded-lg mb-5">
                <button onClick={() => { setActiveTab('official'); setRawQrString(''); }} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-all ${activeTab === 'official' ? 'bg-white dark:bg-gray-600 text-blue-600 shadow-sm' : 'text-gray-500 dark:text-gray-400'}`}>
                  在线支付
                </button>
                <button onClick={() => { setActiveTab('manual'); setRawQrString(''); }} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-all ${activeTab === 'manual' ? 'bg-white dark:bg-gray-600 text-purple-600 shadow-sm' : 'text-gray-500 dark:text-gray-400'}`}>
                  人工充值
                </button>
              </div>
            )}

            {canUseOfficial && activeTab === 'official' && (
              <div className="text-center">
                {!finalQrContent && !loading ? (
                  <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                    <div className="flex justify-center gap-3">
                        <button onClick={() => setOfficialMethod('alipay')} className={`flex-1 py-3 rounded-xl border-2 transition-all flex flex-col items-center gap-1 ${officialMethod === 'alipay' ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-900/20' : 'border-gray-100 dark:border-gray-700 hover:border-gray-300'}`}>
                            <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center text-white font-bold text-xs">支</div>
                            <span className="text-xs font-bold text-gray-700 dark:text-gray-300">支付宝</span>
                        </button>
                        <button onClick={() => setOfficialMethod('wechat')} className={`flex-1 py-3 rounded-xl border-2 transition-all flex flex-col items-center gap-1 ${officialMethod === 'wechat' ? 'border-green-500 bg-green-50/50 dark:bg-blue-900/20' : 'border-gray-100 dark:border-gray-700 hover:border-gray-300'}`}>
                            <div className="w-6 h-6 bg-green-500 rounded-full flex items-center justify-center text-white"><MessageCircle size={12} fill="currentColor"/></div>
                            <span className="text-xs font-bold text-gray-700 dark:text-gray-300">微信支付</span>
                        </button>
                    </div>
                    <button onClick={handleOfficialPay} disabled={amount <= 0} className="w-full py-3 rounded-xl font-bold text-white shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-blue-600 hover:bg-blue-500">
                      <Zap size={18} fill="currentColor"/>
                      {amount > 0 ? `立即支付 ¥${amount}` : '请输入金额'}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center animate-in zoom-in duration-300">
                    <div className="text-sm font-bold text-gray-800 dark:text-gray-200 mb-3">
                        {loading ? '正在创建安全订单...' : `请使用 ${officialMethod === 'alipay' ? '支付宝' : '微信'} 扫码`}
                    </div>
                    
                    <div className="w-full max-w-[220px] aspect-square bg-white p-2 rounded-xl shadow-sm border border-gray-100 mx-auto mb-4 flex items-center justify-center relative overflow-hidden">
                        {loading ? (
                            <Loader2 className="animate-spin text-gray-300" size={32}/>
                        ) : isFinalContentImage ? (
                            <img src={finalQrContent} alt="Payment QR" className="w-full h-full object-contain" />
                        ) : (
                            <QRCodeSVG 
                                value={finalQrContent} 
                                width="100%" 
                                height="100%" 
                                level="L" 
                                marginSize={0}
                            />
                        )}
                        
                        {!loading && !isFinalContentImage && (
                            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                <div className="w-8 h-8 bg-white/90 rounded-full flex items-center justify-center backdrop-blur-sm shadow-sm">
                                    {officialMethod === 'alipay' ? <div className="text-blue-500 font-bold text-xs">支</div> : <MessageCircle size={16} className="text-green-500" fill="currentColor"/>}
                                </div>
                            </div>
                        )}
                    </div>

                    {!loading && (
                        <div className="text-center space-y-2">
                            <p className="text-xs text-green-600 font-bold animate-pulse">
                                支付成功后自动到账...
                            </p>
                            <button onClick={() => { setRawQrString(''); setFinalQrContent(''); }} className="text-xs text-gray-400 hover:text-gray-600 underline">
                                更换支付方式
                            </button>
                        </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'manual' && (
              <div className="space-y-4">
                <div className="w-full aspect-[2/1] bg-gray-50 dark:bg-gray-900 rounded-lg flex items-center justify-center border border-gray-200 dark:border-gray-700 overflow-hidden">
                   {manualQrUrl ? <img src={manualQrUrl} alt="收款码" className="h-full object-contain" /> : <span className="text-xs text-gray-400">暂无收款码</span>}
                </div>
                <input type="text" value={transId} onChange={e => setTransId(e.target.value)} placeholder="请输入支付单号后4位" className="w-full p-3 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-gray-50 dark:bg-gray-900 outline-none focus:border-purple-500 transition-colors text-center font-mono"/>
                <button onClick={handleManualSubmit} disabled={loading || amount <= 0} className="w-full py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold text-sm shadow-md transition-all active:scale-95 disabled:opacity-50">
                  {loading ? '提交中...' : '我已支付，提交审核'}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-8 animate-in zoom-in">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 text-green-500 rounded-full mb-4"><CheckCircle size={32} /></div>
            <h3 className="text-lg font-bold dark:text-white mb-2">
                {successMessage.includes('QQ') ? '提交成功' : '支付成功'}
            </h3>
            <div className="bg-gray-50 dark:bg-gray-900 p-4 rounded-xl border border-gray-100 dark:border-gray-700 mb-6">
                <p className="text-sm text-gray-700 dark:text-gray-200 font-bold leading-relaxed">
                    {successMessage}
                </p>
                {successMessage.includes('QQ') && (
                    <p className="text-[10px] text-gray-400 mt-2">提示：您可以截图保留此界面</p>
                )}
            </div>
            <button onClick={onClose} className="px-8 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-bold shadow-md transition transform active:scale-95">关闭</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default RechargeModal;