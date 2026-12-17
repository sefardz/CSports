import { Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ChannelCard, ContentCard } from '../components/ChannelCard.tsx';
import { type ChannelItem, type ContentItem, useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';

interface CatalogPageProps {
  mode: 'live' | 'categories' | 'replays' | 'highlights' | 'search';
  categorySlug?: string;
  onNavigate: (hash: string) => void;
}

export function CatalogPage({ mode, categorySlug, onNavigate }: CatalogPageProps) {
  const { lang, t, categories } = useApp();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(categorySlug || 'all');
  const [language, setLanguage] = useState('all');
  const [status, setStatus] = useState(mode === 'live' ? 'live' : 'all');
  const [quality, setQuality] = useState('all');
  const [sort, setSort] = useState(mode === 'live' ? 'live_first' : 'most_watched');

  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [suggested, setSuggested] = useState<ChannelItem[]>([]);
  const [contentItems, setContentItems] = useState<ContentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setSelectedCategory(categorySlug || 'all');
    if (mode === 'live') {
      setStatus('live');
      setSort('live_first');
    } else if (mode === 'search') {
      setStatus('all');
      setSort('most_watched');
    }
  }, [mode, categorySlug]);

  const isVodMode = mode === 'replays' || mode === 'highlights';

  const fetchBatch = useCallback(
    async (offsetVal: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        if (isVodMode) {
          const type = mode === 'replays' ? 'replay' : 'highlight';
          const params = new URLSearchParams({
            type,
            category: selectedCategory,
            q: query,
            limit: '12',
            offset: String(offsetVal),
          });
          const res = await apiFetch<{ items?: ContentItem[]; total?: number; hasMore?: boolean }>(
            `/api/content?${params.toString()}`,
          );
          const nextItems = Array.isArray(res?.items) ? res.items : [];
          setContentItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
          setTotal(Number(res?.total) || 0);
          setHasMore(Boolean(res?.hasMore));
        } else {
          const params = new URLSearchParams({
            q: query,
            category: selectedCategory,
            language,
            status,
            quality,
            sort,
            limit: '12',
            offset: String(offsetVal),
          });
          const res = await apiFetch<{ channels?: ChannelItem[]; total?: number; hasMore?: boolean }>(
            `/api/channels?${params.toString()}`,
          );
          const nextChannels = Array.isArray(res?.channels) ? res.channels : [];
          setChannels((prev) => (append ? [...prev, ...nextChannels] : nextChannels));
          setTotal(Number(res?.total) || 0);
          setHasMore(Boolean(res?.hasMore));

          if (!append && nextChannels.length === 0) {
            const fallback = await apiFetch<{ channels?: ChannelItem[] }>(
              '/api/channels?sort=most_watched&limit=4',
            );
            setSuggested(Array.isArray(fallback?.channels) ? fallback.channels : []);
          }
        }
      } catch {
        // handled cleanly
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [isVodMode, language, mode, quality, query, selectedCategory, sort, status],
  );

  // Instant search/filter effect with light debounce
  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchBatch(0, false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [fetchBatch]);

  const resetFilters = () => {
    setQuery('');
    setSelectedCategory('all');
    setLanguage('all');
    setStatus(mode === 'live' ? 'live' : 'all');
    setQuality('all');
    setSort('most_watched');
  };

  const pageTitle =
    mode === 'live'
      ? t.nav.live
      : mode === 'categories'
        ? t.sections.sportsCategories
        : mode === 'replays'
          ? t.nav.replays
          : mode === 'highlights'
            ? t.nav.highlights
            : t.nav.search;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
            {pageTitle}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
            {total} {t.catalog.channelsCount}
          </p>
        </div>
      </div>

      {/* Category Visual Cards when viewing Categories index */}
      {mode === 'categories' && !categorySlug && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCategory(cat.slug);
                onNavigate(`#/categories/${cat.slug}`);
              }}
              className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 text-start"
            >
              <img
                src={cat.imageUrl}
                alt={lang === 'ar' ? cat.nameAr : cat.nameEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
              <div className="absolute bottom-4 inset-x-4 text-white space-y-1">
                <h2 className="text-lg font-bold">{lang === 'ar' ? cat.nameAr : cat.nameEn}</h2>
                <p className="text-xs text-slate-200 line-clamp-2">
                  {lang === 'ar' ? cat.descriptionAr : cat.descriptionEn}
                </p>
                <div className="text-xs font-mono-num text-emerald-400 pt-1">
                  {cat.channelCount} {t.catalog.channelsCount} · {cat.liveCount} {t.hero.liveLabel}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.catalog.searchPlaceholder}
              className="w-full min-h-[42px] ps-10 pe-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
            >
              <option value="all">{t.catalog.allCategories}</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {lang === 'ar' ? c.nameAr : c.nameEn}
                </option>
              ))}
            </select>

            {!isVodMode && (
              <>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="all">{t.catalog.allLanguages}</option>
                  <option value="ar">{t.catalog.langAr}</option>
                  <option value="en">{t.catalog.langEn}</option>
                  <option value="multi">{t.catalog.langMulti}</option>
                </select>

                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="all">{t.catalog.allStatuses}</option>
                  <option value="live">{t.catalog.statusLive}</option>
                  <option value="offline">{t.catalog.statusOffline}</option>
                </select>

                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                  className="min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="all">{t.catalog.allQualities}</option>
                  <option value="4K UHD">4K UHD</option>
                  <option value="1080p HD">1080p HD</option>
                  <option value="720p HD">720p HD</option>
                </select>

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="most_watched">{t.catalog.sortMostWatched}</option>
                  <option value="recent">{t.catalog.sortRecent}</option>
                  <option value="alphabetical">{t.catalog.sortAlpha}</option>
                  <option value="live_first">{t.catalog.sortLiveFirst}</option>
                </select>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="aspect-video rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : isVodMode ? (
        contentItems.length === 0 ? (
          <div className="py-12 text-center space-y-4">
            <SlidersHorizontal className="w-8 h-8 text-slate-400 mx-auto" />
            <h2 className="text-lg font-bold">{t.catalog.noResultsTitle}</h2>
            <p className="text-sm text-slate-500">{t.catalog.noResultsDesc}</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
            >
              {t.catalog.resetFilters}
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {contentItems.map((item) => (
                <ContentCard key={item.id} item={item} onSelect={(s) => onNavigate(`#/content/${s}`)} />
              ))}
            </div>
            {hasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchBatch(contentItems.length, true)}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
                >
                  {loadingMore ? '...' : t.sections.loadMore}
                </button>
              </div>
            )}
          </div>
        )
      ) : channels.length === 0 ? (
        <div className="space-y-8">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.catalog.noResultsTitle}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.catalog.noResultsDesc}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              {t.catalog.resetFilters}
            </button>
          </div>

          {suggested.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-base font-bold">{t.catalog.suggestedChannels}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {suggested.map((ch) => (
                  <ChannelCard key={ch.id} channel={ch} onSelect={(s) => onNavigate(`#/watch/${s}`)} />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {channels.map((ch) => (
              <ChannelCard key={ch.id} channel={ch} onSelect={(s) => onNavigate(`#/watch/${s}`)} />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => fetchBatch(channels.length, true)}
                className="min-h-[44px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
              >
                {loadingMore ? '...' : t.sections.loadMore}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
