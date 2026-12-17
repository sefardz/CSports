import { Suspense, lazy, useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { AppProvider } from './context/AppContext.tsx';
import { HomePage } from './pages/HomePage.tsx';
import type { InfoSlug } from './pages/InfoPage.tsx';

const CatalogPage = lazy(() =>
  import('./pages/CatalogPage.tsx').then((m) => ({ default: m.CatalogPage })),
);
const WatchPage = lazy(() =>
  import('./pages/WatchPage.tsx').then((m) => ({ default: m.WatchPage })),
);
const AccountPage = lazy(() =>
  import('./pages/AccountPage.tsx').then((m) => ({ default: m.AccountPage })),
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage.tsx').then((m) => ({ default: m.AdminPage })),
);
const InfoPage = lazy(() =>
  import('./pages/InfoPage.tsx').then((m) => ({ default: m.InfoPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="h-[300px] sm:h-[400px] rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="aspect-video rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function CsportsShell() {
  const [route, setRoute] = useState<string>(() => window.location.hash || '#/');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(window.location.hash || '#/');
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (hash: string) => {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      setRoute(hash);
      window.scrollTo({ top: 0 });
    }
  };

  const safeRoute = typeof route === 'string' ? route : '#/';
  const parts = safeRoute.replace(/^#\/?/, '').split('/').filter(Boolean);
  const section = parts[0] || '';
  const param = parts[1] || '';

  const infoSlugs: InfoSlug[] = ['about', 'contact', 'faq', 'privacy', 'terms', 'copyright', 'cookies'];

  const renderPage = () => {
    if (section === 'live') {
      return <CatalogPage mode="live" onNavigate={navigate} />;
    }
    if (section === 'categories') {
      return <CatalogPage mode="categories" categorySlug={param || undefined} onNavigate={navigate} />;
    }
    if (section === 'replays') {
      return <CatalogPage mode="replays" onNavigate={navigate} />;
    }
    if (section === 'highlights') {
      return <CatalogPage mode="highlights" onNavigate={navigate} />;
    }
    if (section === 'search') {
      return <CatalogPage mode="search" onNavigate={navigate} />;
    }
    if (section === 'watch' && param) {
      return (
        <WatchPage
          mode="channel"
          slug={param}
          onNavigate={navigate}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      );
    }
    if (section === 'content' && param) {
      return (
        <WatchPage
          mode="content"
          slug={param}
          onNavigate={navigate}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      );
    }
    if (section === 'account') {
      return <AccountPage onNavigate={navigate} onOpenAuth={() => setAuthModalOpen(true)} />;
    }
    if (section === 'admin') {
      return <AdminPage onNavigate={navigate} />;
    }
    if (infoSlugs.includes(section as InfoSlug)) {
      return <InfoPage page={section as InfoSlug} />;
    }
    return <HomePage onNavigate={navigate} />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      <Navbar route={safeRoute} onNavigate={navigate} onOpenAuth={() => setAuthModalOpen(true)} />
      <main className="flex-1">
        <ErrorBoundary>
          <Suspense fallback={<RouteLoadingFallback />}>{renderPage()}</Suspense>
        </ErrorBoundary>
      </main>
      <Footer onNavigate={navigate} />
      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <CsportsShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
