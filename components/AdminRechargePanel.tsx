
import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Check, X, RefreshCw, Search, User, Coins, ToggleLeft, ToggleRight, Loader2, ArrowUpDown, ShieldCheck, CreditCard, Trash2, Upload, Link as LinkIcon, Image as ImageIcon, Sparkles, Zap } from 'lucide-react';
import { generateStoryboardImage } from '../services/geminiService';
import { ServiceConfig } from '../types';

interface Banner {
  id: string;
  image_url: string;
  link_url?: string;
  title?: string;
  is_active: boolean;
  sort_order: number;
}

const AdminRechargePanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'audit' | 'users' | 'banner'>('audit');

  // --- Recharge State ---
  const [requests, setRequests] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // --- Users State ---
  const [users, setUsers] = useState<any[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // --- Payment Config State ---
  const [isOfficialEnabled, setIsOfficialEnabled] = useState(false);
  const [toggleLoading, setToggleLoading] = useState(false);

  // --- Banner State ---
  const [banners, setBanners] = useState<Banner[]>([]);
  const [bannerLoading, setBannerLoading] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  
  // Banner Create Mode (Upload vs AI)
  const [createMode, setCreateMode] = useState<'upload' | 'ai'>('upload');
  
  // AI Generation State
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
  const [generatedPreview, setGeneratedPreview] = useState<string | null>(null);

  // Init Config
  useEffect(() => {
    const fetchConfig = async () => {
      const { data } = await supabase.from('app_config').select('value').eq('key', 'enable_official_payment').single();
      if (data) setIsOfficialEnabled(data.value === 'true');
    };
    fetchConfig();
  }, []);

  // Tabs Effect
  useEffect(() => {
    if (activeTab === 'audit') fetchRequests();
    if (activeTab === 'users') fetchUsers();
    if (activeTab === 'banner') fetchBanners();
  }, [activeTab]);

  // --- Logic: Recharge ---
  const fetchRequests = async () => {
      setAuditLoading(true);
      try {
          const { data, error } = await supabase.from('recharge_requests').select('*, profiles(email)').eq('status', 'pending').order('created_at', { ascending: false });
          if (error) {
              const { data: simpleData } = await supabase.from('recharge_requests').select('*').eq('status', 'pending').order('created_at', { ascending: false });
              setRequests(simpleData || []);
          } else {
              setRequests(data || []);
          }
      } catch(e) { console.error(e); }
      setAuditLoading(false);
  };
  
  const handleApprove = async (id: string) => {
    if (!confirm("确认通过该充值申请？")) return;
    setProcessingId(id);
    const { data, error } = await supabase.rpc('approve_recharge_request', { request_id: id });
    if (!error && data?.success) { setRequests(prev => prev.filter(r => r.id !== id)); } else { alert("失败: " + (error?.message || data?.message)); }
    setProcessingId(null);
  };
  
  const handleReject = async (id: string) => {
    if (!confirm("确认拒绝该申请？")) return;
    setProcessingId(id);
    const { error } = await supabase.from('recharge_requests').update({ status: 'rejected' }).eq('id', id);
    if (!error) { setRequests(prev => prev.filter(r => r.id !== id)); } else { alert("操作失败: " + error.message); }
    setProcessingId(null);
  };

  // --- Logic: Users ---
  const fetchUsers = async () => {
      setUsersLoading(true);
      let query = supabase.from('profiles').select('*').order('credits', { ascending: false });
      if (searchQuery.trim()) query = query.ilike('email', `%${searchQuery}%`);
      const { data, error } = await query;
      if (!error) setUsers(data || []);
      setUsersLoading(false);
  };
  useEffect(() => { const timer = setTimeout(() => { if (activeTab === 'users') fetchUsers(); }, 500); return () => clearTimeout(timer); }, [searchQuery]);

  // --- Logic: Payment Toggle ---
  const handleTogglePayment = async () => {
      setToggleLoading(true);
      const newValue = !isOfficialEnabled;
      const { error } = await supabase.from('app_config').upsert({ key: 'enable_official_payment', value: String(newValue) }, { onConflict: 'key' });
      if (!error) setIsOfficialEnabled(newValue); else { alert("切换失败"); setIsOfficialEnabled(!newValue); }
      setToggleLoading(false);
  };

  // --- Logic: Banners ---
  const fetchBanners = async () => {
      setBannerLoading(true);
      const { data } = await supabase.from('app_banners').select('*').order('sort_order', { ascending: false }).order('created_at', { ascending: false });
      if (data) setBanners(data);
      setBannerLoading(false);
  };

  const uploadFileAndCreateBanner = async (file: Blob, filename: string, title?: string) => {
      const { error: uploadError } = await supabase.storage.from('banners').upload(filename, file, {
          cacheControl: '3600',
          upsert: false
      });
      
      if (uploadError) throw uploadError;
      
      const { data: { publicUrl } } = supabase.storage.from('banners').getPublicUrl(filename);
      
      const { error: dbError } = await supabase.from('app_banners').insert({ 
          image_url: publicUrl, 
          title: title || filename 
      });
      
      if (dbError) throw dbError;
  };

  const handleUploadBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!e.target.files || e.target.files.length === 0) return;
      setBannerUploading(true);
      try {
          const file = e.target.files[0];
          const fileExt = file.name.split('.').pop()?.toLowerCase() || 'png';
          const fileName = `banner_${Date.now()}_${Math.floor(Math.random() * 1000)}.${fileExt}`;
          
          await uploadFileAndCreateBanner(file, fileName, file.name);
          await fetchBanners();
      } catch (err: any) { 
          alert("上传失败: " + err.message); 
      } finally { 
          setBannerUploading(false); 
          e.target.value = '';
      }
  };

  const handleGenerateBanner = async () => {
      if (!aiPrompt.trim()) return alert("请输入提示词");
      setIsGenerating(true);
      try {
          // Get API Config from localStorage
          const savedSettings = localStorage.getItem('appSettings');
          const settings = savedSettings ? JSON.parse(savedSettings) : {};
          const provider = settings.imageGenConfig?.provider || 'google';
          
          // Construct Config
          const config: ServiceConfig = {
              provider: provider,
              apiKey: settings.providers?.[provider === 'google' ? 'google' : 'customImage']?.apiKey || '',
              baseUrl: settings.providers?.[provider === 'google' ? 'google' : 'customImage']?.baseUrl || '',
              modelName: settings.imageGenConfig?.modelName || (provider === 'google' ? 'gemini-3-pro-image-preview' : 'dall-e-3'),
              isZhenzhenImageGen: settings.imageGenConfig?.isZhenzhenImageGen
          };

          const wideRatio = '21:9';
          const prompt = `(Banner Art, Wide aspect ratio) ${aiPrompt}. High quality, professional promotional banner background.`;
          
          const b64 = await generateStoryboardImage(prompt, config, wideRatio, undefined, undefined);
          
          if (b64) {
              setGeneratedPreview(b64);
              // Convert base64 to Blob
              const res = await fetch(b64);
              const blob = await res.blob();
              setGeneratedBlob(blob);
          }
      } catch (e: any) {
          alert("生成失败: " + e.message);
      } finally {
          setIsGenerating(false);
      }
  };

  const handleSaveGeneratedBanner = async () => {
      if (!generatedBlob) return;
      setBannerUploading(true);
      try {
          const fileName = `banner_ai_${Date.now()}_${Math.floor(Math.random() * 1000)}.png`;
          await uploadFileAndCreateBanner(generatedBlob, fileName, `AI: ${aiPrompt.substring(0, 20)}`);
          await fetchBanners();
          // Reset AI state
          setGeneratedBlob(null);
          setGeneratedPreview(null);
          setAiPrompt('');
      } catch (err: any) {
          alert("保存失败: " + err.message);
      } finally {
          setBannerUploading(false);
      }
  };

  const toggleBannerActive = async (id: string, current: boolean) => {
      await supabase.from('app_banners').update({ is_active: !current }).eq('id', id);
      fetchBanners();
  };

  // 功能：删除 Banner (同步删除云端文件)
  const handleDelete = async (id: string, imageUrl: string) => {
    if (!confirm("确认彻底删除此宣传图？(操作不可恢复)")) return;

    try {
      // 1. 从 URL 提取文件名
      // Supabase 的 public URL 格式通常是: .../banners/filename.png
      // 我们只需要最后面的文件名
      const fileName = imageUrl.split('/').pop();

      if (fileName) {
        // 2. 调用 Storage API 删除文件
        const { error: storageError } = await supabase.storage
          .from('banners')
          .remove([fileName]);

        if (storageError) {
          console.error("文件删除出错:", storageError);
          // 如果文件删不掉（比如文件其实早就不在了），询问是否强制删数据
          if (!confirm("警告：云端图片文件删除失败（可能是文件已丢失）。\n是否强制删除这条数据库记录？")) {
            return; // 用户选“否”则停止
          }
        }
      }

      // 3. 删除数据库记录
      const { error: dbError } = await supabase
        .from('app_banners')
        .delete()
        .eq('id', id);

      if (dbError) throw dbError;

      // 4. 刷新界面
      fetchBanners();

    } catch (error: any) {
      alert("删除失败: " + error.message);
    }
  };

  const updateBannerLink = async (id: string, url: string) => {
      await supabase.from('app_banners').update({ link_url: url }).eq('id', id);
  };

  const setRechargeLink = (id: string) => {
      updateBannerLink(id, 'internal://recharge');
      // Optimistically update local state to reflect change immediately in UI
      setBanners(prev => prev.map(b => b.id === id ? { ...b, link_url: 'internal://recharge' } : b));
  };

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 dark:bg-gray-900 rounded-xl overflow-hidden">
      
      {/* 顶部控制栏 ... (unchanged) ... */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm z-10">
        
        {/* 左侧：标题与支付开关 */}
        <div className="flex items-center gap-6">
            <h2 className="text-lg font-bold text-gray-800 dark:text-white flex items-center gap-2">
              <ShieldCheck className="text-indigo-600 dark:text-indigo-400" size={24} />
              管理员控制台
            </h2>
            
            <div className={`flex items-center gap-3 px-4 py-2 rounded-full border transition-colors ${isOfficialEnabled ? 'bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-800' : 'bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800'}`}>
                <div className={`p-1.5 rounded-full ${isOfficialEnabled ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                    <CreditCard size={14} />
                </div>
                <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">支付宝接口</span>
                    <span className={`text-xs font-bold ${isOfficialEnabled ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
                        {isOfficialEnabled ? '自动收款已开启' : '仅限人工审核'}
                    </span>
                </div>
                <button 
                    onClick={handleTogglePayment} 
                    disabled={toggleLoading}
                    className={`ml-2 transform transition-transform active:scale-95 focus:outline-none ${isOfficialEnabled ? 'text-green-500 hover:text-green-600' : 'text-gray-400 hover:text-gray-600'}`}
                >
                    {toggleLoading ? <Loader2 className="animate-spin" size={28} /> : (
                        isOfficialEnabled ? <ToggleRight size={32} /> : <ToggleLeft size={32} />
                    )}
                </button>
            </div>
        </div>

        {/* 右侧：标签切换 */}
        <div className="flex bg-gray-100 dark:bg-gray-700/50 p-1 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('audit')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${
              activeTab === 'audit' 
                ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-white shadow-sm' 
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            充值审核
            {requests.length > 0 && (
              <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full min-w-[1.2em] text-center leading-none">{requests.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${
              activeTab === 'users' 
                ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-white shadow-sm' 
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            用户余额
          </button>
          <button
            onClick={() => setActiveTab('banner')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${
              activeTab === 'banner' 
                ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-white shadow-sm' 
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            宣传管理
          </button>
        </div>
      </div>

      {/* 内容区域 */}
      <div className="flex-1 overflow-auto custom-scrollbar p-6">
        
        {/* === 页面 A: 充值审核 === */}
        {activeTab === 'audit' && (
          <div className="max-w-5xl mx-auto animate-in fade-in slide-in-from-bottom-2 duration-300">
             <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                    <RefreshCw size={14} className={auditLoading ? "animate-spin" : ""} />
                    <span>待处理申请列表</span>
                </div>
                <button onClick={fetchRequests} className="text-xs text-indigo-600 hover:underline">刷新列表</button>
             </div>

             {requests.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-24 bg-white dark:bg-gray-800 rounded-2xl border border-dashed border-gray-200 dark:border-gray-700">
                   <div className="w-16 h-16 bg-green-50 dark:bg-green-900/20 text-green-500 rounded-full flex items-center justify-center mb-4">
                        <Check size={32} />
                   </div>
                   <h3 className="text-gray-900 dark:text-white font-bold text-lg">暂无待处理申请</h3>
                   <p className="text-gray-500 text-sm mt-1">所有充值请求都已处理完毕，干得好！</p>
                </div>
             ) : (
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
                   <table className="w-full text-left text-sm">
                      <thead>
                         <tr className="bg-gray-50 dark:bg-gray-700/50 border-b border-gray-100 dark:border-gray-700 text-xs text-gray-500 uppercase tracking-wider">
                            <th className="px-6 py-4 font-semibold">提交时间</th>
                            <th className="px-6 py-4 font-semibold">用户账号</th>
                            <th className="px-6 py-4 font-semibold">充值金额</th>
                            <th className="px-6 py-4 font-semibold">支付单号 (后4位)</th>
                            <th className="px-6 py-4 font-semibold text-right">审核操作</th>
                         </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
                         {requests.map(req => (
                            <tr key={req.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                               <td className="px-6 py-4 text-gray-500 whitespace-nowrap">
                                   {new Date(req.created_at).toLocaleString()}
                               </td>
                               <td className="px-6 py-4">
                                   <div className="flex items-center gap-2">
                                       <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">
                                           {req.profiles?.email?.[0]?.toUpperCase() || 'U'}
                                       </div>
                                       <span className="font-medium text-gray-900 dark:text-gray-200 truncate max-w-[180px]" title={req.profiles?.email || req.user_id}>
                                           {req.profiles?.email || <span className="font-mono text-xs opacity-60">{req.user_id.slice(0, 8)}...</span>}
                                       </span>
                                   </div>
                               </td>
                               <td className="px-6 py-4">
                                   <span className="inline-flex items-center gap-1.5 text-orange-600 dark:text-orange-400 font-bold bg-orange-50 dark:bg-orange-900/20 px-2.5 py-1 rounded-md">
                                       <Coins size={14} /> + {req.amount} pts
                                   </span>
                               </td>
                               <td className="px-6 py-4 font-mono text-gray-600 dark:text-gray-400 select-all">
                                   {req.transaction_id}
                               </td>
                               <td className="px-6 py-4">
                                  <div className="flex justify-end gap-2">
                                      <button 
                                        onClick={() => handleReject(req.id)} 
                                        disabled={processingId === req.id}
                                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition disabled:opacity-50"
                                        title="拒绝"
                                      >
                                          <X size={18} />
                                      </button>
                                      <button 
                                        onClick={() => handleApprove(req.id)} 
                                        disabled={processingId === req.id} 
                                        className="px-4 py-1.5 bg-green-600 hover:bg-green-500 text-white rounded-lg text-xs font-bold shadow-md shadow-green-600/20 transition disabled:opacity-50 flex items-center gap-1.5"
                                      >
                                          {processingId === req.id && <RefreshCw size={12} className="animate-spin" />} 
                                          通过审核
                                      </button>
                                  </div>
                               </td>
                            </tr>
                         ))}
                      </tbody>
                   </table>
                </div>
             )}
          </div>
        )}

        {/* === 页面 B: 用户列表 === */}
        {activeTab === 'users' && (
           <div className="max-w-5xl mx-auto animate-in fade-in slide-in-from-right-2 duration-300">
              {/* 工具栏 */}
              <div className="flex gap-4 mb-6 bg-white dark:bg-gray-800 p-2 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
                 <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input 
                       type="text" 
                       placeholder="搜索用户邮箱或 ID..." 
                       value={searchQuery}
                       onChange={(e) => setSearchQuery(e.target.value)}
                       className="w-full pl-10 pr-4 py-2.5 border-none bg-transparent text-sm focus:ring-0 text-gray-900 dark:text-white placeholder-gray-400"
                    />
                 </div>
                 <div className="w-px bg-gray-200 dark:bg-gray-700 my-2"></div>
                 <div className="flex items-center gap-2 px-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    <ArrowUpDown size={14} /> 按积分排序
                 </div>
                 <button onClick={fetchUsers} className="p-2.5 bg-gray-100 dark:bg-gray-700 rounded-lg text-gray-500 hover:text-gray-900 dark:hover:text-white transition">
                     <RefreshCw size={18} className={usersLoading ? "animate-spin" : ""} />
                 </button>
              </div>

              {/* 用户表格 */}
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
                 <table className="w-full text-left text-sm">
                    <thead>
                       <tr className="bg-gray-50 dark:bg-gray-700/50 border-b border-gray-100 dark:border-gray-700 text-xs text-gray-500 uppercase tracking-wider">
                          <th className="px-6 py-4 w-16 text-center">#</th>
                          <th className="px-6 py-4">用户邮箱 / 标识</th>
                          <th className="px-6 py-4 text-right">当前余额</th>
                       </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
                       {usersLoading ? (
                          <tr><td colSpan={3} className="p-12 text-center text-gray-400">加载数据中...</td></tr>
                       ) : users.length === 0 ? (
                          <tr><td colSpan={3} className="p-12 text-center text-gray-400">未找到匹配的用户</td></tr>
                       ) : (
                          users.map((user, index) => (
                             <tr key={user.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 group transition-colors">
                                <td className="px-6 py-4 text-gray-400 text-xs text-center font-mono">{index + 1}</td>
                                <td className="px-6 py-4">
                                   <div className="flex items-center gap-3">
                                       <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-100 to-indigo-100 dark:from-blue-900/40 dark:to-indigo-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-white dark:border-gray-600 shadow-sm">
                                          <User size={14} />
                                       </div>
                                       <div className="flex flex-col">
                                          <span className="font-medium text-gray-900 dark:text-gray-200">{user.email || <span className="italic text-gray-400">未绑定邮箱</span>}</span>
                                          <span className="text-[10px] text-gray-400 font-mono">{user.id}</span>
                                       </div>
                                   </div>
                                </td>
                                <td className="px-6 py-4 text-right">
                                   <div className="inline-flex items-center gap-2 px-3 py-1 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-full font-mono font-bold text-gray-700 dark:text-gray-300 group-hover:border-orange-200 dark:group-hover:border-orange-800 transition-colors">
                                      <Coins size={14} className="text-orange-500 fill-orange-500" />
                                      {user.credits}
                                   </div>
                                </td>
                             </tr>
                          ))
                       )}
                    </tbody>
                 </table>
              </div>
           </div>
        )}

        {/* === 页面 C: 宣传管理 (Banner) === */}
        {activeTab === 'banner' && (
            <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                
                {/* 顶部：创建模式切换 */}
                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-6 shadow-sm">
                    <div className="flex items-center gap-4 mb-4">
                        <button 
                            onClick={() => setCreateMode('upload')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${createMode === 'upload' ? 'bg-indigo-600 text-white shadow-md' : 'bg-gray-100 dark:bg-gray-700 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-600'}`}
                        >
                            <Upload size={16} /> 上传图片
                        </button>
                        <button 
                            onClick={() => setCreateMode('ai')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${createMode === 'ai' ? 'bg-purple-600 text-white shadow-md' : 'bg-gray-100 dark:bg-gray-700 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-600'}`}
                        >
                            <Sparkles size={16} /> AI 生成
                        </button>
                    </div>

                    {createMode === 'upload' ? (
                        <label className="block p-8 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl hover:border-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/10 transition-colors cursor-pointer text-center group">
                            <input type="file" className="hidden" accept="image/*" onChange={handleUploadBanner} disabled={bannerUploading} />
                            <div className="flex flex-col items-center gap-2 group-hover:scale-105 transition-transform duration-300">
                                {bannerUploading ? <Loader2 className="animate-spin text-indigo-500" size={32} /> : <Upload className="text-gray-400 group-hover:text-indigo-500" size={32} />}
                                <span className="font-bold text-gray-600 dark:text-gray-300">点击上传新Banner (推荐 21:9 或 32:9)</span>
                                <span className="text-xs text-gray-400">支持 JPG, PNG, WebP</span>
                            </div>
                        </label>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex gap-2">
                                <input 
                                    type="text" 
                                    value={aiPrompt}
                                    onChange={(e) => setAiPrompt(e.target.value)}
                                    placeholder="描述 Banner 画面，例如：未来科技风格，紫色霓虹灯光，电影质感..." 
                                    className="flex-1 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none"
                                />
                                <button 
                                    onClick={handleGenerateBanner}
                                    disabled={isGenerating}
                                    className="px-6 bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-bold text-sm flex items-center gap-2 disabled:opacity-50 shadow-md"
                                >
                                    {isGenerating ? <Loader2 className="animate-spin" size={18} /> : <Sparkles size={18} />}
                                    生成
                                </button>
                            </div>
                            
                            {/* 生成预览区域 */}
                            {generatedPreview && (
                                <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 bg-gray-50 dark:bg-gray-900 animate-in fade-in slide-in-from-top-2">
                                    <div className="aspect-[21/9] w-full rounded overflow-hidden mb-3 border border-gray-200 dark:border-gray-700">
                                        <img src={generatedPreview} className="w-full h-full object-cover" alt="Generated" />
                                    </div>
                                    <div className="flex justify-end gap-3">
                                        <button 
                                            onClick={() => { setGeneratedPreview(null); setGeneratedBlob(null); }}
                                            className="px-4 py-2 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-lg text-sm font-bold transition"
                                        >
                                            取消
                                        </button>
                                        <button 
                                            onClick={handleSaveGeneratedBanner}
                                            disabled={bannerUploading}
                                            className="px-6 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-bold shadow-md transition flex items-center gap-2 disabled:opacity-50"
                                        >
                                            {bannerUploading ? <Loader2 className="animate-spin" size={16}/> : <Check size={16} />}
                                            保存并上架
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* 列表区域 */}
                {bannerLoading ? (
                    <div className="text-center py-10 text-gray-400"><Loader2 className="animate-spin inline mr-2"/> 加载中...</div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {banners.map(banner => (
                            <div key={banner.id} className={`bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden shadow-sm transition-all ${!banner.is_active ? 'opacity-60 grayscale' : ''}`}>
                                {/* 图片预览 */}
                                <div className="aspect-[21/9] relative bg-gray-100 dark:bg-gray-900">
                                    <img src={banner.image_url} alt="banner" className="w-full h-full object-cover" />
                                    <div className={`absolute top-2 left-2 px-2 py-0.5 text-white text-[10px] font-bold rounded-full ${banner.is_active ? 'bg-green-600' : 'bg-red-600'}`}>
                                        {banner.is_active ? '🟢 展示中' : '🔴 已下架'}
                                    </div>
                                </div>
                                
                                {/* 操作表单 */}
                                <div className="p-4 space-y-3">
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1 flex items-center gap-2 border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-gray-50 dark:bg-gray-900">
                                            <LinkIcon size={14} className="text-gray-400" />
                                            <input 
                                                type="text" 
                                                placeholder="输入跳转链接 (https://...)" 
                                                defaultValue={banner.link_url}
                                                onBlur={(e) => updateBannerLink(banner.id, e.target.value)}
                                                className="flex-1 bg-transparent text-sm outline-none text-gray-800 dark:text-gray-200 placeholder-gray-400"
                                            />
                                        </div>
                                        <button 
                                            onClick={() => setRechargeLink(banner.id)}
                                            className="p-2 bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800 rounded hover:bg-orange-100 transition"
                                            title="设为充值跳转"
                                        >
                                            <Zap size={14} fill="currentColor" />
                                        </button>
                                    </div>
                                    
                                    <div className="flex justify-between items-center pt-2 border-t border-gray-100 dark:border-gray-700">
                                        <button 
                                            onClick={() => toggleBannerActive(banner.id, banner.is_active)}
                                            className={`flex items-center gap-1 text-xs font-bold ${banner.is_active ? 'text-green-600 dark:text-green-400' : 'text-gray-500 dark:text-gray-400'}`}
                                        >
                                            {banner.is_active ? <ToggleRight size={20}/> : <ToggleLeft size={20}/>}
                                            {banner.is_active ? '上架中' : '已下架'}
                                        </button>

                                        <button 
                                            onClick={() => handleDelete(banner.id, banner.image_url)} 
                                            className="text-red-400 hover:text-red-600 p-1 hover:bg-red-50 rounded transition-colors"
                                            title="删除图片"
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                        {banners.length === 0 && !bannerLoading && (
                            <div className="col-span-full py-10 text-center text-gray-400 text-sm">暂无宣传 Banner</div>
                        )}
                    </div>
                )}
            </div>
        )}
      </div>
    </div>
  );
};

export default AdminRechargePanel;
