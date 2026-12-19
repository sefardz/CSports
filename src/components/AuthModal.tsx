import { X } from 'lucide-react';
import React, { useState } from 'react';
import { type UserProfile, useApp } from '../context/AppContext.tsx';
import { apiFetch, setMemoryCsrfToken, setMemorySessionToken } from '../lib/api.ts';

type AuthMode = 'login' | 'register' | 'phone' | 'forgot';

export function AuthModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { lang, t, refreshMe } = useApp();
  const [mode, setMode] = useState<AuthMode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState('SA');

  // Phone OTP
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  // Forgot Password
  const [resetSent, setResetSent] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  if (!open) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; csrfToken?: string; user: UserProfile }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
      );
      setMemorySessionToken(res.token);
      if (res.csrfToken) setMemoryCsrfToken(res.csrfToken);
      await refreshMe();
      onClose();
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed?.code === 'PASSWORD_SETUP_REQUIRED') {
        setMode('forgot');
        setNotice(
          lang === 'ar'
            ? 'تم نقل حسابك من مزود الدخول السابق ويحتاج إلى تعيين كلمة مرور جديدة. اطلب رمز الاستعادة لإكمال التفعيل مع الاحتفاظ بكامل بياناتك.'
            : 'Your account was migrated from the previous sign-in provider and needs a new password. Request a recovery code below to keep your profile and history.',
        );
      } else {
        setError(typed?.message || 'Login failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        csrfToken?: string;
        user: UserProfile;
        verificationPreviewCode?: string;
        emailSent?: boolean;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password, country, preferredLang: lang }),
      });
      setMemorySessionToken(res.token);
      if (res.csrfToken) setMemoryCsrfToken(res.csrfToken);
      await refreshMe();
      setNotice(
        res.verificationPreviewCode
          ? `${t.auth.verificationNotice} ${res.verificationPreviewCode}`
          : res.emailSent
            ? lang === 'ar'
              ? 'تم إنشاء حسابك وإرسال رمز التوثيق إلى بريدك الإلكتروني.'
              : 'Account created! A verification code has been sent to your email.'
            : t.auth.verificationNotice,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{ sent: boolean; previewOtp?: string }>('/api/auth/phone/request', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      setOtpSent(true);
      setNotice(
        res.previewOtp
          ? lang === 'ar'
            ? `رمز التحقق المرسل لهاتفك: ${res.previewOtp}`
            : `Verification code sent to phone: ${res.previewOtp}`
          : lang === 'ar'
            ? 'تم إرسال رمز التحقق إلى هاتفك.'
            : 'Verification code sent to your phone.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; csrfToken?: string; user: UserProfile }>(
        '/api/auth/phone/verify',
        {
          method: 'POST',
          body: JSON.stringify({ phone, code: otpCode, fullName: fullName || undefined, preferredLang: lang }),
        },
      );
      setMemorySessionToken(res.token);
      if (res.csrfToken) setMemoryCsrfToken(res.csrfToken);
      await refreshMe();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{ sent: boolean; emailSent?: boolean; previewCode?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
        },
      );
      setResetSent(true);
      if (res.previewCode) {
        setNotice(
          lang === 'ar'
            ? `رمز استعادة كلمة المرور: ${res.previewCode}`
            : `Password recovery code: ${res.previewCode}`,
        );
      } else {
        setNotice(
          res.emailSent
            ? lang === 'ar'
              ? 'إذا كان البريد مسجلاً لدينا، فقد تم إرسال رمز الاستعادة إليه.'
              : 'If an account matches this email, a recovery code has been sent.'
            : lang === 'ar'
              ? 'تم إنشاء طلب الاستعادة. تواصل مع الإدارة إذا لم تكن خدمة البريد مفعّلة.'
              : 'Recovery request submitted. Contact support if outbound email is not yet configured.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code: resetCode, newPassword }),
      });
      setNotice(lang === 'ar' ? 'تم تحديث كلمة المرور. يمكنك الدخول الآن.' : 'Password updated. You can sign in now.');
      setMode('login');
      setResetSent(false);
      setResetCode('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.auth.welcomeTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.auth.welcomeDesc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auth Mode Tabs */}
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg text-xs">
          {(['login', 'register', 'phone', 'forgot'] as AuthMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError('');
                setNotice('');
              }}
              className={`py-2 px-1 rounded-md font-medium truncate transition-colors ${
                mode === m
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m === 'login'
                ? t.auth.tabLogin
                : m === 'register'
                  ? t.auth.tabRegister
                  : m === 'phone'
                    ? t.auth.tabPhone
                    : t.auth.tabForgot}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 space-y-2">
            <p>{notice}</p>
            {mode === 'register' && (
              <button
                type="button"
                onClick={onClose}
                className="underline font-semibold"
              >
                {lang === 'ar' ? 'متابعة إلى المنصة' : 'Continue to platform'}
              </button>
            )}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3">
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.email}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.auth.password}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {t.auth.loginBtn}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3">
            <input
              type="text"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t.auth.fullName}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.email}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.auth.password}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              <option value="SA">Saudi Arabia (SA)</option>
              <option value="AE">United Arab Emirates (AE)</option>
              <option value="EG">Egypt (EG)</option>
              <option value="QA">Qatar (QA)</option>
              <option value="MA">Morocco (MA)</option>
              <option value="JO">Jordan (JO)</option>
              <option value="KW">Kuwait (KW)</option>
              <option value="UK">United Kingdom (UK)</option>
              <option value="US">United States (US)</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {t.auth.registerBtn}
            </button>
          </form>
        )}

        {mode === 'phone' && (
          <form onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp} className="space-y-3">
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t.auth.phone}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-num"
            />
            {otpSent && (
              <>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={`${t.auth.fullName} (optional)`}
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder={t.auth.otpCode}
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-num"
                />
              </>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {otpSent ? t.auth.verifyPhone : t.auth.sendOtp}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={resetSent ? handleReset : handleForgot} className="space-y-3">
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.email}
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
            {resetSent && (
              <>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder={t.auth.otpCode}
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-num"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.auth.newPassword}
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {resetSent ? t.auth.resetBtn : t.auth.sendResetCode}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
