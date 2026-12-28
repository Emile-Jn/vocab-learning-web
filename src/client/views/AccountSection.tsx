import { useState } from 'react';
import { Modal } from '../components/Modal';
import { SignInButtons } from '../components/SignInButtons';
import { SyncMessage } from '../components/SyncMessage';
import { useSession, useSyncStatus, useToast, useVocab } from '../context';
import { deleteAccount } from '../data/api';
import { useI18n } from '../i18n';
import { endSession, forgetUser } from '../session';

export function AccountSection() {
  const { t } = useI18n();
  const session = useSession();
  const toast = useToast();
  const { pendingCount } = useVocab();
  const signedOut = useSyncStatus() === 'signed-out';
  const [dialog, setDialog] = useState<'sign-out' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const { user, sync, store } = session;

  const leave = async () => {
    setBusy(true);
    try {
      await endSession(session);
    } catch (error) {
      console.error(error);
      toast(t('account.signOutFailed'), 'error');
      setBusy(false);
      setDialog(null);
    }
  };

  const requestSignOut = async () => {
    setBusy(true);
    await sync?.syncNow();
    setBusy(false);
    if (store.getState().pendingCount) setDialog('sign-out');
    else await leave();
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      if ((await deleteAccount()) === 'deleted') return await forgetUser(session);
      toast(t('account.deleteSignIn'), 'error');
    } catch (error) {
      console.error(error);
      toast(t('account.deleteFailed'), 'error');
    }
    setBusy(false);
    setDialog(null);
  };

  return (
    <section className="settings-section">
      <h3>{t('account.title')}</h3>
      <p>{user ? t('account.signedInAs', { email: user.email }) : t('account.guest')}</p>
      <SyncMessage />
      {(!user || signedOut) && <SignInButtons />}
      {user && (
        <div className="section-actions">
          <button className="btn btn-secondary" disabled={busy} onClick={requestSignOut}>
            {t('account.signOut')}
          </button>
          <button className="btn btn-danger-outline" disabled={busy || signedOut} onClick={() => setDialog('delete')}>
            {t('account.delete')}
          </button>
        </div>
      )}

      {dialog && (
        <Modal
          title={t(dialog === 'delete' ? 'account.deleteTitle' : 'account.signOutTitle')}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button className="btn btn-secondary" disabled={busy} onClick={() => setDialog(null)}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={dialog === 'delete' ? confirmDelete : leave}>
                {t(dialog === 'delete' ? 'account.deleteConfirm' : 'account.signOutAnyway')}
              </button>
            </>
          }
        >
          <p>{dialog === 'delete' ? t('account.deleteText') : t('account.signOutText', { count: pendingCount })}</p>
        </Modal>
      )}
    </section>
  );
}
