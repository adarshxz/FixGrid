'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { useMe } from '@/features/workspace';
import { Empty, Loading, More } from '@/features/ui';
import { Account, Notifications } from '@/features/account';
import { Devices } from '@/features/customer/devices';
import { RequestWizard } from '@/features/customer/request-wizard';
import { Requests } from '@/features/requests';
import { RepairDetail } from '@/features/repair-detail';
import { Reviews, ShopProfile } from '@/features/technician/shop';
import { Inventory } from '@/features/technician/inventory';
import {
  Audit,
  Categories,
  Disputes,
  Moderation,
  Users,
  Verification,
} from '@/features/admin/management';

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <DashboardSection />
    </Suspense>
  );
}

function DashboardSection() {
  const segments = useParams<{ segments: string[] }>()?.segments ?? [];
  const [section, id] = segments;
  const me = useMe();
  const unavailable = (
    <Empty title="Page unavailable">
      <More href="/dashboard">Back to overview</More>
    </Empty>
  );
  if (segments.length > 2 || (id && section !== 'requests')) return unavailable;
  if (
    me.role === 'TECHNICIAN' &&
    !me.shopId &&
    !['profile', 'notifications', 'shop'].includes(section)
  ) {
    return (
      <Empty title="Register a repair shop first">
        <More href="/dashboard/shop">Set up shop profile</More>
      </Empty>
    );
  }
  if (section === 'requests' && id) {
    if (id === 'new' && me.role === 'CUSTOMER') return <RequestWizard />;
    return /^[\da-f-]{36}$/i.test(id) ? <RepairDetail key={id} id={id} /> : unavailable;
  }
  switch (section) {
    case 'profile':
      return <Account />;
    case 'notifications':
      return <Notifications />;
    case 'devices':
      return <Devices />;
    case 'requests':
    case 'quotes':
    case 'repairs':
    case 'warranties':
      return <Requests key={section} mode={section} />;
    case 'inventory':
      return <Inventory />;
    case 'shop':
      return <ShopProfile />;
    case 'reviews':
      return me.role === 'ADMIN' ? <Moderation /> : <Reviews />;
    case 'shops':
      return <Verification />;
    case 'users':
      return <Users />;
    case 'categories':
      return <Categories />;
    case 'audit':
      return <Audit />;
    case 'disputes':
      return <Disputes />;
    default:
      return unavailable;
  }
}
