import { lazy, Suspense } from 'react';
import { createBrowserRouter, Outlet, ScrollRestoration } from 'react-router';
import { AppLayout } from '../components/AppLayout';
import { PageLoading } from '../components/feedback';
import { ToastProvider } from '../components/toast';
import { LandingPage } from '../pages/LandingPage';
import { LoginPage } from '../pages/LoginPage';
import { MembersPage } from '../pages/MembersPage';
import { NewTicketPage } from '../pages/NewTicketPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { NotificationsPage } from '../pages/NotificationsPage';
import { SettingsPage } from '../pages/SettingsPage';
import { SignupPage } from '../pages/SignupPage';
import { TicketPage } from '../pages/TicketPage';
import { TicketsPage } from '../pages/TicketsPage';
import { GuestOnly, RequireSession } from './session';

// Split out because it carries the charting library.
const DashboardPage = lazy(() => import('../pages/DashboardPage'));

function Root() {
  return (
    <ToastProvider>
      <ScrollRestoration />
      <Suspense fallback={<PageLoading />}>
        <Outlet />
      </Suspense>
    </ToastProvider>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: <LandingPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/signup', element: <SignupPage /> },
        ],
      },
      {
        element: <RequireSession />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { path: '/dashboard', element: <DashboardPage /> },
              { path: '/tickets', element: <TicketsPage /> },
              { path: '/tickets/new', element: <NewTicketPage /> },
              { path: '/tickets/:id', element: <TicketPage /> },
              { path: '/members', element: <MembersPage /> },
              { path: '/notifications', element: <NotificationsPage /> },
              { path: '/settings', element: <SettingsPage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
