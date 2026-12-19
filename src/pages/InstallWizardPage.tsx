import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Database,
  Lock,
  Moon,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';

interface CheckRow {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

interface DbSummary {
  configured: boolean;
  source: string;
  host: string;
  port: string;
  database: string;
  provider: string;
  sslEnabled: boolean;
}

interface DbTestResult {
  ok: boolean;
  provider: string;
  host: string;
  database: string;
  version: string;
  sslActive: boolean;
  canCreateTable: boolean;
  existingTables: string[];
  rowCounts: Record<string, number>;
  error?: string;
  hint?: string;
}

interface AdminStatus {
  hasAdmin: boolean;
  hasAdminWithPassword: boolean;
  migrationNeeded: boolean;
  migrationAdminEmail: string | null;
  migrationAdminName: string | null;
}

const STEP_LIST = [
  { id: 1, en: 'Welcome', ar: 'مرحباً' },
  { id: 2, en: 'Server Requirements', ar: 'متطلبات الخادم' },
  { id: 3, en: 'Supabase Database', ar: 'قاعدة بيانات Supabase' },
  { id: 4, en: 'App Configuration', ar: 'إعدادات التطبيق' },
  { id: 5, en: 'Database Initialization', ar: 'تهيئة قاعدة البيانات' },
  { id: 6, en: 'Administrator Account', ar: 'حساب المدير' },
  { id: 7, en: 'System Verification', ar: 'فحص النظام' },
  { id: 8, en: 'Installation Complete', ar: 'اكتمال التثبيت' },
];

export function InstallWizardPage({ onComplete }: { onComplete: () => void }) {
  const { lang, setLang, theme, setTheme } = useApp();
  const isAr = lang === 'ar';

  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requiresToken, setRequiresToken] = useState(false);
  const [installToken, setInstallToken] = useState('');
  const [backendUnreachable, setBackendUnreachable] = useState(false);

  // Step 2: Requirements
  const [reqChecks, setReqChecks] = useState<CheckRow[]>([]);
  const [dbSummary, setDbSummary] = useState<DbSummary | null>(null);

  // Step 3: DB Connection Test
  const [customDbUrl, setCustomDbUrl] = useState('');
  const [sslMode, setSslMode] = useState<'auto' | 'require' | 'no-verify' | 'disable'>('auto');
  const [dbTestResult, setDbTestResult] = useState<DbTestResult | null>(null);

