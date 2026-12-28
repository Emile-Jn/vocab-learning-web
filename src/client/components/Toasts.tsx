import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ToastContext, type ShowToast, type Tone } from '../context';

interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

const VISIBLE_MS = 6_000;

/** Short messages at the bottom of the screen. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const show = useCallback<ShowToast>((message, tone = 'info') => {
    const id = nextId.current++;
    setToasts((current) => [...current.filter((t) => t.message !== message), { id, message, tone }]);
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), VISIBLE_MS);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast glass ${toast.tone}`}>
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
