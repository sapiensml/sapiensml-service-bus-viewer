// The local web server: serves the page and a small JSON API. The API can add and remove connections in this
// viewer and read from Service Bus; there is no call that sends, receives or deletes a message.
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AzureProvider, friendlyError } from './azure.js';
import { DemoProvider } from './demo.js';
import { entityPath, toSettings, UserError } from './settings.js';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };
const MAX_REQUEST = 20000;
const MAX_MESSAGES = 500;

const HEADERS = {
  // Fluent UI adds its styles at run time, so inline styles are allowed; scripts only come from this server
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export function createApp({ store, version, demo = false, allowedHosts = [], dist = DIST, createProvider = (s) => new AzureProvider(s), log = () => {} }) {
  /** id → { meta, provider } ; the provider of a saved connection is created when it is first used */
  const connections = new Map();
  const hosts = new Set(allowedHosts.map((h) => h.toLowerCase()));

  const describe = ({ meta }) => meta;

  function addDemo() {
    if (!connections.has('demo')) {
      connections.set('demo', { provider: new DemoProvider(), meta: { id: 'demo', name: 'demo-namespace', namespace: 'demo-namespace', policy: 'demo', entity: null, transport: 'websocket', access: 'namespace', saved: false, demo: true } });
    }
    return connections.get('demo');
  }

  async function loadSaved() {
    try {
      for (const meta of await store.list()) connections.set(meta.id, { meta: { ...meta, saved: true, demo: false }, provider: null });
    } catch (e) {
      log(`The saved connections could not be read (${e.message}).`);
    }
  }

  async function add(input) {
    const settings = toSettings(input);
    if (input.remember && !store.canRemember) throw new UserError('Connections cannot be remembered on this system.');
    const provider = createProvider(settings);
    try {
      const access = await provider.probe();
      const id = randomUUID();
      const name = (typeof input.name === 'string' && input.name.trim().slice(0, 80)) || settings.namespace.split('.')[0];
      const meta = { id, name, namespace: settings.namespace, policy: settings.policy, entity: access === 'entity' || settings.entity ? settings.entity : null, transport: settings.transport, emulator: settings.emulator, access };
      if (input.remember) {
        try {
          await store.save(meta, settings.key);
        } catch {
          throw new UserError('The connection works, but it could not be saved on this computer. Clear "Remember" and try again.', 'NOT_SAVED', 500);
        }
      }
      const entry = { provider, meta: { ...meta, saved: !!input.remember, demo: false } };
      connections.set(id, entry);
      return entry;
    } catch (e) {
      await provider.close();
      throw friendlyError(e, settings.key);
    }
  }

  async function providerOf(id) {
    const entry = connections.get(id);
    if (!entry) throw new UserError('This connection does not exist any more.', 'NOT_FOUND', 404);
    // Kept as a promise, so two requests at the same time share one connection
    entry.provider ??= store.key(id).then((key) => createProvider({ ...entry.meta, key }));
    try {
      return await entry.provider;
    } catch (e) {
      entry.provider = null;
      throw e;
    }
  }

  async function remove(id) {
    const entry = connections.get(id);
    if (!entry) return;
    await store.remove(id);
    connections.delete(id);
    if (entry.provider) await Promise.resolve(entry.provider).then((p) => p.close()).catch(() => {});
  }

  const state = () => ({ version, canRemember: store.canRemember, connections: [...connections.values()].map(describe) });

  function entityFrom(query) {
    const queue = query.get('queue');
    const topic = query.get('topic');
    const subscription = query.get('subscription');
    if (queue) return { queue };
    if (topic && subscription) return { topic, subscription };
    throw new UserError('Choose a queue or a subscription.');
  }

  async function api(req, url) {
    const [, , root, id, call] = url.pathname.split('/');
    const query = url.searchParams;
    if (root === 'state' && !id && req.method === 'GET') return state();
    if (root === 'demo' && !id && req.method === 'POST') return describe(addDemo());
    if (root === 'connections') {
      if (!id && req.method === 'POST') return describe(await add(await readJson(req)));
      if (id && !call && req.method === 'DELETE') { await remove(id); return state(); }
      if (id && call && req.method === 'GET') {
        const provider = await providerOf(id);
        const { meta } = connections.get(id);
        const wholeNamespace = () => {
          if (meta.access !== 'namespace') throw new UserError(`This connection can only read ${entityPath(meta.entity)}.`, 'DENIED', 403);
        };
        switch (call) {
          case 'overview': wholeNamespace(); return provider.overview();
          case 'queues': wholeNamespace(); return provider.queues();
          case 'topics': wholeNamespace(); return provider.topics();
          case 'subscriptions': {
            wholeNamespace();
            if (!query.get('topic')) throw new UserError('Choose a topic.');
            return provider.subscriptions(query.get('topic'));
          }
          case 'entity': return { details: await provider.entity(entityFrom(query)) };
          case 'messages': {
            const max = Number(query.get('max') ?? 100);
            const from = query.get('from') ?? '0';
            if (!Number.isInteger(max) || max < 1 || max > MAX_MESSAGES) throw new UserError(`The number of messages must be between 1 and ${MAX_MESSAGES}.`);
            const before = query.get('before');
            for (const n of [from, before ?? '0']) {
              if (!/^\d{1,19}$/.test(n) || BigInt(n) > 9223372036854775807n) throw new UserError('The sequence number must be a whole number.');
            }
            const sub = query.get('sub') === 'deadletter' ? 'deadletter' : 'active';
            if (query.get('order') === 'latest') return { messages: await provider.latest(entityFrom(query), sub, max, before) };
            return { messages: await provider.messages(entityFrom(query), sub, max, from) };
          }
          default:
        }
      }
    }
    throw new UserError('Unknown request.', 'NOT_FOUND', 404);
  }

  /** Refuses other web sites open in the same browser, including through DNS rebinding. */
  function trusted(req) {
    const host = String(req.headers.host ?? '').toLowerCase();
    if (!hosts.has(host)) return false;
    const { origin } = req.headers;
    if (origin && !(origin.toLowerCase() === `http://${host}` || origin.toLowerCase() === `https://${host}`)) return false;
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin' && site !== 'none') return false;
    return req.method === 'GET' || req.headers['x-requested-with'] === 'service-bus-viewer';
  }

  async function serveFile(req, res, pathname) {
    const file = path.resolve(dist, `.${pathname === '/' ? '/index.html' : pathname}`);
    const inside = file.startsWith(path.resolve(dist) + path.sep);
    const found = inside ? await stat(file).catch(() => null) : null;
    if (!found?.isFile()) {
      res.writeHead(404, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(pathname === '/' ? 'The page has not been built yet. Run: npm run build' : 'Not found');
    }
    const hashed = pathname.startsWith('/assets/');
    res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': found.size, 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }

  function json(res, status, value) {
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://viewer');
      if (url.pathname === '/healthz') return json(res, 200, { status: 'ok' });
      if (url.pathname.startsWith('/api/')) {
        if (!trusted(req)) return json(res, 403, { error: { code: 'FORBIDDEN', message: 'This request was refused.' } });
        return json(res, 200, await api(req, url));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: { code: 'METHOD', message: 'Not allowed.' } });
      return await serveFile(req, res, decodeURIComponent(url.pathname));
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e instanceof UserError) return json(res, e.status, { error: { code: e.code, message: e.message } });
      if (e instanceof URIError || e?.code === 'ERR_INVALID_URL') return json(res, 400, { error: { code: 'INVALID', message: 'Invalid address.' } });
      log(`Unexpected error: ${e?.stack ?? e}`);
      return json(res, 500, { error: { code: 'INTERNAL', message: 'Something went wrong in the viewer. See its window for details.' } });
    }
  });

  return {
    server,
    addDemo,
    add,
    allow: (host) => hosts.add(host.toLowerCase()),
    async start() {
      await loadSaved();
      if (demo) addDemo();
    },
    async stop() {
      server.close();
      server.closeAllConnections();
      await Promise.all([...connections.values()].map(({ provider }) => Promise.resolve(provider).then((p) => p?.close()).catch(() => {})));
    },
  };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= MAX_REQUEST) chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      if (size > MAX_REQUEST) return reject(new UserError('The request is too large.', 'TOO_LARGE', 413));
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
        return resolve(value);
      } catch {
        return reject(new UserError('Invalid request.'));
      }
    });
  });
}
