import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { friendlyError } from '../server/azure.js';

const KEY = 'c2VjcmV0LXRlc3Qta2V5';
let app; let port; let store; let probe; let closed; let logs;

beforeEach(async () => {
  logs = []; closed = 0; probe = async () => 'namespace';
  const saved = new Map();
  store = {
    canRemember: true, list: async () => [...saved.values()].map((s) => s.meta), key: async (id) => saved.get(id).key,
    save: async (meta, key) => { saved.set(meta.id, { meta, key }); }, remove: async (id) => { saved.delete(id); }, saved,
  };
  app = createApp({
    store, version: 'test', demo: true, log: (t) => logs.push(t),
    createProvider: (settings) => ({ settings, probe: () => probe(), queues: async () => [{ key: settings.key === KEY }], messages: async () => { throw new Error(`boom ${settings.key}`); }, close: async () => { closed += 1; } }),
  });
  await app.start();
  await new Promise((r) => { app.server.listen(0, '127.0.0.1', r); });
  port = app.server.address().port;
  app.allow(`localhost:${port}`);
});
afterEach(() => app.stop());

function send(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host: `localhost:${port}`, 'x-requested-with': 'service-bus-viewer', ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; }).on('end', () => { let json; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
}
const connect = (more = {}) => send('/api/connections', { method: 'POST', body: { namespace: 'contoso', policy: 'reader', key: KEY, ...more } });

describe('protection against other web sites', () => {
  it.each([
    ['another host name (DNS rebinding)', { headers: { host: 'evil.example.com' } }],
    ['another origin', { headers: { origin: 'https://evil.example.com' } }],
    ['a cross-site request', { headers: { 'sec-fetch-site': 'cross-site' } }],
    ['a form post without our header', { method: 'POST', headers: { 'x-requested-with': '' }, body: {} }],
  ])('refuses %s', async (_, options) => {
    expect((await send(options.method ? '/api/connections' : '/api/state', options)).status).toBe(403);
  });
  it('sends strict headers', async () => {
    const { headers } = await send('/api/state');
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['content-security-policy']).toContain("script-src 'self';");
    expect(headers['cache-control']).toBe('no-store');
    expect(headers['access-control-allow-origin']).toBeUndefined();
  });
  it('does not serve files outside the page folder', async () => {
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/%00', '/%zz']) {
      const r = await send(path);
      expect([400, 404]).toContain(r.status);
      expect(r.text).not.toContain('dependencies');
    }
  });
});

describe('connections', () => {
  it('connects without ever returning the key', async () => {
    const r = await connect();
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ name: 'contoso', access: 'namespace', saved: false });
    const state = await send('/api/state');
    expect(state.json.connections).toHaveLength(2);
    expect(r.text + state.text).not.toContain(KEY);
    expect(store.saved.size).toBe(0);
  });
  it('remembers when asked, and works again after a restart', async () => {
    const { id } = (await connect({ remember: true })).json;
    const second = createApp({ store, version: 'test', createProvider: (s) => ({ queues: async () => [s.key], close: async () => {} }) });
    await second.start();
    await new Promise((r) => { second.server.listen(0, '127.0.0.1', r); });
    const other = second.server.address().port;
    second.allow(`127.0.0.1:${other}`);
    expect(await (await fetch(`http://127.0.0.1:${other}/api/connections/${id}/queues`)).json()).toEqual([KEY]);
    await second.stop();
  });
  it('removes the connection and its saved key', async () => {
    const { id } = (await connect({ remember: true })).json;
    await send(`/api/connections/${id}`, { method: 'DELETE' });
    expect(store.saved.size).toBe(0);
    expect(closed).toBe(1);
    expect((await send(`/api/connections/${id}/queues`)).status).toBe(404);
  });
  it('does not keep a connection that failed, and hides the key in errors', async () => {
    probe = async () => { throw new Error(`failed for ${KEY}`); };
    const r = await connect({ remember: true });
    expect(r.status).toBe(502);
    expect(r.text).not.toContain(KEY);
    expect(store.saved.size).toBe(0);
    expect((await send('/api/state')).json.connections).toHaveLength(1);
    expect(closed).toBe(1);
  });
  it('limits a policy without Manage to its own queue', async () => {
    probe = async () => 'entity';
    const { id, access } = (await connect({ entity: 'orders' })).json;
    expect(access).toBe('entity');
    expect((await send(`/api/connections/${id}/queues`)).status).toBe(403);
  });
  it.each([['not json'], ['[]'], ['x'.repeat(30000)]])('rejects a bad request body', async (body) => {
    expect([400, 413]).toContain((await send('/api/connections', { method: 'POST', body })).status);
  });
});

describe('messages', () => {
  it.each(['max=0', 'max=501', 'max=a', 'from=-1', 'from=99999999999999999999', 'from=1.5'])('rejects %s', async (q) => {
    expect((await send(`/api/connections/demo/messages?queue=orders&${q}`)).status).toBe(400);
  });
  it('continues from a sequence number', async () => {
    const { messages } = (await send('/api/connections/demo/messages?queue=orders&from=120&max=5')).json;
    expect(messages.map((m) => m.sequenceNumber)).toEqual(['120', '121', '122', '123', '124']);
  });
  it('returns the newest messages, and the ones before them', async () => {
    const get = async (q) => (await send(`/api/connections/demo/messages?queue=orders&order=latest&max=3${q}`)).json.messages.map((m) => m.sequenceNumber);
    expect(await get('')).toEqual(['128', '129', '130']);
    expect(await get('&before=128')).toEqual(['125', '126', '127']);
    expect((await send('/api/connections/demo/messages?queue=orders&order=latest&before=x')).status).toBe(400);
  });
  it('keeps unexpected errors out of the page', async () => {
    const { id } = (await connect()).json;
    const r = await send(`/api/connections/${id}/messages?queue=orders`);
    expect(r.status).toBe(500);
    expect(r.text).not.toContain('boom');
  });
  it('has no request that changes messages', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect((await send('/api/connections/demo/messages?queue=orders', { method })).status).toBe(404);
  });
});

it('explains the usual Azure errors', () => {
  const text = (e) => friendlyError(e, KEY).message;
  expect(text({ code: 'UnauthorizedAccess', message: 'x' })).toMatch(/Listen permission/);
  expect(text({ code: 'MessagingEntityNotFound', message: 'x' })).toMatch(/could not find/);
  expect(text({ code: 'ENOTFOUND', message: 'getaddrinfo' })).toMatch(/namespace could not be found/);
  expect(text({ code: 'ServiceTimeout', message: 'x' })).toMatch(/firewall/);
});