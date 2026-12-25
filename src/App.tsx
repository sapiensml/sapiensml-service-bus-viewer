import {
  Badge, Breadcrumb, BreadcrumbButton, BreadcrumbDivider, BreadcrumbItem, Button, createDarkTheme, createLightTheme, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface,
  DialogTitle, FluentProvider, Link, SearchBox, Toolbar, ToolbarButton, Tooltip, type BrandVariants,
} from '@fluentui/react-components';
import {
  AddRegular, ArrowClockwiseRegular, BeakerRegular, CloudRegular, DeleteRegular, DocumentBulletListRegular, HomeRegular, InfoRegular, MailMultipleRegular, MailReadRegular, PlugDisconnectedRegular,
  SettingsRegular, ShareAndroidRegular, WeatherMoonRegular, WeatherSunnyRegular, CodeRegular,
} from '@fluentui/react-icons';
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { api, type AppState, type Connection, type Counts, type Entity, type Setting } from './api';
import { ConnectDrawer } from './Connect';
import { Explorer } from './Explorer';
import { formatDate, formatDuration, formatNumber, formatSize } from './format';
import { go, link, parseRoute, useHash } from './router';
import { CopyButton, Empty, ErrorBar, Essentials, Loading, ResourceTable, Status, Tiles, useLoad, type Column } from './ui';

const REPOSITORY = 'https://github.com/sapiensml/sapiensml-service-bus-viewer';
const brand: BrandVariants = {
  10: '#061724', 20: '#082338', 30: '#0a2e4a', 40: '#0c3b5e', 50: '#0e4775', 60: '#0f548c', 70: '#115ea3', 80: '#0f6cbd',
  90: '#2886de', 100: '#479ef5', 110: '#62abf5', 120: '#77b7f7', 130: '#96c6fa', 140: '#b4d6fa', 150: '#cfe4fa', 160: '#ebf3fc',
};
const themes = { light: createLightTheme(brand), dark: createDarkTheme(brand) };

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'light' || saved === 'dark' ? saved : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const toggle = () => setTheme((t) => { const n = t === 'dark' ? 'light' : 'dark'; localStorage.setItem('theme', n); return n; });
  return { theme, toggle };
}

