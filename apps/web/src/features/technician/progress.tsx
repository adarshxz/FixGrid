'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { paise, readText, useOptions, useSave } from '@/hooks/dashboard';
import type { Part, Quote, Repair } from '../types';
import { Action, Btn, Field, Form, More, Panel, Problem, money } from '../ui';

const transition = (r: Repair) => '/repairs/' + r.id + '/transition';
function Terms({ quote }: { quote?: Quote }) {
  const [days, setDays] = useState(quote?.warrantyDays ?? 0);
  return (
    <>
      <Field label="Warranty days">
        <input
          name="warrantyDays"
          type="number"
          required
          min={0}
          max={3650}
          defaultValue={days}
          onChange={(e) => setDays(Number(e.target.value))}
        />
      </Field>
      {days > 0 && (
        <Field label="Warranty terms" wide>
          <textarea
            name="warrantyTerms"
            required
            maxLength={2000}
            defaultValue={quote?.warrantyTerms ?? ''}
          />
        </Field>
      )}
    </>
  );
}
function warranty(form: FormData) {
  return {
    warrantyDays: Number(form.get('warrantyDays')),
    warrantyTerms: readText(form, 'warrantyTerms') || undefined,
  };
}
function Handover({ r }: { r: Repair }) {
  const quote = r.quotes.find((q) => q.id === r.job?.quoteId);
  const save = useSave((form: FormData) =>
    api(transition(r), {
      status: 'COMPLETED',
      workPerformed: readText(form, 'workPerformed'),
      finalCost: paise(form, 'finalCost'),
      ...warranty(form),
    }),
  );
  return (
    <Panel title="Record handover">
      <Form save={save}>
        <Field label="Work performed" wide>
          <textarea required name="workPerformed" minLength={5} maxLength={3000} />
        </Field>
        <Field label="Final cost (₹)">
          <input
            name="finalCost"
            type="number"
            min={0}
            max={20000000}
            required
            step="0.01"
            defaultValue={quote && quote.totalCost / 100}
          />
        </Field>
        <Terms quote={quote} />
        <p className="dg-wide">
          Confirm the final amount and actual coverage agreed at handover. Enter zero days for no
          warranty.
        </p>
        <div className="dg-wide">
          <Btn type="submit" busy={save.isPending}>
            Complete repair
          </Btn>
        </div>
      </Form>
    </Panel>
  );
}
function Diagnosis({ r, close }: { r: Repair; close?: () => void }) {
  const [unrepairable, setUnrepairable] = useState(Boolean(close));
  const save = useSave((form: FormData) =>
    api(transition(r), {
      status: unrepairable ? 'UNREPAIRABLE' : 'DIAGNOSED',
      findings: readText(form, 'findings'),
    }),
  );
  return (
    <Panel title="Record diagnosis">
      <Form save={save}>
        <Field label="Findings" wide>
          <textarea
            required
            name="findings"
            minLength={5}
            maxLength={3000}
            defaultValue={r.diagnosis?.findings}
          />
        </Field>
        {!close && (
          <label className="dg-actions dg-wide">
            <input
              type="checkbox"
              checked={unrepairable}
              onChange={(e) => setUnrepairable(e.target.checked)}
            />
            Device cannot be repaired
          </label>
        )}
        {unrepairable && (
          <p className="dg-wide t-amber">
            Marking this device unrepairable closes the request permanently.
          </p>
        )}
        <div className="dg-actions dg-wide">
          <Btn kind={unrepairable ? 'danger' : 'primary'} type="submit" busy={save.isPending}>
            {unrepairable ? 'Close as unrepairable' : 'Save diagnosis'}
          </Btn>
          {close && (
            <Btn kind="line" onClick={close}>
              Cancel
            </Btn>
          )}
        </div>
      </Form>
    </Panel>
  );
}
function futureDate() {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function QuoteEditor({ r, close }: { r: Repair; close: () => void }) {
  const parts = useOptions<Part>('/inventory?modelId=' + r.device.modelId);
  const [lines, setLines] = useState<{ partId: string; quantity: number }[]>([]);
  const [expires] = useState(futureDate);
  const [labor, setLabor] = useState(0);
  const [extra, setExtra] = useState(0);
  const total = lines.reduce(
    (sum, line) =>
      sum + (parts.data?.find((p) => p.id === line.partId)?.unitCost ?? 0) * line.quantity,
    labor + extra,
  );
  const save = useSave(
    (form: FormData) =>
      api('/repair-requests/' + r.id + '/quotes', {
        laborCost: paise(form, 'labor'),
        additionalCost: paise(form, 'other'),
        estimatedDays: Number(form.get('days')),
        ...warranty(form),
        expiresAt: new Date(readText(form, 'expiry')).toISOString(),
        expectedLifeMonths: Number(form.get('life')) || undefined,
        notes: readText(form, 'notes'),
        items: lines,
      }),
    close,
  );
  return (
    <Panel title="Create quote">
      <Form save={save}>
        <Field label="Labor cost (₹)">
          <input
            name="labor"
            type="number"
            min={0}
            max={20000000}
            step="0.01"
            required
            onChange={(e) => setLabor(Math.round(Number(e.target.value) * 100))}
          />
        </Field>
        <Field label="Additional charges (₹)">
          <input
            name="other"
            type="number"
            min={0}
            max={20000000}
            step="0.01"
            required
            defaultValue={0}
            onChange={(e) => setExtra(Math.round(Number(e.target.value) * 100))}
          />
        </Field>
        <Field label="Estimated days">
          <input name="days" type="number" min={1} max={365} required />
        </Field>
        <Field label="Expiration">
          <input name="expiry" type="datetime-local" required defaultValue={expires} />
        </Field>
        <Field label="Expected use after repair (months)">
          <input name="life" type="number" min={1} max={240} placeholder="Optional" />
        </Field>
        <Terms />
        <Field label="Technician notes (optional)" wide>
          <textarea name="notes" maxLength={2000} />
        </Field>
        <div className="dg-outlined dg-wide dg-stack">
          <h3>Compatible parts</h3>
          <Problem error={parts.error} />
          {lines.map((line, i) => (
            <div key={i} className="dg-actions">
              <div className="dg-flex">
                <Field label={'Part ' + (i + 1)}>
                  <select
                    required
                    value={line.partId}
                    onChange={(e) =>
                      setLines(
                        lines.map((v, j) => (i === j ? { ...v, partId: e.target.value } : v)),
                      )
                    }
                  >
                    <option value="">Choose a part</option>
                    {parts.data?.map((p) => (
                      <option
                        key={p.id}
                        value={p.id}
                        disabled={lines.some((l, j) => i !== j && l.partId === p.id)}
                      >
                        {p.name} · {p.sku} · {money(p.unitCost)} · {p.available} available
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div style={{ width: 85 }}>
                <Field label="Quantity">
                  <input
                    required
                    type="number"
                    min={1}
                    max={10000}
                    value={line.quantity || ''}
                    onChange={(e) =>
                      setLines(
                        lines.map((v, j) =>
                          i === j ? { ...v, quantity: Number(e.target.value) } : v,
                        ),
                      )
                    }
                  />
                </Field>
              </div>
              <Btn
                kind="ghost"
                aria-label={'Remove part ' + (i + 1)}
                onClick={() => setLines(lines.filter((_, j) => i !== j))}
              >
                <Trash2 size={16} />
              </Btn>
            </div>
          ))}
          <div className="dg-actions">
            <Btn
              kind="line"
              disabled={!parts.data || lines.length >= Math.min(50, parts.data.length)}
              onClick={() => setLines([...lines, { partId: '', quantity: 1 }])}
            >
              <Plus size={15} />
              Add part
            </Btn>
            {!parts.data?.length && !parts.isPending && (
              <More href="/dashboard/inventory">Add compatible stock</More>
            )}
          </div>
        </div>
        <div className="dg-actions dg-wide">
          <strong className="dg-flex">Total {money(total)}</strong>
          <Btn kind="line" disabled={save.isPending} onClick={close}>
            Cancel
          </Btn>
          <Btn type="submit" busy={save.isPending}>
            Submit quote
          </Btn>
        </div>
      </Form>
    </Panel>
  );
}

const actions: Record<string, [string, string, string]> = {
  SUBMITTED: [
    'Start review',
    'UNDER_REVIEW',
    'Review the symptoms and photos before recording your diagnosis.',
  ],
  AWAITING_PARTS: [
    'Reserve parts',
    'QUOTE_ACCEPTED',
    'Replenish missing parts, then reserve all items for this repair.',
  ],
  QUOTE_ACCEPTED: ['Start repair', 'IN_REPAIR', 'The customer has approved this quote.'],
  IN_REPAIR: [
    'Start quality check',
    'QUALITY_CHECK',
    'Proceed only after installation. This records all reserved parts as used.',
  ],
  QUALITY_CHECK: [
    'Mark ready for handover',
    'READY_FOR_HANDOVER',
    'Confirm you have tested the device and completed all checks.',
  ],
};
export function Progress({ r }: { r: Repair }) {
  const [editor, setEditor] = useState<'quote' | 'diagnosis' | null>(null);
  const close = () => setEditor(null);
  if (r.status === 'UNDER_REVIEW') return <Diagnosis r={r} />;
  if (r.status === 'READY_FOR_HANDOVER') return <Handover r={r} />;
  if (['DIAGNOSED', 'QUOTE_REJECTED', 'QUOTE_PENDING'].includes(r.status)) {
    if (editor === 'quote') return <QuoteEditor r={r} close={close} />;
    if (editor === 'diagnosis') return <Diagnosis r={r} close={close} />;
    return (
      <Panel
        title={r.status === 'QUOTE_PENDING' ? 'Awaiting customer decision' : 'Quote preparation'}
      >
        <div className="dg-actions">
          <Btn onClick={() => setEditor('quote')}>
            <Plus size={15} />
            Create quote
          </Btn>
          {r.status === 'DIAGNOSED' && (
            <Btn kind="line" onClick={() => setEditor('diagnosis')}>
              Mark unrepairable
            </Btn>
          )}
        </div>
      </Panel>
    );
  }
  const action = actions[r.status];
  if (!action) return null;
  const [label, status, hint] = action;
  return (
    <Panel title="Next step">
      <div className="dg-stack">
        <p>{hint}</p>
        <div className="dg-actions">
          <Action label={label} path={transition(r)} body={{ status }} />
          {r.status === 'AWAITING_PARTS' && <More href="/dashboard/inventory">Manage stock</More>}
        </div>
      </div>
    </Panel>
  );
}
