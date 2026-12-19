import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiFetch,
  getMemorySessionToken,
  setMemoryCsrfToken,
  setMemorySessionToken,
} from '../lib/api.ts';
import { type Lang, translations } from '../i18n/translations.ts';

export type Theme = 'dark' | 'light';

export interface UserProfile {
  id: number;
  uid: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  avatarUrl: string | null;
  role: 'admin' | 'user';
  status: 'active' | 'suspended' | 'deletion_requested';
  emailVerified: boolean;
  preferredLang: Lang;
  preferredTheme: Theme;
  country: string;
  canComment: boolean;
  isPrivate: boolean;
  createdAt: string;
}

export interface CategoryItem {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  imageUrl: string;
  channelCount: number;
  liveCount: number;
}

export interface ChannelItem {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  logoUrl: string;
  thumbnailUrl: string;
  categoryId: number;
  categorySlug: string;
  categoryNameEn: string;
  categoryNameAr: string;
  country: string;
  language: 'ar' | 'en' | 'multi';
  streamFormat: 'hls' | 'dash' | 'mp4';
  qualityLabel: string;
  isLive: boolean;
  isFeatured: boolean;
  viewCount: number;
  streamHealth: string;
  sourceProvider: string;
}

export interface ContentItem {
  id: number;
  slug: string;
  channelId: number | null;
  categoryId: number;
  categorySlug: string;
  categoryNameEn: string;
  categoryNameAr: string;
  contentType: 'replay' | 'highlight';
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  thumbnailUrl: string;
  streamFormat: string;
  durationSeconds: number;
  qualityLabel: string;
  isFeatured: boolean;
  viewCount: number;
  publishedAt: string;
}

export type InstallState = 'loading' | 'installed' | 'uninstalled' | 'unknown';

