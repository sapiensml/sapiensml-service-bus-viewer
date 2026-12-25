// The message explorer: peek, filter, and look inside one message.
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, SearchBox, Spinner, Switch, Tab, TabList, Toolbar, ToolbarButton, ToolbarDivider,
} from '@fluentui/react-components';
import { ArrowClockwiseRegular, ArrowDownloadRegular, ArrowDownRegular, ArrowUpRegular, ArrowForwardRegular, DismissRegular, EyeRegular, MailInboxRegular, OptionsRegular } from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { api, type Body, type Entity, type Message } from './api';
import { formatDate, formatNumber, formatSize, prettyJson } from './format';
import { CopyButton, Empty, ErrorBar, Loading } from './ui';

type Sub = 'active' | 'deadletter';
const PAGE = 100;
/** from: null means the newest messages */
const LATEST: { from: string | null; max: number } = { from: null, max: PAGE };
type SortKey = 'sequenceNumber' | 'enqueuedTime' | 'messageId' | 'deliveryCount' | 'subject' | 'state' | 'deadLetterReason' | 'size';

function compare(a: Message, b: Message, key: SortKey): number {
  const sequence = Number(BigInt(a.sequenceNumber) - BigInt(b.sequenceNumber));
  if (key === 'sequenceNumber') return sequence;
  if (key === 'size') return a.body.size - b.body.size || sequence;
  if (key === 'deliveryCount') return a.deliveryCount - b.deliveryCount || sequence;
  return (a[key] ?? '').localeCompare(b[key] ?? '') || sequence;
}
const REFRESH_SECONDS = 10;

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const valueText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const matches = (m: Message, text: string) =>
  [m.sequenceNumber, m.messageId, m.subject, m.correlationId, m.sessionId, m.deadLetterReason, m.body.kind === 'binary' ? '' : m.body.text, ...Object.entries(m.properties).map(([k, v]) => `${k}=${valueText(v)}`)]
    .some((v) => v?.toLowerCase().includes(text));

