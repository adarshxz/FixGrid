'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { readText, useData, usePage, useSave } from '@/hooks/dashboard';
import {
  Action,
  Btn,
  Chip,
  Dialog,
  Field,
  Form,
  Header,
  Loading,
  More,
  Panel,
  Problem,
  Results,
  date,
  repairUrl,
  toTitle,
} from '../ui';
import { ShopInfo } from '../technician/shop';
import { useMe } from '../workspace';
import type { Catalog, Profile, Review, Shop } from '../types';

function Decision({
  label,
  path,
  body = {},
  method = 'PATCH',
  negative,
  resolution,
}: {
  label: string;
  path: string;
  body?: object;
  method?: string;
  negative?: boolean;
  resolution?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const save = useSave(
    (form: FormData) =>
      api(
        path,
        {
          ...body,
          [resolution ? 'resolution' : 'reason']: readText(form, 'reason'),
        },
        method,
      ),
    () => setOpen(false),
  );
  const kind = negative ? 'danger' : 'line';
  return (
    <>
      <Btn kind={kind} onClick={() => setOpen(true)}>
        {label}
      </Btn>
      {open && (
        <Dialog
          title={label}
          close={() => {
            if (!save.isPending) {
              setOpen(false);
              save.reset();
            }
          }}
        >
          <Form save={save}>
            <Field
              label={resolution ? 'Resolution' : 'Reason for decision'}
              wide
              hint="This decision is recorded in the audit log."
            >
              <textarea name="reason" required maxLength={2000} />
            </Field>
            <div className="dg-wide">
              <Btn busy={save.isPending} type="submit" kind={negative ? 'danger' : 'primary'}>
                Confirm {label.toLowerCase()}
              </Btn>
            </div>
          </Form>
        </Dialog>
      )}
    </>
  );
}

export function Verification() {
  const params = useSearchParams();
  const [all, setAll] = useState(params?.get('view') === 'all');
  const shops = usePage<Shop>(all ? '/admin/shops' : '/admin/shops/pending');
  return (
    <>
      <Header
        title="Shop verification"
        subtitle="Review applications, business details and past decisions."
      >
        <Btn kind="line" onClick={() => setAll(!all)}>
          {all ? 'Pending only' : 'Show all shops'}
        </Btn>
      </Header>
      <Results query={shops}>
        {shops.rows.map((s) => (
          <Panel key={s.id} title={s.name} accessory={<Chip value={s.status} />}>
            <div className="dg-stack">
              <ShopInfo shop={s} />
              <div className="dg-actions">
                {s.status !== 'APPROVED' && (
                  <Decision
                    label="Approve shop"
                    method="POST"
                    path={'/admin/shops/' + s.id + '/approve'}
                  />
                )}
                {s.status !== 'REJECTED' && (
                  <Decision
                    negative
                    label="Reject shop"
                    method="POST"
                    path={'/admin/shops/' + s.id + '/reject'}
                  />
                )}
              </div>
            </div>
          </Panel>
        ))}
      </Results>
    </>
  );
}

export function Users() {
  const me = useMe();
  const users = usePage<{
    id: string;
    email: string;
    profile: Profile;
    role: string;
    active: boolean;
  }>('/admin/users');
  return (
    <>
      <Header
        title="Users"
        subtitle="Manage account access and record the reason for each change."
      />
      <Panel>
        <Results query={users}>
          {users.rows.map((u) => (
            <div className="dg-row dg-wrap" key={u.id}>
              <div className="dg-flex">
                <strong>{u.profile.name}</strong>
                <small>
                  {u.email} · {toTitle(u.role)}
                </small>
              </div>
              <Chip value={u.active ? 'ACTIVE' : 'SUSPENDED'} />
              {u.id !== me.id && (
                <Decision
                  negative={u.active}
                  label={u.active ? 'Suspend' : 'Reactivate'}
                  path={'/admin/users/' + u.id}
                  body={{ active: !u.active }}
                />
              )}
            </div>
          ))}
        </Results>
      </Panel>
    </>
  );
}
export function Moderation() {
  const reviews = usePage<Review & { shop: { name: string }; reason?: string }>('/admin/reviews');
  return (
    <>
      <Header
        title="Review moderation"
        subtitle="Inspect verified reviews and manage publication."
      />
      <Results query={reviews}>
        {reviews.rows.map((r) => (
          <Panel key={r.id} title={r.shop.name} accessory={<Chip value={r.status} />}>
            <div className="dg-stack">
              <small>
                {r.rating} / 5 · {date(r.createdAt, true)}
              </small>
              <p>{r.comment}</p>
              {r.reason && <small>Last decision · {r.reason}</small>}
              <div>
                <Decision
                  path={'/admin/reviews/' + r.id}
                  negative={r.status === 'PUBLISHED'}
                  label={r.status === 'PUBLISHED' ? 'Hide review' : 'Restore review'}
                  body={{ status: r.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED' }}
                />
              </div>
            </div>
          </Panel>
        ))}
      </Results>
    </>
  );
}
export function Disputes() {
  const disputes = usePage<{
    id: string;
    requestId: string;
    description: string;
    resolution?: string;
    createdAt: string;
    resolvedAt?: string;
  }>('/admin/disputes');
  return (
    <>
      <Header
        title="Disputes"
        subtitle="Investigate reported issues and document your resolution."
      />
      <Results query={disputes}>
        {disputes.rows.map((d) => (
          <Panel
            key={d.id}
            title={date(d.createdAt, true)}
            accessory={<Chip value={d.resolvedAt ? 'RESOLVED' : 'OPEN'} />}
          >
            <div className="dg-stack">
              <p>{d.description}</p>
              {d.resolution && (
                <div className="dg-outlined">
                  <strong>Resolution</strong>
                  <p>{d.resolution}</p>
                </div>
              )}
              <div className="dg-actions">
                <More href={repairUrl(d.requestId)}>Inspect request</More>
                {!d.resolvedAt && (
                  <Decision path={'/admin/disputes/' + d.id} resolution label="Resolve dispute" />
                )}
              </div>
            </div>
          </Panel>
        ))}
      </Results>
    </>
  );
}
export function Categories() {
  const catalog = useData<Catalog>('/categories');
  const [name, setName] = useState('');
  const save = useSave(
    (form: FormData) => api('/admin/categories', { name: readText(form, 'name') }),
    () => setName(''),
  );
  if (catalog.isPending) return <Loading />;
  if (catalog.error) return <Problem error={catalog.error} />;
  return (
    <>
      <Header
        title="Categories"
        subtitle="Choose which devices and repairs are available for new requests."
      />
      <div className="dg-pair">
        {(['devices', 'repairs'] as const).map((kind) => (
          <Panel key={kind} title={kind === 'devices' ? 'Device types' : 'Repair categories'}>
            {catalog.data[kind].map((item) => (
              <div key={item.id} className="dg-row dg-wrap">
                <strong className="dg-flex">
                  {'type' in item ? toTitle(item.type) : item.name}
                </strong>
                <Chip value={item.active ? 'ACTIVE' : 'DISABLED'} />
                <Action
                  path={'/admin/categories/' + item.id}
                  method="PATCH"
                  kind="line"
                  label={item.active ? 'Disable' : 'Enable'}
                  body={{ kind, active: !item.active }}
                  confirm="Apply change"
                  description="This updates category availability across the platform."
                />
              </div>
            ))}
            {kind === 'repairs' && (
              <Form save={save}>
                <Field wide label="New repair category">
                  <input
                    name="name"
                    maxLength={100}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <div className="dg-wide">
                  <Btn type="submit" busy={save.isPending}>
                    Add category
                  </Btn>
                </div>
              </Form>
            )}
          </Panel>
        ))}
      </div>
    </>
  );
}
export function Audit() {
  const audit = usePage<{
    id: string;
    actorId: string;
    action: string;
    entity: string;
    entityId: string;
    reason?: string;
    createdAt: string;
  }>('/admin/audit-logs');
  return (
    <>
      <Header title="Audit logs" subtitle="Administrative actions, actors and recorded reasons." />
      <Panel>
        <Results query={audit}>
          {audit.rows.map((entry) => (
            <div className="dg-row" key={entry.id}>
              <div className="dg-flex">
                <strong>
                  {toTitle(entry.action)} · {date(entry.createdAt, true)}
                </strong>
                <small>
                  Actor {entry.actorId} · {entry.entity} {entry.entityId}
                </small>
                {entry.reason && <p>{entry.reason}</p>}
              </div>
            </div>
          ))}
        </Results>
      </Panel>
    </>
  );
}
