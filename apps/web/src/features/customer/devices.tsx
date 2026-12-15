'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Pencil, Plus, MonitorSmartphone } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { deviceType } from '@fixgrid/shared';
import { useData, usePage, useSave } from '@/hooks/dashboard';
import { api } from '@/lib/api';
import {
  Action,
  Btn,
  DeviceIcon,
  Dialog,
  Empty,
  Field,
  Header,
  Loading,
  More,
  Panel,
  Problem,
  Results,
  date,
  modelName,
  toTitle,
} from '../ui';
import type { Catalog, Device } from '../types';
import { imageTypes, Photo, upload } from './photos';

const deviceSchema = z.object({
  type: deviceType,
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(100),
  purchaseDate: z.iso.date(),
  condition: z.string().trim().min(1).max(100),
  serial: z.string().trim().max(120),
});
type DeviceInput = z.infer<typeof deviceSchema>;
function age(purchaseDate: string) {
  const bought = new Date(purchaseDate),
    today = new Date();
  const months = Math.max(
    0,
    (today.getFullYear() - bought.getFullYear()) * 12 +
      today.getMonth() -
      bought.getMonth() -
      Number(today.getDate() < bought.getDate()),
  );
  return months < 1
    ? 'Under a month'
    : [months > 11 && Math.floor(months / 12) + ' yr', months % 12 > 0 && (months % 12) + ' mo']
        .filter(Boolean)
        .join(' ');
}
export function DeviceEditor({
  device,
  close,
  after,
}: {
  device?: Device;
  close: () => void;
  after?: (device: Device) => void;
}) {
  const [image, setImage] = useState<File>();
  const catalog = useData<Catalog>('/categories');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<DeviceInput>({
    resolver: zodResolver(deviceSchema),
    defaultValues: {
      type: device?.model.type,
      brand: device?.model.brand,
      model: device?.model.model,
      purchaseDate: device?.purchaseDate.slice(0, 10),
      condition: device?.condition ?? 'Good',
      serial: '',
    },
  });
  const save = useSave(
    async (values: DeviceInput) => {
      const imageKey = image ? await upload(image) : undefined;
      return api<Device>(
        device ? '/devices/' + device.id : '/devices',
        { ...values, serial: values.serial || undefined, imageKey },
        device ? 'PATCH' : 'POST',
      );
    },
    (result) => {
      after?.(result);
      close();
    },
  );
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
  return (
    <Dialog
      title={device ? 'Edit device' : 'Add device'}
      close={() => {
        if (!save.isPending) close();
      }}
    >
      {catalog.isPending ? (
        <Loading />
      ) : catalog.error ? (
        <Problem error={catalog.error} />
      ) : (
        <form className="dg-form" onSubmit={handleSubmit((values) => save.mutate(values))}>
          <Field label="Device type" error={errors.type?.message}>
            <select {...register('type')} required>
              <option value="">Select a type</option>
              {catalog.data.devices.map((d) => (
                <option key={d.id} value={d.type}>
                  {toTitle(d.type)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Condition" error={errors.condition?.message}>
            <input {...register('condition')} list="dg-conditions" required />
            <datalist id="dg-conditions">
              {['Excellent', 'Good', 'Fair', 'Poor', 'Not working'].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Brand" error={errors.brand?.message}>
            <input {...register('brand')} required />
          </Field>
          <Field label="Model" error={errors.model?.message}>
            <input {...register('model')} required />
          </Field>
          <Field label="Purchase date" error={errors.purchaseDate?.message}>
            <input type="date" {...register('purchaseDate')} required max={localDate} />
          </Field>
          <Field label="Serial number (optional)" error={errors.serial?.message}>
            <input
              type="password"
              autoComplete="off"
              {...register('serial')}
              placeholder={device?.hasSerial ? 'Saved securely' : ''}
            />
          </Field>
          <Field label="Device photo (optional)" hint="JPG, PNG or WebP, up to 5 MB." wide>
            <input
              type="file"
              accept={imageTypes}
              onChange={(e) => setImage(e.target.files?.[0])}
            />
          </Field>
          <div className="dg-wide">
            <Problem error={save.error} />
          </div>
          <div className="dg-wide dg-actions end">
            <Btn kind="line" disabled={save.isPending} onClick={close}>
              Cancel
            </Btn>
            <Btn type="submit" busy={save.isPending}>
              Save device
            </Btn>
          </div>
        </form>
      )}
    </Dialog>
  );
}
export function Devices() {
  const devices = usePage<Device>('/devices');
  const [editor, edit] = useState<Device | 'new' | null>(null);
  return (
    <>
      <Header
        title="My devices"
        subtitle="Keep your phones, laptops and repair histories together."
      >
        <Btn onClick={() => edit('new')}>
          <Plus size={16} />
          Add device
        </Btn>
      </Header>
      <Results
        query={devices}
        empty={
          <Panel>
            <Empty title="Register your first device" icon={MonitorSmartphone}>
              <p>Add a smartphone or laptop to request a repair.</p>
            </Empty>
          </Panel>
        }
      >
        <div className="dg-cards">
          {devices.rows.map((device) => (
            <Panel key={device.id} className="dg-stack">
              <div className="dg-actions">
                {device.imageKey ? (
                  <Photo fileKey={device.imageKey} alt={modelName(device.model)} />
                ) : (
                  <DeviceIcon model={device.model} />
                )}
                <div className="dg-flex">
                  <small>{toTitle(device.model.type)}</small>
                  <h2>{modelName(device.model)}</h2>
                </div>
                <Btn
                  kind="ghost"
                  aria-label={'Edit ' + modelName(device.model)}
                  onClick={() => edit(device)}
                >
                  <Pencil size={16} />
                </Btn>
              </div>
              <dl className="dg-kv">
                <div>
                  <dt>Purchased</dt>
                  <dd>{date(device.purchaseDate)}</dd>
                </div>
                <div>
                  <dt>Device age</dt>
                  <dd>{age(device.purchaseDate)}</dd>
                </div>
                <div>
                  <dt>Condition</dt>
                  <dd>{device.condition}</dd>
                </div>
                <div>
                  <dt>Repair history</dt>
                  <dd>
                    <More href={'/dashboard/requests?deviceId=' + device.id}>View requests</More>
                  </dd>
                </div>
              </dl>
              <div className="dg-actions">
                <Link
                  className="dg-btn line"
                  href={'/dashboard/requests/new?deviceId=' + device.id}
                >
                  Request repair
                </Link>
                <Action
                  label="Archive"
                  kind="ghost"
                  path={'/devices/' + device.id}
                  method="DELETE"
                  confirm="Archive device"
                  description="This device will no longer be available for new requests. Existing service records will remain available."
                />
              </div>
            </Panel>
          ))}
        </div>
      </Results>
      {editor && (
        <DeviceEditor device={editor === 'new' ? undefined : editor} close={() => edit(null)} />
      )}
    </>
  );
}
