import clsx from 'clsx';

export function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-2.5 text-base font-semibold tracking-tight',
        inverse ? 'text-white' : 'text-ink',
      )}
    >
      <img src="/favicon.svg" alt="" className="size-7" />
      SliqDesk
    </span>
  );
}
