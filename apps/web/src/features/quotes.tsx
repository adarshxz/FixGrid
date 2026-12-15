'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { paise, useClock, useData, useSave } from '@/hooks/dashboard';
import type { Quote, Recommendation, Repair } from './types';
import { useMe } from './workspace';
import {
  Action,
  Btn,
  Chip,
  Field,
  Form,
  Panel,
  Problem,
  date,
  money,
  shortId,
  toTitle,
} from './ui';

function QuoteCard({ q, canDecide }: { q: Quote; canDecide: boolean }) {
  const now = useClock();
  const expired = q.status === 'PENDING' && Date.parse(q.expiresAt) <= now;
  return (
    <article className="dg-outlined dg-stack">
      <div className="dg-actions">
        <small className="dg-flex">
          {shortId(q.id)} · {date(q.createdAt)}
        </small>
        <Chip value={expired ? 'EXPIRED' : q.status} />
      </div>
      <strong className="dg-total">{money(q.totalCost)}</strong>
      <dl className="dg-cost">
        <dt>Labor</dt>
        <dd>{money(q.laborCost)}</dd>
        <dt>Parts</dt>
        <dd>{money(q.partsCost)}</dd>
        {q.items.map((line) => (
          <div className="dg-wide" key={line.partId}>
            <small>
              {line.name} · {line.quantity} × {money(line.unitCost)}
            </small>
          </div>
        ))}
        <dt>Additional charges</dt>
        <dd>{money(q.additionalCost)}</dd>
        <dt>Estimated time</dt>
        <dd>
          {q.estimatedDays} {q.estimatedDays === 1 ? 'day' : 'days'}
        </dd>
        <dt>Warranty</dt>
        <dd>{q.warrantyDays ? q.warrantyDays + ' days' : 'None'}</dd>
        <dt>Expected use after repair</dt>
        <dd>{q.expectedLifeMonths ? q.expectedLifeMonths + ' months' : 'Unknown'}</dd>
        <dt>Expires</dt>
        <dd>{date(q.expiresAt, true)}</dd>
      </dl>
      {q.warrantyTerms && (
        <div>
          <small>Warranty terms</small>
          <p>{q.warrantyTerms}</p>
        </div>
      )}
      {q.notes && (
        <div>
          <small>Technician notes</small>
          <p>{q.notes}</p>
        </div>
      )}
      {canDecide && q.status === 'PENDING' && !expired && (
        <div className="dg-actions">
          <Action
            label="Accept quote"
            confirm="Confirm acceptance"
            path={'/quotes/' + q.id + '/accept'}
            description={
              'Approve ' +
              money(q.totalCost) +
              ' and close the other offers? The shop will reserve the required parts. If stock is short, the repair will wait for all parts to become available.'
            }
          />
          <Action
            label="Reject"
            kind="line"
            confirm="Reject quote"
            path={'/quotes/' + q.id + '/reject'}
            description={
              'Decline the estimate for ' +
              money(q.totalCost) +
              '? You can still accept other open quotes.'
            }
          />
        </div>
      )}
    </article>
  );
}

