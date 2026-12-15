'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  Boxes,
  ChevronRight,
  ClipboardList,
  Files,
  Grid2X2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  MonitorSmartphone,
  ReceiptText,
  ShieldCheck,
  Star,
  Store,
  UserRound,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Brand, ThemeToggle } from '@/components/brand';
import { logout } from '@/lib/api';
import { useData } from '@/hooks/dashboard';
import { Btn, Dialog, Empty, Loading, More, Problem, toTitle } from './ui';
import type { Overview, Role, User } from './types';

type Entry = [string, string, LucideIcon];
const common: Entry[] = [
  ['notifications', 'Notifications', Bell],
  ['profile', 'My profile', UserRound],
];
const navigation: Record<Role, Entry[]> = {
  CUSTOMER: [
    ['devices', 'My devices', MonitorSmartphone],
    ['requests', 'Repair requests', ClipboardList],
    ['quotes', 'Quotes', ReceiptText],
    ['repairs', 'My repairs', Wrench],
    ['warranties', 'Service history', ShieldCheck],
  ],
  TECHNICIAN: [
    ['requests', 'Incoming requests', ClipboardList],
    ['quotes', 'Quote management', ReceiptText],
    ['repairs', 'Repair jobs', Wrench],
    ['inventory', 'Inventory', Boxes],
    ['warranties', 'Warranty records', ShieldCheck],
    ['reviews', 'Reviews', Star],
    ['shop', 'Shop profile', Store],
  ],
  ADMIN: [
    ['shops', 'Verification', ShieldCheck],
    ['users', 'Users', UsersRound],
    ['requests', 'Repair oversight', ClipboardList],
    ['disputes', 'Disputes', MessagesSquare],
    ['reviews', 'Review moderation', Star],
    ['categories', 'Categories', Grid2X2],
    ['audit', 'Audit logs', Files],
  ],
};
const Session = createContext<User | null>(null);
export const useMe = () => useContext(Session)!;

export function Workspace({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname() ?? '';
  const page = pathname.split('/')[2] ?? '';
  const user = useData<User>('/auth/me');
  const counts = useData<Overview>(user.data ? '/overview' : null);
  const client = useQueryClient();
  const endSession = async () => {
    await logout();
    client.clear();
  };
  if (user.isPending)
    return (
      <div className="dg dg-wait">
        <Loading />
      </div>
    );
  if (user.error || !user.data)
    return (
      <div className="dg dg-wait">
        <Problem error={user.error} retry={() => user.refetch()} />
        <Btn kind="line" onClick={endSession}>
          Sign out
        </Btn>
      </div>
    );

  const me = user.data;
  const unread = counts.data?.unread ?? 0;
  const sections: Entry[] = [['', 'Overview', LayoutDashboard], ...navigation[me.role]];
  const active = [...sections, ...common].find(([path]) => path === page);
  const close = () => setDrawer(false);
  const nav = (items: Entry[]) =>
    items.map(([path, label, Icon]) => (
      <Link
        key={path}
        href={path ? '/dashboard/' + path : '/dashboard'}
        onClick={close}
        aria-current={path === page ? 'page' : undefined}
      >
        <Icon size={17} />
        {label}
        {path === 'notifications' && unread > 0 && <b>{unread}</b>}
      </Link>
    ));
  const menu = (
    <>
      <nav aria-label="Workspace">
        <h3>{toTitle(me.role)} space</h3>
        {nav(sections)}
        {me.role === 'CUSTOMER' && (
          <Link href="/shops" onClick={close}>
            <Store size={17} />
            Find a shop
          </Link>
        )}
        <h3>Account</h3>
        {nav(common)}
      </nav>
      <footer>
        <Link href="/dashboard/profile" onClick={close}>
          <span className="dg-avatar">{me.profile.name.trim().slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{me.profile.name}</strong>
            <small>{me.email}</small>
          </div>
        </Link>
        <Btn kind="ghost" aria-label="Sign out" title="Sign out" onClick={endSession}>
          <LogOut size={17} />
        </Btn>
      </footer>
    </>
  );
  return (
    <Session.Provider value={me}>
      <div className="dg">
        <a className="dg-skip" href="#workspace-main">
          Skip to content
        </a>
        <aside className="dg-sidebar">
          <div className="dg-brand">
            <Brand />
          </div>
          {menu}
        </aside>
        {drawer && (
          <Dialog title="FixoWise" close={close}>
            <div className="dg-mobile">{menu}</div>
          </Dialog>
        )}
        <div className="dg-content">
          <div className="dg-top">
            <Btn
              kind="ghost"
              aria-label="Open navigation"
              className="dg-menu"
              onClick={() => setDrawer(true)}
            >
              <Menu size={20} />
            </Btn>
            <Link className="dg-home" aria-label="Dashboard" href="/dashboard">
              <Home size={16} />
            </Link>
            <ChevronRight className="dg-home" size={14} />
            <span>{active?.[1] ?? 'Dashboard'}</span>
            <div className="dg-actions">
              {me.demo && <span className="dg-chip t-amber">Demo data</span>}
              <ThemeToggle />
              <Link
                href="/dashboard/notifications"
                className="dg-bell"
                aria-label={unread + ' unread notifications'}
              >
                <Bell size={18} />
                {unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}
              </Link>
              <Link className="dg-avatar" aria-label="My profile" href="/dashboard/profile">
                {me.profile.name.trim().slice(0, 1).toUpperCase()}
              </Link>
            </div>
          </div>
          <main id="workspace-main" className="dg-main">
            {active ? (
              children
            ) : (
              <Empty title="This page is unavailable for your role">
                <More href="/dashboard">Go to overview</More>
              </Empty>
            )}
          </main>
        </div>
      </div>
    </Session.Provider>
  );
}
