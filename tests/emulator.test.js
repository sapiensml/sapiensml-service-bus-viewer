// Runs against the Service Bus emulator, or a real test namespace, when SERVICE_BUS_TEST_CONNECTION_STRING is set.
// It sends its own messages to the queue "queue.1" and proves that looking at them does not change them.
import { ServiceBusClient } from '@azure/service-bus';
import { expect, it } from 'vitest';
import { AzureProvider } from '../server/azure.js';
import { toSettings } from '../server/settings.js';

const connectionString = process.env.SERVICE_BUS_TEST_CONNECTION_STRING;

it.runIf(connectionString)('peeks at real messages without changing them', async () => {
  const run = `run-${Date.now()}`;
  const client = new ServiceBusClient(connectionString);
  const sender = client.createSender('queue.1');
  const sent = Array.from({ length: 12 }, (_, n) => ({ messageId: `${run}-${n}`, subject: run, contentType: 'application/json', body: { n, run }, applicationProperties: { n, when: new Date(0) } }));
  await sender.sendMessages(sent);

  const provider = new AzureProvider(toSettings({ connectionString, entity: 'queue.1' }));
  try {
    await provider.probe();
    const mine = async () => (await provider.messages({ queue: 'queue.1' }, 'active', 500, '0')).filter((m) => m.subject === run);
    const first = await mine();
    expect(first.map((m) => m.messageId)).toEqual(sent.map((m) => m.messageId));
    expect(first[3]).toMatchObject({ body: { kind: 'json', text: JSON.stringify({ n: 3, run }) }, contentType: 'application/json', properties: { n: 3, when: '1970-01-01T00:00:00.000Z' } });
    expect(await mine()).toEqual(first);

    const from = first[10].sequenceNumber;
    expect((await provider.messages({ queue: 'queue.1' }, 'active', 1, from)).map((m) => m.messageId)).toEqual([`${run}-10`]);

    // A normal application still receives every message, as its first delivery
    const receiver = client.createReceiver('queue.1');
    const received = [];
    while (received.length < sent.length) {
      const batch = await receiver.receiveMessages(20, { maxWaitTimeInMs: 5000 });
      if (!batch.length) break;
      for (const m of batch) {
        if (m.subject === run) { received.push(m); await receiver.deadLetterMessage(m, { deadLetterReason: 'test', deadLetterErrorDescription: run }); } else await receiver.abandonMessage(m);
      }
    }
    expect(received).toHaveLength(sent.length);
    expect(received.every((m) => m.deliveryCount === 0)).toBe(true);

    const dead = (await provider.messages({ queue: 'queue.1' }, 'deadletter', 500, '0')).filter((m) => m.subject === run);
    expect(dead).toHaveLength(sent.length);
    expect(dead[0]).toMatchObject({ deadLetterReason: 'test', deadLetterErrorDescription: run });
  } finally {
    await provider.close();
    await client.close();
  }
}, 90000);