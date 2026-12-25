// Small building blocks shared by the pages.
import { Button, Link, MessageBar, MessageBarActions, MessageBarBody, SearchBox, Spinner, Tooltip } from '@fluentui/react-components';
import { ArrowDownRegular, ArrowUpRegular, CheckmarkCircleFilled, ChevronDownRegular, ChevronRightRegular, CheckmarkRegular, CopyRegular, WarningFilled } from '@fluentui/react-icons';
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';

/** Loads data when the key changes, and again on reload. Late answers to old requests are dropped. */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string; loading: boolean; at?: Date }>({ key, loading: true });
  const latest = useRef(load);
  latest.current = load;
  const run = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++run.current;
    setState((s) => ({ key, data: s.key === key ? s.data : undefined, at: s.key === key ? s.at : undefined, loading: true }));
    try {
      const data = await latest.current();
      if (mine === run.current) setState({ key, data, loading: false, at: new Date() });
    } catch (e) {
      if (mine === run.current) setState((s) => ({ ...s, error: (e as Error).message, loading: false }));
    }
  }, [key]);
  useEffect(() => { void reload(); return () => { run.current += 1; }; }, [reload]);
  return { ...state, reload };
}

export function ErrorBar({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <MessageBar intent="error" layout="multiline" className="bar">
      <MessageBarBody>{message}</MessageBarBody>
      {onRetry && <MessageBarActions><Button size="small" onClick={onRetry}>Try again</Button></MessageBarActions>}
    </MessageBar>
  );
}

export const Loading = ({ label = 'Loading…' }) => <div className="loading"><Spinner size="small" label={label} /></div>;

export function Empty({ icon, title, children }: { icon: ReactElement; title: string; children?: ReactNode }) {
  return <div className="empty"><div className="empty-icon">{icon}</div><h3>{title}</h3>{children && <div className="empty-text">{children}</div>}</div>;
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <Tooltip content={done ? 'Copied' : label} relationship="label">
      <Button className="copy" size="small" appearance="subtle" icon={done ? <CheckmarkRegular /> : <CopyRegular />}
        onClick={(e) => { e.stopPropagation(); void navigator.clipboard?.writeText(text).then(() => setDone(true), () => {}); }} />
    </Tooltip>
  );
}

export function Status({ value }: { value: string | null }) {
  if (!value) return <>–</>;
  const good = value === 'Active' || value === 'Connected';
  return <span className="status">{good ? <CheckmarkCircleFilled className="good" /> : <WarningFilled className="warn" />}{value.replace(/([a-z])([A-Z])/g, '$1 $2')}</span>;
}

/** The "Essentials" block at the top of a resource. */
export function Essentials({ items }: { items: [string, ReactNode][] }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="essentials" aria-label="Essentials">
      <button type="button" className="essentials-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDownRegular /> : <ChevronRightRegular />}Essentials
      </button>
      {open && <dl>{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </section>
  );
}

export function Tiles({ items }: { items: { label: string; value: string; href?: string; alert?: boolean }[] }) {
  return (
    <div className="tiles">
      {items.map((t) => {
        const inner = <><span className="tile-label">{t.label}</span><span className={t.alert ? 'tile-value alert' : 'tile-value'}>{t.value}</span></>;
        return t.href ? <a key={t.label} className="tile" href={t.href}>{inner}</a> : <div key={t.label} className="tile">{inner}</div>;
      })}
    </div>
  );
}

export interface Column<T> { key: string; label: string; numeric?: boolean; value: (row: T) => string | number | null; render?: (row: T) => ReactNode }

/** A table of resources with a name filter and sortable columns. */
export function ResourceTable<T extends { name: string }>({ rows, columns, href, what }: { rows: T[]; columns: Column<T>[]; href: (row: T) => string; what: string }) {
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState({ key: 'name', down: false });
  const all: Column<T>[] = [{ key: 'name', label: 'Name', value: (r) => r.name, render: (r) => <Link href={href(r)}>{r.name}</Link> }, ...columns];
  const by = all.find((c) => c.key === sort.key) ?? all[0]!;
  const shown = rows.filter((r) => r.name.toLowerCase().includes(filter.trim().toLowerCase())).sort((a, b) => {
    const [x, y] = [by.value(a), by.value(b)];
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true });
    return sort.down ? -order : order;
  });
  return (
    <>
      <div className="table-tools">
        <SearchBox size="small" placeholder={`Filter ${what} by name`} aria-label={`Filter ${what} by name`} value={filter} onChange={(_, d) => setFilter(d.value)} />
        <span className="muted">{shown.length === rows.length ? `${rows.length} ${what}` : `${shown.length} of ${rows.length} ${what}`}</span>
      </div>
      <div className="table-scroll">
        <table className="grid">
          <thead><tr>{all.map((c) => (
            <th key={c.key} className={c.numeric ? 'num' : undefined} aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}>
              <button type="button" onClick={() => setSort({ key: c.key, down: sort.key === c.key ? !sort.down : !!c.numeric })}>
                {c.label}{sort.key === c.key && (sort.down ? <ArrowDownRegular /> : <ArrowUpRegular />)}
              </button>
            </th>))}</tr></thead>
          <tbody>
            {shown.map((r) => <tr key={r.name}>{all.map((c) => <td key={c.key} className={c.numeric ? 'num' : undefined}>{c.render ? c.render(r) : (c.value(r) ?? '–')}</td>)}</tr>)}
            {!shown.length && <tr><td colSpan={all.length} className="none">{rows.length ? 'Nothing matches the filter.' : `There are no ${what} here.`}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}