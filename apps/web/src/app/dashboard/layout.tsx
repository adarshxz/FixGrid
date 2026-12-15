import type { ReactNode } from 'react';
import { Workspace } from '@/features/workspace';
import './dashboard.css';

export const metadata = { title: 'Dashboard · FixGrid', robots: { index: false, follow: false } };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <Workspace>{children}</Workspace>;
}
