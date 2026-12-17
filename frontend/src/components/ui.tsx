import clsx from 'clsx';
import { ChevronDown, LoaderCircle } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { formatDateTime, formatRelative, initials } from '../lib/format';

type ButtonTone = 'primary' | 'secondary' | 'ghost' | 'inverse' | 'danger';

const buttonTones: Record<ButtonTone, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-canvas',
  ghost: 'text-ink-soft hover:bg-navy-900/5 hover:text-ink',
  inverse: 'text-navy-100 hover:bg-navy-800 hover:text-white',
  danger: 'bg-danger text-white hover:bg-danger/90',
};
const buttonClass = (tone: ButtonTone, className?: string) =>
  clsx(
    'inline-flex min-h-9 items-center justify-center gap-2 rounded-control px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-55',
    buttonTones[tone],
    className,
  );

export function Button({
  tone = 'primary',
  busy = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { tone?: ButtonTone; busy?: boolean }) {
  return (
    <button
      type={type}
      className={buttonClass(tone, className)}
      disabled={disabled || busy}
      aria-busy={busy}
      {...props}
    >
      {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({
  tone = 'primary',
  className,
  ...props
}: ComponentProps<typeof Link> & { tone?: ButtonTone }) {
  return <Link className={buttonClass(tone, className)} {...props} />;
}

const controlClass =
  'w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted aria-invalid:border-danger disabled:bg-canvas disabled:text-ink-muted';

export const Input = ({ className, ...props }: ComponentProps<'input'>) => (
  <input className={clsx(controlClass, 'h-9', className)} {...props} />
);

export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => (
  <textarea className={clsx(controlClass, 'resize-y py-2 leading-relaxed', className)} {...props} />
);

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <span className={clsx('relative block', className)}>
      <select className={clsx(controlClass, 'h-9 appearance-none pr-8')} {...props}>
        {children}
      </select>
      <ChevronDown
        size={15}
        aria-hidden
        className="text-ink-muted pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2"
      />
    </span>
  );
}

interface ControlProps {
  id: string;
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
}

/** Ties a label, hint and error message to one control. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: ControlProps) => ReactElement;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="text-ink mb-1.5 block text-[13px] font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': note ? `${id}-note` : undefined,
      })}
      {note && (
        <p
          id={`${id}-note`}
          className={clsx('mt-1.5 text-[13px]', error ? 'text-danger' : 'text-ink-muted')}
        >
          {note}
        </p>
      )}
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={clsx(
        'border-line bg-surface rounded-panel shadow-panel min-w-0 border',
        className,
      )}
    >
      {title && (
        <header className="flex min-h-12 items-center justify-between gap-3 px-5 pt-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-tight font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-ink-muted mt-1">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

const avatarTones = [
  'bg-[#dfe9fb] text-[#1c4a9c]',
  'bg-[#e2f0e8] text-[#1d5c3a]',
  'bg-[#f6e8da] text-[#7b4313]',
  'bg-[#ece6f8] text-[#533a94]',
  'bg-[#f9e3e6] text-[#8c2f40]',
];

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        size === 'sm' ? 'size-6 text-[10px]' : 'size-8 text-xs',
        avatarTones[hash % avatarTones.length],
      )}
    >
      {initials(name)}
    </span>
  );
}

export function RelativeTime({ iso, className }: { iso: string; className?: string }) {
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className={className}>
      {formatRelative(iso)}
    </time>
  );
}

/** Native modal dialog: focus trapping, Escape and inertness come from the browser. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="bg-surface text-ink rounded-panel shadow-float m-auto w-[calc(100%-2rem)] max-w-md p-6"
    >
      <h2 id={titleId} className="mb-4 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