export function App() {
  const { theme, toggle } = useTheme();
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [removing, setRemoving] = useState<Connection | null>(null);
  const hash = useHash();
  const route = useMemo(() => parseRoute(hash), [hash]);

  const refresh = useCallback(async () => {
    try { setState(await api.state()); setError(''); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const openConnection = (c: Connection) => go(c.access === 'entity' && c.entity ? link.entity(c.id, c.entity) : link.namespace(c.id));
  const demo = async () => { try { const c = await api.startDemo(); await refresh(); openConnection(c); } catch (e) { setError((e as Error).message); } };
  const remove = async (c: Connection) => {
    setRemoving(null);
    try { setState(await api.remove(c.id)); go(link.home); } catch (e) { setError((e as Error).message); }
  };

  const connection = route.page === 'home' ? undefined : state?.connections.find((c) => c.id === route.id);
  useEffect(() => { document.title = `${connection ? `${connection.name} - ` : ''}SapiensML Service Bus Viewer`; }, [connection]);

  let page: ReactNode = null;
  if (error && !state) page = <main className="content"><ErrorBar message={error} onRetry={() => void refresh()} /></main>;
  else if (!state) page = <Loading />;
  else if (route.page === 'home') page = <Home state={state} onAdd={() => setConnecting(true)} onDemo={() => void demo()} onRefresh={() => void refresh()} onRemove={setRemoving} href={(c) => (c.access === 'entity' && c.entity ? link.entity(c.id, c.entity) : link.namespace(c.id))} />;
  else if (!connection) page = <main className="content"><Empty icon={<PlugDisconnectedRegular />} title="This connection is not available"><p>It was removed, or it was not remembered when the viewer stopped.</p><Button as="a" href={link.home} appearance="primary">Go to namespaces</Button></Empty></main>;
  else if (route.page === 'namespace') page = <NamespacePage key={connection.id} c={connection} tab={route.tab} onRemove={() => setRemoving(connection)} />;
  else if (route.page === 'topic') page = <TopicPage key={hash} c={connection} topic={route.topic} />;
  else page = <EntityPage key={`${connection.id}|${JSON.stringify(route.entity)}`} c={connection} entity={route.entity} tab={route.tab} />;

  return (
    // Fluent copies the provider's class to its pop-ups, so the page layout goes on an element of its own
    <FluentProvider theme={themes[theme]} className="provider">
    <div className={`app ${theme}`}>
      <header className="top">
        <a href={link.home} className="logo"><img src="/favicon.svg" alt="" width="24" height="24" /><span>SapiensML <b>Service Bus Viewer</b></span></a>
        <span className="spacer" />
        <Tooltip content="Messages are only peeked. They are never received, changed or deleted." relationship="description"><span className="readonly" tabIndex={0}>Read-only</span></Tooltip>
        <Tooltip content={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} relationship="label"><Button className="top-button" appearance="transparent" icon={theme === 'dark' ? <WeatherSunnyRegular /> : <WeatherMoonRegular />} onClick={toggle} /></Tooltip>
        <Tooltip content="Source code on GitHub" relationship="label"><Button className="top-button" appearance="transparent" as="a" href={REPOSITORY} target="_blank" rel="noreferrer" icon={<CodeRegular />} /></Tooltip>
      </header>
      {error && state && <ErrorBar message={error} />}
      {page}
      {state && <ConnectDrawer open={connecting} canRemember={state.canRemember} onClose={() => setConnecting(false)} onConnected={(c) => { setConnecting(false); void refresh().then(() => openConnection(c)); }} />}
      <Dialog open={!!removing} onOpenChange={(_, d) => { if (!d.open) setRemoving(null); }}>
        <DialogSurface className="small-dialog"><DialogBody>
          <DialogTitle>Remove {removing?.name}?</DialogTitle>
          <DialogContent>This removes the connection and its saved key from this viewer. Nothing changes in Azure.</DialogContent>
          <DialogActions><Button appearance="primary" onClick={() => removing && void remove(removing)}>Remove</Button><Button onClick={() => setRemoving(null)}>Cancel</Button></DialogActions>
        </DialogBody></DialogSurface>
      </Dialog>
    </div>
    </FluentProvider>
  );
}

function Crumbs({ items }: { items: [string, string?][] }) {
  return (
    <Breadcrumb size="small" className="crumbs" aria-label="Breadcrumb">
      {items.map(([text, href], i) => (
        <Fragment key={`${i}${text}`}>
          {i > 0 && <BreadcrumbDivider />}
          <BreadcrumbItem><BreadcrumbButton current={!href} {...(href ? { as: 'a' as const, href } : {})}>{text}</BreadcrumbButton></BreadcrumbItem>
        </Fragment>))}
    </Breadcrumb>
  );
}

function Title({ icon, name, section, kind, demo }: { icon: ReactElement; name: string; section?: string; kind: string; demo?: boolean }) {
  return (
    <div className="title">
      <span className="title-icon">{icon}</span>
      <div><h1>{name}{section && <span className="section"> | {section}</span>}{demo && <Badge appearance="tint" color="informative">Demo data</Badge>}</h1><p className="muted">{kind}</p></div>
    </div>
  );
}

interface MenuItem { label: string; icon: ReactElement; href: string; active: boolean }

/** A resource page: breadcrumb, title, menu on the left and content on the right. */
function Resource({ crumbs, title, menu, children }: { crumbs: [string, string?][]; title: ReactElement; menu: { group?: string; items: MenuItem[] }[]; children: ReactNode }) {
  const [search, setSearch] = useState('');
  const text = search.trim().toLowerCase();
  return (
    <div className="resource">
      <Crumbs items={crumbs} />
      {title}
      <div className="columns">
        <nav className="menu" aria-label="Resource menu">
          <SearchBox size="small" placeholder="Search" aria-label="Search menu" value={search} onChange={(_, d) => setSearch(d.value)} />
          {menu.map((g, i) => {
            const items = g.items.filter((m) => m.label.toLowerCase().includes(text));
            return !!items.length && <Fragment key={i}>{g.group && <h2>{g.group}</h2>}{items.map((m) => <a key={m.href} href={m.href} aria-current={m.active ? 'page' : undefined}>{m.icon}{m.label}</a>)}</Fragment>;
          })}
        </nav>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function Home({ state, onAdd, onDemo, onRefresh, onRemove, href }: { state: AppState; onAdd: () => void; onDemo: () => void; onRefresh: () => void; onRemove: (c: Connection) => void; href: (c: Connection) => string }) {
  return (
    <div className="resource">
      <Crumbs items={[['Home']]} />
      <Title icon={<CloudRegular />} name="Service Bus namespaces" kind="Connections in this viewer" />
      <main className="content">
        <Toolbar className="commands" aria-label="Commands">
          <ToolbarButton icon={<AddRegular />} onClick={onAdd}>Connect</ToolbarButton>
          <ToolbarButton icon={<ArrowClockwiseRegular />} onClick={onRefresh}>Refresh</ToolbarButton>
          <ToolbarButton icon={<BeakerRegular />} onClick={onDemo}>Open demo</ToolbarButton>
        </Toolbar>
        {state.connections.length ? (
          <div className="table-scroll">
            <table className="grid">
              <thead><tr><th>Name</th><th>Host name</th><th>Access</th><th>Policy</th><th>Kept</th><th aria-label="Actions" /></tr></thead>
              <tbody>{state.connections.map((c) => (
                <tr key={c.id}>
                  <td><Link href={href(c)}>{c.name}</Link>{c.demo && <Badge className="after" appearance="tint" color="informative">Demo data</Badge>}</td>
                  <td>{c.namespace}</td><td>{c.access === 'namespace' ? 'All queues and topics' : c.entity && entityName(c.entity)}</td><td>{c.policy}</td><td>{c.saved ? 'On this computer' : 'Until the viewer stops'}</td>
                  <td className="num"><Tooltip content={`Remove ${c.name}`} relationship="label"><Button size="small" appearance="subtle" icon={<DeleteRegular />} onClick={() => onRemove(c)} /></Tooltip></td>
                </tr>))}</tbody>
            </table>
          </div>
        ) : (
          <Empty icon={<CloudRegular />} title="No namespaces to display">
            <p>Connect with a shared access policy to look into your queues, topics and dead-letter messages. The viewer only reads.</p>
            <div className="empty-actions"><Button appearance="primary" icon={<AddRegular />} onClick={onAdd}>Connect to a namespace</Button><Button icon={<BeakerRegular />} onClick={onDemo}>Try it with demo data</Button></div>
          </Empty>
        )}
        <footer className="foot">SapiensML Service Bus Viewer {state.version} · Not affiliated with Microsoft. Azure is a trademark of Microsoft.</footer>
      </main>
    </div>
  );
}

const entityName = (e: Entity) => ('queue' in e ? e.queue : `${e.topic}/${e.subscription}`);
const count = <T extends { counts: Counts }>(key: keyof Counts, label: string): Column<T> => ({ key, label, numeric: true, value: (r) => r.counts[key], render: (r) => (key === 'deadLetter' && r.counts[key] ? <span className="alert">{formatNumber(r.counts[key])}</span> : formatNumber(r.counts[key])) });
const status = <T extends { status: string | null }>(): Column<T> => ({ key: 'status', label: 'Status', value: (r) => r.status, render: (r) => <Status value={r.status} /> });
const size = <T extends { sizeInBytes: number | null }>(): Column<T> => ({ key: 'size', label: 'Size', numeric: true, value: (r) => r.sizeInBytes, render: (r) => formatSize(r.sizeInBytes) });
const countColumns = <T extends { counts: Counts }>() => [count<T>('active', 'Active messages'), count<T>('deadLetter', 'Dead-letter messages'), count<T>('scheduled', 'Scheduled messages')];

const RefreshButton = ({ onClick, busy }: { onClick: () => void; busy: boolean }) => <ToolbarButton icon={<ArrowClockwiseRegular />} disabled={busy} onClick={onClick}>Refresh</ToolbarButton>;
const Host = ({ c }: { c: Connection }) => <span className="copyable">{c.namespace}<CopyButton text={c.namespace} label="Copy host name" /></span>;

function NamespacePage({ c, tab, onRemove }: { c: Connection; tab: 'overview' | 'queues' | 'topics'; onRemove: () => void }) {
  const limited = c.access !== 'namespace';
  const data = useLoad(c.id, async () => {
    if (limited) return null;
    const [overview, queues, topics] = await Promise.all([api.overview(c.id), api.queues(c.id), api.topics(c.id)]);
    return { overview, queues, topics };
  });
  const section = { overview: undefined, queues: 'Queues', topics: 'Topics' }[tab];
  const { queues = [], topics = [], overview } = data.data ?? {};
  const sum = (key: keyof Counts) => queues.reduce((s, q) => s + (q.counts[key] ?? 0), 0);
  return (
    <Resource crumbs={[['Home', link.home], ...(section ? [[c.name, link.namespace(c.id)], [section]] as [string, string?][] : [[c.name]] as [string][])]}
      title={<Title icon={<CloudRegular />} name={c.name} section={section} kind="Service Bus namespace" demo={c.demo} />}
      menu={[
        { items: [{ label: 'Overview', icon: <InfoRegular />, href: link.namespace(c.id), active: tab === 'overview' }] },
        { group: 'Entities', items: [{ label: 'Queues', icon: <MailMultipleRegular />, href: link.namespace(c.id, 'queues'), active: tab === 'queues' }, { label: 'Topics', icon: <ShareAndroidRegular />, href: link.namespace(c.id, 'topics'), active: tab === 'topics' }] },
      ]}>
      <Toolbar className="commands" aria-label="Commands"><RefreshButton onClick={() => void data.reload()} busy={data.loading} /><ToolbarButton icon={<DeleteRegular />} onClick={onRemove}>Remove connection</ToolbarButton></Toolbar>
      {data.error && <ErrorBar message={data.error} onRetry={() => void data.reload()} />}
      {limited && c.entity && <Empty icon={<MailReadRegular />} title={`This policy can only read ${entityName(c.entity)}`}><p>To list every queue and topic, connect with a policy that has the Manage permission.</p><Button as="a" appearance="primary" href={link.entity(c.id, c.entity)}>Open {entityName(c.entity)}</Button></Empty>}
      {!data.data && data.loading && <Loading />}
      {data.data && tab === 'overview' && <>
        <Essentials items={[['Status', <Status value="Connected" />], ['Host name', <Host c={c} />], ['Pricing tier', overview?.tier ?? '–'], ['Shared access policy', c.policy], ['Created', formatDate(overview?.createdAt)], ['Network', c.demo ? 'None (demo data)' : c.transport === 'amqp' ? 'AMQP' : 'AMQP over WebSocket (443)']]} />
        <Tiles items={[
          { label: 'Queues', value: formatNumber(queues.length), href: link.namespace(c.id, 'queues') }, { label: 'Topics', value: formatNumber(topics.length), href: link.namespace(c.id, 'topics') },
          { label: 'Active messages in queues', value: formatNumber(sum('active')) }, { label: 'Dead-letter messages in queues', value: formatNumber(sum('deadLetter')), alert: sum('deadLetter') > 0 },
        ]} />
        <h2 className="block">Queues</h2>
      </>}
      {data.data && tab !== 'topics' && <ResourceTable key="queues" rows={queues} what="queues" href={(q) => link.entity(c.id, { queue: q.name })} columns={[status(), ...countColumns(), size()]} />}
      {data.data && tab === 'topics' && <ResourceTable key="topics" rows={topics} what="topics" href={(t) => link.topic(c.id, t.name)} columns={[status(), { key: 'subs', label: 'Subscriptions', numeric: true, value: (t) => t.subscriptionCount, render: (t) => formatNumber(t.subscriptionCount) }, { key: 'scheduled', label: 'Scheduled messages', numeric: true, value: (t) => t.scheduled, render: (t) => formatNumber(t.scheduled) }, size()]} />}
    </Resource>
  );
}

function TopicPage({ c, topic }: { c: Connection; topic: string }) {
  const data = useLoad(`${c.id}|${topic}`, () => api.subscriptions(c.id, topic));
  return (
    <Resource crumbs={[['Home', link.home], [c.name, link.namespace(c.id)], ['Topics', link.namespace(c.id, 'topics')], [topic]]}
      title={<Title icon={<ShareAndroidRegular />} name={topic} section="Subscriptions" kind={`Service Bus topic (${c.name}/${topic})`} demo={c.demo} />}
      menu={[{ items: [{ label: 'Subscriptions', icon: <MailMultipleRegular />, href: link.topic(c.id, topic), active: true }] }]}>
      <Toolbar className="commands" aria-label="Commands"><RefreshButton onClick={() => void data.reload()} busy={data.loading} /></Toolbar>
      {data.error && <ErrorBar message={data.error} onRetry={() => void data.reload()} />}
      {!data.data && data.loading && <Loading />}
      {data.data && <ResourceTable rows={data.data} what="subscriptions" href={(s) => link.entity(c.id, { topic, subscription: s.name })} columns={[status(), ...countColumns()]} />}
    </Resource>
  );
}

const SETTINGS: [string, string, ((v: Setting) => string)?][] = [
  ['maxSizeInMegabytes', 'Max size', (v) => formatSize(Number(v) * 1024 * 1024)], ['maxDeliveryCount', 'Max delivery count'], ['lockDuration', 'Message lock duration', (v) => formatDuration(String(v))],
  ['defaultMessageTimeToLive', 'Message time to live', (v) => formatDuration(String(v))], ['autoDeleteOnIdle', 'Auto-delete when idle', (v) => formatDuration(String(v))],
  ['deadLetteringOnMessageExpiration', 'Dead-letter expired messages'], ['requiresSession', 'Sessions'], ['requiresDuplicateDetection', 'Duplicate detection'],
  ['duplicateDetectionHistoryTimeWindow', 'Duplicate detection window', (v) => formatDuration(String(v))], ['enablePartitioning', 'Partitioning'], ['forwardTo', 'Forward messages to'], ['forwardDeadLetteredMessagesTo', 'Forward dead-letter messages to'],
];

function EntityPage({ c, entity, tab }: { c: Connection; entity: Entity; tab: 'overview' | 'explorer' | 'properties' }) {
  const isQueue = 'queue' in entity;
  const name = isQueue ? entity.queue : entity.subscription;
  // Keeps the same object while the address does not change, so the explorer does not load again
  const stable = useMemo(() => entity, [JSON.stringify(entity)]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useLoad(`${c.id}|${JSON.stringify(entity)}`, () => api.entity(c.id, stable));
  const d = data.data;
  const { reload } = data;
  const refreshCounts = useCallback(() => void reload(), [reload]);
  const parents: [string, string?][] = c.access !== 'namespace' ? [] : isQueue ? [['Queues', link.namespace(c.id, 'queues')]] : [['Topics', link.namespace(c.id, 'topics')], [entity.topic, link.topic(c.id, entity.topic)]];
  const section = { overview: undefined, explorer: 'Message explorer', properties: 'Properties' }[tab];
  const unavailable = d === null && <Empty icon={<SettingsRegular />} title="Counts and settings are not available"><p>This policy can show messages, but reading counts and settings needs the Manage permission.</p><Button as="a" appearance="primary" href={link.entity(c.id, entity)}>Open message explorer</Button></Empty>;
  return (
    <Resource crumbs={[['Home', link.home], [c.name, link.namespace(c.id)], ...parents, [name]]}
      title={<Title icon={isQueue ? <MailMultipleRegular /> : <MailReadRegular />} name={name} section={section} kind={isQueue ? `Service Bus queue (${c.name}/${name})` : `Service Bus subscription (${c.name}/${entity.topic}/${name})`} demo={c.demo} />}
      menu={[{ items: [
        { label: 'Overview', icon: <HomeRegular />, href: link.entity(c.id, entity, 'overview'), active: tab === 'overview' },
        { label: 'Message explorer', icon: <MailReadRegular />, href: link.entity(c.id, entity), active: tab === 'explorer' }] },
      { group: 'Settings', items: [{ label: 'Properties', icon: <DocumentBulletListRegular />, href: link.entity(c.id, entity, 'properties'), active: tab === 'properties' }] }]}>
      {tab === 'explorer' ? <Explorer id={c.id} entity={stable} activeCount={d?.counts.active ?? null} deadLetterCount={d?.counts.deadLetter ?? null} onRefreshCounts={refreshCounts} /> : <>
        <Toolbar className="commands" aria-label="Commands"><RefreshButton onClick={refreshCounts} busy={data.loading} /></Toolbar>
        {data.error && <ErrorBar message={data.error} onRetry={refreshCounts} />}
        {d === undefined && data.loading && <Loading />}
        {unavailable}
        {d && tab === 'overview' && <>
          <Essentials items={[['Status', <Status value={d.status} />], ['Namespace', <Link href={link.namespace(c.id)}>{c.name}</Link>], ...(isQueue ? [] : [['Topic', <Link href={link.topic(c.id, entity.topic)}>{entity.topic}</Link>]] as [string, ReactNode][]), ['Host name', <Host c={c} />], ...(d.sizeInBytes === null ? [] : [['Current size', formatSize(d.sizeInBytes)]] as [string, ReactNode][]), ['Created', formatDate(d.createdAt)], ['Last accessed', formatDate(d.accessedAt)]]} />
          <Tiles items={[
            { label: 'Active messages', value: formatNumber(d.counts.active), href: link.entity(c.id, entity) }, { label: 'Dead-letter messages', value: formatNumber(d.counts.deadLetter), alert: !!d.counts.deadLetter },
            { label: 'Scheduled messages', value: formatNumber(d.counts.scheduled) }, { label: 'Transfer messages', value: formatNumber(d.counts.transfer) },
          ]} />
        </>}
        {d && tab === 'properties' && <table className="grid props wide-props"><tbody>{SETTINGS.filter(([k]) => d.settings[k] !== null && d.settings[k] !== undefined).map(([k, title, format]) => {
          const v = d.settings[k]!;
          return <tr key={k}><th scope="row">{title}</th><td>{format ? format(v) : typeof v === 'boolean' ? (v ? 'Enabled' : 'Disabled') : String(v)}</td></tr>;
        })}</tbody></table>}
      </>}
    </Resource>
  );
}
