'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type ComponentProps,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Inbox,
  Laptop,
  LoaderCircle,
  Smartphone,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSave } from '@/hooks/dashboard';
import { api } from '@/lib/api';
import type { DeviceModel } from './types';

export const toTitle = (raw: string) =>
  raw
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase());
export const shortId = (id: string) => '#' + id.slice(0, 8).toUpperCase();
export const money = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: amount % 100 ? 2 : 0,
  }).format(amount / 100);
export const date = (value: string, withTime = false) =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(new Date(value));
export const modelName = (model: DeviceModel) => [model.brand, model.model].join(' ');
export const repairUrl = (id: string) => '/dashboard/requests/' + id;
export function Header({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className="dg-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="dg-actions">{children}</div>}
    </header>
  );
}
export function Panel({
  title,
  accessory,
  children,
  className = '',
}: {
  title?: string;
  accessory?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={'dg-panel ' + className}>
      {(title || accessory) && (
        <header>
          <h2>{title}</h2>
          {accessory}
        </header>
      )}
      {children}
    </section>
  );
}
export function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="dg-more" href={href}>
      {children} <ChevronRight size={15} />
    </Link>
  );
}
export function Btn({
  kind = 'primary',
  className = '',
  busy,
  children,
  disabled,
  ...props
}: ComponentProps<'button'> & { kind?: 'primary' | 'line' | 'danger' | 'ghost'; busy?: boolean }) {
  return (
    <Button
      type="button"
      className={['dg-btn', kind, className].join(' ')}
      disabled={busy || disabled}
      {...props}
    >
      {busy && <LoaderCircle className="dg-spin" size={16} />}
      {children}
    </Button>
  );
}
export function Stat({
  icon: Icon,
  label,
  value,
  href,
  tone = 'blue',
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  href?: string;
  tone?: string;
}) {
  const content = (
    <>
      <div>
        <Icon size={17} className={'t-' + tone} />
        {label}
      </div>
      <strong>{value}</strong>
    </>
  );
  return href ? (
    <Link href={href} className="dg-stat">
      {content}
    </Link>
  ) : (
    <div className="dg-stat">{content}</div>
  );
}
export function Chip({ value, label }: { value: string; label?: string }) {
  const tone = [
    'VERIFIED',
    'APPROVED',
    'ACTIVE',
    'ACCEPTED',
    'QUOTE_ACCEPTED',
    'COMPLETED',
    'PUBLISHED',
    'IN_STOCK',
    'RESOLVED',
    'CONSUMED',
  ].includes(value)
    ? 'green'
    : ['PENDING', 'QUOTE_PENDING', 'AWAITING_PARTS', 'LOW', 'OPEN', 'RESERVED'].includes(value)
      ? 'amber'
      : [
            'REJECTED',
            'HIDDEN',
            'QUOTE_REJECTED',
            'CANCELLED',
            'UNREPAIRABLE',
            'OUT_OF_STOCK',
            'SUSPENDED',
            'EXPIRED',
          ].includes(value)
        ? 'red'
        : 'blue';
  return <span className={'dg-chip t-' + tone}>{label ?? toTitle(value)}</span>;
}
export function DeviceIcon({ model }: { model: DeviceModel }) {
  const Icon = model.type === 'LAPTOP' ? Laptop : Smartphone;
  return (
    <span className="dg-icon">
      <Icon size={22} />
    </span>
  );
}
export function Empty({
  title,
  children,
  icon: Icon = Inbox,
}: {
  title: string;
  children?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="dg-empty">
      <Icon size={28} aria-hidden />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div className="dg-loading" role="status" aria-label="Loading">
      <i />
      <i />
      <i />
    </div>
  );
}
export function Problem({ error, retry }: { error?: Error | null; retry?: () => void }) {
  if (!error) return null;
  return (
    <div className="dg-error" role="alert">
      <AlertCircle size={17} />
      <span>{error.message}</span>
      {retry && (
        <Btn kind="line" onClick={retry}>
          Retry
        </Btn>
      )}
    </div>
  );
}
export function Saved({ children }: { children: ReactNode }) {
  return (
    <div className="dg-saved" role="status">
      <Check size={17} />
      {children}
    </div>
  );
}
export function Pager({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (next: number) => void;
}) {
  if (total <= 20 && page === 1) return null;
  return (
    <nav className="dg-pager" aria-label="Pagination">
      <Btn kind="line" disabled={page === 1} onClick={() => setPage(page - 1)}>
        <ArrowLeft size={15} /> Previous
      </Btn>
      <span>
        Page {page} of {Math.max(1, Math.ceil(total / 20))}
      </span>
      <Btn kind="line" disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>
        Next <ArrowRight size={15} />
      </Btn>
    </nav>
  );
}
export function Results({
  query,
  empty,
  children,
}: {
  query: {
    page: number;
    total: number;
    setPage: (next: number) => void;
    isPending: boolean;
    error: Error | null;
    refetch: () => unknown;
    rows: unknown[];
  };
  empty?: ReactNode;
  children: ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.error) return <Problem error={query.error} retry={() => query.refetch()} />;
  return (
    <>
      {query.rows.length ? children : (empty ?? <Empty title="No records yet" />)}
      <Pager {...query} />
    </>
  );
}
export function Field({
  label,
  children,
  hint,
  error,
  wide,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
  wide?: boolean;
}) {
  return (
    <label className={'dg-field' + (wide ? ' dg-wide' : '')}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
      {error && (
        <small className="t-red" role="alert">
          {error}
        </small>
      )}
    </label>
  );
}
export function Form({
  save,
  children,
  className = 'dg-form',
}: {
  save: { mutate: (form: FormData) => unknown; isPending: boolean; error: Error | null };
  children: ReactNode;
  className?: string;
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!save.isPending) save.mutate(new FormData(event.currentTarget));
  };
  return (
    <form className={className} onSubmit={submit}>
      {children}
      {save.error && (
        <div className="dg-wide">
          <Problem error={save.error} />
        </div>
      )}
    </form>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dg-dialog"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id={heading}>{title}</h2>
        <Btn kind="ghost" aria-label="Close" onClick={close}>
          <X size={19} />
        </Btn>
      </header>
      {children}
    </dialog>
  );
}
export function Action({
  path,
  body = {},
  method,
  label,
  confirm,
  description,
  kind,
  after,
}: {
  path: string;
  body?: unknown;
  method?: string;
  label: string;
  confirm?: string;
  description?: string;
  kind?: ComponentProps<typeof Btn>['kind'];
  after?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const save = useSave(
    () => api(path, body, method),
    () => {
      setOpen(false);
      after?.();
    },
  );
  const error = <Problem error={save.error} />;
  return (
    <>
      <Btn
        kind={kind}
        busy={save.isPending && !open}
        onClick={() => (confirm ? setOpen(true) : save.mutate(undefined))}
      >
        {label}
      </Btn>
      {open ? (
        <Dialog
          title={label}
          close={() => {
            if (!save.isPending) {
              setOpen(false);
              save.reset();
            }
          }}
        >
          <div className="dg-stack">
            <p>{description}</p>
            {error}
            <div className="dg-actions end">
              <Btn
                kind="line"
                disabled={save.isPending}
                onClick={() => {
                  setOpen(false);
                  save.reset();
                }}
              >
                Go back
              </Btn>
              <Btn busy={save.isPending} kind={kind} onClick={() => save.mutate(undefined)}>
                {confirm}
              </Btn>
            </div>
          </div>
        </Dialog>
      ) : (
        error
      )}
    </>
  );
}
