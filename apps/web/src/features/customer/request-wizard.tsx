'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, BadgeCheck, Check, Plus, Send } from 'lucide-react';
import { useData, useOptions, useSave } from '@/hooks/dashboard';
import { api } from '@/lib/api';
import {
  Btn,
  DeviceIcon,
  Empty,
  Field,
  Header,
  Loading,
  Panel,
  Problem,
  modelName,
  repairUrl,
  toTitle,
} from '../ui';
import { DeviceEditor } from './devices';
import { imageTypes, photoError, upload } from './photos';
import type { Catalog, Device, Repair, Shop } from '../types';

const steps = ['Device', 'Issue', 'Symptoms', 'Photos', 'Shop', 'Review'];
const titles = [
  'Which device needs a repair?',
  'Choose an issue category',
  'Describe the symptoms',
  'Add photos (optional)',
  'Choose a verified shop',
  'Check your details',
];
export function RequestWizard() {
  const params = useSearchParams();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [deviceId, selectDevice] = useState(params?.get('deviceId') ?? '');
  const [categoryId, selectIssue] = useState('');
  const [symptoms, describe] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [location, setLocation] = useState('');
  const [shopId, selectShop] = useState(params?.get('shopId') ?? '');
  const [addDevice, setAddDevice] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const devices = useOptions<Device>('/devices');
  const catalog = useData<Catalog>('/categories');
  const device = devices.data?.find((x) => x.id === deviceId);
  const issue = catalog.data?.repairs.find((x) => x.id === categoryId);
  const shops = useOptions<Shop>(
    device && issue && step >= 4
      ? '/shops?type=' +
          device.model.type +
          '&categoryId=' +
          issue.id +
          (location.trim() ? '&location=' + encodeURIComponent(location.trim()) : '')
      : null,
  );
  const shop = shops.data?.find((x) => x.id === shopId);
  const problem = photoError(photos);
  const valid = Boolean(
    [device, issue, symptoms.trim().length >= 10, !problem, shop, device && issue && shop][step],
  );
  const submit = useSave(
    async () => {
      const imageKeys = await Promise.all(photos.map(upload));
      return api<Repair>('/repair-requests', {
        deviceId,
        categoryId,
        shopId,
        symptoms: symptoms.trim(),
        imageKeys,
        idempotencyKey,
      });
    },
    (result) => router.replace(repairUrl(result.id)),
  );

  return (
    <>
      <Header
        title="New repair request"
        subtitle="Send your symptoms and photos to a verified repair shop."
      />
      <Panel className="dg-wizard">
        <ol className="dg-steps">
          {steps.map((s, index) => (
            <li
              key={s}
              aria-current={step === index ? 'step' : undefined}
              className={step > index ? 'done' : ''}
            >
              <b>{step > index ? <Check size={15} /> : index + 1}</b>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <div className="dg-stack">
          <h2>{titles[step]}</h2>
          {step === 0 && (
            <>
              {devices.isPending ? (
                <Loading />
              ) : (
                <Problem error={devices.error} retry={() => devices.refetch()} />
              )}
              <div className="dg-pair">
                {devices.data?.map((item) => (
                  <button
                    className="dg-choice"
                    key={item.id}
                    aria-pressed={deviceId === item.id}
                    onClick={() => selectDevice(item.id)}
                  >
                    <DeviceIcon model={item.model} />
                    <div>
                      <strong>{modelName(item.model)}</strong>
                      <small>
                        {toTitle(item.model.type)} · {item.condition}
                      </small>
                    </div>
                  </button>
                ))}
              </div>
              <div>
                <Btn kind="line" onClick={() => setAddDevice(true)}>
                  <Plus size={16} />
                  Add device
                </Btn>
              </div>
              {addDevice && (
                <DeviceEditor
                  after={(item) => selectDevice(item.id)}
                  close={() => setAddDevice(false)}
                />
              )}
            </>
          )}
          {step === 1 && (
            <>
              {catalog.isPending ? (
                <Loading />
              ) : (
                <Problem error={catalog.error} retry={() => catalog.refetch()} />
              )}
              <div className="dg-pair">
                {catalog.data?.repairs.map((item) => (
                  <button
                    key={item.id}
                    aria-pressed={categoryId === item.id}
                    className="dg-choice"
                    onClick={() => selectIssue(item.id)}
                  >
                    <strong>{item.name}</strong>
                    {item.id === categoryId && <Check size={15} className="t-blue" />}
                  </button>
                ))}
              </div>
              {catalog.data?.repairs.length === 0 && (
                <Empty title="No issue categories available" />
              )}
            </>
          )}
          {step === 2 && (
            <>
              <p>
                Include when the problem began and what happens when you use the device. Leave out
                passcodes and personal information.
              </p>
              <Field label="Symptoms">
                <textarea
                  value={symptoms}
                  rows={6}
                  onChange={(e) => describe(e.target.value)}
                  maxLength={3000}
                  minLength={10}
                />
              </Field>
              <small>{symptoms.trim().length} / 3,000 characters · 10 minimum</small>
            </>
          )}
          {step === 3 && (
            <>
              <Field
                label="Device photos"
                hint="Up to five JPG, PNG or WebP files, 5 MB each. Avoid including personal information."
              >
                <input
                  type="file"
                  multiple
                  accept={imageTypes}
                  onChange={(e) => setPhotos(Array.from(e.target.files ?? []))}
                />
              </Field>
              {photos.map((file, index) => (
                <div className="dg-actions" key={index}>
                  <span className="dg-flex">{file.name}</span>
                  <Btn
                    kind="line"
                    aria-label={'Remove ' + file.name}
                    onClick={() => setPhotos(photos.filter((_, i) => i !== index))}
                  >
                    Remove
                  </Btn>
                </div>
              ))}
              {problem && (
                <p role="alert" className="t-red">
                  {problem}
                </p>
              )}
            </>
          )}
          {step === 4 && (
            <>
              <Field label="Filter by location">
                <input
                  type="search"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="City or locality"
                />
              </Field>
              {shops.isPending ? (
                <Loading />
              ) : shops.error ? (
                <Problem error={shops.error} retry={() => shops.refetch()} />
              ) : !shops.data.length ? (
                <Empty title="No matching shops">
                  <p>Try another location or select a different issue category.</p>
                </Empty>
              ) : (
                <div className="dg-pair">
                  {shops.data.map((item) => (
                    <button
                      className="dg-choice"
                      key={item.id}
                      aria-pressed={shopId === item.id}
                      onClick={() => selectShop(item.id)}
                    >
                      <BadgeCheck className="t-green" size={21} />
                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {item.location} ·{' '}
                          {item.rating == null
                            ? 'No reviews yet'
                            : item.rating.toFixed(1) + '/5 (' + item.reviewCount + ')'}
                        </small>
                        <small>{item.address}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {step === 5 && (
            <>
              <dl className="dg-kv dg-outlined">
                <div>
                  <dt>Device</dt>
                  <dd>{device && modelName(device.model)}</dd>
                </div>
                <div>
                  <dt>Issue</dt>
                  <dd>{issue?.name}</dd>
                </div>
                <div className="dg-wide">
                  <dt>Symptoms</dt>
                  <dd>{symptoms}</dd>
                </div>
                <div>
                  <dt>Photos</dt>
                  <dd>{photos.length}</dd>
                </div>
                <div>
                  <dt>Shop</dt>
                  <dd>
                    {shop?.name} · {shop?.location}
                  </dd>
                </div>
              </dl>
              <p>
                The shop can review this request and send you a quote. You decide whether to accept
                it.
              </p>
              <Problem error={submit.error} />
            </>
          )}
        </div>
        <div className="dg-actions">
          <Btn
            kind="line"
            disabled={submit.isPending || submit.isSuccess}
            onClick={() => (step ? setStep(step - 1) : router.push('/dashboard/requests'))}
          >
            <ArrowLeft size={15} />
            {step ? 'Back' : 'Cancel'}
          </Btn>
          {step < 5 ? (
            <Btn disabled={!valid} onClick={() => setStep(step + 1)}>
              Continue
              <ArrowRight size={15} />
            </Btn>
          ) : (
            <Btn
              disabled={!valid || submit.isSuccess}
              busy={submit.isPending}
              onClick={() => submit.mutate(undefined)}
            >
              <Send size={15} />
              Submit request
            </Btn>
          )}
        </div>
      </Panel>
    </>
  );
}
