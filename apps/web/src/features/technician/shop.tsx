'use client';

import { useState } from 'react';
import { Pencil, Star } from 'lucide-react';
import { api } from '@/lib/api';
import { readText, useData, usePage, useSave } from '@/hooks/dashboard';
import type { Catalog, Review, Shop } from '../types';
import {
  Btn,
  Chip,
  Empty,
  Field,
  Form,
  Header,
  Loading,
  More,
  Panel,
  Problem,
  Results,
  date,
  toTitle,
} from '../ui';
import { useMe } from '../workspace';

function EditShop({ shop, close }: { shop: Shop | null; close: () => void }) {
  const catalogs = useData<Catalog>('/categories');
  const save = useSave((form: FormData) => {
    if (!form.has('deviceTypes') || !form.has('categoryIds'))
      throw new Error('Choose at least one device type and service category.');
    return api(
      shop ? '/shops/' + shop.id : '/shops',
      {
        name: readText(form, 'name'),
        address: readText(form, 'address'),
        location: readText(form, 'location'),
        phone: readText(form, 'phone'),
        description: readText(form, 'description'),
        details: readText(form, 'details'),
        deviceTypes: form.getAll('deviceTypes'),
        categoryIds: form.getAll('categoryIds'),
      },
      shop ? 'PATCH' : 'POST',
    );
  }, close);
  if (catalogs.isPending) return <Loading />;
  if (catalogs.error) return <Problem error={catalogs.error} />;
  return (
    <Panel title={shop ? 'Edit shop' : 'Register your shop'} className="dg-narrow">
      <Form save={save}>
        <Field label="Shop name">
          <input name="name" required defaultValue={shop?.name} />
        </Field>
        <Field label="Contact number">
          <input
            type="tel"
            name="phone"
            required
            minLength={7}
            maxLength={20}
            defaultValue={shop?.phone}
          />
        </Field>
        <Field label="Location">
          <input
            name="location"
            required
            placeholder="City or locality"
            defaultValue={shop?.location}
          />
        </Field>
        <Field label="Street address">
          <input name="address" required defaultValue={shop?.address} />
        </Field>
        <Field wide label="Public description">
          <textarea name="description" required defaultValue={shop?.description} />
        </Field>
        <fieldset className="dg-wide">
          <legend>Supported devices</legend>
          <div className="dg-checks">
            {catalogs.data.devices.map((d) => (
              <label key={d.id}>
                <input
                  type="checkbox"
                  name="deviceTypes"
                  value={d.type}
                  defaultChecked={shop?.deviceTypes.includes(d.type)}
                />
                {toTitle(d.type)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="dg-wide">
          <legend>Service categories</legend>
          <div className="dg-checks">
            {catalogs.data.repairs.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  name="categoryIds"
                  value={c.id}
                  defaultChecked={shop?.categories.some((item) => item.id === c.id)}
                />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          wide
          label="Verification details"
          hint="Private to your shop and the verification team. Provide business registration details or references."
        >
          <textarea name="details" required defaultValue={shop?.verifications?.[0]?.details} />
        </Field>
        {shop && (
          <p className="dg-wide t-amber">
            Saving changes sends the shop for verification again. New requests, quotes and repair
            updates will pause until approval.
          </p>
        )}
        <div className="dg-wide dg-actions">
          <Btn busy={save.isPending} type="submit">
            Submit for verification
          </Btn>
          {shop && (
            <Btn kind="line" onClick={close}>
              Cancel
            </Btn>
          )}
        </div>
      </Form>
    </Panel>
  );
}
export function ShopInfo({ shop }: { shop: Shop }) {
  return (
    <div className="dg-stack">
      <p>{shop.description}</p>
      <dl className="dg-kv">
        <div>
          <dt>Address</dt>
          <dd>
            {shop.address}, {shop.location}
          </dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>{shop.phone}</dd>
        </div>
        <div>
          <dt>Devices</dt>
          <dd>{shop.deviceTypes.map(toTitle).join(', ')}</dd>
        </div>
        <div>
          <dt>Services</dt>
          <dd>{shop.categories.map((c) => c.name).join(', ')}</dd>
        </div>
      </dl>
      {shop.verifications?.map((v, i) => (
        <details key={v.id} open={i === 0} className="dg-outlined">
          <summary>
            {date(v.createdAt)} · {toTitle(v.status)}
          </summary>
          <p>{v.details}</p>
          {v.reason && <p>Decision · {v.reason}</p>}
        </details>
      ))}
    </div>
  );
}
export function ShopProfile() {
  const [editing, setEditing] = useState(false);
  const query = useData<Shop | null>('/shops/mine');
  if (query.isPending) return <Loading />;
  if (query.error) return <Problem error={query.error} />;
  const shop = query.data;
  return (
    <>
      <Header title="Shop profile" subtitle="Manage your public listing and verification details.">
        {shop && !editing && (
          <Btn kind="line" onClick={() => setEditing(true)}>
            <Pencil size={15} />
            Edit shop
          </Btn>
        )}
      </Header>
      {!shop || editing ? (
        <EditShop shop={shop} close={() => setEditing(false)} />
      ) : (
        <Panel className="dg-narrow" title={shop.name} accessory={<Chip value={shop.status} />}>
          <ShopInfo shop={shop} />
          {shop.status === 'APPROVED' && (
            <div className="dg-row">
              <More href={'/shops/' + shop.id}>View public listing</More>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
export function Reviews() {
  const me = useMe();
  const shop = useData<Shop | null>('/shops/mine');
  const reviews = usePage<Review>(
    shop.data?.status === 'APPROVED' ? '/shops/' + me.shopId + '/reviews' : null,
  );
  if (shop.isPending) return <Loading />;
  if (shop.error) return <Problem error={shop.error} />;
  return (
    <>
      <Header title="Customer reviews" subtitle="Published feedback from completed repairs." />
      {shop.data?.status !== 'APPROVED' ? (
        <Panel>
          <More href="/dashboard/shop">Complete shop verification first</More>
        </Panel>
      ) : (
        <Panel
          title={
            shop.data.rating == null
              ? 'No ratings'
              : shop.data.rating.toFixed(1) + ' / 5 · ' + shop.data.reviewCount + ' reviews'
          }
        >
          <Results query={reviews} empty={<Empty title="No published reviews yet" icon={Star} />}>
            {reviews.rows.map((r) => (
              <div className="dg-row" key={r.id}>
                <div className="dg-flex">
                  <strong>{r.rating} / 5</strong>
                  <p>{r.comment}</p>
                  <small>{date(r.createdAt)}</small>
                </div>
              </div>
            ))}
          </Results>
        </Panel>
      )}
    </>
  );
}
