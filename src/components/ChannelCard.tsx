import { Heart, Play } from 'lucide-react';
import { type ChannelItem, type ContentItem, useApp } from '../context/AppContext.tsx';

export function formatViews(views: number, _lang: 'ar' | 'en'): string {
  const safeViews = Number.isFinite(Number(views)) ? Number(views) : 0;
  if (safeViews >= 1000000) {
    return `${(safeViews / 1000000).toFixed(1)}M`;
  }
  if (safeViews >= 1000) {
    return `${Math.round(safeViews / 1000)}K`;
  }
  return `${safeViews}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function ChannelCard({
  channel,
  onSelect,
}: {
  channel: ChannelItem;
  onSelect: (slug: string) => void;
}) {
  const { lang, t, user, favoritesSet, toggleFavorite } = useApp();
  const isFav = favoritesSet.has(channel.id);
  const title = lang === 'ar' ? channel.nameAr : channel.nameEn;
  const catName = lang === 'ar' ? channel.categoryNameAr : channel.categoryNameEn;

  return (
    <article className="group relative flex flex-col bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800/80 rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(channel.slug)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(channel.slug);
          }
        }}
        className="relative aspect-video bg-slate-900 overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
      >
        <img
          src={channel.thumbnailUrl}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-85 group-hover:scale-[1.03] transition-transform duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/20" />

        {/* Top Row: Live Status & Logo */}
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
          {channel.isLive ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-bold tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
              {t.hero.liveLabel}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded bg-slate-900/80 text-slate-200 text-[11px] font-semibold">
              {t.catalog.statusOffline}
            </span>
          )}

          <span className="font-mono-num text-[11px] font-semibold text-white/90 bg-black/50 px-2 py-0.5 rounded">
            {channel.qualityLabel}
          </span>
        </div>

        {/* Center Play Affordance */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-12 h-12 rounded-full bg-emerald-600/95 text-white flex items-center justify-center shadow-lg">
            <Play className="w-5 h-5 fill-current ms-0.5" />
          </div>
        </div>

        {/* Bottom Logo Overlay */}
        <div className="absolute bottom-3 inset-x-3 flex items-center gap-2.5">
          <img
            src={channel.logoUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg object-cover bg-slate-950 border border-white/15 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white truncate">{title}</h3>
          </div>
        </div>
      </div>

      <div className="px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
          <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{catName}</span>
          <span aria-hidden="true">·</span>
          <span>{channel.country}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{formatViews(channel.viewCount, lang)}</span>
        </div>

        {user && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(channel.id);
            }}
            aria-label={isFav ? t.player.removeFavorite : t.player.addFavorite}
            className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg transition-colors ${
              isFav
                ? 'text-red-500 bg-red-500/10'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>
    </article>
  );
}

export function ContentCard({
  item,
  onSelect,
}: {
  item: ContentItem;
  onSelect: (slug: string) => void;
}) {
  const { lang, t } = useApp();
  const title = lang === 'ar' ? item.titleAr : item.titleEn;
  const catName = lang === 'ar' ? item.categoryNameAr : item.categoryNameEn;

  return (
    <article
      onClick={() => onSelect(item.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item.slug);
        }
      }}
      className="group flex flex-col bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800/80 rounded-xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
      <div className="relative aspect-video bg-slate-900 overflow-hidden">
        <img
          src={item.thumbnailUrl}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-90 group-hover:scale-[1.03] transition-transform duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
        <div className="absolute top-3 inset-x-3 flex items-center justify-between">
          <span className="px-2 py-0.5 rounded bg-slate-900/85 text-white text-[11px] font-semibold">
            {item.contentType === 'replay' ? t.hero.replayLabel : t.nav.highlights}
          </span>
          <span className="font-mono-num text-[11px] text-white bg-black/65 px-2 py-0.5 rounded">
            {formatDuration(item.durationSeconds)}
          </span>
        </div>
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-11 h-11 rounded-full bg-emerald-600/95 text-white flex items-center justify-center shadow-lg">
            <Play className="w-5 h-5 fill-current ms-0.5" />
          </div>
        </div>
      </div>
      <div className="p-3.5 flex flex-col gap-1.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">{title}</h3>
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span>{catName}</span>
          <span aria-hidden="true">·</span>
          <span>{item.qualityLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{formatViews(item.viewCount, lang)}</span>
        </div>
      </div>
    </article>
  );
}
