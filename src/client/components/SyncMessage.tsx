import { useSession, useSyncStatus, useVocab } from '../context';
import { useI18n } from '../i18n';

export function useSyncMessage(): { text: string; tone: 'good' | 'busy' | 'warning' } {
  const { t } = useI18n();
  const { durable } = useSession();
  const { pendingCount, saveFailed } = useVocab();
  const status = useSyncStatus();
  if (!durable || saveFailed) return { text: t('sync.notSaved'), tone: 'warning' };
  switch (status) {
    case null:
      return { text: t('sync.guest'), tone: 'good' };
    case 'signed-out':
      return { text: t('sync.signedOut'), tone: 'warning' };
    case 'error':
      return { text: t('sync.error'), tone: 'warning' };
    case 'offline':
      return { text: t('sync.offline', { count: pendingCount }), tone: 'warning' };
    case 'syncing':
      return { text: t('sync.syncing'), tone: 'busy' };
    case 'synced':
      return pendingCount ? { text: t('sync.syncing'), tone: 'busy' } : { text: t('sync.synced'), tone: 'good' };
  }
}

export function SyncMessage() {
  const { text, tone } = useSyncMessage();
  return (
    <p className="sync-message">
      <span className={`status-dot ${tone}`} aria-hidden="true" /> {text}
    </p>
  );
}

/** A small dot in the header, with the details on hover. */
export function SyncBadge() {
  const { text, tone } = useSyncMessage();
  return (
    <span className="sync-badge" role="img" aria-label={text} title={text}>
      <span className={`status-dot ${tone}`} />
    </span>
  );
}
