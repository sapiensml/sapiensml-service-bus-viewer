import Long from 'long';
import { beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ receivers: [], total: 0, perCall: 0, admin: async () => ({}) }));
vi.mock('@azure/service-bus', () => ({
  ServiceBusClient: class {
    createReceiver(...args) {
      const receiver = {
        args, calls: [], closed: false,
        peekMessages: async (max, { fromSequenceNumber }) => {
          const from = fromSequenceNumber.toNumber();
          receiver.calls.push([max, from]);
          const first = Math.max(from, 1);
          const count = Math.max(0, Math.min(max, fake.perCall, fake.total - first + 1));
          return Array.from({ length: count }, (_, i) => ({ sequenceNumber: Long.fromNumber(first + i), body: 'x' }));
        },
        close: async () => { receiver.closed = true; },
      };
      fake.receivers.push(receiver);
      return receiver;
    }
    async close() {}
  },
  ServiceBusAdministrationClient: class { getNamespaceProperties() { return fake.admin(); } },
}));
const { AzureProvider } = await import('../server/azure.js');
const provider = (entity = null) => new AzureProvider({ namespace: 'contoso.servicebus.windows.net', policy: 'p', key: 'k', transport: 'websocket', emulator: false, entity });
const denied = async () => { throw Object.assign(new Error('no'), { statusCode: 401 }); };

beforeEach(() => Object.assign(fake, { receivers: [], total: 250, perCall: 100, admin: async () => ({}) }));

it('keeps asking until it has the number of messages requested', async () => {
  const messages = await provider().messages({ queue: 'orders' }, 'active', 230, '0');
  expect(messages.map((m) => m.sequenceNumber)).toEqual(Array.from({ length: 230 }, (_, i) => String(i + 1)));
  expect(fake.receivers[0].calls).toEqual([[230, 0], [130, 101], [30, 201]]);
  expect(fake.receivers[0].closed).toBe(true);
});

it('stops at the end, and only ever opens peek-lock receivers', async () => {
  fake.total = 5;
  expect(await provider().messages({ topic: 't', subscription: 's' }, 'deadletter', 100, '3')).toHaveLength(3);
  expect(fake.receivers[0].args).toEqual(['t', 's', { receiveMode: 'peekLock', subQueueType: 'deadLetter' }]);
});

it('returns the newest messages in order', async () => {
  fake.total = 5000;
  const messages = await provider().latest({ queue: 'orders' }, 'active', 100, null);
  expect(messages.map((m) => m.sequenceNumber)).toEqual(Array.from({ length: 100 }, (_, i) => String(4901 + i)));
  expect(fake.receivers).toHaveLength(1);
  expect(fake.receivers[0].closed).toBe(true);
});

it('finds out what the policy may see', async () => {
  expect(await provider().probe()).toBe('namespace');
  fake.admin = denied;
  expect(await provider({ queue: 'orders' }).probe()).toBe('entity');
  await expect(provider().probe()).rejects.toMatchObject({ code: 'NEEDS_ENTITY' });
});
