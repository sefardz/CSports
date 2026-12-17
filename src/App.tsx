import { useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { AppProvider } from './context/AppContext.tsx';
import { AccountPage } from './pages/AccountPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { CatalogPage } from './pages/CatalogPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { InfoPage, type InfoSlug } from './pages/InfoPage.tsx';
import { WatchPage } from './pages/WatchPage.tsx';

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

  const parts = route.replace(/^#\/?/, '').split('/').filter(Boolean);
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
      <Navbar route={route} onNavigate={navigate} onOpenAuth={() => setAuthModalOpen(true)} />
      <main className="flex-1">{renderPage()}</main>
      <Footer onNavigate={navigate} />
      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <CsportsShell />
    </AppProvider>
  );
}
