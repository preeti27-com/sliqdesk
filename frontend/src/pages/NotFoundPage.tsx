import { ButtonLink } from '../components/ui';
import { usePageTitle } from '../lib/hooks';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="text-ink-muted mt-2 mb-6">
          The address may be mistyped, or the page has moved.
        </p>
        <ButtonLink to="/dashboard">Go to the dashboard</ButtonLink>
      </div>
    </main>
  );
}
