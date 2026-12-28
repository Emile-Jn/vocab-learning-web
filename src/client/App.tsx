import { ClipboardList, List, Play, Settings, Sparkles } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { InterfaceLocale } from '../shared/types';
import { GuestDataDialog } from './components/GuestDataDialog';
import { SyncBadge } from './components/SyncMessage';
import { ToastProvider } from './components/Toasts';
import { SessionContext, useSession, useVocab, type Session } from './context';
import { browserLocale, I18nContext, translator, useI18n } from './i18n';
import { startGuestSession, startSession } from './session';
import { applyTheme } from './theme';
import { LogsView } from './views/LogsView';
import { PlayView } from './views/PlayView';
import { SettingsView } from './views/SettingsView';
import { SignInView } from './views/SignInView';
import { WordsView } from './views/WordsView';

const TABS = [
  { id: 'play', Icon: Play, View: PlayView },
  { id: 'words', Icon: List, View: WordsView },
  { id: 'logs', Icon: ClipboardList, View: LogsView },
  { id: 'settings', Icon: Settings, View: SettingsView },
] as const;

const subscribeToHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

function I18nProvider({ locale, children }: { locale: InterfaceLocale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: translator(locale) }), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function Dashboard() {
  const { t } = useI18n();
  const { user } = useSession();
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash.slice(1));
  const active = TABS.find((tab) => tab.id === hash) ?? TABS[0];

  const links = (className: string, size: number) =>
    TABS.map(({ id, Icon }) => (
      <a
        key={id}
        href={`#${id}`}
        className={`${className} ${id === active.id ? 'active' : ''}`}
        aria-current={id === active.id ? 'page' : undefined}
      >
        <Icon size={size} aria-hidden="true" />
        <span>{t(`nav.${id}`)}</span>
      </a>
    ));

  return (
    <div className="app-container">
      <header className="app-header glass">
        <div className="app-branding">
          <Sparkles className="branding-icon" size={20} aria-hidden="true" />
          <h1>VocabLearning</h1>
          <SyncBadge />
        </div>
        <nav className="header-nav" aria-label={t('nav.label')}>
          {links('nav-tab', 16)}
        </nav>
      </header>
      <main className="app-main">
        <active.View />
      </main>
      <nav className="mobile-nav glass" aria-label={t('nav.label')}>
        {links('mobile-tab-item', 20)}
      </nav>
      {user && <GuestDataDialog />}
    </div>
  );
}

/** Everything that depends on whose data is open. */
export function SessionRoot({ session, children }: { session: Session; children: ReactNode }) {
  useEffect(() => {
    session.sync?.start();
    return () => session.sync?.stop();
  }, [session]);
  return (
    <SessionContext value={session}>
      <SessionLook>{children}</SessionLook>
    </SessionContext>
  );
}

/** The interface language and theme from the settings. */
function SessionLook({ children }: { children: ReactNode }) {
  const { settings } = useVocab();
  useLayoutEffect(() => applyTheme(settings.theme), [settings.theme]);
  return <I18nProvider locale={settings.locale ?? browserLocale()}>{children}</I18nProvider>;
}

function Loading() {
  const { t } = useI18n();
  return (
    <div className="app-loader">
      <div className="loader-spinner" />
      <p>{t('common.loading')}</p>
    </div>
  );
}

let starting: ReturnType<typeof startSession> | null = null;

export function App() {
  const [session, setSession] = useState<Session | 'loading' | 'none'>('loading');
  const [failed] = useState(() => new URLSearchParams(window.location.search).has('signin'));
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (failed) window.history.replaceState(null, '', '/');
    starting ??= startSession(); // Once per page load, even if React runs this effect twice.
    starting.then((result) => setSession(result.session ?? 'none'), setError);
  }, [failed]);

  if (error) throw error instanceof Error ? error : new Error('Could not start', { cause: error });

  if (typeof session === 'object') {
    return (
      <SessionRoot session={session}>
        <ToastProvider>
          <Dashboard />
        </ToastProvider>
      </SessionRoot>
    );
  }
  return (
    <I18nProvider locale={browserLocale()}>
      <ToastProvider>
        {session === 'loading' ? (
          <Loading />
        ) : (
          <SignInView failed={failed} onGuest={() => void startGuestSession().then(setSession, setError)} />
        )}
      </ToastProvider>
    </I18nProvider>
  );
}
