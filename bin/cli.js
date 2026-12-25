#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createApp } from '../server/app.js';
import { ConnectionStore } from '../server/store.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const HELP = `SapiensML Service Bus Viewer ${version}
Looks into Azure Service Bus queues, topics and dead-letter messages without changing them.

Usage: sapiensml-service-bus-viewer [options]

  --demo          add a namespace with made-up data, no Azure account needed
  --port <n>      port of the page (default 8790)
  --no-open       do not open the browser
  --version       show the version
  --help          show this help

Environment variables:
  SERVICE_BUS_CONNECTION_STRING   connect at start; the key is kept in memory only
  SERVICE_BUS_ENTITY              queue, or topic/subscriptions/name, when the policy cannot list the namespace
  SERVICE_BUS_TRANSPORT           websocket (port 443, default) or amqp (port 5671)
  VIEWER_PORT                     same as --port
  VIEWER_HOST                     address to listen on (default 127.0.0.1). The viewer has no sign-in:
                                  only change this inside a container or behind an authenticating proxy
  VIEWER_ALLOWED_HOSTS            extra host names the page is opened with, separated by commas
`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

let options;
try {
  options = parseArgs({ options: { demo: { type: 'boolean' }, port: { type: 'string' }, 'no-open': { type: 'boolean' }, version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' } } }).values;
} catch (e) {
  fail(`${e.message}\n\n${HELP}`);
}
if (options.help) { console.log(HELP); process.exit(0); }
if (options.version) { console.log(version); process.exit(0); }

const port = Number(options.port ?? process.env.VIEWER_PORT ?? 8790);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail('The port must be a number between 1 and 65535.');
const host = process.env.VIEWER_HOST || '127.0.0.1';
const allowedHosts = [`localhost:${port}`, `127.0.0.1:${port}`, ...(process.env.VIEWER_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean)];

const app = createApp({ store: new ConnectionStore(), version, demo: options.demo, allowedHosts, log: (text) => console.error(text) });
await app.start();

if (process.env.SERVICE_BUS_CONNECTION_STRING) {
  try {
    await app.add({ connectionString: process.env.SERVICE_BUS_CONNECTION_STRING, entity: process.env.SERVICE_BUS_ENTITY, transport: process.env.SERVICE_BUS_TRANSPORT });
  } catch (e) {
    console.error(`SERVICE_BUS_CONNECTION_STRING was not used: ${e.message}`);
  }
}

app.server.on('error', (e) => fail(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the viewer already running? Otherwise choose another port with --port.` : e.message));
app.server.listen(port, host, () => {
  const url = `http://localhost:${port}`;
  console.log(`SapiensML Service Bus Viewer ${version} is running at ${url}\nIt only reads: messages are never changed or removed. Press Ctrl+C to stop.`);
  if (host !== '127.0.0.1') console.log(`Listening on ${host}. The viewer has no sign-in, so make sure only the right people can reach it.`);
  if (!options['no-open']) openBrowser(url);
});

function openBrowser(url) {
  const [file, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(file, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

let stopping = false;
for (const name of ['SIGINT', 'SIGTERM']) {
  process.on(name, async () => {
    if (stopping) process.exit(1);
    stopping = true;
    setTimeout(() => process.exit(0), 3000).unref();
    await app.stop();
    process.exit(0);
  });
}
