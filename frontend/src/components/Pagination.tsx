import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PageMeta } from '../lib/types';
import { Button } from './ui';

export function Pagination({
  meta,
  noun,
  onPage,
}: {
  meta: PageMeta;
  noun: string;
  onPage: (page: number) => void;
}) {
  if (meta.total === 0) return null;
  const first = (meta.page - 1) * meta.limit + 1;
  const last = Math.min(meta.page * meta.limit, meta.total);
  return (
    <nav
      aria-label="Pages"
      className="border-line flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3"
    >
      <p className="text-ink-muted tabular-nums">
        {first} to {last} of {meta.total} {noun}
      </p>
      {meta.totalPages > 1 && (
        <div className="flex gap-2">
          <Button tone="secondary" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
            <ChevronLeft size={16} aria-hidden /> Previous
          </Button>
          <Button
            tone="secondary"
            disabled={meta.page >= meta.totalPages}
            onClick={() => onPage(meta.page + 1)}
          >
            Next <ChevronRight size={16} aria-hidden />
          </Button>
        </div>
      )}
    </nav>
  );
}
