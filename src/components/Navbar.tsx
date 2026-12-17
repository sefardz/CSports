import {
  Film,
  Flame,
  Home,
  LayoutGrid,
  Moon,
  Radio,
  Search,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

interface NavbarProps {
  route: string;
  onNavigate: (hash: string) => void;
  onOpenAuth: () => void;
}

export function Navbar({ route, onNavigate, onOpenAuth }: NavbarProps) {
  const { lang, setLang, theme, setTheme, t, user } = useApp();

  const navItems = [
    { id: 'home', label: t.nav.home, hash: '#/' },
    { id: 'live', label: t.nav.live, hash: '#/live' },
    { id: 'categories', label: t.nav.categories, hash: '#/categories' },
    { id: 'replays', label: t.nav.replays, hash: '#/replays' },
    { id: 'highlights', label: t.nav.highlights, hash: '#/highlights' },
  ];

  const activeSection = route.split('/')[1] || '';

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#090D16]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('#/');
            }}
            className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navItems.map((item) => {
              const isActive =
                (item.id === 'home' && (activeSection === '' || activeSection === 'home')) ||
                activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={item.hash}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(item.hash);
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-emerald-500 text-slate-900 dark:text-white font-semibold'
                      : 'border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Search, Language/Theme toggles & Primary Account Action */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('#/search')}
              aria-label={t.nav.search}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="min-h-[40px] px-2.5 inline-flex items-center justify-center rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              aria-label="Switch Language"
            >
              {lang === 'ar' ? 'EN' : 'العربية'}
            </button>

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('#/admin')}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t.nav.admin}</span>
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('#/account')}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5" />
                <span className="max-w-[110px] truncate">{user.fullName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {[
          { id: 'home', label: t.nav.home, hash: '#/', icon: Home },
          { id: 'live', label: t.nav.live, hash: '#/live', icon: Radio },
          { id: 'categories', label: t.nav.categories, hash: '#/categories', icon: LayoutGrid },
          { id: 'replays', label: t.nav.replays, hash: '#/replays', icon: Film },
          {
            id: user ? 'account' : 'search',
            label: user ? t.nav.account : t.nav.search,
            hash: user ? '#/account' : '#/search',
            icon: user ? User : Flame,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive =
            (tab.id === 'home' && (activeSection === '' || activeSection === 'home')) ||
            activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.hash)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium truncate max-w-[64px]">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
