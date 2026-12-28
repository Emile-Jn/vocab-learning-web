import { useEffect, useState } from 'react';
import type { AppConfig } from '../../shared/types';
import { devSignIn, fetchConfig, startSignIn, type Provider } from '../data/api';
import { useToast } from '../context';
import { useI18n } from '../i18n';
import { markSigningIn } from '../session';

// Lucide no longer includes brand logos.
const LOGOS: Record<Provider, string> = {
  google:
    'M12 11v3.2h4.5a4 4 0 0 1-1.7 2.6 5 5 0 0 1-7.5-2.6 5 5 0 0 1 8.2-5l2.3-2.3A8.3 8.3 0 1 0 12 20.3c4.8 0 8-3.4 8-8.1 0-.4 0-.8-.1-1.2z',
  github:
    'M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.4-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 2.9.8.1-.6.4-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.2-.4-1.2.1-2.6 0 0 .9-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z',
};

const PROVIDERS: readonly Provider[] = ['google', 'github'];

/** How soon to ask again when the server can't be reached. */
const RETRY_MS = 5_000;

export function SignInButtons() {
  const { t } = useI18n();
  const toast = useToast();
  const [config, setConfig] = useState<AppConfig | 'offline' | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      fetchConfig().then(
        (loaded) => current && setConfig(loaded),
        () => {
          if (!current) return;
          setConfig('offline');
          timer = setTimeout(load, RETRY_MS);
        },
      );
    };
    load();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, []);

  const signIn = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      markSigningIn();
      await action();
    } catch (error) {
      console.error(error);
      toast(t('signin.failed'), 'error');
      setBusy(false);
    }
  };

  if (config === null) return <div className="loader-spinner small" />;
  if (config === 'offline') return <p className="note">{t('signin.offline')}</p>;

  const available = PROVIDERS.filter((provider) => config.providers[provider]);
  return (
    <div className="signin-buttons">
      {available.map((provider) => (
        <button
          key={provider}
          className={`btn btn-provider ${provider}`}
          disabled={busy}
          onClick={() => signIn(() => startSignIn(provider))}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d={LOGOS[provider]} />
          </svg>
          {t(`signin.${provider}`)}
        </button>
      ))}
      {config.devLogin && (
        <button
          className="btn btn-secondary"
          disabled={busy}
          onClick={() =>
            signIn(async () => {
              await devSignIn();
              window.location.assign('/');
            })
          }
        >
          {t('signin.dev')}
        </button>
      )}
      {!available.length && !config.devLogin && <p className="note">{t('signin.none')}</p>}
    </div>
  );
}
