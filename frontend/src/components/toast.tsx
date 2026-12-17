import clsx from 'clsx';
import { Bell, CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

interface Toast {
  tone: 'info' | 'success' | 'danger';
  title: string;
  body?: string;
  to?: string;
}

const ToastContext = createContext<(toast: Toast) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

const icons = { info: Bell, success: CircleCheck, danger: CircleAlert };
const iconTones = { info: 'text-brand-600', success: 'text-ok', danger: 'text-danger' };
const VISIBLE_MS = 6_000;
const MAX_VISIBLE = 4;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<(Toast & { id: number })[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback(
    (id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)),
    [],
  );
  const show = useCallback(
    (toast: Toast) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { ...toast, id }].slice(-MAX_VISIBLE));
      setTimeout(() => dismiss(id), VISIBLE_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map(({ id, tone, title, body, to }) => {
          const Icon = icons[tone];
          return (
            <div
              key={id}
              className="border-line bg-surface rounded-panel shadow-float pointer-events-auto flex gap-3 border p-3.5"
            >
              <Icon size={18} aria-hidden className={clsx('mt-0.5 shrink-0', iconTones[tone])} />
              <div className="min-w-0 flex-1">
                {to ? (
                  <Link to={to} onClick={() => dismiss(id)} className="font-medium hover:underline">
                    {title}
                  </Link>
                ) : (
                  <p className="font-medium">{title}</p>
                )}
                {body && <p className="text-ink-muted mt-0.5 line-clamp-2 break-words">{body}</p>}
              </div>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => dismiss(id)}
                className="text-ink-muted hover:text-ink -m-1.5 h-fit p-1.5"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext>
  );
}
