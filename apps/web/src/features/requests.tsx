'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ChevronRight, ClipboardList, Plus } from 'lucide-react';
import { useClock, usePage } from '@/hooks/dashboard';
import { useMe } from './workspace';
import {
  Chip,
  DeviceIcon,
  Empty,
  Header,
  More,
  Panel,
  Results,
  date,
  modelName,
  money,
  repairUrl,
  shortId,
  toTitle,
} from './ui';
import type { Repair } from './types';

export const NewRequest = () => (
  <Link href="/dashboard/requests/new" className="dg-btn">
    <Plus size={16} />
    New request
  </Link>
);

export function RequestRows({ rows, mode }: { rows: Repair[]; mode?: string }) {
  const now = useClock();
  return (
    <div className="dg-rows">
      {rows.map((r) => (
        <Link href={repairUrl(r.id)} key={r.id} className="dg-row dg-request">
          <DeviceIcon model={r.device.model} />
          <div className="dg-flex">
            <strong>{modelName(r.device.model)}</strong>
            <small>
              {r.category.name} · {r.shop.name}
            </small>
            <small>
              {shortId(r.id)} · {date(r.updatedAt)}
            </small>
            {mode === 'quotes' && (
              <div className="dg-quote-lines">
                {r.quotes.map((q) => (
                  <span key={q.id}>
                    {money(q.totalCost)} ·{' '}
                    {toTitle(
                      q.status === 'PENDING' && Date.parse(q.expiresAt) <= now
                        ? 'EXPIRED'
                        : q.status,
                    )}
                  </span>
                ))}
              </div>
            )}
            {mode === 'warranties' && r.job?.serviceRecord && (
              <small>
                {money(r.job.serviceRecord.finalCost)} ·{' '}
                {r.job.serviceRecord.warranty
                  ? 'Warranty ends ' + date(r.job.serviceRecord.warranty.endDate)
                  : 'No warranty issued'}
              </small>
            )}
          </div>
          <Chip
            value={
              mode === 'warranties'
                ? (r.job?.serviceRecord?.warranty?.status ?? 'UNAVAILABLE')
                : r.status
            }
          />
          <ChevronRight size={16} className="dg-muted" />
        </Link>
      ))}
    </div>
  );
}

const stages = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'DIAGNOSED',
  'QUOTE_PENDING',
  'QUOTE_REJECTED',
  'QUOTE_ACCEPTED',
  'AWAITING_PARTS',
  'IN_REPAIR',
  'QUALITY_CHECK',
  'READY_FOR_HANDOVER',
  'COMPLETED',
  'CANCELLED',
  'UNREPAIRABLE',
];
export function Requests({ mode }: { mode: 'requests' | 'repairs' | 'quotes' | 'warranties' }) {
  const me = useMe();
  const customer = me.role === 'CUSTOMER';
  const search = useSearchParams();
  const initial = search?.get('status') ?? '';
  const [status, setStatus] = useState(stages.includes(initial) ? initial : '');
  const deviceId = mode === 'requests' && search?.get('deviceId');
  const jobs = mode === 'repairs' || mode === 'warranties';
  const filters = new URLSearchParams();
  if (deviceId) filters.set('deviceId', deviceId);
  if (mode === 'quotes') filters.set('hasQuotes', 'true');
  if (mode === 'warranties') filters.set('status', 'COMPLETED');
  else if (status) filters.set('status', status);
  const query = usePage<Repair>(
    (jobs ? '/repairs' : '/repair-requests') + (filters.size ? '?' + filters : ''),
  );
  const [title, subtitle] = {
    requests: [
      customer ? 'Repair requests' : me.role === 'ADMIN' ? 'Repair oversight' : 'Incoming requests',
      'Open a request for the timeline, diagnosis and repair details.',
    ],
    repairs: [
      customer ? 'My repairs' : 'Repair jobs',
      'Track work from quote approval through handover.',
    ],
    quotes: [
      customer ? 'Quotes' : 'Quote management',
      customer
        ? 'Open a request to compare estimates and choose an offer.'
        : 'Open a quoted request to see decisions and submit additional options.',
    ],
    warranties: [
      customer ? 'Service history' : 'Warranty records',
      'Completed repairs with final costs, work performed and warranty details.',
    ],
  }[mode];
  return (
    <>
      <Header title={title} subtitle={subtitle}>
        {customer && <NewRequest />}
      </Header>
      <Panel
        title={query.data ? query.total + (query.total === 1 ? ' result' : ' results') : title}
        accessory={
          <div className="dg-actions">
            {deviceId && <More href="/dashboard/requests">All devices</More>}
            {mode !== 'warranties' && (
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                {stages.slice(jobs ? 5 : mode === 'quotes' ? 3 : 0).map((s) => (
                  <option key={s} value={s}>
                    {toTitle(s)}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      >
        <Results
          query={query}
          empty={
            <Empty icon={ClipboardList} title="No matching records">
              <p>{status ? 'Try another status.' : 'New activity will appear here.'}</p>
            </Empty>
          }
        >
          <RequestRows rows={query.rows} mode={mode} />
        </Results>
      </Panel>
    </>
  );
}
