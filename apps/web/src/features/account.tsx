'use client';

import { Bell } from 'lucide-react';
import { useMe } from './workspace';
import { readText, usePage, useSave } from '@/hooks/dashboard';
import { api } from '@/lib/api';
import {
  Action,
  Btn,
  Chip,
  Empty,
  Field,
  Form,
  Header,
  More,
  Panel,
  Results,
  Saved,
  date,
  repairUrl,
} from './ui';
import type { Notification } from './types';

export function Account() {
  const me = useMe();
  const save = useSave((form: FormData) =>
    api(
      '/users/me',
      {
        name: readText(form, 'name'),
        phone: readText(form, 'phone'),
        location: readText(form, 'location'),
      },
      'PATCH',
    ),
  );
  return (
    <>
      <Header title="My profile" subtitle="Manage the contact details on your account." />
      <Panel title="Contact information" className="dg-narrow" accessory={<Chip value={me.role} />}>
        <Form save={save}>
          <Field label="Full name">
            <input required name="name" defaultValue={me.profile.name} autoComplete="name" />
          </Field>
          <Field label="Email">
            <input disabled value={me.email} />
          </Field>
          <Field label="Phone">
            <input
              name="phone"
              type="tel"
              minLength={7}
              maxLength={20}
              defaultValue={me.profile.phone ?? ''}
              autoComplete="tel"
            />
          </Field>
          <Field label="Location">
            <input
              name="location"
              defaultValue={me.profile.location ?? ''}
              autoComplete="address-level2"
            />
          </Field>
          <div className="dg-actions dg-wide">
            <Btn type="submit" busy={save.isPending}>
              Save changes
            </Btn>
            {save.isSuccess && <Saved>Profile saved</Saved>}
          </div>
        </Form>
      </Panel>
    </>
  );
}

export function NoticeRows({ notices }: { notices: Notification[] }) {
  return (
    <div className="dg-rows">
      {notices.map((n) => (
        <div key={n.id} className="dg-row dg-notice">
          <span className={n.readAt ? 'dg-icon muted' : 'dg-icon'}>
            <Bell size={17} />
          </span>
          <div className="dg-flex">
            <strong>{n.title}</strong>
            <p>{n.message}</p>
            <div className="dg-actions">
              <small>{date(n.createdAt, true)}</small>
              {n.requestId && <More href={repairUrl(n.requestId)}>View request</More>}
            </div>
          </div>
          {!n.readAt && (
            <Action
              label="Mark as read"
              kind="ghost"
              path={'/notifications/' + n.id + '/read'}
              method="PATCH"
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function Notifications() {
  const query = usePage<Notification>('/notifications');
  return (
    <>
      <Header title="Notifications" subtitle="Repair updates, quotes and warranty reminders." />
      <Panel>
        <Results query={query} empty={<Empty title="No notifications yet" icon={Bell} />}>
          <NoticeRows notices={query.rows} />
        </Results>
      </Panel>
    </>
  );
}
