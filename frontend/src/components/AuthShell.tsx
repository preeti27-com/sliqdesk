import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { usePageTitle } from '../lib/hooks';
import { Logo } from './brand';

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  usePageTitle(title);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-navy-900 px-5 py-4 sm:px-8">
        <Link to="/" aria-label="SliqDesk home" className="inline-block">
          <Logo inverse />
        </Link>
      </header>
      <main className="mx-auto w-full max-w-[26rem] flex-1 px-5 py-12 sm:py-16">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-ink-muted mt-1.5 mb-7">{subtitle}</p>
        {children}
        <p className="text-ink-muted mt-6">{footer}</p>
      </main>
    </div>
  );
}