interface AppContextValue {
  lang: Lang;
  theme: Theme;
  t: (typeof translations)['ar'] | (typeof translations)['en'];
  user: UserProfile | null;
  hasAdmin: boolean;
  installed: boolean;
  installState: InstallState;
  installLoading: boolean;
  authLoading: boolean;
  favoritesSet: Set<number>;
  categories: CategoryItem[];
  wsConnected: boolean;
  lastWsEvent: { type: string; data: Record<string, unknown> } | null;
  setLang: (next: Lang) => void;
  setTheme: (next: Theme) => void;
  setInstalled: (next: boolean) => void;
  refreshMe: () => Promise<void>;
  refreshCategories: () => Promise<void>;
  logout: () => Promise<void>;
  toggleFavorite: (channelId: number) => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('csports_lang');
    return saved === 'en' ? 'en' : 'ar';
  });
  const [theme, setThemeState] = useState<Theme>(() => {
    const saved = localStorage.getItem('csports_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [installed, setInstalledState] = useState(false);
  const [installState, setInstallState] = useState<InstallState>('loading');
  const [installLoading, setInstallLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);

  const setInstalled = useCallback((next: boolean) => {
    setInstalledState(next);
    setInstallState(next ? 'installed' : 'uninstalled');
    setInstallLoading(false);
  }, []);
  const [favoritesSet, setFavoritesSet] = useState<Set<number>>(new Set());
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastWsEvent, setLastWsEvent] = useState<{ type: string; data: Record<string, unknown> } | null>(null);

  // Sync HTML attributes for RTL/LTR and Tailwind dark mode
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('csports_lang', lang);
  }, [lang]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('csports_theme', theme);
  }, [theme]);

  const loadFavorites = useCallback(async () => {
    try {
      const data = await apiFetch<{ favorites?: Array<{ id: number }> }>('/api/favorites');
      const list = Array.isArray(data?.favorites) ? data.favorites : [];
      setFavoritesSet(new Set(list.map((f) => f.id)));
    } catch {
      setFavoritesSet(new Set());
    }
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      const res = await apiFetch<{ categories?: CategoryItem[] }>('/api/categories');
      setCategories(Array.isArray(res?.categories) ? res.categories : []);
    } catch {
      setCategories([]);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<{
        installed?: boolean;
        user: UserProfile | null;
        hasAdmin: boolean;
        csrfToken?: string;
      }>('/api/auth/me');

      if (data?.csrfToken) {
        setMemoryCsrfToken(data.csrfToken);
      }
      const isInstalled = data?.installed === true;
      setInstalledState(isInstalled);
      setInstallState(isInstalled ? 'installed' : 'uninstalled');
      setHasAdmin(data?.hasAdmin !== false);

      if (!isInstalled) {
        setUser(null);
        setFavoritesSet(new Set());
        return;
      }

      setUser(data?.user ?? null);
      if (data?.user) {
        if (data.user.preferredLang === 'ar' || data.user.preferredLang === 'en') {
          setLangState(data.user.preferredLang);
        }
        if (data.user.preferredTheme === 'dark' || data.user.preferredTheme === 'light') {
          setThemeState(data.user.preferredTheme);
        }
        await loadFavorites();
      } else {
        setFavoritesSet(new Set());
      }
    } catch {
      setUser(null);
      setFavoritesSet(new Set());
      try {
        const status = await apiFetch<{ installed?: boolean; locked?: boolean }>('/api/install/status');
        if (status?.installed === true && status?.locked === true) {
          setInstalledState(true);
          setInstallState('installed');
        } else {
          setInstalledState(false);
          setInstallState('uninstalled');
        }
      } catch {
        setInstalledState(false);
        setInstallState('unknown');
      }
    } finally {
      setInstallLoading(false);
      setAuthLoading(false);
    }
  }, [loadFavorites]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    if (!installLoading && installed) {
      refreshCategories();
    }
  }, [installLoading, installed, refreshCategories]);

  // WebSocket live connection (enabled once installation is complete)
  useEffect(() => {
    if (typeof WebSocket === 'undefined' || installLoading || !installed) return;

    const MAX_RETRIES = 5;
    let ws: WebSocket | null = null;
    let timer: number | null = null;
    let attempt = 0;
    let closedByCleanup = false;

    const clearReconnectTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const cleanupSocket = () => {
      if (!ws) return;
      const socketToClose = ws;
      ws = null;
      socketToClose.onmessage = null;
      socketToClose.onerror = null;
      socketToClose.onclose = null;
      if (socketToClose.readyState === WebSocket.CONNECTING) {
        socketToClose.onopen = () => {
          try {
            socketToClose.close();
          } catch {
            // ignore
          }
        };
      } else {
        socketToClose.onopen = null;
        if (socketToClose.readyState === WebSocket.OPEN) {
          try {
            socketToClose.close();
          } catch {
            // ignore
          }
        }
      }
    };

    const scheduleReconnect = () => {
      if (closedByCleanup || timer !== null) return;
      if (document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return;
      }
      if (attempt >= MAX_RETRIES) {
        return;
      }
      const delay = Math.min(30000, 2000 * Math.pow(2, attempt)) + Math.floor(Math.random() * 500);
      attempt += 1;
      timer = window.setTimeout(() => {
        timer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (closedByCleanup) return;
      if (document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return;
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }

      clearReconnectTimer();
      cleanupSocket();

      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
        ws = socket;

        socket.onopen = () => {
          if (closedByCleanup) {
            try {
              socket.close();
            } catch {
              // ignore
            }
            return;
          }
          attempt = 0;
          setWsConnected(true);
        };

        socket.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(ev.data) as { type: string; data: Record<string, unknown> };
            if (parsed && typeof parsed.type === 'string') {
              setLastWsEvent(parsed);
            }
          } catch {
            // ignore malformed messages
          }
        };

        socket.onerror = () => {
          setWsConnected(false);
        };

        socket.onclose = () => {
          if (ws === socket) {
            ws = null;
          }
          setWsConnected(false);
          if (!closedByCleanup) {
            scheduleReconnect();
          }
        };
      } catch {
        setWsConnected(false);
        scheduleReconnect();
      }
    };

    const handleVisibilityOrOnline = () => {
      if (closedByCleanup) return;
      if (!document.hidden && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          attempt = 0;
          clearReconnectTimer();
          connect();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    connect();

    return () => {
      closedByCleanup = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      clearReconnectTimer();
      cleanupSocket();
      setWsConnected(false);
    };
  }, [installLoading, installed]);

  const setLang = (next: Lang) => {
    setLangState(next);
    if (user) {
      apiFetch<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLang: next }),
      })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }
  };

  const setTheme = (next: Theme) => {
    setThemeState(next);
    if (user) {
      apiFetch<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredTheme: next }),
      })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    if (getMemorySessionToken()) {
      setMemorySessionToken(null);
    }
    setUser(null);
    setFavoritesSet(new Set());
  };

  const toggleFavorite = async (channelId: number) => {
    if (!user) return;
    const isFav = favoritesSet.has(channelId);
    const next = new Set(favoritesSet);
    if (isFav) next.delete(channelId);
    else next.add(channelId);
    setFavoritesSet(next);

    try {
      await apiFetch(`/api/favorites/${channelId}`, {
        method: isFav ? 'DELETE' : 'POST',
      });
    } catch {
      await loadFavorites();
    }
  };

  return (
    <AppContext.Provider
      value={{
        lang,
        theme,
        t: translations[lang],
        user,
        hasAdmin,
        installed,
        installState,
        installLoading,
        authLoading,
        favoritesSet,
        categories,
        wsConnected,
        lastWsEvent,
        setLang,
        setTheme,
        setInstalled,
        refreshMe,
        refreshCategories,
        logout,
        toggleFavorite,
        setUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
