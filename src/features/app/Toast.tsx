import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CheckIcon, InfoIcon, XIcon } from './Icons';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION_MS = 3500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const trimmed = message.trim();
      if (!trimmed) return;
      const id = nextIdRef.current++;
      setToasts((current) => {
        const deduped = current.filter((item) => item.message !== trimmed);
        return [...deduped.slice(-2), { id, message: trimmed, tone }];
      });
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((current) => current.filter((item) => item.id !== id));
      }, DEFAULT_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastRegion onDismiss={dismissToast} toasts={toasts} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (context) return context;
  return {
    showToast: () => {},
    dismissToast: () => {},
  };
}

export function ToastRegion({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div aria-label="Notifications" className="toast-region" role="region">
      {toasts.map((toast) => (
        <div
          aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
          className={`toast-item toast-${toast.tone}`}
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
        >
          <span className="toast-icon" aria-hidden="true">
            {toast.tone === 'success' ? (
              <CheckIcon />
            ) : toast.tone === 'error' ? (
              <XIcon />
            ) : (
              <InfoIcon />
            )}
          </span>
          <span className="toast-message">{toast.message}</span>
          <button
            aria-label="Dismiss notification"
            className="toast-dismiss"
            onClick={() => onDismiss(toast.id)}
            type="button"
          >
            <XIcon />
          </button>
        </div>
      ))}
    </div>
  );
}
