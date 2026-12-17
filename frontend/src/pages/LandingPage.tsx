import { ArrowRight } from 'lucide-react';
import { Logo } from '../components/brand';
import { ButtonLink } from '../components/ui';
import { usePageTitle } from '../lib/hooks';
import { useMe } from '../lib/queries';

const capabilities = [
  {
    title: 'Deadlines that watch themselves',
    body: 'High and urgent tickets start a countdown for the first reply. If nobody answers in time, the ticket is marked overdue and the whole team hears about it.',
  },
  {
    title: 'Everyone sees the same queue',
    body: 'New tickets, status changes and replies appear on every screen as they happen. No refreshing, no asking who is on it.',
  },
  {
    title: 'The right access for each person',
    body: 'Admins run the team, Agents work their tickets, Viewers follow along. Each organization sees only its own data.',
  },
];

export function LandingPage() {
  usePageTitle('Smart customer support, simplified');
  const { data: user } = useMe();

  return (
    <div className="bg-surface min-h-dvh">
      <div className="bg-navy-900 text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Logo inverse />
          {user ? (
            <ButtonLink to="/dashboard">Open dashboard</ButtonLink>
          ) : (
            <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
              <ButtonLink to="/login" tone="inverse">
                Log in
              </ButtonLink>
              <ButtonLink to="/signup">Sign up</ButtonLink>
            </nav>
          )}
        </header>
        <div className="mx-auto max-w-6xl px-5 pt-14 sm:px-8 sm:pt-20">
          <h1 className="max-w-2xl text-4xl leading-[1.1] font-semibold tracking-tight sm:text-5xl">
            Smart customer support. Simplified.
          </h1>
          <p className="text-navy-100 mt-5 max-w-xl text-base leading-relaxed sm:text-lg">
            One shared queue for your team’s tickets, with clear owners, live updates and an alarm
            when an important customer is left waiting.
          </p>
          <ButtonLink to={user ? '/dashboard' : '/signup'} className="mt-8 min-h-11 px-5 text-base">
            {user ? 'Open dashboard' : 'Create your organization'}
            <ArrowRight size={17} aria-hidden />
          </ButtonLink>
          <img
            src="/product.png"
            width={2560}
            height={1500}
            alt="The SliqDesk dashboard: ticket counts, charts by status and priority, recent tickets and activity"
            className="border-navy-700 mt-14 block h-auto w-full rounded-t-xl border border-b-0 sm:mt-16"
          />
        </div>
      </div>
      <main className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-5 py-16 sm:px-8 sm:py-20 md:grid-cols-3">
        {capabilities.map(({ title, body }) => (
          <section key={title}>
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            <p className="text-ink-muted mt-2 text-[15px] leading-relaxed">{body}</p>
          </section>
        ))}
      </main>
      <footer className="border-line text-ink-muted border-t">
        <p className="mx-auto max-w-6xl px-5 py-6 sm:px-8">SliqDesk</p>
      </footer>
    </div>
  );
}
