
import React, { useState, useEffect, useRef } from 'react';
import { X, Mail, Lock, User, Loader2, AlertCircle, CheckCircle2, ChevronLeft, KeyRound, ShieldCheck } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import Captcha from './Captcha';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: 'zh' | 'en';
  initialMode?: 'login' | 'signup' | 'forgot' | 'verify_old';
  defaultEmail?: string;
  isLoggedIn?: boolean;
}

const AuthModal: React.FC<AuthModalProps> = ({ 
  isOpen, 
  onClose, 
  language = 'zh',
  initialMode = 'login',
  defaultEmail = '',
  isLoggedIn = false
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'verify' | 'reset_password' | 'verify_old'>(initialMode || 'login');
  const [otpType, setOtpType] = useState<'signup' | 'recovery'>('signup');
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState(''); 
  const [fullName, setFullName] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(false);

  // Captcha State
  const [captchaId, setCaptchaId] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0); // 用于强制刷新子组件

  // Track previous open state to prevent reset on prop updates (like defaultEmail changing on login)
  const prevIsOpen = useRef(isOpen);

  // Sync state when props change (Only on OPEN)
  useEffect(() => {
      // Run initialization only when modal transitions from Closed -> Open
      if (isOpen && !prevIsOpen.current) {
          setMode(initialMode || 'login');
          setOtpType('signup'); // Reset OTP type to default
          
          // Check local storage for remembered email
          const savedEmail = localStorage.getItem('synes_remember_email');
          if (savedEmail) {
              setEmail(savedEmail);
              setRememberMe(true);
          } else {
              setEmail(defaultEmail || '');
              setRememberMe(false);
          }

          setError(null);
          setSuccess(null);
          setPassword('');
          setOldPassword('');
          setVerificationCode('');
          setCaptchaInput('');
          setCaptchaRefreshKey(prev => prev + 1); // Reset captcha on open
      }
      
      prevIsOpen.current = isOpen;
  }, [isOpen, initialMode, defaultEmail]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (authError) throw authError;

        // Handle Remember Me
        if (rememberMe) {
            localStorage.setItem('synes_remember_email', email);
        } else {
            localStorage.removeItem('synes_remember_email');
        }

        onClose();
      } else if (mode === 'signup') {
        // --- CAPTCHA VERIFICATION START ---
        if (!captchaInput) {
            throw new Error(language === 'zh' ? '请输入验证码' : 'Please enter captcha');
        }
        const { data: verifyData, error: verifyError } = await supabase.functions.invoke('verify-captcha', {
            body: { captchaId, captchaValue: captchaInput }
        });

        if (verifyError || !verifyData?.success) {
            // 验证失败：刷新验证码，清空输入
            setCaptchaRefreshKey(k => k + 1); 
            setCaptchaInput('');
            throw new Error(verifyData?.error || (language === 'zh' ? '验证码错误' : 'Invalid Captcha'));
        }
        // --- CAPTCHA VERIFICATION END ---

        const { error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName }
          }
        });
        if (authError) throw authError;
        setOtpType('signup');
        setSuccess(language === 'zh' ? '验证码已发送至您的邮箱！' : 'Verification code sent to your email!');
        setMode('verify');
      } else if (mode === 'forgot') {
        // Send OTP for password recovery (Forgot Password flow)
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email);
        if (authError) throw authError;
        setOtpType('recovery');
        setSuccess(language === 'zh' ? '重置验证码已发送至您的邮箱！' : 'Reset code sent to your email!');
        setMode('verify');
      } else if (mode === 'verify_old') {
        // Change Password Flow Step 1: Verify Old Password
        const { error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password: oldPassword
        });
        if (signInError) {
            throw new Error(language === 'zh' ? '旧密码错误，请重试。' : 'Incorrect old password.');
        }

        // Change Password Flow Step 2: Send OTP
        const { error: otpError } = await supabase.auth.resetPasswordForEmail(email);
        if (otpError) throw otpError;

        setOtpType('recovery');
        setSuccess(language === 'zh' ? '旧密码验证通过！安全验证码已发送至邮箱。' : 'Old password verified! Security code sent to email.');
        setMode('verify');
      } else if (mode === 'verify') {
        // Verify OTP based on type
        const { error: verifyError } = await supabase.auth.verifyOtp({
            email,
            token: verificationCode,
            type: otpType
        });
        if (verifyError) throw verifyError;

        if (otpType === 'recovery') {
            // If recovery, move to reset password step. 
            // Note: User is now logged in via implicit session update, but we keep modal open.
            setSuccess(language === 'zh' ? '验证成功！请设置新密码。' : 'Verified! Please set a new password.');
            setMode('reset_password');
            setPassword(''); 
        } else {
            // If signup, we are done
            setSuccess(language === 'zh' ? '验证成功！正在登录...' : 'Verification successful! Logging in...');
            setTimeout(() => onClose(), 1000);
        }
      } else if (mode === 'reset_password') {
        // Update user password
        const { error: updateError } = await supabase.auth.updateUser({
            password: password
        });
        if (updateError) throw updateError;

        // Logic split: If user was logged in (Change Password flow), force logout.
        if (isLoggedIn) {
            // User is already logged in (either via VerifyOtp recovery flow or previous session)
            setSuccess(language === 'zh' ? '密码修改成功！' : 'Password updated successfully!');
            setTimeout(() => onClose(), 1500);
        } else {
            // If somehow not logged in (unlikely after update), redirect
            setSuccess(language === 'zh' ? '密码修改成功！正在跳转...' : 'Password updated! Redirecting...');
            setTimeout(() => {
                setMode('login');
                setPassword('');
            }, 1500);
        }
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getTitle = () => {
      switch(mode) {
          case 'login': return language === 'zh' ? '登录' : 'Login';
          case 'signup': return language === 'zh' ? '注册' : 'Register';
          case 'forgot': return language === 'zh' ? '找回密码' : 'Reset Password';
          case 'verify': return language === 'zh' ? '验证邮箱' : 'Verify Email';
          case 'reset_password': return language === 'zh' ? '设置新密码' : 'Set New Password';
          case 'verify_old': return language === 'zh' ? '安全验证' : 'Security Check';
          default: return 'Auth';
      }
  }

  const getButtonText = () => {
      if (loading) return null;
      switch(mode) {
          case 'login': return language === 'zh' ? '登录' : 'Sign In';
          case 'signup': return language === 'zh' ? '立即注册' : 'Sign Up';
          case 'forgot': return language === 'zh' ? '获取验证码' : 'Get Verification Code';
          case 'verify': return otpType === 'recovery' ? (language === 'zh' ? '验证并重置' : 'Verify & Reset') : (language === 'zh' ? '验证并登录' : 'Verify & Login');
          case 'reset_password': return language === 'zh' ? '确认修改密码' : 'Update Password';
          case 'verify_old': return language === 'zh' ? '验证并获取代码' : 'Verify & Get Code';
      }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
              {getTitle()}
            </h2>
            <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition text-gray-500">
              <X size={20} />
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-2 text-red-600 dark:text-red-400 text-sm">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg flex items-start gap-2 text-green-600 dark:text-green-400 text-sm">
              <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <User size={14} /> {language === 'zh' ? '全名' : 'Full Name'}
                </label>
                <input 
                  type="text" 
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  placeholder={language === 'zh' ? '您的姓名' : 'Your name'}
                />
              </div>
            )}

            {/* Email Field - Readonly in verify_old mode */}
            {(mode === 'login' || mode === 'signup' || mode === 'forgot' || mode === 'verify_old') && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                <Mail size={14} /> {language === 'zh' ? '邮箱地址' : 'Email Address'}
              </label>
              <input 
                type="email" 
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                readOnly={mode === 'verify_old'} 
                className={`w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all ${mode === 'verify_old' ? 'opacity-60 cursor-not-allowed' : ''}`}
                placeholder="name@company.com"
              />
            </div>
            )}

            {/* Old Password Field */}
            {mode === 'verify_old' && (
              <div className="space-y-1.5 animate-in slide-in-from-right-4">
                <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck size={14} /> {language === 'zh' ? '旧密码 (验证身份)' : 'Old Password (Verify)'}
                </label>
                <input 
                  type="password" 
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  placeholder={language === 'zh' ? '输入当前密码' : 'Enter current password'}
                />
              </div>
            )}

            {(mode === 'login' || mode === 'signup' || mode === 'reset_password') && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Lock size={14} /> {mode === 'reset_password' ? (language === 'zh' ? '新密码' : 'New Password') : (language === 'zh' ? '密码' : 'Password')}
                </label>
                <input 
                  type="password" 
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  placeholder={mode === 'reset_password' ? (language === 'zh' ? '设置新密码' : 'Set new password') : "••••••••"}
                />
              </div>
            )}

            {/* --- CAPTCHA UI START (Only for Signup) --- */}
            {mode === 'signup' && (
                <div className="space-y-1.5 animate-in slide-in-from-top-2">
                    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                        <ShieldCheck size={14} /> {language === 'zh' ? '验证码' : 'Captcha'}
                    </label>
                    <div className="flex gap-3">
                        <div className="relative flex-1">
                            <input 
                                type="text"
                                required
                                value={captchaInput}
                                onChange={(e) => setCaptchaInput(e.target.value)}
                                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all uppercase"
                                placeholder={language === 'zh' ? '输入字符' : 'Enter code'}
                                maxLength={4}
                            />
                        </div>
                        {/* 使用独立的 Captcha 组件，key 变化时自动刷新 */}
                        <Captcha key={captchaRefreshKey} onRefresh={(id) => setCaptchaId(id)} />
                    </div>
                </div>
            )}
            {/* --- CAPTCHA UI END --- */}

            {mode === 'verify' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <KeyRound size={14} /> {language === 'zh' ? '验证码' : 'Verification Code'}
                </label>
                <input 
                  type="text" 
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-mono tracking-widest text-center"
                  placeholder="12345678"
                  maxLength={8}
                />
                <p className="text-xs text-gray-500 text-center mt-2">
                    {language === 'zh' ? `已发送至 ${email}` : `Sent to ${email}`}
                </p>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer group">
                  <input 
                    type="checkbox" 
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs text-gray-500 dark:text-gray-400 group-hover:text-gray-700 dark:group-hover:text-gray-300 transition-colors">
                    {language === 'zh' ? '记住我' : 'Remember me'}
                  </span>
                </label>
                <button 
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {language === 'zh' ? '忘记密码？' : 'Forgot Password?'}
                </button>
              </div>
            )}

            <button 
              type="submit" 
              disabled={loading}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg font-bold shadow-lg transition-all flex items-center justify-center gap-2"
            >
              {loading && <Loader2 size={18} className="animate-spin" />}
              {getButtonText()}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-gray-100 dark:border-gray-800 text-center">
            {isLoggedIn ? (
               <div className="text-sm text-gray-400">
                   {mode === 'reset_password' ? (language === 'zh' ? '最后一步：设置新密码' : 'Final Step: Set New Password') : (language === 'zh' ? '为了您的账户安全，修改密码前需验证身份。' : 'Verify identity before changing password.')}
               </div>
            ) : (
                <>
                    {mode === 'forgot' || mode === 'verify' || mode === 'reset_password' || mode === 'verify_old' ? (
                    <button 
                        onClick={() => setMode('login')}
                        className="text-sm font-medium text-gray-500 dark:text-gray-400 flex items-center justify-center gap-1 mx-auto hover:text-indigo-500 transition-colors"
                    >
                        <ChevronLeft size={16} /> {language === 'zh' ? '返回登录' : 'Back to Login'}
                    </button>
                    ) : (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        {mode === 'login' ? 
                        (language === 'zh' ? '还没有账号？' : "Don't have an account?") : 
                        (language === 'zh' ? '已有账号？' : 'Already have an account?')
                        }
                        <button 
                        onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
                        className="ml-1.5 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                        {mode === 'login' ? (language === 'zh' ? '免费注册' : 'Sign Up Free') : (language === 'zh' ? '立即登录' : 'Sign In')}
                        </button>
                    </p>
                    )}
                </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuthModal;
