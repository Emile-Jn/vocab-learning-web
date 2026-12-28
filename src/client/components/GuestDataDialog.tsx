import { useEffect, useState } from 'react';
import { useSession, useToast } from '../context';
import type { Snapshot } from '../data/storage';
import { useI18n } from '../i18n';
import { deleteGuestData, loadGuestData } from '../session';
import { Modal } from './Modal';

/** After signing in, offers to move data created without an account into it. */
export function GuestDataDialog() {
  const { t } = useI18n();
  const { store } = useSession();
  const toast = useToast();
  const [data, setData] = useState<Snapshot | null>(null);

  useEffect(() => {
    let current = true;
    void loadGuestData().then((loaded) => current && setData(loaded));
    return () => {
      current = false;
    };
  }, []);

  if (!data) return null;

  const add = async () => {
    setData(null);
    const { added, updated, reviewsAdded } = store.merge(data, 'newest');
    // Only delete the original once the copy is safely stored.
    await store.saved();
    if (store.getState().saveFailed) return;
    await deleteGuestData();
    toast(t('guest.added', { words: added + updated, reviews: reviewsAdded }));
  };

  return (
    <Modal
      title={t('guest.title')}
      onClose={() => setData(null)}
      actions={
        <>
          <button className="btn btn-link" onClick={() => setData(null)}>
            {t('guest.later')}
          </button>
          <button
            className="btn btn-danger-outline"
            onClick={() => {
              setData(null);
              void deleteGuestData();
            }}
          >
            {t('guest.discard')}
          </button>
          <button className="btn btn-primary" onClick={add}>
            {t('guest.add')}
          </button>
        </>
      }
    >
      <p>
        {t('guest.text', { words: data.words.filter((word) => !word.deleted).length, reviews: data.reviews.length })}
      </p>
    </Modal>
  );
}