  // Step 4: App Config
  const [appName, setAppName] = useState('CSPORTS');
  const [appUrl, setAppUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : '',
  );
  const [corsOrigins, setCorsOrigins] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : '',
  );
  const [defaultLang, setDefaultLang] = useState<'ar' | 'en'>('ar');
  const [defaultTimezone, setDefaultTimezone] = useState('UTC');
  const [cookieSecure, setCookieSecure] = useState<'auto' | 'true' | 'false'>('auto');
  const [configSaved, setConfigSaved] = useState(false);
  const [sessionSecretOk, setSessionSecretOk] = useState<boolean | null>(null);

  // Step 5: DB Init
  const [initResult, setInitResult] = useState<{
    migrationsApplied: number;
    migrationLog?: string[];
    existingDataDetected?: boolean;
    counts: Record<string, number>;
  } | null>(null);

  // Step 6: Admin Account
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [adminDone, setAdminDone] = useState(false);
  const [adminDoneEmail, setAdminDoneEmail] = useState('');

  // Step 7: System Verification
  const [verifyResults, setVerifyResults] = useState<CheckRow[]>([]);
  const [verifyOk, setVerifyOk] = useState(false);

  // Step 8: Complete
  const [completedAt, setCompletedAt] = useState<string | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    return installToken.trim() ? { 'X-Install-Token': installToken.trim() } : {};
  }, [installToken]);

  useEffect(() => {
    apiFetch<{
      installed: boolean;
      locked: boolean;
      requiresInstallToken?: boolean;
      appUrl?: string | null;
      corsAllowedOrigins?: string[];
      cookieSecure?: 'auto' | 'true' | 'false';
    }>('/api/install/status')
      .then((res) => {
        setBackendUnreachable(false);
        if (res.installed === true && res.locked === true) {
          onComplete();
          return;
        }
        setRequiresToken(Boolean(res.requiresInstallToken));
        if (res.appUrl) setAppUrl(res.appUrl);
        if (Array.isArray(res.corsAllowedOrigins) && res.corsAllowedOrigins.length > 0) {
          setCorsOrigins(res.corsAllowedOrigins.join(','));
        }
        if (res.cookieSecure) setCookieSecure(res.cookieSecure);
      })
      .catch(() => {
        setBackendUnreachable(true);
      });
  }, [onComplete]);

  const loadRequirements = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ checks: CheckRow[]; database: DbSummary }>(
        '/api/install/requirements',
        { headers: authHeaders() },
      );
      setReqChecks(res.checks || []);
      setDbSummary(res.database || null);
      const secCheck = (res.checks || []).find((c) => c.id === 'session_secret');
      setSessionSecretOk(secCheck ? secCheck.status === 'pass' : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect server requirements.');
    } finally {
      setBusy(false);
    }
  }, [authHeaders]);

  const loadAdminStatus = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<AdminStatus>('/api/install/admin-status', {
        headers: authHeaders(),
      });
      setAdminStatus(res);
      if (res.migrationNeeded && res.migrationAdminEmail) {
        setAdminEmail(res.migrationAdminEmail);
        setAdminName(res.migrationAdminName || 'CSPORTS Admin');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load administrator status.');
    } finally {
      setBusy(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (step === 2) void loadRequirements();
    if (step === 6) void loadAdminStatus();
  }, [step, loadRequirements, loadAdminStatus]);

  const handleTestDb = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<DbTestResult>('/api/install/database/test', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          databaseUrl: customDbUrl.trim() || undefined,
          sslMode,
        }),
      });
      setDbTestResult(res);
    } catch (err) {
      setDbTestResult({
        ok: false,
        provider: 'PostgreSQL',
        host: '',
        database: '',
        version: '',
        sslActive: false,
        canCreateTable: false,
        existingTables: [],
        rowCounts: {},
        error: err instanceof Error ? err.message : 'Database connection failed',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        config: { sessionSecretConfigured: boolean };
      }>('/api/install/config', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          appName: appName.trim() || 'CSPORTS',
          appUrl: appUrl.trim(),
          corsAllowedOrigins: corsOrigins.trim(),
          defaultLang,
          defaultTimezone: defaultTimezone.trim() || 'UTC',
          cookieSecure,
        }),
      });
      setSessionSecretOk(res.config.sessionSecretConfigured);
      setConfigSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleInitDb = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        migrationsApplied: number;
        migrationLog?: string[];
        existingDataDetected?: boolean;
        counts: Record<string, number>;
      }>('/api/install/database/init', {
        method: 'POST',
        headers: authHeaders(),
      });
      setInitResult({
        migrationsApplied: res.migrationsApplied,
        counts: res.counts,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Database initialization failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfigureAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (adminPassword.length < 8) {
      setError(isAr ? 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' : 'Password must be at least 8 characters.');
      return;
    }
    if (!adminStatus?.hasAdminWithPassword && adminPassword !== adminConfirm) {
      setError(isAr ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const mode = adminStatus?.hasAdminWithPassword
        ? 'confirm_existing'
        : adminStatus?.migrationNeeded
          ? 'migrate_password'
          : 'create';

      const res = await apiFetch<{ ok: boolean; email: string }>('/api/install/admin', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          mode,
          fullName: adminName.trim() || undefined,
          email: adminEmail.trim() || undefined,
          password: adminPassword,
        }),
      });
      setAdminDone(true);
      setAdminDoneEmail(res.email || adminEmail);
      setAdminPassword('');
      setAdminConfirm('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator setup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunVerify = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; results: CheckRow[] }>('/api/install/verify', {
        method: 'POST',
        headers: authHeaders(),
      });
      setVerifyResults(res.results || []);
      setVerifyOk(Boolean(res.ok));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'System verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalize = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; completedAt: string }>('/api/install/complete', {
        method: 'POST',
        headers: authHeaders(),
      });
      setCompletedAt(res.completedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finalize installation.');
    } finally {
      setBusy(false);
    }
  };

  const renderStatusIcon = (status: 'pass' | 'warn' | 'fail') => {
    if (status === 'pass') return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
    if (status === 'warn') return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />;
    return <XCircle className="w-4 h-4 text-red-500 shrink-0" />;
  };

  const renderStatusLabel = (status: 'pass' | 'warn' | 'fail') => {
    if (status === 'pass') return isAr ? 'ناجح' : 'Pass';
    if (status === 'warn') return isAr ? 'تنبيه' : 'Warning';
    return isAr ? 'فشل' : 'Failed';
  };

  const canProceed = () => {
    if (step === 3) return Boolean(dbTestResult?.ok);
    if (step === 4) return configSaved;
    if (step === 5) return Boolean(initResult);
    if (step === 6) return adminDone;
    if (step === 7) return verifyOk;
    return true;
  };

  const NextIcon = isAr ? ArrowLeft : ArrowRight;
  const PrevIcon = isAr ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean 3-zone header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <span className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            CSPORTS
          </span>
          <span className="hidden sm:inline text-sm text-slate-500 dark:text-slate-400 truncate">
            {isAr ? 'معالج التثبيت والإعداد الأولي' : 'First-Time Installation Wizard'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang(isAr ? 'en' : 'ar')}
              className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {isAr ? 'EN' : 'العربية'}
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle Theme"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 items-start">
          {/* Step Sidebar */}
          <aside className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0F172A] p-4 space-y-1">
            <div className="px-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              {isAr ? `الخطوة ${step} من 8` : `Step ${step} of 8`}
            </div>
            {STEP_LIST.map((s) => {
              const active = step === s.id;
              const done = s.id < step || (s.id === 8 && Boolean(completedAt));
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id <= step) setStep(s.id);
                  }}
                  disabled={s.id > step}
                  className={`w-full text-start px-3 py-2.5 rounded-lg text-xs flex items-center gap-2.5 transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white font-semibold'
                      : done
                        ? 'text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'text-slate-500 dark:text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <span className="font-mono-num w-5 shrink-0">0{s.id}.</span>
                  <span className="truncate">{isAr ? s.ar : s.en}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Wizard Card */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0F172A] p-6 sm:p-8 space-y-6">
            {requiresToken && step >= 2 && step <= 8 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2 bg-slate-50 dark:bg-[#0B111E]">
                <label className="text-xs font-semibold block">
                  {isAr ? 'رمز حماية التثبيت (INSTALL_TOKEN)' : 'Installer Security Token (INSTALL_TOKEN)'}
                </label>
                <input
                  type="password"
                  value={installToken}
                  onChange={(e) => setInstallToken(e.target.value)}
                  placeholder={isAr ? 'أدخل قيمة INSTALL_TOKEN' : 'Enter configured INSTALL_TOKEN'}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
            )}

            {backendUnreachable && (
              <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    {isAr
                      ? 'خادم API الخلفي غير متاح حالياً'
                      : 'Backend API server is not reachable'}
                  </div>
                  <p className="leading-relaxed">
                    {isAr
                      ? 'المسار /api/install/status لم يرجع استجابة JSON. يحدث هذا عادةً عند تشغيل الموقع كملفات ثابتة فقط بدلاً من تشغيل خادم Node.js الكامل (npm run start ← node dist/server.js) مع توجيه /api/* و /ws إليه.'
                      : 'The endpoint /api/install/status did not return JSON. This usually happens when your host serves only the static frontend build instead of running the Node.js full-stack server (npm run start -> node dist/server.js) with /api/* and /ws routed to it.'}
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1 — Welcome */}
            {step === 1 && (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
                    {isAr ? 'مرحباً بك في معالج تثبيت CSPORTS' : 'Welcome to CSPORTS Setup'}
                  </h1>
                  <p className="text-xs font-mono-num text-emerald-600 dark:text-emerald-400">
                    {isAr ? 'الإصدار 1.0.0 · متوافق مع أي استضافة Node.js' : 'Version 1.0.0 · Universal Node.js Edition'}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                    {isAr
                      ? 'سيساعدك هذا المعالج على التحقق من بيئة الخادم، واختبار اتصال Supabase PostgreSQL، وتهيئة الجداول بأمان دون حذف أي بيانات قائمة، وتأمين حساب المدير، وإغلاق المثبّت نهائياً.'
                      : 'This guided installer verifies your server environment, validates your Supabase PostgreSQL connection with SSL, initializes missing tables safely without deleting existing records, configures your administrator account, and permanently locks itself once complete.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {[
                    {
                      icon: Database,
                      title: isAr ? 'قاعدة بيانات Supabase دائمة' : 'Keep Supabase PostgreSQL',
                      desc: isAr
                        ? 'يحافظ على الجداول والمستخدمين والمفضلة وسجل المشاهدة دون أي فقدان للبيانات.'
                        : 'Preserves all existing tables, users, favorites, history, and platform settings.',
                    },
                    {
                      icon: ShieldCheck,
                      title: isAr ? 'مصادقة أصلية وآمنة' : 'Native Authentication',
                      desc: isAr
                        ? 'تشفير bcryptjs لكلمات المرور، وجلسات HttpOnly آمنة، وحماية CSRF.'
                        : 'bcrypt password hashing, HttpOnly secure session cookies, and CSRF protection.',
                    },
                    {
                      icon: Server,
                      title: isAr ? 'متوافق مع Node.js 24' : 'Universal Node.js Hosting',
                      desc: isAr
                        ? 'يعمل على أي استضافة تدعم Node.js الدائم (VPS، PaaS، أو Docker) باستخدام npm ci و npm run build و npm run start.'
                        : 'Runs on any persistent Node.js host (VPS, PaaS, or Docker) via npm ci, npm run build, and npm run start.',
                    },
                    {
                      icon: Lock,
                      title: isAr ? 'قفل نهائي بعد التثبيت' : 'Permanent Install Lock',
                      desc: isAr
                        ? 'تتعطل جميع مسارات /install تلقائياً وبشكل دائم فور اكتمال الإعداد.'
                        : 'All /install routes lock permanently the moment installation succeeds.',
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="py-3 space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                          <Icon className="w-4 h-4 text-emerald-500" />
                          <span>{item.title}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 2 — Server Requirements */}
            {step === 2 && (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold">
                      {isAr ? 'متطلبات الخادم والبيئة' : 'Server Requirements'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {isAr
                        ? 'فحص توافق Node.js، المتغيرات البيئية، البناء الإنتاجي، والاتصال بقاعدة البيانات.'
                        : 'Inspecting Node.js runtime, environment configuration, build assets, and database readiness.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadRequirements}
                    disabled={busy}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إعادة الفحص' : 'Re-check'}</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                  {reqChecks.map((c) => (
                    <div key={c.id} className="py-3.5 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {renderStatusIcon(c.status)}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold">{c.label}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 break-words">{c.detail}</div>
                        </div>
                      </div>
                      <span className="text-xs font-semibold shrink-0">{renderStatusLabel(c.status)}</span>
                    </div>
                  ))}
                  {busy && reqChecks.length === 0 && (
                    <div className="py-8 text-center text-xs text-slate-500">
                      {isAr ? 'جارٍ فحص الخادم...' : 'Checking server environment...'}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 3 — Supabase Database Configuration */}
            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold">
                    {isAr ? 'اتصال قاعدة بيانات Supabase PostgreSQL' : 'Supabase PostgreSQL Configuration'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isAr
                      ? 'اختبر الاتصال الحالي بالخادم أو أدخل رابط DATABASE_URL للتحقق من SSL والصلاحيات.'
                      : 'Test the active server connection or validate a Supabase DATABASE_URL with SSL verification.'}
                  </p>
                </div>

                {dbSummary && (
                  <div className="border-t border-b border-slate-200 dark:border-slate-800 py-3 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500">{isAr ? 'المزود' : 'Provider'}</div>
                      <div className="font-semibold mt-0.5">{dbSummary.provider}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{isAr ? 'المصدر' : 'Source'}</div>
                      <div className="font-mono-num font-semibold mt-0.5">{dbSummary.source}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{isAr ? 'المضيف' : 'Host'}</div>
                      <div className="font-mono-num font-semibold mt-0.5 truncate">{dbSummary.host || '—'}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{isAr ? 'التشفير SSL' : 'SSL'}</div>
                      <div className="font-semibold mt-0.5">{dbSummary.sslEnabled ? 'Enabled' : 'Socket / Local'}</div>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1.5">
                      {isAr
                        ? 'اختبار رابط DATABASE_URL مخصص (اختياري — يُفضّل ضبطه في متغيرات البيئة بالخادم)'
                        : 'Optional DATABASE_URL to test (persist in your hosting Environment Variables)'}
                    </label>
                    <input
                      type="password"
                      value={customDbUrl}
                      onChange={(e) => setCustomDbUrl(e.target.value)}
                      placeholder="postgresql://postgres.xxxxx:PASSWORD@aws-0-region.pooler.supabase.com:6543/postgres"
                      className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono-num"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <select
                      value={sslMode}
                      onChange={(e) => setSslMode(e.target.value as 'auto' | 'require' | 'no-verify' | 'disable')}
                      className="min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                    >
                      <option value="auto">SSL: Auto (Supabase recommended)</option>
                      <option value="no-verify">SSL: Encrypted (no-verify for pooler CA)</option>
                      <option value="require">SSL: Require TLS</option>
                      <option value="disable">SSL: Disable (local/socket only)</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleTestDb}
                      disabled={busy}
                      className="min-h-[42px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      {busy
                        ? isAr
                          ? 'جارٍ الاختبار...'
                          : 'Testing...'
                        : isAr
                          ? 'اختبار اتصال PostgreSQL'
                          : 'Test PostgreSQL Connection'}
                    </button>
                  </div>
                </div>

                {dbTestResult && (
                  <div
                    className={`p-4 rounded-lg border text-xs space-y-2 ${
                      dbTestResult.ok
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                        : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-2">
                      {renderStatusIcon(dbTestResult.ok ? 'pass' : 'fail')}
                      <span>
                        {dbTestResult.ok
                          ? `${dbTestResult.provider} connected · ${dbTestResult.version}`
                          : dbTestResult.error || 'Connection failed'}
                      </span>
                    </div>
                    {dbTestResult.ok ? (
                      <div className="space-y-1 tabular-nums">
                        <p>
                          Database: {dbTestResult.database} · SSL:{' '}
                          {dbTestResult.sslActive ? 'Active' : 'Local/Socket'} · CREATE Permission:{' '}
                          {dbTestResult.canCreateTable ? 'Yes' : 'Read/Write only'}
                        </p>
                        <p>
                          Existing tables detected: {dbTestResult.existingTables.length}
                          {Object.keys(dbTestResult.rowCounts).length > 0 &&
                            ` (${Object.entries(dbTestResult.rowCounts)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(', ')})`}
                        </p>
                      </div>
                    ) : (
                      dbTestResult.hint && <p className="opacity-90">{dbTestResult.hint}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 4 — Application Configuration */}
            {step === 4 && (
              <form onSubmit={handleSaveConfig} className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold flex items-center gap-2">
                    <SlidersHorizontal className="w-5 h-5 text-emerald-500" />
                    <span>{isAr ? 'إعدادات التطبيق والنطاق' : 'Application Configuration'}</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isAr
                      ? 'اضبط عنوان المنصة وقائمة CORS وسياسة ملفات تعريف الارتباط الآمنة.'
                      : 'Configure your production URL, allowed CORS origins, and secure session cookie policy.'}
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold block mb-1.5">
                        {isAr ? 'اسم التطبيق' : 'Application Name'}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        value={appName}
                        onChange={(e) => {
                          setAppName(e.target.value);
                          setConfigSaved(false);
                        }}
                        className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold block mb-1.5">
                        {isAr ? 'اللغة الافتراضية' : 'Default Language'}
                      </label>
                      <select
                        value={defaultLang}
                        onChange={(e) => {
                          setDefaultLang(e.target.value as 'ar' | 'en');
                          setConfigSaved(false);
                        }}
                        className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      >
                        <option value="ar">العربية (RTL)</option>
                        <option value="en">English (LTR)</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold block mb-1.5">
                        {isAr ? 'رابط التطبيق (APP_URL)' : 'Application URL (APP_URL)'}
                      </label>
                      <input
                        type="url"
                        required
                        value={appUrl}
                        onChange={(e) => {
                          setAppUrl(e.target.value);
                          setConfigSaved(false);
                        }}
                        placeholder="https://sports.example.com"
                        className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold block mb-1.5">
                        {isAr ? 'المنطقة الزمنية الافتراضية' : 'Default Timezone'}
                      </label>
                      <select
                        value={defaultTimezone}
                        onChange={(e) => {
                          setDefaultTimezone(e.target.value);
                          setConfigSaved(false);
                        }}
                        className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      >
                        <option value="UTC">UTC</option>
                        <option value="Asia/Riyadh">Asia/Riyadh (UTC+3)</option>
                        <option value="Asia/Dubai">Asia/Dubai (UTC+4)</option>
                        <option value="Africa/Cairo">Africa/Cairo (UTC+2)</option>
                        <option value="Asia/Amman">Asia/Amman (UTC+3)</option>
                        <option value="Europe/London">Europe/London</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1.5">
                      {isAr ? 'النطاقات المسموحة (CORS_ALLOWED_ORIGINS)' : 'Allowed CORS Origins'}
                    </label>
                    <input
                      type="text"
                      value={corsOrigins}
                      onChange={(e) => {
                        setCorsOrigins(e.target.value);
                        setConfigSaved(false);
                      }}
                      placeholder="https://sports.example.com"
                      className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1.5">
                      {isAr ? 'أمان ملفات تعريف الارتباط (Cookies)' : 'Session Cookie Security'}
                    </label>
                    <select
                      value={cookieSecure}
                      onChange={(e) => {
                        setCookieSecure(e.target.value as 'auto' | 'true' | 'false');
                        setConfigSaved(false);
                      }}
                      className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      <option value="auto">Auto (Secure + HttpOnly + SameSite=None on HTTPS)</option>
                      <option value="true">Always Secure (HTTPS production only)</option>
                      <option value="false">Development HTTP only</option>
                    </select>
                  </div>

                  {sessionSecretOk === false && (
                    <div className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                      <div className="font-semibold">
                        {isAr ? 'تذكير إعداد SESSION_SECRET' : 'SESSION_SECRET Reminder'}
                      </div>
                      <p>
                        {isAr
                          ? 'لم يتم ضبط SESSION_SECRET طويل في البيئة بعد. يُنصح بإضافة قيمة عشوائية (openssl rand -hex 32) في متغيرات البيئة بالخادم.'
                          : 'Set SESSION_SECRET in your hosting environment (generate with: openssl rand -hex 32) so sessions remain valid across server restarts.'}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[42px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold"
                    >
                      {isAr ? 'حفظ الإعدادات' : 'Save Configuration'}
                    </button>
                    {configSaved && (
                      <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isAr ? 'تم الحفظ' : 'Saved'}</span>
                      </span>
                    )}
                  </div>
                </div>
              </form>
            )}

            {/* STEP 5 — Database Initialization */}
            {step === 5 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold">
                    {isAr ? 'تهيئة قاعدة البيانات والترحيلات الآمنة' : 'Database Initialization'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isAr
                      ? 'ينشئ الجداول والأعمدة والفهارس الناقصة فقط مع الحفاظ التام على جميع البيانات القائمة.'
                      : 'Runs repeatable, non-destructive migrations to create any missing tables, columns, or indexes while preserving all existing records.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {isAr
                      ? 'توصية قبل الترقية: يُفضّل أخذ نسخة احتياطية من قاعدة بيانات Supabase قبل تشغيل الترحيلات، مع العلم أن هذا الإجراء آمن وغير هدّام ولا يحذف أي جداول أو سجلات.'
                      : 'Backup recommendation: take a snapshot/backup of your Supabase PostgreSQL database before running migrations on production. This step is strictly non-destructive and idempotent.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleInitDb}
                  disabled={busy}
                  className="min-h-[44px] px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {busy
                    ? isAr
                      ? 'جارٍ تهيئة قاعدة البيانات...'
                      : 'Initializing...'
                    : isAr
                      ? 'تشغيل الترحيلات وتجهيز الجداول'
                      : 'Run Safe Migrations & Verify Data'}
                </button>

                {initResult && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                    <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {isAr
                          ? `تم التحقق من ${initResult.migrationsApplied} عملية تهيئة مع الحفاظ على البيانات.`
                          : `Verified ${initResult.migrationsApplied} idempotent schema checks. Existing data preserved.`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {Object.entries(initResult.counts).map(([table, count]) => (
                        <div
                          key={table}
                          className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 flex items-center justify-between text-xs"
                        >
                          <span className="text-slate-500 truncate">{table}</span>
                          <span className="font-mono-num font-bold">{count}</span>
                        </div>
                      ))}
                    </div>
                    {Array.isArray(initResult.migrationLog) && initResult.migrationLog.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50 dark:bg-[#0B111E] space-y-1">
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          {isAr ? 'سجل الترحيل' : 'Migration Log'}
                        </div>
                        {initResult.migrationLog.map((line, idx) => (
                          <div key={idx} className="text-xs font-mono-num text-slate-700 dark:text-slate-300">
                            · {line}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 6 — Administrator Account */}
            {step === 6 && (
              <form onSubmit={handleConfigureAdmin} className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold">
                    {adminStatus?.migrationNeeded
                      ? isAr
                        ? 'تأمين حساب المدير المنقول'
                        : 'Set Password for Existing Administrator'
                      : adminStatus?.hasAdminWithPassword
                        ? isAr
                          ? 'تأكيد حساب المدير الحالي'
                          : 'Confirm Existing Administrator'
                        : isAr
                          ? 'إنشاء حساب المدير الأول'
                          : 'Create Initial Administrator Account'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {adminStatus?.migrationNeeded
                      ? isAr
                        ? `تم العثور على حساب المدير (${adminStatus.migrationAdminEmail}) بدون كلمة مرور محلية. عيّن كلمة مرور قوية للاحتفاظ بكامل البيانات والعلاقات.`
                        : `Found existing administrator account (${adminStatus.migrationAdminEmail}) migrated from the previous provider. Set a new bcrypt password to preserve the user ID and all related records.`
                      : adminStatus?.hasAdminWithPassword
                        ? isAr
                          ? 'يوجد حساب مدير مفعّل بكلمة مرور. لا يمكن إنشاء حساب مدير مكرر من خلال المثبّت.'
                          : 'An administrator account already exists. Duplicate admin creation is blocked — confirm the existing password to continue.'
                        : isAr
                          ? 'أنشئ حساب المدير الوحيد لإدارة القنوات والمستخدمين والإعدادات.'
                          : 'Create the initial platform administrator account. Public administrator registration is permanently disabled.'}
                  </p>
                </div>

                {!adminStatus?.migrationNeeded && !adminStatus?.hasAdminWithPassword && (
                  <>
                    <div>
                      <label className="text-xs font-semibold block mb-1.5">
                        {isAr ? 'الاسم الكامل' : 'Full Name'}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold block mb-1.5">
                        {isAr ? 'البريد الإلكتروني للمدير' : 'Administrator Email'}
                      </label>
                      <input
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                  </>
                )}

                {(adminStatus?.migrationNeeded || adminStatus?.hasAdminWithPassword) && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111E] text-xs font-mono-num">
                    {adminStatus.migrationAdminEmail || (isAr ? 'حساب المدير المسجل' : 'Existing administrator account')}
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold block mb-1.5">
                    {adminStatus?.hasAdminWithPassword
                      ? isAr
                        ? 'كلمة المرور الحالية'
                        : 'Current Administrator Password'
                      : isAr
                        ? 'كلمة المرور الجديدة (8 أحرف على الأقل)'
                        : 'Password (minimum 8 characters)'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                {!adminStatus?.hasAdminWithPassword && (
                  <div>
                    <label className="text-xs font-semibold block mb-1.5">
                      {isAr ? 'تأكيد كلمة المرور' : 'Confirm Password'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={adminConfirm}
                      onChange={(e) => setAdminConfirm(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    {adminStatus?.hasAdminWithPassword
                      ? isAr
                        ? 'تأكيد المدير'
                        : 'Verify Administrator'
                      : isAr
                        ? 'حفظ حساب المدير'
                        : 'Save Administrator Account'}
                  </button>
                  {adminDone && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{adminDoneEmail || (isAr ? 'جاهز' : 'Configured')}</span>
                    </span>
                  )}
                </div>
              </form>
            )}

            {/* STEP 7 — System Verification */}
            {step === 7 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold">
                    {isAr ? 'التحقق الشامل من النظام' : 'System Verification'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isAr
                      ? 'تشغيل اختبارات حقيقية لقاعدة البيانات وتشفير كلمات المرور وتوقيع الجلسات وصلاحيات المدير.'
                      : 'Runs live backend verification for PostgreSQL queries, bcrypt hashing, signed session tokens, CSRF controls, and administrator readiness.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRunVerify}
                  disabled={busy}
                  className="min-h-[44px] px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {busy
                    ? isAr
                      ? 'جارٍ الفحص...'
                      : 'Running Verification...'
                    : isAr
                      ? 'تشغيل فحص النظام'
                      : 'Run System Verification'}
                </button>

                {verifyResults.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                    {verifyResults.map((r) => (
                      <div key={r.id} className="py-3.5 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {renderStatusIcon(r.status)}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold">{r.label}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">{r.detail}</div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold shrink-0">{renderStatusLabel(r.status)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* STEP 8 — Complete & Lock */}
            {step === 8 && (
              <div className="space-y-6">
                {!completedAt ? (
                  <>
                    <div className="space-y-2">
                      <h2 className="font-display text-3xl font-bold">
                        {isAr ? 'جاهز لإتمام التثبيت وقفل المعالج' : 'Ready to Complete & Lock Installer'}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                        {isAr
                          ? 'عند الضغط على زر الإتمام، سيتم قفل جميع مسارات التثبيت (/install و /api/install/*) نهائياً في قاعدة البيانات وتفعيل منصة CSPORTS بالكامل.'
                          : 'Clicking complete permanently records the installation lock in Supabase PostgreSQL, disables all /install and /api/install/* endpoints, and launches CSPORTS.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleFinalize}
                      disabled={busy}
                      className="min-h-[46px] px-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
                    >
                      <Lock className="w-4 h-4" />
                      <span>
                        {busy
                          ? isAr
                            ? 'جارٍ الإغلاق...'
                            : 'Locking...'
                          : isAr
                            ? 'إتمام التثبيت وقفل المعالج'
                            : 'Complete & Lock Installation'}
                      </span>
                    </button>
                  </>
                ) : (
                  <div className="space-y-5">
                    <CheckCircle2 className="w-12 h-12 text-emerald-500" />
                    <div className="space-y-2">
                      <h2 className="font-display text-3xl font-bold">
                        {isAr ? 'اكتمل تثبيت CSPORTS بنجاح' : 'CSPORTS Installation Complete'}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isAr
                          ? 'تم تأمين حساب المدير وقفل معالج التثبيت بشكل دائم. يمكنك الآن الدخول إلى المنصة.'
                          : 'Your administrator account is secured and the installer is permanently locked.'}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        {new Date(completedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onComplete}
                      className="min-h-[46px] px-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
                    >
                      {isAr ? 'الدخول إلى منصة CSPORTS' : 'Launch CSPORTS'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Wizard Footer Navigation */}
            {step < 8 && (
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(1, s - 1))}
                  disabled={step === 1 || busy}
                  className="min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <PrevIcon className="w-3.5 h-3.5" />
                  <span>{isAr ? 'السابق' : 'Back'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep((s) => Math.min(8, s + 1));
                  }}
                  disabled={!canProceed() || busy}
                  className="min-h-[42px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>{isAr ? 'متابعة' : 'Continue'}</span>
                  <NextIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
