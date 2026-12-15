'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { readText, useData, useSave } from '@/hooks/dashboard';
import { useMe } from './workspace';
import { Progress } from './technician/progress';
import { Photo } from './customer/photos';
import { Quotes } from './quotes';
import type { Repair } from './types';
import {
  Action,
  Btn,
  Chip,
  DeviceIcon,
  Field,
  Form,
  Header,
  Loading,
  More,
  Panel,
  Problem,
  date,
  modelName,
  money,
  shortId,
  toTitle,
} from './ui';

function Summary({ r }: { r: Repair }) {
  const [edit, setEdit] = useState(false);
  const customer = useMe().role === 'CUSTOMER';
  const save = useSave(
    (form: FormData) =>
      api('/repair-requests/' + r.id, { symptoms: readText(form, 'symptoms') }, 'PATCH'),
    () => setEdit(false),
  );
  return (
    <Panel
      title="Request details"
      accessory={
        customer &&
        r.status === 'SUBMITTED' &&
        !edit && (
          <Btn kind="line" onClick={() => setEdit(true)}>
            Edit symptoms
          </Btn>
        )
      }
    >
      <div className="dg-stack">
        <div className="dg-actions">
          {r.device.imageKey ? (
            <Photo fileKey={r.device.imageKey} alt="Device" />
          ) : (
            <DeviceIcon model={r.device.model} />
          )}
          <div className="dg-flex">
            <strong>{modelName(r.device.model)}</strong>
            <p>
              {r.device.condition} · Purchased {date(r.device.purchaseDate)}
            </p>
          </div>
        </div>
        <dl className="dg-kv">
          <div>
            <dt>Issue</dt>
            <dd>{r.category.name}</dd>
          </div>
          <div>
            <dt>Shop</dt>
            <dd>
              {r.shop.name} · {r.shop.location}
            </dd>
          </div>
          {!edit && (
            <div className="dg-wide">
              <dt>Reported symptoms</dt>
              <dd>{r.symptoms}</dd>
            </div>
          )}
        </dl>
        {edit && (
          <Form save={save}>
            <Field label="Symptoms" wide>
              <textarea
                name="symptoms"
                defaultValue={r.symptoms}
                required
                minLength={10}
                maxLength={3000}
              />
            </Field>
            <div className="dg-wide dg-actions">
              <Btn type="submit" busy={save.isPending}>
                Save changes
              </Btn>
              <Btn kind="line" onClick={() => setEdit(false)}>
                Cancel
              </Btn>
            </div>
          </Form>
        )}
        {r.images.length > 0 && (
          <div className="dg-actions">
            {r.images.map((image, i) => (
              <Photo key={image.id} fileKey={image.key} alt={'Symptom photo ' + (i + 1)} />
            ))}
          </div>
        )}
        {r.diagnosis && (
          <div className="dg-outlined">
            <strong>Technician diagnosis</strong>
            <p>{r.diagnosis.findings}</p>
            <small>{date(r.diagnosis.createdAt, true)}</small>
          </div>
        )}
      </div>
    </Panel>
  );
}
function Timeline({ r }: { r: Repair }) {
  const me = useMe();
  return (
    <Panel title="Repair timeline">
      <ol className="dg-timeline">
        {r.history.map((entry) => (
          <li key={entry.id}>
            <strong>{toTitle(entry.toStatus)}</strong>
            <small>
              {date(entry.createdAt, true)} ·{' '}
              {entry.actorId === me.id
                ? 'You'
                : entry.actorId === r.userId
                  ? 'Customer'
                  : 'Technician'}
            </small>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
function Issues({ r }: { r: Repair }) {
  const customer = useMe().role === 'CUSTOMER';
  const [show, setShow] = useState(false);
  const save = useSave(
    (form: FormData) =>
      api('/repair-requests/' + r.id + '/disputes', { description: readText(form, 'message') }),
    () => setShow(false),
  );
  if (!customer && !r.disputes.length) return null;
  return (
    <Panel title="Disputes">
      <div className="dg-stack">
        {r.disputes.map((dispute, i) => (
          <div key={i}>
            <small>
              {date(dispute.createdAt, true)} · {dispute.resolution ? 'Resolved' : 'Open'}
            </small>
            <p>{dispute.description}</p>
            {dispute.resolution && (
              <div className="dg-outlined">
                <strong>Resolution</strong>
                <p>{dispute.resolution}</p>
              </div>
            )}
          </div>
        ))}
        {customer &&
          !r.disputes.some((d) => !d.resolution) &&
          (show ? (
            <Form save={save}>
              <Field label="What went wrong?" wide>
                <textarea required minLength={10} maxLength={2000} name="message" />
              </Field>
              <div className="dg-actions dg-wide">
                <Btn type="submit" busy={save.isPending}>
                  Submit dispute
                </Btn>
                <Btn kind="line" onClick={() => setShow(false)}>
                  Cancel
                </Btn>
              </div>
            </Form>
          ) : (
            <div>
              <Btn kind="line" onClick={() => setShow(true)}>
                Report a dispute
              </Btn>
            </div>
          ))}
      </div>
    </Panel>
  );
}
function ServiceRecord({ r }: { r: Repair }) {
  const customer = useMe().role === 'CUSTOMER';
  const save = useSave((form: FormData) =>
    api('/repairs/' + r.id + '/review', {
      rating: Number(form.get('rating')),
      comment: readText(form, 'comment'),
    }),
  );
  if (!r.job?.serviceRecord) return null;
  const { serviceRecord: record, partsUsed, review } = r.job;
  const warranty = record.warranty;
  return (
    <>
      <Panel
        title="Service record"
        accessory={
          <Chip
            value={warranty?.status ?? 'UNAVAILABLE'}
            label={warranty ? toTitle(warranty.status) + ' warranty' : 'No warranty'}
          />
        }
      >
        <dl className="dg-kv">
          <div>
            <dt>Repair ID</dt>
            <dd>{r.job.id}</dd>
          </div>
          <div>
            <dt>Completed</dt>
            <dd>{date(record.completedAt, true)}</dd>
          </div>
          <div>
            <dt>Device</dt>
            <dd>{modelName(r.device.model)}</dd>
          </div>
          <div>
            <dt>Shop</dt>
            <dd>{r.shop.name}</dd>
          </div>
          <div className="dg-wide">
            <dt>Work performed</dt>
            <dd>{record.workPerformed}</dd>
          </div>
          <div>
            <dt>Parts installed</dt>
            <dd>{partsUsed.map((p) => p.part.name + ' × ' + p.quantity).join(', ') || 'None'}</dd>
          </div>
          <div>
            <dt>Final cost</dt>
            <dd>{money(record.finalCost)}</dd>
          </div>
          {warranty && (
            <>
              <div>
                <dt>Warranty starts</dt>
                <dd>{date(warranty.startDate)}</dd>
              </div>
              <div>
                <dt>Warranty ends</dt>
                <dd>
                  {date(warranty.endDate)} · {warranty.durationDays} days
                </dd>
              </div>
              <div className="dg-wide">
                <dt>Warranty terms</dt>
                <dd>{warranty.terms}</dd>
              </div>
            </>
          )}
        </dl>
      </Panel>
      {(customer || review) && (
        <Panel title={customer ? 'Your review' : 'Customer review'}>
          {review ? (
            <div className="dg-stack">
              <div className="dg-actions">
                <strong>{review.rating} / 5</strong>
                <Chip value={review.status} />
                <small>{date(review.createdAt)}</small>
              </div>
              <p>{review.comment}</p>
            </div>
          ) : (
            <Form save={save}>
              <Field label="Rating" wide>
                <select name="rating" required defaultValue="">
                  <option value="" disabled>
                    Choose a rating
                  </option>
                  {[5, 4, 3, 2, 1].map((v) => (
                    <option key={v} value={v}>
                      {v} / 5
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Review" wide>
                <textarea name="comment" required minLength={5} maxLength={2000} />
              </Field>
              <div className="dg-wide">
                <Btn busy={save.isPending} type="submit">
                  Submit review
                </Btn>
              </div>
            </Form>
          )}
        </Panel>
      )}
    </>
  );
}
const cancellable = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'DIAGNOSED',
  'QUOTE_PENDING',
  'QUOTE_ACCEPTED',
  'QUOTE_REJECTED',
  'AWAITING_PARTS',
];
export function RepairDetail({ id }: { id: string }) {
  const me = useMe();
  const query = useData<Repair>('/repair-requests/' + id);
  if (query.isPending) return <Loading />;
  if (query.error) return <Problem error={query.error} retry={() => query.refetch()} />;
  const r = query.data;
  return (
    <>
      <div>
        <More href="/dashboard/requests">All repair requests</More>
      </div>
      <Header title={'Request ' + shortId(r.id)} subtitle={'Submitted ' + date(r.createdAt, true)}>
        <Chip value={r.status} />
        {me.role !== 'ADMIN' && cancellable.includes(r.status) && (
          <Action
            path={'/repair-requests/' + r.id + '/cancel'}
            kind="line"
            label="Cancel request"
            confirm="Confirm cancellation"
            description="This closes the request and releases any unused part reservations. This cannot be undone."
          />
        )}
      </Header>
      <div className="dg-split">
        <div className="dg-stack">
          {r.status === 'AWAITING_PARTS' && (
            <div className="dg-outlined">
              <p className="t-amber">
                The quote is approved. Repair can start once all required parts are reserved.
              </p>
            </div>
          )}
          {me.role === 'TECHNICIAN' && <Progress key={r.status} r={r} />}
          <ServiceRecord r={r} />
          <Summary r={r} />
          <Quotes r={r} />
        </div>
        <div className="dg-stack">
          <Timeline r={r} />
          {Boolean(r.job?.reservations.length) && (
            <Panel title="Part reservations">
              {r.job?.reservations.map((p) => (
                <div key={p.partId} className="dg-row">
                  <span className="dg-flex">
                    {p.part.name} × {p.quantity}
                  </span>
                  <Chip value={p.status} />
                </div>
              ))}
            </Panel>
          )}
          <Panel title="Shop details">
            <strong>{r.shop.name}</strong>
            <p>
              {r.shop.address}
              {!r.shop.address.includes(r.shop.location) && ', ' + r.shop.location}
            </p>
            <small>{r.shop.phone}</small>
          </Panel>
          <Issues r={r} />
        </div>
      </div>
    </>
  );
}
