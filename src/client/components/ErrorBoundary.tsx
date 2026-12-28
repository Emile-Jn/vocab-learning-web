import { Component, type ReactNode } from 'react';
import { browserLocale, translator } from '../i18n';

/** Shows a way out instead of a blank page if the interface crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const t = translator(browserLocale());
    return (
      <div className="app-loader" role="alert">
        <p>{t('common.unexpected')}</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>
          {t('common.reload')}
        </button>
      </div>
    );
  }
}
