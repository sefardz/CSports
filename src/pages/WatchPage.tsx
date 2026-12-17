import { Flag, Heart, Lock, MailWarning, Send, Share2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { ChannelCard, formatViews } from '../components/ChannelCard.tsx';
import { ShakaVideoPlayer } from '../components/ShakaVideoPlayer.tsx';
import { type ChannelItem, useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/api.ts';

interface CommentRow {
  id: number;
  body: string;
  createdAt: string;
  authorName: string;
  authorRole: string;
}

interface AdItem {
  id: number;
  titleEn: string;
  titleAr: string;
  placement: string;
  imageUrl: string;
  targetUrl: string;
  providerName: string;
}

export function WatchPage({
  mode,
  slug,
  onNavigate,
  onOpenAuth,
}: {
  mode: 'channel' | 'content';
  slug: string;
  onNavigate: (hash: string) => void;
  onOpenAuth: () => void;
}) {
  const { lang, t, user, favoritesSet, toggleFavorite, lastWsEvent } = useApp();
  const [loading, setLoading] = useState(true);
  const [channel, setChannel] = useState<ChannelItem | null>(null);
  const [recommended, setRecommended] = useState<ChannelItem[]>([]);
  const [contentMeta, setContentMeta] = useState<{
    id: number;
    titleEn: string;
    titleAr: string;
    descriptionEn: string;
    descriptionAr: string;
    thumbnailUrl: string;
    streamUrl: string;
    streamFormat: string;
    qualityLabel: string;
    durationSeconds: number;
    categoryNameEn: string;
    categoryNameAr: string;
    contentType: string;
  } | null>(null);

  const [streamAuth, setStreamAuth] = useState<{
    streamUrl: string;
    streamFormat: string;
    drmType?: string;
    drmLicenseUrl?: string | null;
  } | null>(null);
  const [gateError, setGateError] = useState<'auth_required' | 'verify_required' | 'offline' | null>(null);
  const [cinemaMode, setCinemaMode] = useState(false);

  // Comments
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentNotice, setCommentNotice] = useState('');

  // Share & Report
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [issueType, setIssueType] = useState('buffering');
  const [issueDetails, setIssueDetails] = useState('');
  const [reportSent, setReportSent] = useState(false);

  // Optional Admin-controlled sidebar Ad
  const [sidebarAd, setSidebarAd] = useState<AdItem | null>(null);

  const loadComments = useCallback(async (targetId: number) => {
    try {
      const q = mode === 'channel' ? `channelId=${targetId}` : `contentId=${targetId}`;
      const res = await apiFetch<{ comments?: CommentRow[] }>(`/api/comments?${q}`);
      setComments(Array.isArray(res?.comments) ? res.comments : []);
    } catch {
      // ignore
    }
  }, [mode]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setStreamAuth(null);
    setGateError(null);
    setReportSent(false);

    async function load() {
      try {
        // Fetch public ads config
        apiFetch<{ adsEnabled?: boolean; ads?: AdItem[] }>('/api/public/config')
          .then((cfg) => {
            if (!active) return;
            const ads = Array.isArray(cfg?.ads) ? cfg.ads : [];
            if (cfg?.adsEnabled && ads.length > 0) {
              setSidebarAd(ads.find((a) => a.placement === 'sidebar_card') || ads[0]);
            } else {
              setSidebarAd(null);
            }
          })
          .catch(() => {});

        if (mode === 'channel') {
          const detail = await apiFetch<{ channel?: ChannelItem; recommended?: ChannelItem[] }>(
            `/api/channels/${slug}`,
          );
          if (!active || !detail?.channel) return;
          setChannel(detail.channel);
          setRecommended(Array.isArray(detail.recommended) ? detail.recommended : []);
          loadComments(detail.channel.id);

          if (!user) {
            setGateError('auth_required');
          } else {
            try {
              const stream = await apiFetch<{
                streamUrl: string;
                streamFormat: string;
                drmType: string;
                drmLicenseUrl: string | null;
              }>(`/api/channels/${slug}/stream`);
              if (!active) return;
              setStreamAuth(stream);
            } catch (err) {
              const e = err as Error & { code?: string };
              if (e.code === 'EMAIL_VERIFICATION_REQUIRED') setGateError('verify_required');
              else if (e.code === 'STREAM_OFFLINE') setGateError('offline');
              else setGateError('auth_required');
            }
          }
        } else {
          // Content mode (replay/highlight)
          if (!user) {
            const list = await apiFetch<{ items?: Array<typeof contentMeta> }>(`/api/content?limit=40`);
            const items = Array.isArray(list?.items) ? list.items : [];
            const found = items.find((i) => (i as unknown as { slug?: string })?.slug === slug) || null;
            if (active && found) {
              setContentMeta(found);
              loadComments(found.id);
            }
            setGateError('auth_required');
          } else {
            try {
              const res = await apiFetch<{ content: NonNullable<typeof contentMeta> }>(
                `/api/content/${slug}/stream`,
              );
              if (!active || !res?.content) return;
              setContentMeta(res.content);
              setStreamAuth({
                streamUrl: res.content.streamUrl,
                streamFormat: res.content.streamFormat,
              });
              loadComments(res.content.id);
            } catch (err) {
              const e = err as Error & { code?: string };
              if (e.code === 'EMAIL_VERIFICATION_REQUIRED') setGateError('verify_required');
              else setGateError('auth_required');
            }
          }
        }
      } catch {
        // Channel not found
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [mode, slug, user, loadComments]);

  // Listen to WebSocket live comments & moderation updates
  useEffect(() => {
    if (!lastWsEvent) return;
    if (lastWsEvent.type === 'comment:created') {
      const targetId = mode === 'channel' ? channel?.id : contentMeta?.id;
      const evTarget =
        mode === 'channel' ? lastWsEvent.data.channelId : lastWsEvent.data.contentId;
      if (targetId && evTarget === targetId) {
        const incoming = lastWsEvent.data as unknown as CommentRow;
        setComments((prev) => (prev.some((c) => c.id === incoming.id) ? prev : [incoming, ...prev]));
      }
    } else if (lastWsEvent.type === 'comment:moderated') {
      const targetId = mode === 'channel' ? channel?.id : contentMeta?.id;
      if (targetId) loadComments(targetId);
    }
  }, [lastWsEvent, mode, channel?.id, contentMeta?.id, loadComments]);

  const handleProgress = useCallback(
    (progressSeconds: number, durationSeconds: number) => {
      if (!user) return;
      apiFetch('/api/history', {
        method: 'POST',
        body: JSON.stringify({
          channelId: mode === 'channel' ? channel?.id : undefined,
          contentId: mode === 'content' ? contentMeta?.id : undefined,
          progressSeconds,
          durationSeconds,
        }),
      }).catch(() => {});
    },
    [user, mode, channel?.id, contentMeta?.id],
  );

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setCommentNotice('');
    try {
      const res = await apiFetch<{ comment: CommentRow & { status: string } }>('/api/comments', {
        method: 'POST',
        body: JSON.stringify({
          channelId: mode === 'channel' ? channel?.id : undefined,
          contentId: mode === 'content' ? contentMeta?.id : undefined,
          body: commentText,
        }),
      });
      setCommentText('');
      if (res.comment.status === 'pending') {
        setCommentNotice(
          lang === 'ar'
            ? 'تم إرسال تعليقك وهو بانتظار موافقة المشرف.'
            : 'Your comment was submitted and is awaiting moderator approval.',
        );
      } else {
        setComments((prev) => (prev.some((c) => c.id === res.comment.id) ? prev : [res.comment, ...prev]));
      }
    } catch (err) {
      setCommentNotice(err instanceof Error ? err.message : 'Unable to post comment');
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel) return;
    try {
      await apiFetch(`/api/channels/${channel.slug}/report`, {
        method: 'POST',
        body: JSON.stringify({ issueType, details: issueDetails }),
      });
      setReportSent(true);
      setReportOpen(false);
      setIssueDetails('');
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="aspect-video w-full rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  const title =
    mode === 'channel'
      ? channel
        ? lang === 'ar'
          ? channel.nameAr
          : channel.nameEn
        : ''
      : contentMeta
        ? lang === 'ar'
          ? contentMeta.titleAr
          : contentMeta.titleEn
        : '';

  const desc =
    mode === 'channel'
      ? channel
        ? lang === 'ar'
          ? channel.descriptionAr
          : channel.descriptionEn
        : ''
      : contentMeta
        ? lang === 'ar'
          ? contentMeta.descriptionAr
          : contentMeta.descriptionEn
        : '';

  const isFav = channel ? favoritesSet.has(channel.id) : false;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className={`grid gap-8 ${cinemaMode ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
        {/* Main Player + Info + Comments */}
        <div className={cinemaMode ? 'w-full' : 'lg:col-span-8 space-y-6'}>
          {streamAuth ? (
            <ShakaVideoPlayer
              streamUrl={streamAuth.streamUrl}
              streamFormat={streamAuth.streamFormat}
              drmType={streamAuth.drmType}
              drmLicenseUrl={streamAuth.drmLicenseUrl}
              posterUrl={channel?.thumbnailUrl || contentMeta?.thumbnailUrl}
              isLive={mode === 'channel' ? Boolean(channel?.isLive) : false}
              cinemaMode={cinemaMode}
              onToggleCinema={() => setCinemaMode((v) => !v)}
              onProgress={handleProgress}
            />
          ) : (
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-6 text-center gap-4">
              {(channel?.thumbnailUrl || contentMeta?.thumbnailUrl) && (
                <img
                  src={channel?.thumbnailUrl || contentMeta?.thumbnailUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-20"
                />
              )}
              <div className="relative z-10 max-w-md space-y-4">
                {gateError === 'verify_required' ? (
                  <>
                    <MailWarning className="w-11 h-11 text-amber-400 mx-auto" />
                    <h2 className="text-lg font-bold text-white">{t.player.verifyRequiredTitle}</h2>
                    <p className="text-sm text-slate-300">{t.player.verifyRequiredDesc}</p>
                    <button
                      type="button"
                      onClick={() => onNavigate('#/account')}
                      className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
                    >
                      {t.player.goToVerify}
                    </button>
                  </>
                ) : gateError === 'offline' ? (
                  <>
                    <h2 className="text-lg font-bold text-white">{t.catalog.statusOffline}</h2>
                    <p className="text-sm text-slate-300">{t.player.streamUnavailable}</p>
                  </>
                ) : (
                  <>
                    <Lock className="w-11 h-11 text-emerald-400 mx-auto" />
                    <h2 className="text-lg font-bold text-white">{t.player.signInRequiredTitle}</h2>
                    <p className="text-sm text-slate-300">{t.player.signInRequiredDesc}</p>
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
                    >
                      {t.nav.signIn}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Channel / Content Metadata Below Player */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {channel && (
                  <img
                    src={channel.logoUrl}
                    alt={title}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl bg-slate-950 border border-slate-700 shrink-0"
                  />
                )}
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {channel ? (
                      <>
                        <span>{lang === 'ar' ? channel.categoryNameAr : channel.categoryNameEn}</span>
                        <span aria-hidden="true">·</span>
                        <span>{channel.qualityLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{(channel.streamFormat || 'hls').toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span className={channel.isLive ? 'text-red-500 font-semibold' : ''}>
                          {channel.isLive ? t.hero.liveLabel : t.catalog.statusOffline}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{formatViews(channel.viewCount, lang)}</span>
                      </>
                    ) : contentMeta ? (
                      <>
                        <span>{lang === 'ar' ? contentMeta.categoryNameAr : contentMeta.categoryNameEn}</span>
                        <span aria-hidden="true">·</span>
                        <span>{contentMeta.qualityLabel}</span>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {channel && user && (
                  <button
                    type="button"
                    onClick={() => toggleFavorite(channel.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isFav
                        ? 'border-red-500/40 bg-red-500/10 text-red-500'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                    <span>{isFav ? t.player.removeFavorite : t.player.addFavorite}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleShare}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>{copied ? t.player.copiedLink : t.player.shareChannel}</span>
                </button>

                {channel && (
                  <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Flag className="w-4 h-4" />
                    <span>{t.player.reportProblem}</span>
                  </button>
                )}
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>

            {channel && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">{t.player.format}</div>
                  <div className="font-mono-num font-semibold mt-0.5">{(channel.streamFormat || 'hls').toUpperCase()}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t.player.quality}</div>
                  <div className="font-semibold mt-0.5">{channel.qualityLabel}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t.player.country}</div>
                  <div className="font-semibold mt-0.5">{channel.country}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t.player.provider}</div>
                  <div className="font-semibold mt-0.5 truncate">{channel.sourceProvider}</div>
                </div>
              </div>
            )}

            {reportSent && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-400">
                {t.player.reportSent}
              </div>
            )}

            {reportOpen && (
              <form onSubmit={handleReportSubmit} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    value={issueType}
                    onChange={(e) => setIssueType(e.target.value)}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="buffering">Buffering / Playback Stutter</option>
                    <option value="offline">Stream Offline / Not Loading</option>
                    <option value="audio">Audio / Sync Issue</option>
                    <option value="quality">Low Video Quality</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={issueDetails}
                    onChange={(e) => setIssueDetails(e.target.value)}
                    placeholder={lang === 'ar' ? 'اشرح المشكلة باختصار...' : 'Briefly describe the streaming issue...'}
                    className="flex-1 min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    {lang === 'ar' ? 'إرسال البلاغ' : 'Submit Report'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Moderated Live Comments */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.player.commentsTitle}</h2>

            {user ? (
              <form onSubmit={handlePostComment} className="flex gap-2.5">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={t.player.commentPlaceholder}
                  className="flex-1 min-h-[42px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.player.postComment}</span>
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                {t.player.signInToComment}
              </button>
            )}

            {commentNotice && <p className="text-xs text-emerald-500">{commentNotice}</p>}

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {comments.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">{t.player.noComments}</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="py-3 space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{c.authorName}</span>
                      {c.authorRole === 'admin' && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Admin</span>
                      )}
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-500 font-mono-num">
                        {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{c.body}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Sidebar Recommended Channels & Optional Admin Ad */}
        {!cinemaMode && (
          <aside className="lg:col-span-4 space-y-5">
            {sidebarAd && (
              <a
                href={
                  /^(https?:\/\/|\/(?!\/)|#\/)/i.test((sidebarAd.targetUrl || '').trim())
                    ? sidebarAd.targetUrl.trim()
                    : '#/'
                }
                rel="noopener noreferrer"
                onClick={() => {
                  apiFetch(`/api/ads/${sidebarAd.id}/click`, { method: 'POST' }).catch(() => {});
                }}
                className="block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-emerald-500/50 transition-colors"
              >
                <div className="aspect-[16/7] relative">
                  <img
                    src={sidebarAd.imageUrl}
                    alt={lang === 'ar' ? sidebarAd.titleAr : sidebarAd.titleEn}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute bottom-2.5 inset-x-3 text-white">
                    <div className="text-[11px] text-slate-300">{sidebarAd.providerName}</div>
                    <div className="text-sm font-semibold">
                      {lang === 'ar' ? sidebarAd.titleAr : sidebarAd.titleEn}
                    </div>
                  </div>
                </div>
              </a>
            )}

            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t.sections.recommended}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                {(Array.isArray(recommended) ? recommended : []).slice(0, 6).map((ch) => (
                  <ChannelCard key={ch.id} channel={ch} onSelect={(s) => onNavigate(`#/watch/${s}`)} />
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
