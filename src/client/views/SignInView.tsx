import { Sparkles } from 'lucide-react';
import { SignInButtons } from '../components/SignInButtons';
import { useI18n } from '../i18n';

export function SignInView({ failed, onGuest }: { failed: boolean; onGuest: () => void }) {
  const { t } = useI18n();
  return (
    <main className="signin-view">
      <div className="signin-card glass">
        <Sparkles className="branding-icon" size={32} aria-hidden="true" />
        <h1>{t('signin.title')}</h1>
        <p>{t('signin.subtitle')}</p>
        {failed && (
          <p className="error-text" role="alert">
            {t('signin.failed')}
          </p>
        )}
        <SignInButtons />
        <button className="btn btn-link" onClick={onGuest}>
          {t('signin.guest')}
        </button>
        <p className="note">{t('signin.guestNote')}</p>
      </div>
    </main>
  );
}
