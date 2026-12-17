import { ArrowUp } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

export function Footer({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const { t } = useApp();
  const year = new Date().getFullYear();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="mt-16 border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B111E] pb-20 md:pb-8">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3">
            <div className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t.brand}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xs leading-relaxed">
              {t.footer.tagline}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">support@csports.tv</p>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.footer.platform}</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              {[
                { label: t.nav.live, hash: '#/live' },
                { label: t.nav.categories, hash: '#/categories' },
                { label: t.nav.replays, hash: '#/replays' },
                { label: t.nav.highlights, hash: '#/highlights' },
                { label: t.footer.about, hash: '#/about' },
              ].map((link) => (
                <li key={link.hash}>
                  <a
                    href={link.hash}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(link.hash);
                    }}
                    className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.footer.legal}</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              {[
                { label: t.footer.privacy, hash: '#/privacy' },
                { label: t.footer.terms, hash: '#/terms' },
                { label: t.footer.copyrightPage, hash: '#/copyright' },
                { label: t.footer.cookies, hash: '#/cookies' },
              ].map((link) => (
                <li key={link.hash}>
                  <a
                    href={link.hash}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(link.hash);
                    }}
                    className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{t.footer.support}</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <a
                  href="#/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('#/contact');
                  }}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                >
                  {t.footer.contact}
                </a>
              </li>
              <li>
                <a
                  href="#/faq"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('#/faq');
                  }}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                >
                  {t.footer.faq}
                </a>
              </li>
              <li>
                <a
                  href="/api/docs"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                >
                  API Reference (OpenAPI)
                </a>
              </li>
            </ul>
            <div className="pt-2 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500 dark:text-slate-400">
              <a href="https://facebook.com" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-white">Facebook</a>
              <span aria-hidden="true">·</span>
              <a href="https://instagram.com" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-white">Instagram</a>
              <span aria-hidden="true">·</span>
              <a href="https://youtube.com" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-white">YouTube</a>
              <span aria-hidden="true">·</span>
              <a href="https://x.com" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-white">X</a>
              <span aria-hidden="true">·</span>
              <a href="https://tiktok.com" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-white">TikTok</a>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p className="tabular-nums">
            © {year} CSPORTS. {t.footer.rights}
          </p>
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>{t.footer.backToTop}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
