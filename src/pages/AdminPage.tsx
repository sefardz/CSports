import {
  Activity,
  BarChart3,
  Check,
  Download,
  Film,
  Megaphone,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { formatViews } from '../components/ChannelCard.tsx';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch, getActiveBearerToken } from '../lib/api.ts';

type AdminTab =
  | 'overview'
  | 'analytics'
  | 'channels'
  | 'content'
  | 'users'
  | 'comments'
  | 'ads'
  | 'settings';

interface OverviewData {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    newUsers: number;
    totalChannels: number;
    activeChannels: number;
    inactiveChannels: number;
    liveChannels: number;
    totalViews: number;
    openReports: number;
    pendingComments: number;
  };
  topChannels: Array<{
    id: number;
    slug: string;
    nameEn: string;
    nameAr: string;
    viewCount: number;
    isLive: boolean;
    isActive: boolean;
    qualityLabel: string;
  }>;
  recentLogs: Array<{
    id: number;
    action: string;
    targetType: string;
    details: string;
    createdAt: string;
    adminName: string | null;
  }>;
}

interface AnalyticsData {
  range: string;
  recentRegistrations: number;
  userStats: Array<{ status: string; count: number }>;
  categoryBreakdown: Array<{
    categoryId: number;
    nameEn: string;
    nameAr: string;
    channelCount: number;
    totalViews: number;
  }>;
  contentStats: Array<{ contentType: string; count: number; totalViews: number }>;
  healthStats: Array<{ health: string; count: number }>;
  topContent: Array<{
    id: number;
    titleEn: string;
    titleAr: string;
    contentType: string;
    viewCount: number;
  }>;
  viewingMetrics: { avgSessionSeconds: number; trackedSessions: number };
}

interface AdminChannelRow {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  logoUrl: string;
  thumbnailUrl: string;
  categoryId: number;
  categoryNameEn: string;
  country: string;
  language: 'ar' | 'en' | 'multi';
  streamUrl: string;
  streamFormat: 'hls' | 'dash' | 'mp4';
  qualityLabel: string;
  isLive: boolean;
  isActive: boolean;
  isFeatured: boolean;
  viewCount: number;
  streamHealth: string;
  sourceProvider: string;
}