function Decision({ result }: { result: Recommendation }) {
  const { snapshot: s, ratio } = result;
  const scale = Math.max(s.repairCost, s.replacementCost ?? 0, 1);
  return (
    <div className="dg-stack dg-outlined" aria-live="polite">
      <div className="dg-actions">
        <h3 className="dg-flex">{toTitle(result.decision)}</h3>
        {ratio != null && <strong className="dg-ratio">{Number((ratio * 100).toFixed(2))}%</strong>}
      </div>
      <div>
        <div className="dg-actions">
          <span className="dg-flex">Repair</span>
          <strong>{money(s.repairCost)}</strong>
        </div>
        <div className="dg-stock">
          <i style={{ width: (s.repairCost * 100) / scale + '%' }} />
        </div>
        <div className="dg-actions">
          <span className="dg-flex">Replacement</span>
          <strong>{s.replacementCost ? money(s.replacementCost) : 'Unknown'}</strong>
        </div>
        <div className="dg-stock">
          <i
            style={{
              width: ((s.replacementCost ?? 0) * 100) / scale + '%',
              background: 'var(--muted)',
            }}
          />
        </div>
        {ratio != null && (
          <small>Percentage of your replacement estimate needed to cover the repair.</small>
        )}
      </div>
      <p>{result.explanation}</p>
      <dl className="dg-kv">
        <div>
          <dt>Parts at evaluation</dt>
          <dd>{s.partsAvailable ? 'Available' : 'Unavailable'}</dd>
        </div>
        <div>
          <dt>Expected use after repair</dt>
          <dd>{s.expectedLifeMonths ? s.expectedLifeMonths + ' months' : 'Unknown'}</dd>
        </div>
        <div className="dg-wide">
          <dt>Warranty</dt>
          <dd>{s.warrantyDays ? s.warrantyDays + ' days · ' + s.warrantyTerms : 'None offered'}</dd>
        </div>
      </dl>
      <details>
        <summary>Factors and assumptions</summary>
        <ul className="dg-factors">
          {result.factors.map((factor, i) => (
            <li key={i}>{factor}</li>
          ))}
        </ul>
        <small>
          FixoWise rules v{result.version} · {date(s.evaluatedAt, true)}. These guidelines depend on
          the estimates entered and cannot guarantee an outcome.
        </small>
      </details>
    </div>
  );
}
function Intelligence({ r }: { r: Repair }) {
  const latest = useData<Recommendation | null>('/repair-requests/' + r.id + '/recommendation');
  const [selection, setSelection] = useState('');
  const now = useClock();
  const current = r.quotes.filter(
    (q) => q.status === 'ACCEPTED' || (q.status === 'PENDING' && Date.parse(q.expiresAt) > now),
  );
  const quoteId =
    current.find((q) => q.id === r.job?.quoteId)?.id ??
    current.find((q) => q.id === selection)?.id ??
    current.find((q) => q.id === latest.data?.quoteId)?.id ??
    current[0]?.id;
  const result = latest.data?.quoteId === quoteId ? latest.data : null;
  const save = useSave((form: FormData) =>
    api('/intelligence/evaluate', {
      quoteId,
      replacementCost: paise(form, 'replacement') || undefined,
    }),
  );
  if (!quoteId || ['CANCELLED', 'COMPLETED', 'UNREPAIRABLE'].includes(r.status)) {
    return latest.data ? (
      <Panel title="Previous cost comparison" className="dg-insight">
        <p>
          Saved for quote {shortId(latest.data.quoteId)} on{' '}
          {date(latest.data.snapshot.evaluatedAt, true)}. This comparison reflects the terms and
          stock at that time.
        </p>
        <Decision result={latest.data} />
      </Panel>
    ) : null;
  }
  return (
    <Panel title="Repair or replace?" className="dg-insight">
      <div className="dg-stack">
        <p>
          Enter your own replacement estimate to compare costs, parts, warranty and expected use
          after repair.
        </p>
        <Form save={save}>
          <Field label="Repair quote">
            <select
              value={quoteId}
              disabled={save.isPending}
              onChange={(e) => setSelection(e.target.value)}
            >
              {current.map((q) => (
                <option key={q.id} value={q.id}>
                  {shortId(q.id)} · {money(q.totalCost)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Replacement estimate (₹)">
            <input
              type="number"
              name="replacement"
              min="0.01"
              step="0.01"
              max={20000000}
              placeholder="If known"
            />
          </Field>
          <div className="dg-wide">
            <Btn type="submit" busy={save.isPending}>
              Compare costs
            </Btn>
          </div>
        </Form>
        <Problem error={latest.error} />
        {result && <Decision result={result} />}
      </div>
    </Panel>
  );
}
export function Quotes({ r }: { r: Repair }) {
  const customer = useMe().role === 'CUSTOMER';
  if (!r.quotes.length) return null;
  return (
    <>
      <Panel title={r.quotes.length > 1 ? 'Compare quotes' : 'Repair quote'}>
        <div className="dg-cards dg-quote-grid">
          {r.quotes.map((q) => (
            <QuoteCard key={q.id} q={q} canDecide={customer && r.status === 'QUOTE_PENDING'} />
          ))}
        </div>
      </Panel>
      {customer && <Intelligence r={r} />}
    </>
  );
}