export function Explorer({ id, entity, deadLetterCount, activeCount, onRefreshCounts }: { id: string; entity: Entity; activeCount: number | null; deadLetterCount: number | null; onRefreshCounts: () => void }) {
  const [sub, setSub] = useState<Sub>('active');
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [start, setStart] = useState(LATEST);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: 'enqueuedTime', down: true });
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [options, setOptions] = useState(false);
  const [at, setAt] = useState<Date | null>(null);
  const run = useRef(0);

  const peek = useCallback(async (which: Sub, from: string | null, max: number, loaded: Message[] | null) => {
    const mine = ++run.current;
    setBusy(true);
    setError('');
    try {
      const batch = await api.messages(id, entity, which, from === null ? { order: 'latest', ...(loaded?.[0] ? { before: loaded[0].sequenceNumber } : {}) } : { from }, max);
      if (mine !== run.current) return;
      setMessages(!loaded ? batch : from === null ? [...batch, ...loaded] : [...loaded, ...batch]);
      setEnd(batch.length < max);
      setAt(new Date());
    } catch (e) {
      if (mine === run.current) { setError((e as Error).message); setAuto(false); }
    } finally {
      if (mine === run.current) setBusy(false);
    }
  }, [id, entity]);

  useEffect(() => { void peek('active', null, PAGE, null); return () => { run.current += 1; }; }, [peek]);

  const restart = useCallback(() => { onRefreshCounts(); return peek(sub, start.from, start.max, null); }, [onRefreshCounts, peek, sub, start]);
  // Wait for each answer before planning the next refresh, so slow answers never pile up
  useEffect(() => {
    if (!auto || busy) return undefined;
    const t = setTimeout(() => void restart(), REFRESH_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [auto, busy, restart]);

  function show(which: Sub) {
    setSub(which);
    setMessages(null);
    setSelected(null);
    startAt(null, PAGE, which);
  }
  function startAt(from: string | null, max: number, which = sub) {
    setStart({ from, max });
    // What was asked for comes first: the newest message, or the number to start from
    setSort({ key: from === null ? 'enqueuedTime' : 'sequenceNumber', down: from === null });
    setSelected(null);
    onRefreshCounts();
    void peek(which, from, max, null);
  }
  const last = messages?.at(-1)?.sequenceNumber;
  const more = () => void peek(sub, start.from === null ? null : last ? String(BigInt(last) + 1n) : start.from, start.max, messages);

  const text = filter.trim().toLowerCase();
  const shown = useMemo(() => (messages ?? []).filter((m) => !text || matches(m, text)).sort((a, b) => (sort.down ? -1 : 1) * compare(a, b, sort.key)), [messages, text, sort]);
  const current = messages?.find((m) => m.sequenceNumber === selected) ?? null;
  const name = 'queue' in entity ? entity.queue : `${entity.topic}-${entity.subscription}`;

  function onRowKey(e: KeyboardEvent<HTMLTableRowElement>, i: number) {
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -1;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(shown[i]!.sequenceNumber); return; }
    if (e.key === 'Escape') { setSelected(null); return; }
    if (to < 0 || to >= shown.length) return;
    e.preventDefault();
    setSelected(shown[to]!.sequenceNumber);
    (e.currentTarget.parentElement!.children[to] as HTMLElement).focus();
  }

  const columns: [SortKey, string, boolean?][] = [['sequenceNumber', 'Sequence number', true], ['messageId', 'Message ID'], ['enqueuedTime', 'Enqueued time'], ['deliveryCount', 'Delivery count', true], ['subject', 'Label/Subject'],
    sub === 'deadletter' ? ['deadLetterReason', 'Dead-letter reason'] : ['state', 'State'], ['size', 'Body size', true]];
  const label = (title: string, count: number | null) => (count === null ? title : `${title} (${formatNumber(count)})`);
  return (
    <div className="explorer">
      <Toolbar className="commands" aria-label="Message explorer commands">
        <ToolbarButton icon={<ArrowClockwiseRegular />} disabled={busy} onClick={() => startAt(null, PAGE)}>Peek latest</ToolbarButton>
        <ToolbarButton icon={<EyeRegular />} disabled={busy} onClick={() => startAt('0', PAGE)}>Peek from start</ToolbarButton>
        <ToolbarButton icon={<ArrowForwardRegular />} disabled={busy || !messages || (start.from === null && end)} onClick={more}>{start.from === null ? 'Load older messages' : 'Peek next messages'}</ToolbarButton>
        <ToolbarButton icon={<OptionsRegular />} disabled={busy} onClick={() => setOptions(true)}>Peek with options</ToolbarButton>
        <ToolbarDivider />
        <ToolbarButton icon={<ArrowDownloadRegular />} disabled={!shown.length} onClick={() => download(`${name.replace(/[^\w.-]+/g, '-')}-${sub}.json`, JSON.stringify(shown, null, 2), 'application/json')}>Export JSON</ToolbarButton>
        <Switch className="auto" label="Auto-refresh" checked={auto} onChange={(_, d) => setAuto(d.checked)} />
      </Toolbar>
      <TabList selectedValue={sub} onTabSelect={(_, d) => show(d.value as Sub)} className="subs">
        <Tab value="active">{label('queue' in entity ? 'Queue' : 'Subscription', activeCount)}</Tab>
        <Tab value="deadletter">{label('Dead-letter', deadLetterCount)}</Tab>
      </TabList>
      {error && <ErrorBar message={error} onRetry={() => void restart()} />}
      <div className="table-tools">
        <SearchBox size="small" className="wide" placeholder="Filter loaded messages by ID, label, property or body" aria-label="Filter loaded messages" value={filter} onChange={(_, d) => setFilter(d.value)} />
        <span className="muted" role="status">
          {busy ? <Spinner size="extra-tiny" label="Peeking…" /> : messages && `${text ? `${shown.length} of ` : ''}${messages.length} message${messages.length === 1 ? '' : 's'} loaded${end ? (start.from === null ? ', no older messages' : ', end reached') : ''}${at ? ` · ${at.toLocaleTimeString()}` : ''}`}
        </span>
      </div>
      <div className="table-scroll messages">
        {!messages && busy && <Loading label="Peeking messages…" />}
        {messages && !messages.length && <Empty icon={<MailInboxRegular />} title={sub === 'active' ? 'No messages to show' : 'No dead-letter messages'}>{start.from === '0' || start.from === null ? 'Messages that arrive are shown the next time you peek. A message that an application has already received is gone.' : `There are no messages from sequence number ${start.from} on.`}</Empty>}
        {!!messages?.length && (
          <table className="grid rows">
            <thead><tr>{columns.map(([key, title, numeric]) => (
              <th key={key} className={numeric ? 'num' : undefined} aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : undefined}>
                <button type="button" onClick={() => setSort({ key, down: sort.key === key ? !sort.down : key === 'enqueuedTime' || !!numeric })}>{title}{sort.key === key && (sort.down ? <ArrowDownRegular /> : <ArrowUpRegular />)}</button>
              </th>))}</tr></thead>
            <tbody>
              {shown.map((m, i) => (
                <tr key={m.sequenceNumber} tabIndex={m.sequenceNumber === selected || (i === 0 && !current) ? 0 : -1} aria-selected={m.sequenceNumber === selected} onClick={() => setSelected(m.sequenceNumber)} onKeyDown={(e) => onRowKey(e, i)}>
                  <td className="num">{m.sequenceNumber}</td><td className="mono clip" title={m.messageId ?? ''}>{m.messageId ?? '–'}</td><td>{formatDate(m.enqueuedTime)}</td><td className="num">{m.deliveryCount}</td><td className="clip">{m.subject ?? '–'}</td>
                  {sub === 'deadletter' ? <td className="clip" title={m.deadLetterErrorDescription ?? ''}>{m.deadLetterReason ?? '–'}</td> : <td className="state">{m.state}</td>}<td className="num">{formatSize(m.body.size)}</td>
                </tr>))}
              {!shown.length && <tr><td colSpan={7} className="none">None of the loaded messages match the filter.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      {current && <Detail key={current.sequenceNumber} message={current} onClose={() => setSelected(null)} />}
      {options && <PeekOptions start={start} onClose={() => setOptions(false)} onPeek={(from, max) => { setOptions(false); startAt(from, max); }} />}
    </div>
  );
}

function PeekOptions({ start, onClose, onPeek }: { start: { from: string | null; max: number }; onClose: () => void; onPeek: (from: string, max: number) => void }) {
  const [from, setFrom] = useState(start.from ?? '0');
  const [max, setMax] = useState(String(start.max));
  const valid = /^\d{1,19}$/.test(from.trim()) && BigInt(from.trim()) <= 9223372036854775807n;
  return (
    <Dialog open onOpenChange={(_, d) => { if (!d.open) onClose(); }}>
      <DialogSurface className="small-dialog">
        <form onSubmit={(e) => { e.preventDefault(); if (valid) onPeek(from.trim(), Number(max)); }}>
          <DialogBody>
            <DialogTitle>Peek with options</DialogTitle>
            <DialogContent className="stack">
              <Field label="From sequence number" validationMessage={valid ? undefined : 'Enter a whole number.'}><Input value={from} inputMode="numeric" onChange={(_, d) => setFrom(d.value)} /></Field>
              <Field label="Number of messages">
                <Dropdown value={max} selectedOptions={[max]} onOptionSelect={(_, d) => setMax(d.optionValue ?? '100')}>{['10', '50', '100', '250', '500'].map((n) => <Option key={n} value={n}>{n}</Option>)}</Dropdown>
              </Field>
            </DialogContent>
            <DialogActions><Button type="submit" appearance="primary" disabled={!valid}>Peek</Button><Button onClick={onClose}>Cancel</Button></DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}

function Detail({ message: m, onClose }: { message: Message; onClose: () => void }) {
  const [tab, setTab] = useState('body');
  const system: [string, string | null][] = [
    ['Message ID', m.messageId], ['Sequence number', m.sequenceNumber], ['State', m.state], ['Label/Subject', m.subject], ['Content type', m.contentType], ['Correlation ID', m.correlationId],
    ['Session ID', m.sessionId], ['Partition key', m.partitionKey], ['To', m.to], ['Reply to', m.replyTo], ['Reply to session ID', m.replyToSessionId],
    ['Enqueued time', m.enqueuedTime && `${formatDate(m.enqueuedTime)}  (${m.enqueuedTime})`], ['Scheduled for', m.scheduledEnqueueTime && formatDate(m.scheduledEnqueueTime)], ['Expires', m.expiresAt ? formatDate(m.expiresAt) : 'Never'],
    ['Enqueued sequence number', m.enqueuedSequenceNumber], ['Delivery count', String(m.deliveryCount)], ['Body size', formatSize(m.body.size)],
    ['Dead-letter reason', m.deadLetterReason], ['Dead-letter description', m.deadLetterErrorDescription], ['Dead-letter source', m.deadLetterSource],
  ];
  const custom = Object.entries(m.properties);
  return (
    <section className="detail" aria-label={`Message ${m.sequenceNumber}`}>
      <div className="detail-head">
        <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(String(d.value))} size="small"><Tab value="body">Message body</Tab><Tab value="properties">{`Message properties${custom.length ? ` (${custom.length} custom)` : ''}`}</Tab></TabList>
        <Button size="small" appearance="subtle" aria-label="Close message" icon={<DismissRegular />} onClick={onClose} />
      </div>
      {tab === 'body' ? <BodyView body={m.body} name={`message-${m.sequenceNumber}`} /> : (
        <div className="detail-scroll">
          <PropertyTable title="Custom properties" rows={custom.map(([k, v]) => [k, v === null ? '–' : valueText(v)])} none="This message has no custom properties." />
          <PropertyTable title="System properties" rows={system.filter((r): r is [string, string] => !!r[1])} />
        </div>
      )}
    </section>
  );
}

function PropertyTable({ title, rows, none }: { title: string; rows: [string, string][]; none?: string }) {
  return (
    <>
      <h4>{title}</h4>
      {rows.length ? <table className="grid props"><tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td><span>{v}</span><CopyButton text={v} label={`Copy ${k}`} /></td></tr>)}</tbody></table> : <p className="muted">{none}</p>}
    </>
  );
}

