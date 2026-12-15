'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Boxes,
  CheckCircle2,
  ClipboardList,
  MonitorSmartphone,
  ReceiptText,
  Store,
  Wrench,
} from 'lucide-react';
import { useData, usePage } from '@/hooks/dashboard';
import { useMe } from '@/features/workspace';
import {
  Chip,
  DeviceIcon,
  Empty,
  Header,
  Loading,
  More,
  Panel,
  Problem,
  Stat,
  modelName,
  toTitle,
} from '@/features/ui';
import { NewRequest, RequestRows } from '@/features/requests';
import { NoticeRows } from '@/features/account';
import type { Device, Notification, Overview, Part, Repair, Shop } from '@/features/types';

const AdminOverview = dynamic(() => import('@/features/admin/overview'), { loading: Loading });

export default function Dashboard() {
  const me = useMe();
  if (me.role === 'ADMIN') return <AdminOverview />;
  return <ServiceOverview />;
}

function ServiceOverview() {
  const me = useMe();
  const customer = me.role === 'CUSTOMER';
  const summary = useData<Overview>('/overview');
  const shop = useData<Shop | null>(customer ? null : '/shops/mine');
  const requests = usePage<Repair>(customer || me.shopId ? '/repair-requests' : null);
  const notices = usePage<Notification>('/notifications');
  const devices = usePage<Device>(customer ? '/devices' : null);
  const stats = summary.data;

  return (
    <>
      <Header
        title={
          customer
            ? 'Welcome, ' + me.profile.name.split(' ')[0]
            : shop.data?.name || 'Shop overview'
        }
        subtitle={
          customer
            ? 'Your devices and repair activity at a glance.'
            : 'Review incoming work, estimates and stock levels.'
        }
      >
        {customer ? (
          <NewRequest />
        ) : (
          <Link href="/dashboard/shop" className="dg-btn line">
            <Store size={16} />
            Shop profile
          </Link>
        )}
      </Header>
      <Problem error={summary.error} retry={() => summary.refetch()} />
      <Problem error={shop.error} retry={() => shop.refetch()} />
      {!customer && !shop.isPending && !shop.error && shop.data?.status !== 'APPROVED' && (
        <Panel
          title={
            shop.data
              ? 'Verification ' + shop.data.status.toLowerCase()
              : 'Register your repair shop'
          }
        >
          <p>
            {shop.data?.verifications?.[0]?.reason ||
              'Your shop must be approved before you can service repair requests.'}
          </p>
          <More href="/dashboard/shop">
            {shop.data ? 'Review shop profile' : 'Set up shop profile'}
          </More>
        </Panel>
      )}
      {summary.isPending && <Loading />}
      {stats && (
        <div className="dg-stats">
          {customer ? (
            <Stat
              icon={MonitorSmartphone}
              label="My devices"
              value={stats.devices}
              href="/dashboard/devices"
            />
          ) : (
            <Stat
              icon={Boxes}
              label="Low stock"
              value={stats.lowStock}
              tone="amber"
              href="/dashboard/inventory"
            />
          )}
          <Stat
            icon={ClipboardList}
            label="Active requests"
            value={stats.activeRequests}
            href="/dashboard/requests"
          />
          <Stat
            icon={ReceiptText}
            label="Pending quotes"
            value={stats.pendingQuotes}
            tone="amber"
            href="/dashboard/quotes?status=QUOTE_PENDING"
          />
          <Stat
            icon={Wrench}
            label="Ongoing repairs"
            value={stats.ongoingRepairs}
            href="/dashboard/repairs"
          />
          <Stat
            icon={CheckCircle2}
            label="Completed"
            value={stats.completedRepairs}
            href="/dashboard/warranties"
            tone="green"
          />
        </div>
      )}
      <div className="dg-split">
        <div className="dg-stack">
          {(customer || me.shopId) && (
            <Panel
              title="Recent requests"
              accessory={<More href="/dashboard/requests">View all</More>}
            >
              {requests.isPending ? (
                <Loading />
              ) : requests.error ? (
                <Problem error={requests.error} />
              ) : requests.rows.length ? (
                <RequestRows rows={requests.rows.slice(0, 5)} />
              ) : (
                <Empty title="No repair requests yet" icon={ClipboardList}>
                  {customer && <More href="/shops">Browse verified shops</More>}
                </Empty>
              )}
            </Panel>
          )}
          {customer && (
            <Panel
              title="My devices"
              accessory={<More href="/dashboard/devices">Manage devices</More>}
            >
              {devices.isPending ? (
                <Loading />
              ) : devices.error ? (
                <Problem error={devices.error} />
              ) : devices.rows.length ? (
                <div className="dg-pair">
                  {devices.rows.slice(0, 4).map((d) => (
                    <Link
                      className="dg-choice"
                      key={d.id}
                      href={'/dashboard/requests?deviceId=' + d.id}
                    >
                      <DeviceIcon model={d.model} />
                      <div>
                        <strong>{modelName(d.model)}</strong>
                        <small>
                          {toTitle(d.model.type)} · {d.condition}
                        </small>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <Empty title="Register your first device" icon={MonitorSmartphone}>
                  <More href="/dashboard/devices">Add a device</More>
                </Empty>
              )}
            </Panel>
          )}
        </div>
        <div className="dg-stack">
          <Panel
            title="Notifications"
            accessory={<More href="/dashboard/notifications">View all</More>}
          >
            {notices.isPending ? (
              <Loading />
            ) : notices.error ? (
              <Problem error={notices.error} />
            ) : notices.rows.length ? (
              <NoticeRows notices={notices.rows.slice(0, 4)} />
            ) : (
              <Empty title="No notifications yet" />
            )}
          </Panel>
          {!customer && me.shopId && <StockOverview />}
        </div>
      </div>
    </>
  );
}

function StockOverview() {
  const stock = usePage<Part>('/inventory');
  return (
    <Panel
      title="Recent inventory"
      accessory={<More href="/dashboard/inventory">Manage stock</More>}
    >
      {stock.isPending ? (
        <Loading />
      ) : stock.error ? (
        <Problem error={stock.error} />
      ) : !stock.rows.length ? (
        <Empty title="No stock recorded" icon={Boxes} />
      ) : (
        <div>
          {stock.rows.slice(0, 4).map((part) => (
            <div className="dg-row dg-wrap" key={part.id}>
              <div className="dg-flex">
                <strong>{part.name}</strong>
                <small>
                  {part.available} available · {part.reserved} reserved
                </small>
              </div>
              <Chip value={part.status} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
