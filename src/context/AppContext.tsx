import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { apiFetch, getMemorySessionToken, setMemorySessionToken } from '../lib/api.ts';
import { auth, firebaseLogOut } from '../lib/firebase.ts';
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

interface AppContextValue {
  lang: Lang;
  theme: Theme;
  t: (typeof translations)['ar'] | (typeof translations)['en'];
  user: UserProfile | null;
  hasAdmin: boolean;
  authLoading: boolean;
  favoritesSet: Set<number>;
  categories: CategoryItem[];
  wsConnected: boolean;
  lastWsEvent: { type: string; data: Record<string, unknown> } | null;
  setLang: (next: Lang) => void;
  setTheme: (next: Theme) => void;
  refreshMe: () => Promise<void>;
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
  const [authLoading, setAuthLoading] = useState(true);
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
      const data = await apiFetch<{ favorites: Array<{ id: number }> }>('/api/favorites');
      setFavoritesSet(new Set(data.favorites.map((f) => f.id)));
    } catch {
      setFavoritesSet(new Set());
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: UserProfile | null; hasAdmin: boolean }>('/api/auth/me');
      setUser(data.user);
      setHasAdmin(data.hasAdmin);
      if (data.user) {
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
    } finally {
      setAuthLoading(false);
    }
  }, [loadFavorites]);

  useEffect(() => {
    apiFetch<{ categories: CategoryItem[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});

    const unsub = onAuthStateChanged(auth, () => {
      refreshMe();
    });
    return () => unsub();
  }, [refreshMe]);

  // WebSocket live connection
  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: number | null = null;
    let closedByCleanup = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onopen = () => setWsConnected(true);
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as { type: string; data: Record<string, unknown> };
          setLastWsEvent(parsed);
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          timer = window.setTimeout(connect, 5000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (timer) window.clearTimeout(timer);
      ws?.close();
    };
  }, []);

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
    if (auth.currentUser) {
      await firebaseLogOut();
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
        authLoading,
        favoritesSet,
        categories,
        wsConnected,
        lastWsEvent,
        setLang,
        setTheme,
        refreshMe,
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