export function AdminPage({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const { lang, t, user, categories, lastWsEvent } = useApp();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsRange, setAnalyticsRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [channelsList, setChannelsList] = useState<AdminChannelRow[]>([]);
  const [contentList, setContentList] = useState<
    Array<{
      id: number;
      slug: string;
      titleEn: string;
      titleAr: string;
      contentType: string;
      qualityLabel: string;
      viewCount: number;
      isActive: boolean;
    }>
  >([]);
  const [usersList, setUsersList] = useState<
    Array<{
      id: number;
      fullName: string;
      email: string | null;
      phone: string | null;
      role: string;
      status: string;
      emailVerified: boolean;
      canComment: boolean;
      createdAt: string;
    }>
  >([]);
  const [userSearch, setUserSearch] = useState('');
  const [commentsList, setCommentsList] = useState<
    Array<{
      id: number;
      body: string;
      status: string;
      createdAt: string;
      authorName: string;
      channelNameEn: string | null;
      contentTitleEn: string | null;
    }>
  >([]);
  const [adsList, setAdsList] = useState<
    Array<{
      id: number;
      titleEn: string;
      titleAr: string;
      placement: string;
      providerName: string;
      isEnabled: boolean;
      clicks: number;
      impressions: number;
    }>
  >([]);
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [reports, setReports] = useState<
    Array<{
      id: number;
      issueType: string;
      details: string;
      status: string;
      channelNameEn: string;
      createdAt: string;
    }>
  >([]);
  const [contactMessages, setContactMessages] = useState<
    Array<{ id: number; name: string; email: string; subject: string; message: string; createdAt: string }>
  >([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [statusNotice, setStatusNotice] = useState('');

  // New / Edit Channel form
  const [channelFormOpen, setChannelFormOpen] = useState(false);
  const [editingChannelId, setEditingChannelId] = useState<number | null>(null);
  const [chForm, setChForm] = useState({
    slug: '',
    nameEn: '',
    nameAr: '',
    descriptionEn: 'Authorized live sports feed.',
    descriptionAr: 'بث رياضي مباشر مرخص.',
    logoUrl: '/src/assets/images/hero_football_stadium_1797501701552.jpg',
    thumbnailUrl: '/src/assets/images/hero_football_stadium_1797501701552.jpg',
    categoryId: 1,
    country: 'SA',
    language: 'ar' as 'ar' | 'en' | 'multi',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    streamFormat: 'hls' as 'hls' | 'dash' | 'mp4',
    qualityLabel: '1080p HD',
    isLive: true,
    isActive: true,
    isFeatured: false,
    sourceProvider: 'Authorized Manual Source',
  });

  // New Ad form
  const [adTitleEn, setAdTitleEn] = useState('');
  const [adTitleAr, setAdTitleAr] = useState('');
  const [adProvider, setAdProvider] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('/src/assets/images/hero_motorsport_circuit_1797501701472.jpg');
  const [adTargetUrl, setAdTargetUrl] = useState('#/live');

  // Broadcast notification form
  const [bcTitleEn, setBcTitleEn] = useState('');
  const [bcTitleAr, setBcTitleAr] = useState('');
  const [bcMsgEn, setBcMsgEn] = useState('');
  const [bcMsgAr, setBcMsgAr] = useState('');

  // New Content (Replay/Highlight) form
  const [contentFormOpen, setContentFormOpen] = useState(false);
  const [ctForm, setCtForm] = useState({
    slug: '',
    categoryId: 1,
    contentType: 'highlight' as 'replay' | 'highlight',
    titleEn: '',
    titleAr: '',
    descriptionEn: 'Authorized match coverage.',
    descriptionAr: 'تغطية مرخصة للمباراة.',
    thumbnailUrl: '/src/assets/images/hero_football_stadium_1797501701552.jpg',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    streamFormat: 'hls' as 'hls' | 'dash' | 'mp4',
    durationSeconds: 600,
    qualityLabel: '1080p HD',
    isFeatured: false,
  });

  const loadTab = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    try {
      if (tab === 'overview') {
        const res = await apiFetch<OverviewData>('/api/admin/overview');
        setOverview(res);
      } else if (tab === 'analytics') {
        const res = await apiFetch<AnalyticsData>(`/api/admin/analytics?range=${analyticsRange}`);
        setAnalytics(res);
      } else if (tab === 'channels') {
        const res = await apiFetch<{ channels?: AdminChannelRow[] }>('/api/admin/channels');
        setChannelsList(Array.isArray(res?.channels) ? res.channels : []);
      } else if (tab === 'content') {
        const res = await apiFetch<{ items?: typeof contentList }>('/api/admin/content');
        setContentList(Array.isArray(res?.items) ? res.items : []);
      } else if (tab === 'users') {
        const res = await apiFetch<{ users?: typeof usersList }>(
          `/api/admin/users?q=${encodeURIComponent(userSearch)}`,
        );
        setUsersList(Array.isArray(res?.users) ? res.users : []);
      } else if (tab === 'comments') {
        const res = await apiFetch<{ comments?: typeof commentsList }>('/api/admin/comments');
        setCommentsList(Array.isArray(res?.comments) ? res.comments : []);
      } else if (tab === 'ads') {
        const res = await apiFetch<{ ads?: typeof adsList; adsEnabled?: boolean }>('/api/admin/ads');
        setAdsList(Array.isArray(res?.ads) ? res.ads : []);
        setAdsEnabled(Boolean(res?.adsEnabled));
      } else if (tab === 'settings') {
        const [setRes, repRes] = await Promise.all([
          apiFetch<{ settings?: Record<string, string> }>('/api/admin/settings'),
          apiFetch<{ reports?: typeof reports; contactMessages?: typeof contactMessages }>('/api/admin/reports'),
        ]);
        setSettings(setRes?.settings ?? {});
        setReports(Array.isArray(repRes?.reports) ? repRes.reports : []);
        setContactMessages(Array.isArray(repRes?.contactMessages) ? repRes.contactMessages : []);
      }
    } catch {
      // ignore
    }
  }, [tab, user, analyticsRange, userSearch]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  useEffect(() => {
    if (lastWsEvent?.type === 'admin:activity' && tab === 'overview') {
      loadTab();
    }
  }, [lastWsEvent, tab, loadTab]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto" />
        <h1 className="text-2xl font-bold">Administrator Access Required</h1>
        <p className="text-sm text-slate-500">
          This area is restricted to authorized CSPORTS administrators.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('#/')}
          className="px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
        >
          {t.nav.home}
        </button>
      </div>
    );
  }

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNotice('');
    try {
      if (editingChannelId) {
        await apiFetch(`/api/admin/channels/${editingChannelId}`, {
          method: 'PATCH',
          body: JSON.stringify(chForm),
        });
      } else {
        await apiFetch('/api/admin/channels', {
          method: 'POST',
          body: JSON.stringify(chForm),
        });
      }
      setChannelFormOpen(false);
      setEditingChannelId(null);
      loadTab();
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Failed to save channel');
    }
  };

  const handleExportCsv = async () => {
    const token = await getActiveBearerToken();
    const res = await fetch('/api/admin/analytics/export', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'csports-analytics.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: t.admin.tabs.overview, icon: Activity },
    { id: 'analytics', label: t.admin.tabs.analytics, icon: BarChart3 },
    { id: 'channels', label: t.admin.tabs.channels, icon: Tv },
    { id: 'content', label: t.admin.tabs.content, icon: Film },
    { id: 'users', label: t.admin.tabs.users, icon: Users },
    { id: 'comments', label: t.admin.tabs.comments, icon: MessageSquare },
    { id: 'ads', label: t.admin.tabs.ads, icon: Megaphone },
    { id: 'settings', label: t.admin.tabs.settings, icon: Settings },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">{t.admin.title}</h1>
          <p className="text-xs text-slate-500 mt-1">{user.email || user.fullName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.admin.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const res = await apiFetch<{ importedCount: number }>('/api/admin/channels/import-licensed', {
                method: 'POST',
                body: JSON.stringify({}),
              });
              setStatusNotice(`Licensed API sync complete (${res.importedCount} imported).`);
              loadTab();
            }}
            className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.admin.syncLicensedApi}</span>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-400">
          {statusNotice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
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

      {/* OVERVIEW TAB */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total Users', val: overview.kpis.totalUsers },
              { label: 'Active Users', val: overview.kpis.activeUsers },
              { label: 'Live / Active Channels', val: `${overview.kpis.liveChannels} / ${overview.kpis.activeChannels}` },
              { label: 'Total Channel Views', val: formatViews(overview.kpis.totalViews, lang) },
              { label: 'Open Stream Reports', val: overview.kpis.openReports },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1"
              >
                <div className="text-xs text-slate-500">{kpi.label}</div>
                <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold">{t.sections.mostWatched}</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {overview.topChannels.map((ch) => (
                  <div key={ch.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="font-semibold">{lang === 'ar' ? ch.nameAr : ch.nameEn}</span>
                    <span className="font-mono-num text-slate-500">
                      {ch.qualityLabel} · {formatViews(ch.viewCount, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold">Recent Audit Activity</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {overview.recentLogs.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No administrator audit entries yet.</p>
                ) : (
                  overview.recentLogs.map((log) => (
                    <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {log.action} · {log.targetType}
                      </div>
                      <div className="text-slate-500 truncate">{log.details}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ANALYTICS TAB */}
      {tab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {(['7d', '30d', '90d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAnalyticsRange(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-mono-num ${
                    analyticsRange === r
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 font-mono-num">
              New Registrations ({analytics.range}): {analytics.recentRegistrations} · Avg Session:{' '}
              {analytics.viewingMetrics.avgSessionSeconds}s
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Category Breakdown Bar Chart */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold">Views by Sports Category</h2>
              <div className="space-y-3">
                {(() => {
                  const maxVal = Math.max(...analytics.categoryBreakdown.map((c) => c.totalViews), 1);
                  return analytics.categoryBreakdown.map((cat) => (
                    <div key={cat.categoryId} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{lang === 'ar' ? cat.nameAr : cat.nameEn}</span>
                        <span className="font-mono-num text-slate-500">
                          {cat.channelCount} ch · {formatViews(cat.totalViews, lang)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${Math.round((cat.totalViews / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>

            {/* Content & Health Stats */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              <div>
                <h2 className="text-sm font-bold mb-3">Replays & Highlights Engagement</h2>
                <div className="grid grid-cols-2 gap-3">
                  {analytics.contentStats.map((cs) => (
                    <div key={cs.contentType} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 capitalize">{cs.contentType}s</div>
                      <div className="text-lg font-bold font-mono-num mt-0.5">
                        {formatViews(cs.totalViews, lang)} views
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">{cs.count} items</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="text-sm font-bold mb-2">Channel Stream Availability</h2>
                <div className="flex flex-wrap gap-3 text-xs font-mono-num">
                  {analytics.healthStats.map((h) => (
                    <div key={h.health} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800">
                      {h.health}: {h.count}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CHANNELS CRUD TAB */}
      {tab === 'channels' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-bold font-mono-num">Total Channels: {channelsList.length}</h2>
            <button
              type="button"
              onClick={() => {
                setEditingChannelId(null);
                setChForm({
                  ...chForm,
                  slug: '',
                  nameEn: '',
                  nameAr: '',
                  categoryId: categories[0]?.id || 1,
                });
                setChannelFormOpen(true);
              }}
              className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t.admin.addChannel}</span>
            </button>
          </div>

          {channelFormOpen && (
            <form
              onSubmit={handleSaveChannel}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              <input
                type="text"
                required
                placeholder="Slug (e.g. csports-5-hd)"
                value={chForm.slug}
                onChange={(e) => setChForm({ ...chForm, slug: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="English Name"
                value={chForm.nameEn}
                onChange={(e) => setChForm({ ...chForm, nameEn: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Arabic Name"
                value={chForm.nameAr}
                onChange={(e) => setChForm({ ...chForm, nameAr: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <select
                value={chForm.categoryId}
                onChange={(e) => setChForm({ ...chForm, categoryId: Number(e.target.value) })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Authorized HLS/DASH Stream URL"
                value={chForm.streamUrl}
                onChange={(e) => setChForm({ ...chForm, streamUrl: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <div className="flex gap-2">
                <select
                  value={chForm.streamFormat}
                  onChange={(e) => setChForm({ ...chForm, streamFormat: e.target.value as 'hls' | 'dash' | 'mp4' })}
                  className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                >
                  <option value="hls">HLS (.m3u8)</option>
                  <option value="dash">MPEG-DASH (.mpd)</option>
                </select>
                <select
                  value={chForm.language}
                  onChange={(e) => setChForm({ ...chForm, language: e.target.value as 'ar' | 'en' | 'multi' })}
                  className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                >
                  <option value="ar">Arabic</option>
                  <option value="en">English</option>
                  <option value="multi">Multi</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Country (e.g. SA)"
                value={chForm.country}
                onChange={(e) => setChForm({ ...chForm, country: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Logo URL"
                value={chForm.logoUrl}
                onChange={(e) => setChForm({ ...chForm, logoUrl: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Quality (e.g. 4K UHD)"
                value={chForm.qualityLabel}
                onChange={(e) => setChForm({ ...chForm, qualityLabel: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between pt-2">
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={chForm.isLive}
                      onChange={(e) => setChForm({ ...chForm, isLive: e.target.checked })}
                    />
                    Live
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={chForm.isActive}
                      onChange={(e) => setChForm({ ...chForm, isActive: e.target.checked })}
                    />
                    Active
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={chForm.isFeatured}
                      onChange={(e) => setChForm({ ...chForm, isFeatured: e.target.checked })}
                    />
                    Featured
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setChannelFormOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                    Save Channel
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="text-start py-3 px-4">Channel</th>
                  <th className="text-start py-3 px-3">Category</th>
                  <th className="text-start py-3 px-3">Format</th>
                  <th className="text-start py-3 px-3">Status</th>
                  <th className="text-end py-3 px-3">Views</th>
                  <th className="text-end py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {channelsList.map((ch) => (
                  <tr key={ch.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                    <td className="py-2.5 px-4 font-semibold">{lang === 'ar' ? ch.nameAr : ch.nameEn}</td>
                    <td className="py-2.5 px-3 text-slate-500">{ch.categoryNameEn}</td>
                    <td className="py-2.5 px-3 font-mono-num">
                      {(ch.streamFormat || 'hls').toUpperCase()} · {ch.qualityLabel}
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/channels/${ch.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !ch.isActive }),
                          });
                          loadTab();
                        }}
                        className={`font-semibold ${ch.isActive ? 'text-emerald-500' : 'text-slate-400'}`}
                      >
                        {ch.isActive ? (ch.isLive ? 'Active · Live' : 'Active') : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">{formatViews(ch.viewCount, lang)}</td>
                    <td className="py-2.5 px-4 text-end space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingChannelId(ch.id);
                          setChForm({
                            slug: ch.slug,
                            nameEn: ch.nameEn,
                            nameAr: ch.nameAr,
                            descriptionEn: ch.descriptionEn,
                            descriptionAr: ch.descriptionAr,
                            logoUrl: ch.logoUrl,
                            thumbnailUrl: ch.thumbnailUrl,
                            categoryId: ch.categoryId,
                            country: ch.country,
                            language: ch.language,
                            streamUrl: ch.streamUrl,
                            streamFormat: ch.streamFormat,
                            qualityLabel: ch.qualityLabel,
                            isLive: ch.isLive,
                            isActive: ch.isActive,
                            isFeatured: ch.isFeatured,
                            sourceProvider: ch.sourceProvider,
                          });
                          setChannelFormOpen(true);
                        }}
                        className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/channels/${ch.id}`, { method: 'DELETE' });
                          loadTab();
                        }}
                        className="text-red-500 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTENT (REPLAYS & HIGHLIGHTS) TAB */}
      {tab === 'content' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setCtForm({ ...ctForm, categoryId: categories[0]?.id || 1 });
                setContentFormOpen((v) => !v);
              }}
              className="min-h-[40px] px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Replay / Highlight</span>
            </button>
          </div>

          {contentFormOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/content', {
                  method: 'POST',
                  body: JSON.stringify(ctForm),
                });
                setContentFormOpen(false);
                loadTab();
              }}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                required
                placeholder="Slug"
                value={ctForm.slug}
                onChange={(e) => setCtForm({ ...ctForm, slug: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="English Title"
                value={ctForm.titleEn}
                onChange={(e) => setCtForm({ ...ctForm, titleEn: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Arabic Title"
                value={ctForm.titleAr}
                onChange={(e) => setCtForm({ ...ctForm, titleAr: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <select
                value={ctForm.contentType}
                onChange={(e) => setCtForm({ ...ctForm, contentType: e.target.value as 'replay' | 'highlight' })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                <option value="highlight">Highlight</option>
                <option value="replay">Full Replay</option>
              </select>
              <select
                value={ctForm.categoryId}
                onChange={(e) => setCtForm({ ...ctForm, categoryId: Number(e.target.value) })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="HLS/DASH URL"
                value={ctForm.streamUrl}
                onChange={(e) => setCtForm({ ...ctForm, streamUrl: e.target.value })}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                  Publish Content
                </button>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {contentList.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-sm">{lang === 'ar' ? item.titleAr : item.titleEn}</div>
                  <div className="text-slate-500 font-mono-num">
                    {item.contentType} · {item.qualityLabel} · {formatViews(item.viewCount, lang)} views
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/content/${item.id}`, { method: 'DELETE' });
                    loadTab();
                  }}
                  className="text-red-500 hover:underline"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="space-y-4">
          <input
            type="search"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search users by name, email, or phone..."
            className="w-full max-w-md min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
          />
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="text-start py-3 px-4">User</th>
                  <th className="text-start py-3 px-3">Role</th>
                  <th className="text-start py-3 px-3">Status</th>
                  <th className="text-start py-3 px-3">Comments</th>
                  <th className="text-end py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{u.fullName}</div>
                      <div className="text-slate-500">{u.email || u.phone}</div>
                    </td>
                    <td className="py-3 px-3 font-semibold uppercase">{u.role}</td>
                    <td className="py-3 px-3">{u.status}</td>
                    <td className="py-3 px-3">{u.canComment ? 'Allowed' : 'Suspended'}</td>
                    <td className="py-3 px-4 text-end space-x-2">
                      {u.id !== user.id && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/users/${u.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  status: u.status === 'suspended' ? 'active' : 'suspended',
                                }),
                              });
                              loadTab();
                            }}
                            className="text-amber-500 font-semibold hover:underline"
                          >
                            {u.status === 'suspended' ? 'Activate' : 'Suspend'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/users/${u.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ canComment: !u.canComment }),
                              });
                              loadTab();
                            }}
                            className="text-slate-500 hover:underline"
                          >
                            {u.canComment ? 'Mute Comments' : 'Unmute'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
                              loadTab();
                            }}
                            className="text-red-500 hover:underline"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMMENTS MODERATION TAB */}
      {tab === 'comments' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          {commentsList.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">No comments to moderate.</p>
          ) : (
            commentsList.map((c) => (
              <div key={c.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold">
                    {c.authorName} · <span className="text-slate-500">{c.channelNameEn || c.contentTitleEn}</span> ·{' '}
                    <span className="text-emerald-500">{c.status}</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{c.body}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/comments/${c.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'approved' }),
                      });
                      loadTab();
                    }}
                    className="p-1.5 rounded bg-emerald-500/10 text-emerald-500"
                    title="Approve"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/comments/${c.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'rejected' }),
                      });
                      loadTab();
                    }}
                    className="p-1.5 rounded bg-amber-500/10 text-amber-500"
                    title="Reject"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/comments/${c.id}`, { method: 'DELETE' });
                      loadTab();
                    }}
                    className="p-1.5 rounded bg-red-500/10 text-red-500"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ADS TAB */}
      {tab === 'ads' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Global Advertising Status</h2>
              <p className="text-xs text-slate-500">Enable or disable authorized advertising placements platform-wide.</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const next = !adsEnabled;
                await apiFetch('/api/admin/settings', {
                  method: 'PATCH',
                  body: JSON.stringify({ ads_enabled: String(next) }),
                });
                setAdsEnabled(next);
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                adsEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {adsEnabled ? 'Ads Enabled' : 'Ads Disabled'}
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/ads', {
                method: 'POST',
                body: JSON.stringify({
                  titleEn: adTitleEn,
                  titleAr: adTitleAr,
                  providerName: adProvider,
                  imageUrl: adImageUrl,
                  targetUrl: adTargetUrl,
                  placement: 'sidebar_card',
                  isEnabled: true,
                }),
              });
              setAdTitleEn('');
              setAdTitleAr('');
              setAdProvider('');
              loadTab();
            }}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <input
              type="text"
              required
              placeholder="Ad Title (EN)"
              value={adTitleEn}
              onChange={(e) => setAdTitleEn(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Ad Title (AR)"
              value={adTitleAr}
              onChange={(e) => setAdTitleAr(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Sponsor / Provider"
              value={adProvider}
              onChange={(e) => setAdProvider(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Image URL"
              value={adImageUrl}
              onChange={(e) => setAdImageUrl(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Target URL"
              value={adTargetUrl}
              onChange={(e) => setAdTargetUrl(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            />
            <button type="submit" className="min-h-[40px] rounded-lg bg-emerald-600 text-white text-xs font-semibold">
              Add Placement
            </button>
          </form>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {adsList.map((ad) => (
              <div key={ad.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold">{ad.titleEn}</div>
                  <div className="text-slate-500 font-mono-num">
                    {ad.providerName} · {ad.placement} · {ad.clicks} clicks
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/ads/${ad.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isEnabled: !ad.isEnabled }),
                      });
                      loadTab();
                    }}
                    className="font-semibold text-emerald-500"
                  >
                    {ad.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/ads/${ad.id}`, { method: 'DELETE' });
                      loadTab();
                    }}
                    className="text-red-500"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SETTINGS & STREAM REPORTS TAB */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold">Platform Policies</h2>
            <label className="flex items-center justify-between text-xs">
              <span>Require Email Verification Before Live Streaming</span>
              <input
                type="checkbox"
                checked={settings.require_email_verification !== 'false'}
                onChange={async (e) => {
                  const val = String(e.target.checked);
                  await apiFetch('/api/admin/settings', {
                    method: 'PATCH',
                    body: JSON.stringify({ require_email_verification: val }),
                  });
                  setSettings({ ...settings, require_email_verification: val });
                }}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>Auto-Approve User Comments</span>
              <input
                type="checkbox"
                checked={settings.comment_auto_approve !== 'false'}
                onChange={async (e) => {
                  const val = String(e.target.checked);
                  await apiFetch('/api/admin/settings', {
                    method: 'PATCH',
                    body: JSON.stringify({ comment_auto_approve: val }),
                  });
                  setSettings({ ...settings, comment_auto_approve: val });
                }}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>

            <hr className="border-slate-200 dark:border-slate-800" />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/notifications/broadcast', {
                  method: 'POST',
                  body: JSON.stringify({
                    type: 'platform',
                    titleEn: bcTitleEn,
                    titleAr: bcTitleAr,
                    messageEn: bcMsgEn,
                    messageAr: bcMsgAr,
                  }),
                });
                setBcTitleEn('');
                setBcTitleAr('');
                setBcMsgEn('');
                setBcMsgAr('');
                setStatusNotice('Broadcast notification pushed via WebSocket.');
              }}
              className="space-y-2.5"
            >
              <h3 className="text-xs font-bold">{t.admin.broadcastNotice}</h3>
              <input
                type="text"
                required
                placeholder="Title (EN)"
                value={bcTitleEn}
                onChange={(e) => setBcTitleEn(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Title (AR)"
                value={bcTitleAr}
                onChange={(e) => setBcTitleAr(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Message (EN)"
                value={bcMsgEn}
                onChange={(e) => setBcMsgEn(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Message (AR)"
                value={bcMsgAr}
                onChange={(e) => setBcMsgAr(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                {t.admin.broadcastNotice}
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold">Stream Reports & Contact Inbox</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {reports.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">
                      {r.channelNameEn} · {r.issueType}
                    </div>
                    <div className="text-slate-500">{r.details}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reports/${r.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: r.status === 'resolved' ? 'open' : 'resolved' }),
                      });
                      loadTab();
                    }}
                    className={`font-semibold ${r.status === 'resolved' ? 'text-emerald-500' : 'text-amber-500'}`}
                  >
                    {r.status}
                  </button>
                </div>
              ))}
              {contactMessages.map((m) => (
                <div key={m.id} className="py-2.5">
                  <div className="font-semibold">
                    {m.name} ({m.email}) — {m.subject}
                  </div>
                  <div className="text-slate-500">{m.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
