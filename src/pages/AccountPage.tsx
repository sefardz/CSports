import {
  Bell,
  CheckCircle2,
  Heart,
  History,
  Laptop,
  LogOut,
  Shield,
  Smartphone,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { ChannelCard, formatDuration } from '../components/ChannelCard.tsx';
import { type ChannelItem, type UserProfile, useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';

type AccountTab = 'profile' | 'favorites' | 'history' | 'devices' | 'security' | 'notifications';

interface DeviceRow {
  id: number;
  deviceName: string;
  deviceType: string;
  ipAddress: string | null;
  lastActiveAt: string;
  isCurrent: boolean;
}

interface NotificationRow {
  id: number;
  userId: number | null;
  type: string;
  titleEn: string;
  titleAr: string;
  messageEn: string;
  messageAr: string;
  isRead: boolean;
  createdAt: string;
}

interface HistoryRow {
  id: number;
  channelSlug: string | null;
  channelNameEn: string | null;
  channelNameAr: string | null;
  contentSlug: string | null;
  contentTitleEn: string | null;
  contentTitleAr: string | null;
  progressSeconds: number;
  durationSeconds: number;
  watchedAt: string;
}

export function AccountPage({
  onNavigate,
  onOpenAuth,
}: {
  onNavigate: (hash: string) => void;
  onOpenAuth: () => void;
}) {
  const { lang, setLang, theme, setTheme, t, user, hasAdmin, setUser, refreshMe, logout, lastWsEvent } =
    useApp();

  const [tab, setTab] = useState<AccountTab>('profile');
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [country, setCountry] = useState(user?.country || 'SA');
  const [isPrivate, setIsPrivate] = useState(user?.isPrivate ?? true);
  const [saveMsg, setSaveMsg] = useState('');

  // Lists
  const [favChannels, setFavChannels] = useState<ChannelItem[]>([]);
  const [historyItems, setHistoryItems] = useState<HistoryRow[]>([]);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  // Security & Verification
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminMsg, setAdminMsg] = useState('');

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setCountry(user.country);
      setIsPrivate(user.isPrivate);
    }
  }, [user]);

  const loadTabData = useCallback(async () => {
    if (!user) return;
    try {
      if (tab === 'favorites') {
        const res = await apiFetch<{ favorites?: ChannelItem[] }>('/api/favorites');
        setFavChannels(Array.isArray(res?.favorites) ? res.favorites : []);
      } else if (tab === 'history') {
        const res = await apiFetch<{ history?: HistoryRow[] }>('/api/history');
        setHistoryItems(Array.isArray(res?.history) ? res.history : []);
      } else if (tab === 'devices') {
        const res = await apiFetch<{ devices?: DeviceRow[] }>('/api/profile/devices');
        setDevices(Array.isArray(res?.devices) ? res.devices : []);
      } else if (tab === 'notifications') {
        const res = await apiFetch<{ notifications?: NotificationRow[] }>('/api/notifications');
        setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
      }
    } catch {
      // handled cleanly
    }
  }, [tab, user]);

  useEffect(() => {
    loadTabData();
  }, [loadTabData]);

  useEffect(() => {
    if (lastWsEvent?.type === 'notification:new' && tab === 'notifications') {
      loadTabData();
    }
  }, [lastWsEvent, tab, loadTabData]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <UserIcon className="w-12 h-12 text-emerald-500 mx-auto" />
        <h1 className="text-2xl font-bold">{t.account.title}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t.player.signInRequiredDesc}</p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
        >
          {t.nav.signIn}
        </button>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg('');
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, country, isPrivate }),
      });
      setUser(res.user);
      setSaveMsg(t.account.savedSuccess);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyMsg('');
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCode }),
      });
      setUser(res.user);
      setVerifyMsg(t.account.emailStatusVerified);
    } catch (err) {
      setVerifyMsg(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  const handleResendCode = async () => {
    try {
      const res = await apiFetch<{ previewCode?: string }>('/api/auth/resend-verification', {
        method: 'POST',
      });
      if (res.previewCode) {
        setVerifyMsg(
          lang === 'ar' ? `رمز التحقق الجديد: ${res.previewCode}` : `New verification code: ${res.previewCode}`,
        );
      }
    } catch {
      // ignore
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    try {
      await apiFetch('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg(lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح.' : 'Password updated successfully.');
    } catch (err) {
      setPassMsg(err instanceof Error ? err.message : 'Failed to update password');
    }
  };

  const handleAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMsg('');
    try {
      await apiFetch('/api/auth/admin-bootstrap', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      await refreshMe();
      setAdminMsg(lang === 'ar' ? 'تم تفعيل صلاحيات الإدارة.' : 'Administrator access activated.');
    } catch (err) {
      setAdminMsg(err instanceof Error ? err.message : 'Activation failed');
    }
  };

  const tabs: Array<{ id: AccountTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', label: t.account.tabs.profile, icon: UserIcon },
    { id: 'favorites', label: t.account.tabs.favorites, icon: Heart },
    { id: 'history', label: t.account.tabs.history, icon: History },
    { id: 'devices', label: t.account.tabs.devices, icon: Laptop },
    { id: 'security', label: t.account.tabs.security, icon: Shield },
    { id: 'notifications', label: t.account.tabs.notifications, icon: Bell },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">{t.account.title}</h1>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span>{user.email || user.phone}</span>
            <span aria-hidden="true">·</span>
            <span>{t.account.privateBadge}</span>
            <span aria-hidden="true">·</span>
            <span className={user.emailVerified ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
              {user.emailVerified ? t.account.emailStatusVerified : t.account.emailStatusUnverified}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('#/admin')}
              className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              {t.nav.admin}
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              onNavigate('#/');
            }}
            className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.nav.signOut}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-2xl space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-slate-500">{t.auth.fullName}</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-slate-500">{t.auth.country}</span>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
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
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 text-xs font-medium">
              <span className="text-slate-500">{lang === 'ar' ? 'لغة المنصة' : 'Platform Language'}</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLang('ar')}
                  className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                    lang === 'ar'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  العربية (RTL)
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                    lang === 'en'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  English (LTR)
                </button>
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-medium">
              <span className="text-slate-500">{lang === 'ar' ? 'المظهر' : 'Appearance'}</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                    theme === 'dark'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  Dark Mode
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                    theme === 'light'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  Light Mode
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-3 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>{lang === 'ar' ? 'إبقاء ملفي الشخصي خاصاً' : 'Keep my profile private'}</span>
          </label>

          <div className="flex items-center gap-4">
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              {t.account.saveChanges}
            </button>
            {saveMsg && <span className="text-xs text-emerald-500 font-medium">{saveMsg}</span>}
          </div>
        </form>
      )}

      {tab === 'favorites' && (
        <div className="space-y-4">
          {favChannels.length === 0 ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
              {lang === 'ar' ? 'لم تقم بإضافة أي قناة إلى المفضلة بعد.' : 'No favorite channels saved yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {favChannels.map((ch) => (
                <ChannelCard key={ch.id} channel={ch} onSelect={(s) => onNavigate(`#/watch/${s}`)} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">{t.account.historyRetention}</p>
            {historyItems.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/history', { method: 'DELETE' });
                  setHistoryItems([]);
                }}
                className="text-xs font-semibold text-red-500 hover:underline"
              >
                {t.account.clearHistory}
              </button>
            )}
          </div>
          {historyItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {lang === 'ar' ? 'لا يوجد سجل مشاهدة خلال آخر 30 يوماً.' : 'No viewing history in the last 30 days.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {historyItems.map((h) => {
                const title = h.channelSlug
                  ? lang === 'ar'
                    ? h.channelNameAr
                    : h.channelNameEn
                  : lang === 'ar'
                    ? h.contentTitleAr
                    : h.contentTitleEn;
                const target = h.channelSlug ? `#/watch/${h.channelSlug}` : `#/content/${h.contentSlug}`;
                return (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => onNavigate(target)}
                      className="text-start hover:text-emerald-500 font-semibold text-sm truncate"
                    >
                      {title}
                    </button>
                    <div className="flex items-center gap-3 text-xs text-slate-500 font-mono-num shrink-0">
                      {h.progressSeconds > 0 && <span>{formatDuration(h.progressSeconds)}</span>}
                      <span>{new Date(h.watchedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'devices' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 divide-y divide-slate-200 dark:divide-slate-800">
          {devices.map((d) => (
            <div key={d.id} className="py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {d.deviceType === 'mobile' ? (
                  <Smartphone className="w-5 h-5 text-slate-400" />
                ) : (
                  <Laptop className="w-5 h-5 text-slate-400" />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{d.deviceName}</span>
                    {d.isCurrent && (
                      <span className="text-xs text-emerald-500 font-semibold">· {t.account.currentDevice}</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 font-mono-num">
                    {new Date(d.lastActiveAt).toLocaleString()}
                  </div>
                </div>
              </div>
              {!d.isCurrent && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/profile/devices/${d.id}`, { method: 'DELETE' });
                    setDevices((prev) => prev.filter((item) => item.id !== d.id));
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-500 text-xs font-semibold hover:bg-red-500/10"
                >
                  {t.account.revokeDevice}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Email Verification */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold">{t.account.emailStatusVerified}</h2>
            {user.emailVerified ? (
              <div className="flex items-center gap-2 text-sm text-emerald-500 font-medium">
                <CheckCircle2 className="w-5 h-5" />
                <span>{t.account.emailStatusVerified}</span>
              </div>
            ) : (
              <form onSubmit={handleVerifyEmail} className="space-y-3">
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder={t.account.verifyCodePlaceholder}
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    {t.account.verifyBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleResendCode}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    {t.account.resendCode}
                  </button>
                </div>
                {verifyMsg && <p className="text-xs text-emerald-500">{verifyMsg}</p>}
              </form>
            )}

            <hr className="border-slate-200 dark:border-slate-800" />

            {/* Password Change */}
            <form onSubmit={handleChangePassword} className="space-y-3">
              <h3 className="text-sm font-bold">{t.account.changePassword}</h3>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={t.account.currentPassword}
                className="w-full min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t.auth.newPassword}
                className="w-full min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
              >
                {t.account.changePassword}
              </button>
              {passMsg && <p className="text-xs text-emerald-500">{passMsg}</p>}
            </form>
          </div>

          {/* Account Deletion + First-Run Admin Claim */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <h2 className="text-base font-bold text-red-500">{t.account.deleteAccount}</h2>
              <p className="text-xs text-slate-500">
                {lang === 'ar'
                  ? 'سيتم إرسال طلبك إلى فريق الإدارة لمراجعة إغلاق الحساب وإزالة البيانات.'
                  : 'Submit a formal account deletion request for administrative processing.'}
              </p>
              {user.status === 'deletion_requested' ? (
                <p className="text-xs font-semibold text-amber-500">{t.account.deleteRequested}</p>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch<{ user: UserProfile }>('/api/profile/request-deletion', {
                      method: 'POST',
                    });
                    setUser(res.user);
                  }}
                  className="min-h-[40px] px-4 rounded-lg border border-red-500/40 text-red-500 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.account.deleteAccount}</span>
                </button>
              )}
            </div>

            {user.role !== 'admin' && !hasAdmin && (
              <form
                onSubmit={handleAdminBootstrap}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3"
              >
                <h2 className="text-base font-bold">
                  {lang === 'ar' ? 'تفعيل حساب المدير الأول' : 'Claim Initial Administrator Role'}
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'ar'
                    ? 'لا يوجد مدير مسجل بعد. يمكنك تفعيل صلاحيات الإدارة لهذا الحساب.'
                    : 'No administrator is registered yet. Claim initial admin ownership or enter ADMIN_PASSCODE.'}
                </p>
                <input
                  type="password"
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Optional ADMIN_PASSCODE"
                  className="w-full min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  {lang === 'ar' ? 'تفعيل الإدارة' : 'Activate Admin'}
                </button>
                {adminMsg && <p className="text-xs text-emerald-500">{adminMsg}</p>}
              </form>
            )}
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/notifications/read-all', { method: 'POST' });
                setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
              }}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              {t.account.markAllRead}
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {notifications.map((n) => (
              <div key={n.id} className="py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lang === 'ar' ? n.titleAr : n.titleEn}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {lang === 'ar' ? n.messageAr : n.messageEn}
                  </p>
                </div>
                <span className="text-xs text-slate-400 font-mono-num shrink-0">
                  {new Date(n.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
