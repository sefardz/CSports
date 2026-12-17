import { ChevronLeft, ChevronRight, Play, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ChannelCard, ContentCard } from '../components/ChannelCard.tsx';
import { type ChannelItem, type ContentItem, useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';

interface HistoryItem {
  id: number;
  channelId: number | null;
  contentId: number | null;
  progressSeconds: number;
  durationSeconds: number;
  channelSlug: string | null;
  channelNameEn: string | null;
  channelNameAr: string | null;
  channelThumb: string | null;
  contentSlug: string | null;
  contentTitleEn: string | null;
  contentTitleAr: string | null;
  contentThumb: string | null;
}

export function HomePage({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const { lang, t, categories, user } = useApp();
  const [liveChannels, setLiveChannels] = useState<ChannelItem[]>([]);
  const [featuredChannels, setFeaturedChannels] = useState<ChannelItem[]>([]);
  const [mostWatched, setMostWatched] = useState<ChannelItem[]>([]);
  const [recentChannels, setRecentChannels] = useState<ChannelItem[]>([]);
  const [highlights, setHighlights] = useState<ContentItem[]>([]);
  const [continueWatching, setContinueWatching] = useState<HistoryItem[]>([]);
  const [heroIdx, setHeroIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadHome = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [liveRes, featRes, watchRes, recentRes, highRes] = await Promise.all([
        apiFetch<{ channels?: ChannelItem[] }>('/api/channels?status=live&sort=live_first&limit=8'),
        apiFetch<{ channels?: ChannelItem[] }>('/api/channels?featured=true&limit=8'),
        apiFetch<{ channels?: ChannelItem[] }>('/api/channels?sort=most_watched&limit=8'),
        apiFetch<{ channels?: ChannelItem[] }>('/api/channels?sort=recent&limit=4'),
        apiFetch<{ items?: ContentItem[] }>('/api/content?type=highlight&limit=4'),
      ]);
      setLiveChannels(Array.isArray(liveRes?.channels) ? liveRes.channels : []);
      setFeaturedChannels(Array.isArray(featRes?.channels) ? featRes.channels : []);
      setMostWatched(Array.isArray(watchRes?.channels) ? watchRes.channels : []);
      setRecentChannels(Array.isArray(recentRes?.channels) ? recentRes.channels : []);
      setHighlights(Array.isArray(highRes?.items) ? highRes.items : []);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  useEffect(() => {
    if (!user) {
      setContinueWatching([]);
      return;
    }
    let active = true;
    apiFetch<{ history?: HistoryItem[] }>('/api/history')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.history) ? res.history : [];
        setContinueWatching(list.filter((h) => (h?.progressSeconds ?? 0) > 0).slice(0, 4));
      })
      .catch(() => {
        if (active) setContinueWatching([]);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const safeCategories = Array.isArray(categories) ? categories : [];
  const safeFeatured = Array.isArray(featuredChannels) ? featuredChannels : [];
  const safeLive = Array.isArray(liveChannels) ? liveChannels : [];
  const safeMostWatched = Array.isArray(mostWatched) ? mostWatched : [];
  const safeRecent = Array.isArray(recentChannels) ? recentChannels : [];
  const safeHighlights = Array.isArray(highlights) ? highlights : [];

  const heroSource = safeFeatured.length > 0 ? safeFeatured : safeLive;
  const heroSlides = heroSource.slice(0, 4);

  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % heroSlides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length]);

  const currentHero = heroSlides[heroIdx] ?? heroSlides[0];

  return (
    <div className="space-y-14 pb-12">
      {/* Dynamic Hero Carousel */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {loading ? (
          <div className="h-[380px] sm:h-[460px] rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        ) : !currentHero ? (
          <div className="h-[300px] sm:h-[360px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col items-center justify-center p-6 text-center gap-4">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {t.brand}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md">
              {loadFailed
                ? lang === 'ar'
                  ? 'تعذر تحميل القنوات مؤقتاً. يرجى المحاولة مرة أخرى.'
                  : 'Unable to load channels right now. Please try again.'
                : lang === 'ar'
                  ? 'استكشف القنوات الرياضية المباشرة والملخصات.'
                  : 'Explore authorized live sports channels and match highlights.'}
            </p>
            <button
              type="button"
              onClick={loadHome}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{lang === 'ar' ? 'تحديث القنوات' : 'Refresh Channels'}</span>
            </button>
          </div>
        ) : (
          <div className="relative h-[380px] sm:h-[480px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
            <img
              src={currentHero.thumbnailUrl}
              alt={lang === 'ar' ? currentHero.nameAr : currentHero.nameEn}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-80 transition-opacity duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />

            <div className="absolute inset-0 p-6 sm:p-10 lg:p-12 flex flex-col justify-end max-w-2xl space-y-4">
              <div className="flex items-center gap-2.5 text-xs font-medium text-emerald-400">
                <span>{t.hero.kicker}</span>
                <span aria-hidden="true">·</span>
                <span className="text-white">
                  {lang === 'ar' ? currentHero.categoryNameAr : currentHero.categoryNameEn}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-slate-200">{currentHero.qualityLabel}</span>
              </div>

              <h1
                className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight leading-tight"
                style={{ textWrap: 'balance' }}
              >
                {lang === 'ar' ? currentHero.nameAr : currentHero.nameEn}
              </h1>

              <p className="text-sm sm:text-base text-slate-200 line-clamp-2 max-w-xl">
                {lang === 'ar' ? currentHero.descriptionAr : currentHero.descriptionEn}
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate(`#/watch/${currentHero.slug}`)}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t.hero.watchNow}</span>
                </button>
              </div>
            </div>

            {/* Carousel Controls */}
            {heroSlides.length > 1 && (
              <div className="absolute bottom-6 end-6 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHeroIdx((i) => (i - 1 + heroSlides.length) % heroSlides.length)}
                  aria-label="Previous Slide"
                  className="min-h-[40px] min-w-[40px] rounded-lg bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center border border-white/15"
                >
                  {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>
                <div className="flex items-center gap-1.5 px-2">
                  {heroSlides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setHeroIdx(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === heroIdx ? 'w-6 bg-emerald-500' : 'w-2 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setHeroIdx((i) => (i + 1) % heroSlides.length)}
                  aria-label="Next Slide"
                  className="min-h-[40px] min-w-[40px] rounded-lg bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center border border-white/15"
                >
                  {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Continue Watching (Logged in users with progress) */}
      {continueWatching.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.sections.continueWatching}</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {continueWatching.map((item) => {
              const targetHash = item.channelSlug
                ? `#/watch/${item.channelSlug}`
                : `#/content/${item.contentSlug}`;
              const title = item.channelSlug
                ? lang === 'ar'
                  ? item.channelNameAr
                  : item.channelNameEn
                : lang === 'ar'
                  ? item.contentTitleAr
                  : item.contentTitleEn;
              const thumb = item.channelThumb || item.contentThumb || '';
              const pct =
                item.durationSeconds > 0
                  ? Math.min(100, Math.round((item.progressSeconds / item.durationSeconds) * 100))
                  : 40;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(targetHash)}
                  className="text-start bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-emerald-500/60 transition-colors"
                >
                  <div className="relative aspect-video bg-slate-900">
                    <img src={thumb} alt={title || ''} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-slate-700">
                      <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="p-3 text-sm font-semibold truncate">{title}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 1. Live Now */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">{t.sections.liveNow}</h2>
          <button
            type="button"
            onClick={() => onNavigate('#/live')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            {t.sections.viewAll}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {safeLive.slice(0, 8).map((ch) => (
            <ChannelCard key={ch.id} channel={ch} onSelect={(slug) => onNavigate(`#/watch/${slug}`)} />
          ))}
        </div>
      </section>

      {/* 2. Featured Channels Carousel */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.sections.featuredChannels}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('#/search')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            {t.sections.viewAll}
          </button>
        </div>
        <div className="flex gap-5 overflow-x-auto no-scrollbar pb-2 snap-x">
          {safeFeatured.map((ch) => (
            <div key={ch.id} className="w-[280px] sm:w-[310px] shrink-0 snap-start">
              <ChannelCard channel={ch} onSelect={(slug) => onNavigate(`#/watch/${slug}`)} />
            </div>
          ))}
        </div>
      </section>

      {/* 5. Sports Categories Visual Cards */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.sections.sportsCategories}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('#/categories')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            {t.sections.viewAll}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {safeCategories.slice(0, 4).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate(`#/categories/${cat.slug}`)}
              className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 text-start"
            >
              <img
                src={cat.imageUrl}
                alt={lang === 'ar' ? cat.nameAr : cat.nameEn}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
              <div className="absolute bottom-4 inset-x-4 text-white space-y-1">
                <h3 className="text-lg font-bold">{lang === 'ar' ? cat.nameAr : cat.nameEn}</h3>
                <p className="text-xs text-slate-200 font-mono-num">
                  {cat.channelCount} {t.catalog.channelsCount} · {cat.liveCount} {t.hero.liveLabel}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Most Watched */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.sections.mostWatched}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('#/search')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            {t.sections.viewAll}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {safeMostWatched.slice(0, 4).map((ch) => (
            <ChannelCard key={ch.id} channel={ch} onSelect={(slug) => onNavigate(`#/watch/${slug}`)} />
          ))}
        </div>
      </section>

      {/* 4. Recently Added */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.sections.recentlyAdded}
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {safeRecent.map((ch) => (
            <ChannelCard key={ch.id} channel={ch} onSelect={(slug) => onNavigate(`#/watch/${slug}`)} />
          ))}
        </div>
      </section>

      {/* 6. Sports Highlights */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.sections.sportsHighlights}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('#/highlights')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            {t.sections.viewAll}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {safeHighlights.map((item) => (
            <ContentCard key={item.id} item={item} onSelect={(slug) => onNavigate(`#/content/${slug}`)} />
          ))}
        </div>
      </section>
    </div>
  );
}