function BodyView({ body, name }: { body: Body; name: string }) {
  const [raw, setRaw] = useState(false);
  const text = useMemo(() => (body.kind === 'json' && !raw ? prettyJson(body.text) : body.text), [body, raw]);
  const save = () => {
    if (body.kind === 'binary') download(`${name}.bin`, Uint8Array.from(atob(body.text), (c) => c.charCodeAt(0)), 'application/octet-stream');
    else download(`${name}.${body.kind === 'json' ? 'json' : body.kind === 'xml' ? 'xml' : 'txt'}`, body.text, 'text/plain');
  };
  if (body.kind === 'empty') return <div className="detail-scroll"><p className="muted">This message has no body.</p></div>;
  return (
    <>
      <div className="body-tools">
        <span className="muted">{{ json: 'JSON', xml: 'XML', text: 'Text', binary: 'Binary, shown as Base64' }[body.kind]} · {formatSize(body.size)}{body.truncated ? ' · only the first part is shown' : ''}</span>
        {body.kind === 'json' && <Switch label="Raw" checked={raw} onChange={(_, d) => setRaw(d.checked)} />}
        <CopyButton text={text} label="Copy body" />
        {!body.truncated && <Button size="small" appearance="subtle" icon={<ArrowDownloadRegular />} onClick={save}>Download</Button>}
      </div>
      <pre className="detail-scroll code" tabIndex={0}>{body.kind === 'json' && text.length < 200000 ? highlight(text) : text}</pre>
    </>
  );
}

/** Colours JSON. The pieces are React text, so nothing in a message can become part of the page. */
function highlight(text: string): ReactNode[] {
  return text.split(/("(?:[^"\\]|\\.)*"(?:\s*:)?|-?\b\d[\d.eE+-]*\b|\b(?:true|false|null)\b)/).map((part, i) => {
    if (i % 2 === 0) return part;
    const kind = part.startsWith('"') ? (part.endsWith(':') ? 'k' : 's') : /^[tfn]/.test(part) ? 'l' : 'n';
    return <span key={i} className={`j-${kind}`}>{part}</span>;
  });
}