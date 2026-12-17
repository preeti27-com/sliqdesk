import clsx from 'clsx';
import {
  Bell,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Ticket,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { RealtimeProvider, useIsLive } from '../app/realtime';
import { useUser } from '../app/session';
import { api, errorMessage } from '../lib/api';
import { canWrite, roleLabel } from '../lib/domain';
import { useNotifications } from '../lib/queries';
import { Logo } from './brand';
import { useToast } from './toast';
import { Avatar, ButtonLink } from './ui';

function NavItem({
  to,
  icon: Icon,
  label,
  count,
  onNavigate,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  count?: number;
  onNavigate: () => void;
}) {
  return (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'rounded-control flex min-h-9 items-center gap-3 px-3 font-medium transition-colors',
          isActive ? 'bg-navy-700 text-white' : 'text-navy-300 hover:bg-navy-800 hover:text-white',
        )
      }
    >
      <Icon size={17} aria-hidden />
      <span className="flex-1">{label}</span>
      {count ? (
        <span className="bg-brand-600 min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-semibold text-white">
          {count > 99 ? '99+' : count}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </NavLink>
  );
}

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const user = useUser();
  const live = useIsLive();
  const toast = useToast();
  const { data: notifications } = useNotifications({ page: 1, limit: 1, unread: true });

  const logout = async () => {
    try {
      await api.post('/auth/logout');
      // A full page load drops the socket and every cached response.
      window.location.assign('/login');
    } catch (error) {
      toast({ tone: 'danger', title: 'Could not log out', body: errorMessage(error) });
    }
  };

  return (
    <div className="bg-navy-900 flex h-full flex-col px-3 py-4">
      <div className="px-2 pb-4">
        <Logo inverse />
        <p className="text-navy-300 mt-3 truncate text-[13px]" title={user.organization.name}>
          {user.organization.name}
        </p>
      </div>
      {canWrite(user) && (
        <ButtonLink to="/tickets/new" onClick={onNavigate} className="mb-4">
          <Plus size={16} aria-hidden /> New ticket
        </ButtonLink>
      )}
      <nav aria-label="Main" className="space-y-0.5">
        <NavItem to="/dashboard" icon={LayoutDashboard} label="Dashboard" onNavigate={onNavigate} />
        <NavItem to="/tickets" icon={Ticket} label="Tickets" onNavigate={onNavigate} />
        <NavItem to="/members" icon={Users} label="Members" onNavigate={onNavigate} />
        <NavItem
          to="/notifications"
          icon={Bell}
          label="Notifications"
          count={notifications?.meta.unreadCount}
          onNavigate={onNavigate}
        />
        <NavItem to="/settings" icon={Settings} label="Settings" onNavigate={onNavigate} />
      </nav>
      <div className="mt-auto">
        <p role="status" className="text-navy-300 flex items-center gap-2 px-3 py-3 text-[13px]">
          <span
            aria-hidden
            className={clsx('size-2 rounded-full', live ? 'bg-[#3fc27c]' : 'bg-[#e0a33a]')}
          />
          {live ? 'Live updates on' : 'Reconnecting'}
        </p>
        <div className="border-navy-700 flex items-center gap-2.5 border-t px-2 pt-4">
          <Avatar name={user.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-white">{user.name}</p>
            <p className="text-navy-300 text-[13px]">{roleLabel[user.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Log out"
            title="Log out"
            className="text-navy-300 rounded-control hover:bg-navy-800 p-2 hover:text-white"
          >
            <LogOut size={17} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <RealtimeProvider>
      <a
        href="#main"
        className="bg-surface rounded-control sr-only z-50 px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <header className="bg-navy-900 flex items-center justify-between px-4 py-3 lg:hidden">
        <Logo inverse />
        <button
          type="button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen(!menuOpen)}
          className="p-2 text-white"
        >
          {menuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
      </header>
      {menuOpen && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close menu"
          onClick={closeMenu}
          className="bg-navy-950/50 fixed inset-0 z-30 lg:hidden"
        />
      )}
      <aside
        id="sidebar"
        className={clsx(
          'fixed inset-y-0 left-0 z-40 w-60 lg:visible lg:translate-x-0',
          'transition-[translate,visibility] duration-200',
          menuOpen ? 'visible translate-x-0' : 'invisible -translate-x-full',
        )}
      >
        <Sidebar onNavigate={closeMenu} />
      </aside>
      <main id="main" className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
        </div>
      </main>
    </RealtimeProvider>
  );
}
