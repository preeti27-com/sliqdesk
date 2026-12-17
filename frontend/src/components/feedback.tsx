import clsx from 'clsx';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { errorMessage } from '../lib/api';
import { Button } from './ui';

export function PageLoading() {
  return (
    <div role="status" className="text-ink-muted grid min-h-[60vh] place-items-center">
      <span className="flex items-center gap-2">
        <LoaderCircle size={18} className="animate-spin" aria-hidden /> Loading
      </span>
    </div>
  );
}

export function PageError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="grid min-h-[50vh] place-items-center p-6 text-center">
      <div>
        <CircleAlert size={28} className="text-danger mx-auto mb-3" aria-hidden />
        <p className="mb-4 max-w-sm">{errorMessage(error)}</p>
        <Button tone="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}

/** Error for a form as a whole; field errors are shown beside their field. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="bg-danger-soft text-danger rounded-control flex gap-2 px-3 py-2.5">
      <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
      {errorMessage(error)}
    </p>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="text-[15px] font-semibold">{title}</p>
      {children && <p className="text-ink-muted mx-auto mt-1 max-w-sm">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={clsx('space-y-4 p-5', className)}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex animate-pulse gap-4">
          <div className="bg-line h-4 w-14 rounded" />
          <div className="bg-line h-4 flex-1 rounded" />
          <div className="bg-line hidden h-4 w-28 rounded sm:block" />
        </div>
      ))}
    </div>
  );
}
