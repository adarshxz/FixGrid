'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Boxes,
  CheckCircle2,
  FileCheck,
  ReceiptText,
  Store,
  UsersRound,
  Wrench,
} from 'lucide-react';
import { useData, usePage } from '@/hooks/dashboard';
import { Header, Loading, More, Panel, Problem, Stat } from '../ui';
import { RequestRows } from '../requests';
import type { Repair } from '../types';

interface Metrics {
  users: number;
  verifiedShops: number;
  pendingShops: number;
  activeRepairs: number;
  completedRepairs: number;
  acceptanceRate: number | null;
  lowStock: number;
  trends: { month: string; count: number }[];
}
export default function AdminOverview() {
  const query = useData<Metrics>('/admin/overview');
  const latest = usePage<Repair>('/repair-requests');
  if (query.isPending) return <Loading />;
  if (query.error) return <Problem error={query.error} retry={() => query.refetch()} />;
  const m = query.data;
  return (
    <>
      <Header
        title="Platform overview"
        subtitle="Verification, repair activity and inventory across all shops."
      />
      <div className="dg-stats dg-platform-stats">
        <Stat icon={UsersRound} label="Users" value={m.users} href="/dashboard/users" />
        <Stat
          icon={Store}
          label="Verified shops"
          value={m.verifiedShops}
          tone="green"
          href="/dashboard/shops?view=all"
        />
        <Stat
          icon={FileCheck}
          label="Pending shops"
          value={m.pendingShops}
          tone="amber"
          href="/dashboard/shops"
        />
        <Stat icon={Boxes} label="Low stock items" value={m.lowStock} tone="amber" />
        <Stat
          icon={Wrench}
          label="Active repairs"
          value={m.activeRepairs}
          href="/dashboard/requests"
        />
        <Stat
          icon={CheckCircle2}
          label="Completed"
          value={m.completedRepairs}
          tone="green"
          href="/dashboard/requests?status=COMPLETED"
        />
        <Stat
          icon={ReceiptText}
          label="Quote acceptance"
          value={m.acceptanceRate == null ? '—' : m.acceptanceRate + '%'}
        />
      </div>
      <div className="dg-split">
        <Panel title="Completed repairs" accessory={<small>Last six months</small>}>
          <div role="img" aria-label={m.trends.map((t) => t.month + ' ' + t.count).join(', ')}>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={m.trends} margin={{ top: 12, right: 18, bottom: 0, left: -22 }}>
                <defs>
                  <linearGradient id="dg-trend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                  }}
                />
                <Area
                  dataKey="count"
                  name="Completed"
                  type="monotone"
                  fill="url(#dg-trend)"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel
          title="Recent activity"
          accessory={<More href="/dashboard/requests">All requests</More>}
        >
          {latest.isPending ? (
            <Loading />
          ) : latest.error ? (
            <Problem error={latest.error} />
          ) : !latest.rows.length ? (
            <p>No repair requests yet.</p>
          ) : (
            <RequestRows rows={latest.rows.slice(0, 4)} />
          )}
        </Panel>
      </div>
    </>
  );
}
