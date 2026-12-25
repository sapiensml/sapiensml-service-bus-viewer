import { describe, expect, it } from 'vitest';
import { entityPath, parseEntity, toConnectionString, toSettings } from '../server/settings.js';

const KEY = 'c2FtcGxlLWtleS1mb3ItdGVzdHM=';
const CS = `Endpoint=sb://contoso.servicebus.windows.net/;SharedAccessKeyName=reader;SharedAccessKey=${KEY}`;

describe('toSettings', () => {
  it('reads a connection string, keeping the = at the end of the key', () => {
    expect(toSettings({ connectionString: CS })).toEqual({ namespace: 'contoso.servicebus.windows.net', entity: null, policy: 'reader', key: KEY, transport: 'websocket', emulator: false });
  });
  it('reads the queue from EntityPath, and lets the form replace it', () => {
    expect(toSettings({ connectionString: `${CS};EntityPath=orders` }).entity).toEqual({ queue: 'orders' });
    expect(toSettings({ connectionString: `${CS};EntityPath=orders`, entity: 'audit/subscriptions/all' }).entity).toEqual({ topic: 'audit', subscription: 'all' });
  });
  it.each(['contoso', 'Contoso.servicebus.windows.net', 'sb://contoso.servicebus.windows.net/', 'https://contoso.servicebus.windows.net'])('accepts the namespace as %s', (namespace) => {
    expect(toSettings({ namespace, policy: 'reader', key: KEY }).namespace).toBe('contoso.servicebus.windows.net');
  });
  it('takes the queue from a full address', () => {
    expect(toSettings({ namespace: 'https://contoso.servicebus.windows.net/orders/new', policy: 'reader', key: KEY }).entity).toEqual({ queue: 'orders/new' });
  });
  it.each(['evil.example.com', 'contoso.servicebus.windows.net.evil.com', 'user@evil.com', '127.0.0.1', 'contoso.servicebus.windows.net:99'])('never sends the key to %s', (namespace) => {
    expect(() => toSettings({ namespace, policy: 'reader', key: KEY })).toThrow(/namespace must look like/);
  });
  it('allows the emulator only on this computer, over AMQP', () => {
    const emulator = (host) => toSettings({ connectionString: `Endpoint=sb://${host};SharedAccessKeyName=a;SharedAccessKey=b;UseDevelopmentEmulator=true;` });
    expect(emulator('localhost')).toMatchObject({ namespace: 'localhost', transport: 'amqp', emulator: true });
    expect(() => emulator('evil.example.com')).toThrow(/this computer/);
  });
  it.each([[{}, /namespace/], [{ namespace: 'contoso' }, /policy name/], [{ namespace: 'contoso', policy: 'reader' }, /key/], [{ namespace: 'contoso', policy: 'a;Endpoint=sb://evil', key: KEY }, /semicolons/]])('explains what is missing in %o', (input, message) => {
    expect(() => toSettings(input)).toThrow(message);
  });
  it('writes a connection string that reads back the same', () => {
    const s = toSettings({ connectionString: CS });
    expect(toSettings({ connectionString: toConnectionString(s) })).toEqual(s);
  });
});

it('names queues and subscriptions', () => {
  expect(parseEntity(' ')).toBeNull();
  expect(entityPath(parseEntity('/orders/'))).toBe('orders');
  expect(entityPath(parseEntity('audit/Subscriptions/all'))).toBe('audit/subscriptions/all');
});