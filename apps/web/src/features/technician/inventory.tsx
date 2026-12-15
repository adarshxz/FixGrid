'use client';

import { useState } from 'react';
import { Boxes, History, Pencil, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { paise, readText, useData, useOptions, usePage, useSave } from '@/hooks/dashboard';
import {
  Btn,
  Chip,
  Dialog,
  Empty,
  Field,
  Form,
  Header,
  Panel,
  Problem,
  Results,
  date,
  modelName,
  money,
  shortId,
  toTitle,
} from '../ui';
import type { Catalog, DeviceModel, Part } from '../types';

function ModelEditor({ close }: { close: () => void }) {
  const catalog = useData<Catalog>('/categories');
  const save = useSave((form: FormData) => api('/models', Object.fromEntries(form)), close);
  return (
    <Dialog title="Add device model" close={close}>
      <Problem error={catalog.error} />
      <Form save={save}>
        <Field label="Device type" wide>
          <select name="type" required>
            {catalog.data?.devices.map((d) => (
              <option key={d.id} value={d.type}>
                {toTitle(d.type)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Brand">
          <input name="brand" maxLength={100} required />
        </Field>
        <Field label="Model">
          <input name="model" maxLength={100} required />
        </Field>
        <div className="dg-wide">
          <Btn type="submit" busy={save.isPending}>
            Save model
          </Btn>
        </div>
      </Form>
    </Dialog>
  );
}

function PartEditor({ part, close }: { part?: Part; close: () => void }) {
  const [modelEditor, setModelEditor] = useState(false);
  const [search, setSearch] = useState('');
  const [models, setModels] = useState(part?.compatibility.map((c) => c.modelId) ?? []);
  const catalog = useOptions<DeviceModel>('/models');
  const save = useSave((form: FormData) => {
    if (!models.length) throw new Error('Select at least one compatible device model.');
    const onHand = Number(form.get('onHand'));
    return api(
      part ? '/inventory/' + part.id : '/inventory',
      {
        name: readText(form, 'name'),
        sku: readText(form, 'sku'),
        unitCost: paise(form, 'cost'),
        onHand: part?.onHand === onHand ? undefined : onHand,
        supplierRef: readText(form, 'supplierRef'),
        modelIds: models,
      },
      part ? 'PATCH' : 'POST',
    );
  }, close);
  return (
    <Dialog title={part ? 'Edit part' : 'Add part'} close={close}>
      <Form save={save}>
        <Field label="Part name">
          <input name="name" defaultValue={part?.name} maxLength={160} required />
        </Field>
        <Field label="SKU">
          <input name="sku" defaultValue={part?.sku} maxLength={80} required />
        </Field>
        <Field
          label="On hand"
          hint={part ? part.reserved + ' reserved' : 'Include reserved units.'}
        >
          <input
            name="onHand"
            type="number"
            min={part?.reserved ?? 0}
            max={1000000}
            defaultValue={part?.onHand}
            required
          />
        </Field>
        <Field label="Unit cost (₹)">
          <input
            name="cost"
            type="number"
            min={0}
            max={20000000}
            step="0.01"
            defaultValue={part && part.unitCost / 100}
            required
          />
        </Field>
        <Field label="Supplier reference (optional)" wide>
          <input name="supplierRef" maxLength={250} defaultValue={part?.supplierRef ?? ''} />
        </Field>
        <Field label={'Compatible models · ' + models.length + ' selected'} wide>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter models"
          />
        </Field>
        <div className="dg-checks dg-wide" style={{ maxHeight: 185, overflowY: 'auto' }}>
          {catalog.data
            ?.filter((m) => modelName(m).toLowerCase().includes(search.trim().toLowerCase()))
            .map((m) => (
              <label key={m.id}>
                <input
                  type="checkbox"
                  checked={models.includes(m.id)}
                  onChange={(e) =>
                    setModels(
                      e.target.checked ? [...models, m.id] : models.filter((id) => id !== m.id),
                    )
                  }
                />
                {modelName(m)}
              </label>
            ))}
          <Problem error={catalog.error} />
        </div>
        <div className="dg-actions dg-wide">
          <Btn kind="line" onClick={() => setModelEditor(true)}>
            Add device model
          </Btn>
          <Btn type="submit" busy={save.isPending}>
            Save part
          </Btn>
        </div>
      </Form>
      {modelEditor && (
        <ModelEditor
          close={() => {
            setModelEditor(false);
            setSearch('');
          }}
        />
      )}
    </Dialog>
  );
}
function Movements({ part, close }: { part: Part; close: () => void }) {
  const moves = usePage<{ type: string; quantity: number; createdAt: string; jobId?: string }>(
    '/inventory/' + part.id + '/movements',
  );
  return (
    <Dialog title={part.name + ' · Movements'} close={close}>
      <Results query={moves}>
        {moves.rows.map((m, i) => (
          <div key={i} className="dg-row">
            <div className="dg-flex">
              <strong>{toTitle(m.type)}</strong>
              <small>
                {date(m.createdAt, true)} {m.jobId && ' · Job ' + shortId(m.jobId)}
              </small>
            </div>
            <strong>{m.quantity}</strong>
          </div>
        ))}
      </Results>
    </Dialog>
  );
}
export function Inventory() {
  const inventory = usePage<Part>('/inventory');
  const [editor, setEditor] = useState<Part | 'new' | null>(null);
  const [part, inspect] = useState<Part | null>(null);
  return (
    <>
      <Header
        title="Inventory"
        subtitle="Manage spare parts, model compatibility and reservations."
      >
        <Btn onClick={() => setEditor('new')}>
          <Plus size={15} />
          Add part
        </Btn>
      </Header>
      <Results
        query={inventory}
        empty={
          <Panel>
            <Empty icon={Boxes} title="No stock recorded">
              <p>Add your first part and select the device models it supports.</p>
            </Empty>
          </Panel>
        }
      >
        <div className="dg-cards">
          {inventory.rows.map((p) => (
            <Panel title={p.name} key={p.id} accessory={<Chip value={p.status} />}>
              <div className="dg-stack">
                <div>
                  <small>
                    {p.sku} · {money(p.unitCost)} per unit
                  </small>
                  <p>{p.compatibility.map((c) => modelName(c.model)).join(', ')}</p>
                </div>
                <div className="dg-stock">
                  <i style={{ width: (p.onHand ? (p.available * 100) / p.onHand : 0) + '%' }} />
                </div>
                <dl className="dg-kv">
                  <div>
                    <dt>Available</dt>
                    <dd>{p.available}</dd>
                  </div>
                  <div>
                    <dt>Reserved</dt>
                    <dd>{p.reserved}</dd>
                  </div>
                  <div>
                    <dt>On hand</dt>
                    <dd>{p.onHand}</dd>
                  </div>
                  <div>
                    <dt>Consumed</dt>
                    <dd>{p.consumed}</dd>
                  </div>
                  {p.supplierRef && (
                    <div className="dg-wide">
                      <dt>Supplier reference</dt>
                      <dd>{p.supplierRef}</dd>
                    </div>
                  )}
                </dl>
                <small>Updated {date(p.updatedAt, true)}</small>
                <div className="dg-actions">
                  <Btn kind="line" onClick={() => setEditor(p)}>
                    <Pencil size={15} />
                    Edit part
                  </Btn>
                  <Btn kind="ghost" onClick={() => inspect(p)}>
                    <History size={15} />
                    Movements
                  </Btn>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      </Results>
      {editor && (
        <PartEditor part={editor === 'new' ? undefined : editor} close={() => setEditor(null)} />
      )}
      {part && <Movements part={part} close={() => inspect(null)} />}
    </>
  );
}
