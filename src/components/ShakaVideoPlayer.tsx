import {
  AlertTriangle,
  Maximize,
  Minimize,
  MonitorPlay,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import shaka from 'shaka-player';
import { useApp } from '../context/AppContext.tsx';
import { formatDuration } from './ChannelCard.tsx';

interface VariantOption {
  id: number;
  height: number;
  bandwidth: number;
  label: string;
}

interface ShakaVideoPlayerProps {
  streamUrl: string;
  streamFormat: string;
  drmType?: string;
  drmLicenseUrl?: string | null;
  posterUrl?: string;
  isLive?: boolean;
  initialTimeSeconds?: number;
  cinemaMode: boolean;
  onToggleCinema: () => void;
  onProgress?: (currentSeconds: number, durationSeconds: number) => void;
}

export function ShakaVideoPlayer({
  streamUrl,
  streamFormat,
  drmType = 'none',
  drmLicenseUrl,
  posterUrl,
  isLive = true,
  initialTimeSeconds = 0,
  cinemaMode,
  onToggleCinema,
  onProgress,
}: ShakaVideoPlayerProps) {
  const { t } = useApp();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<shaka.Player | null>(null);
  const playerCleanupRef = useRef<(() => void) | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectCountRef = useRef(0);
  const mountedRef = useRef(true);
  const volumeRef = useRef(0.9);
  const streamUnavailableMsgRef = useRef(t.player.streamUnavailable);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState<number | 'auto'>('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);

  useEffect(() => {
    streamUnavailableMsgRef.current = t.player.streamUnavailable;
  }, [t.player.streamUnavailable]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  const showControlsTemporarily = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (playing) {
        setControlsVisible(false);
        setQualityMenuOpen(false);
      }
    }, 3200);
  }, [playing]);

  const destroyCurrentPlayer = useCallback(async () => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (playerCleanupRef.current) {
      playerCleanupRef.current();
      playerCleanupRef.current = null;
    }
    if (playerRef.current) {
      const prevPlayer = playerRef.current;
      playerRef.current = null;
      await prevPlayer.destroy().catch(() => {});
    }
  }, []);

  const loadStream = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !streamUrl || !mountedRef.current) return;

    setErrorMsg(null);
    setBuffering(true);

    try {
      shaka.polyfill.installAll();
      await destroyCurrentPlayer();
      if (!mountedRef.current) return;

      if (shaka.Player.isBrowserSupported()) {
        const player = new shaka.Player();
        await player.attach(video);
        if (!mountedRef.current) {
          await player.destroy().catch(() => {});
          return;
        }
        playerRef.current = player;

        player.configure({
          abr: { enabled: true },
          streaming: {
            retryParameters: {
              maxAttempts: 4,
              baseDelay: 1000,
              backoffFactor: 2,
              fuzzFactor: 0.3,
              timeout: 15000,
            },
          },
        });

        if (drmType === 'widevine' && drmLicenseUrl) {
          player.configure({
            drm: {
              servers: { 'com.widevine.alpha': drmLicenseUrl },
            },
          });
        }

        const onBuffering = (ev: Event) => {
          if (!mountedRef.current) return;
          const bufEv = ev as unknown as { buffering: boolean };
          setBuffering(Boolean(bufEv.buffering));
        };

        const onPlayerError = () => {
          if (!mountedRef.current) return;
          if (reconnectCountRef.current < 2) {
            reconnectCountRef.current += 1;
            if (reconnectTimerRef.current !== null) {
              window.clearTimeout(reconnectTimerRef.current);
            }
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              if (mountedRef.current) {
                loadStream();
              }
            }, 2000 * reconnectCountRef.current);
          } else {
            setErrorMsg(streamUnavailableMsgRef.current);
            setBuffering(false);
          }
        };

        player.addEventListener('buffering', onBuffering);
        player.addEventListener('error', onPlayerError);
        playerCleanupRef.current = () => {
          player.removeEventListener('buffering', onBuffering);
          player.removeEventListener('error', onPlayerError);
        };

        await player.load(streamUrl);
        if (!mountedRef.current) return;
        reconnectCountRef.current = 0;

        // Gather unique height variants
        const tracks = player.getVariantTracks();
        const uniqueByHeight = new Map<number, VariantOption>();
        for (const tr of Array.isArray(tracks) ? tracks : []) {
          const h = tr.height || 0;
          if (h > 0 && !uniqueByHeight.has(h)) {
            uniqueByHeight.set(h, {
              id: tr.id,
              height: h,
              bandwidth: tr.bandwidth,
              label: `${h}p`,
            });
          }
        }
        const sorted = Array.from(uniqueByHeight.values()).sort((a, b) => b.height - a.height);
        setVariants(sorted);
        setSelectedVariantId('auto');
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = streamUrl;
      } else {
        setErrorMsg(streamUnavailableMsgRef.current);
        setBuffering(false);
        return;
      }

      if (!mountedRef.current) return;
      if (!isLive && initialTimeSeconds > 5 && video.duration > initialTimeSeconds) {
        video.currentTime = initialTimeSeconds;
      }

      video.volume = volumeRef.current;
      try {
        await video.play();
        if (!mountedRef.current) return;
        setPlaying(true);
        setAutoplayMutedNotice(false);
      } catch {
        // Respect browser autoplay policy: retry muted
        video.muted = true;
        if (!mountedRef.current) return;
        setMuted(true);
        try {
          await video.play();
          if (!mountedRef.current) return;
          setPlaying(true);
          setAutoplayMutedNotice(true);
        } catch {
          if (mountedRef.current) setPlaying(false);
        }
      }
      if (mountedRef.current) setBuffering(false);
    } catch {
      if (mountedRef.current) {
        setErrorMsg(streamUnavailableMsgRef.current);
        setBuffering(false);
      }
    }
  }, [destroyCurrentPlayer, drmLicenseUrl, drmType, initialTimeSeconds, isLive, streamUrl]);

  useEffect(() => {
    mountedRef.current = true;
    loadStream();
    return () => {
      mountedRef.current = false;
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      destroyCurrentPlayer();
    };
  }, [destroyCurrentPlayer, loadStream]);

  // Periodic progress reporting
  useEffect(() => {
    if (!onProgress) return;
    const interval = window.setInterval(() => {
      const v = videoRef.current;
      if (v && !v.paused) {
        onProgress(Math.floor(v.currentTime || 0), Math.floor(v.duration || 0));
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [onProgress]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = async () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      await v.play();
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
    showControlsTemporarily();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    setAutoplayMutedNotice(false);
  };

  const handleVolumeChange = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = val;
    v.muted = val === 0;
    setVolume(val);
    setMuted(val === 0);
    setAutoplayMutedNotice(false);
  };

  const selectQuality = (variantId: number | 'auto') => {
    const player = playerRef.current;
    if (!player) return;
    if (variantId === 'auto') {
      player.configure({ abr: { enabled: true } });
    } else {
      const track = player.getVariantTracks().find((tr: shaka.extern.Track) => tr.id === variantId);
      if (track) {
        player.configure({ abr: { enabled: false } });
        player.selectVariantTrack(track, true);
      }
    }
    setSelectedVariantId(variantId);
    setQualityMenuOpen(false);
  };

  const togglePip = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore unsupported PiP state
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      ref={containerRef}
      dir="ltr"
      onMouseMove={showControlsTemporarily}
      onTouchStart={showControlsTemporarily}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-slate-800 select-none group"
    >
      <video
        ref={videoRef}
        poster={posterUrl}
        playsInline
        onClick={togglePlay}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (!v) return;
          setCurrentTime(v.currentTime || 0);
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="w-full h-full object-contain bg-black cursor-pointer"
      />

      {/* Buffering indicator */}
      {buffering && !errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
          <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Unmute notice if browser blocked sound autoplay */}
      {autoplayMutedNotice && !errorMsg && (
        <button
          type="button"
          onClick={toggleMute}
          className="absolute top-4 left-4 z-20 px-3 py-1.5 rounded-lg bg-black/80 text-white text-xs font-semibold border border-white/20 flex items-center gap-1.5 hover:bg-black"
        >
          <VolumeX className="w-3.5 h-3.5 text-amber-400" />
          <span>Click to unmute</span>
        </button>
      )}

      {/* Stream Error Overlay */}
      {errorMsg && (
        <div className="absolute inset-0 z-30 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center gap-4">
          <AlertTriangle className="w-10 h-10 text-amber-400" />
          <p className="text-sm text-slate-200 max-w-md">{errorMsg}</p>
          <button
            type="button"
            onClick={() => {
              reconnectCountRef.current = 0;
              loadStream();
            }}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.player.reconnect}</span>
          </button>
        </div>
      )}

      {/* Controls Overlay */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-10 pb-3 px-4 transition-opacity duration-200 ${
          controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Seek bar for VOD / Replays / Highlights */}
        {!isLive && duration > 0 && (
          <div className="mb-2.5 flex items-center gap-3">
            <span className="font-mono-num text-[11px] text-slate-200">
              {formatDuration(Math.floor(currentTime))}
            </span>
            <input
              type="range"
              min={0}
              max={duration}
              value={currentTime}
              onChange={(e) => {
                const v = videoRef.current;
                if (v) v.currentTime = Number(e.target.value);
              }}
              className="flex-1 h-1.5 accent-emerald-500 cursor-pointer"
            />
            <span className="font-mono-num text-[11px] text-slate-300">
              {formatDuration(Math.floor(duration))}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          {/* Left Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors"
            >
              {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label="Mute"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="hidden sm:block w-20 h-1 accent-emerald-500 cursor-pointer"
                aria-label="Volume"
              />
            </div>

            {isLive && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                LIVE · {(streamFormat || 'hls').toUpperCase()}
              </span>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 relative">
            {/* Quality Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setQualityMenuOpen((v) => !v)}
                className="min-h-[40px] px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-white hover:bg-white/15 transition-colors"
              >
                <Settings className="w-4 h-4" />
                <span className="font-mono-num hidden sm:inline">
                  {selectedVariantId === 'auto'
                    ? 'Auto'
                    : variants.find((v) => v.id === selectedVariantId)?.label || 'Auto'}
                </span>
              </button>
              {qualityMenuOpen && (
                <div className="absolute bottom-12 right-0 w-40 bg-slate-900/95 border border-slate-700 rounded-lg p-1.5 shadow-xl text-xs text-white space-y-0.5">
                  <button
                    type="button"
                    onClick={() => selectQuality('auto')}
                    className={`w-full text-left px-2.5 py-1.5 rounded ${
                      selectedVariantId === 'auto' ? 'bg-emerald-600 font-semibold' : 'hover:bg-slate-800'
                    }`}
                  >
                    {t.player.qualityAuto}
                  </button>
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => selectQuality(v.id)}
                      className={`w-full text-left px-2.5 py-1.5 rounded font-mono-num ${
                        selectedVariantId === v.id ? 'bg-emerald-600 font-semibold' : 'hover:bg-slate-800'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {document.pictureInPictureEnabled && (
              <button
                type="button"
                onClick={togglePip}
                title={t.player.pip}
                aria-label={t.player.pip}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleCinema}
              title={t.player.cinemaMode}
              aria-label={t.player.cinemaMode}
              className={`hidden md:inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg transition-colors ${
                cinemaMode ? 'text-emerald-400 bg-white/15' : 'text-white hover:bg-white/15'
              }`}
            >
              <MonitorPlay className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={t.player.fullscreen}
              aria-label={t.player.fullscreen}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
