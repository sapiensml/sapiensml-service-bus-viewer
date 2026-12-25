// Reads from Azure Service Bus. Every call here only looks: messages are peeked, never received, locked,
// completed or deleted, so their delivery counts and the applications that consume them are not affected.
import { ServiceBusAdministrationClient, ServiceBusClient } from '@azure/service-bus';
import Long from 'long';
import WebSocket from 'ws';
import { peekLatest } from './latest.js';
import { toMessage } from './messages.js';
import { toConnectionString, UserError } from './settings.js';

const TIMEOUT = 15000;
const MAX_ENTITIES = 1000;

export function friendlyError(e, key) {
  if (e instanceof UserError) return e;
  const code = String(e?.code ?? e?.name ?? '');
  const raw = String(e?.message ?? e);
  if (e?.statusCode === 401 || e?.statusCode === 403 || /Unauthorized/i.test(code)) {
    return new UserError('Access denied. Check the policy name and key, and that the policy has the Listen permission here.', 'DENIED', 403);
  }
  if (e?.statusCode === 404 || /EntityNotFound/i.test(code)) {
    return new UserError('Azure could not find this queue, topic or subscription.', 'NOT_FOUND', 404);
  }
  if (/ENOTFOUND|EAI_AGAIN/.test(code + raw)) {
    return new UserError('The namespace could not be found. Check its name and your network connection.', 'UNREACHABLE', 502);
  }
  if (/timeout|ETIMEDOUT|ECONNREFUSED|ECONNRESET|AbortError|ServiceCommunication/i.test(code + raw)) {
    return new UserError('Service Bus did not answer. A firewall or proxy may be blocking the connection; try the other transport.', 'UNREACHABLE', 502);
  }
  const text = (key ? raw.split(key).join('***') : raw).split('\n')[0].slice(0, 300);
  return new UserError(`Service Bus reported an error: ${text}`, 'SERVICE_BUS', 502);
}

const isDenied = (e) => e?.statusCode === 401 || e?.statusCode === 403 || /Unauthorized/i.test(String(e?.code));
const signal = () => ({ abortSignal: AbortSignal.timeout(TIMEOUT) });

async function collect(pages) {
  const out = [];
  for await (const item of pages) {
    out.push(item);
    if (out.length >= MAX_ENTITIES) break;
  }
  return out;
}

const counts = (r) => ({
  total: r.totalMessageCount ?? null,
  active: r.activeMessageCount ?? null,
  deadLetter: r.deadLetterMessageCount ?? null,
  scheduled: r.scheduledMessageCount ?? null,
  transfer: r.transferMessageCount ?? null,
  transferDeadLetter: r.transferDeadLetterMessageCount ?? null,
});
const iso = (d) => (d instanceof Date && d.getUTCFullYear() > 1 ? d.toISOString() : null);

export class AzureProvider {
  constructor(settings) {
    this.settings = settings;
    const connectionString = toConnectionString(settings);
    this.client = new ServiceBusClient(connectionString, {
      retryOptions: { maxRetries: 1, retryDelayInMs: 1000, timeoutInMs: TIMEOUT },
      ...(settings.transport === 'websocket' ? { webSocketOptions: { webSocket: WebSocket } } : {}),
    });
    this.admin = settings.emulator ? null : new ServiceBusAdministrationClient(connectionString);
  }

  async #run(work) {
    try {
      return await work();
    } catch (e) {
      throw friendlyError(e, this.settings.key);
    }
  }

  /**
   * Proves that the connection works and finds out how much it can see: 'namespace' when the policy may list
   * everything (Manage), or 'entity' when it can only read the one queue or subscription it was given.
   */
  async probe() {
    return this.#run(async () => {
      if (this.admin) {
        try {
          await this.admin.getNamespaceProperties(signal());
          return 'namespace';
        } catch (e) {
          if (!isDenied(e)) throw e;
        }
      }
      if (!this.settings.entity) {
        throw new UserError('This policy is not allowed to list the namespace, or the key is wrong. If the key is right, also enter the name of a queue or subscription.', 'NEEDS_ENTITY');
      }
      await this.#peek(this.settings.entity, 'active', 1, '0');
      return 'entity';
    });
  }

  async overview() {
    return this.#run(async () => {
      const p = await this.admin.getNamespaceProperties(signal());
      return { tier: p.messagingSku ?? null, messagingUnits: p.messagingUnits ?? null, createdAt: iso(p.createdAt), modifiedAt: iso(p.modifiedAt) };
    });
  }

  async queues() {
    return this.#run(async () => {
      const [runtime, settings] = await Promise.all([
        collect(this.admin.listQueuesRuntimeProperties(signal())), collect(this.admin.listQueues(signal()))]);
      const status = new Map(settings.map((q) => [q.name, q.status]));
      return runtime.map((q) => ({ name: q.name, status: status.get(q.name) ?? null, sizeInBytes: q.sizeInBytes ?? null, counts: counts(q) }));
    });
  }

  async topics() {
    return this.#run(async () => {
      const [runtime, settings] = await Promise.all([
        collect(this.admin.listTopicsRuntimeProperties(signal())), collect(this.admin.listTopics(signal()))]);
      const status = new Map(settings.map((t) => [t.name, t.status]));
      return runtime.map((t) => ({ name: t.name, status: status.get(t.name) ?? null, sizeInBytes: t.sizeInBytes ?? null, subscriptionCount: t.subscriptionCount ?? null, scheduled: t.scheduledMessageCount ?? null }));
    });
  }

  async subscriptions(topic) {
    return this.#run(async () => {
      const [runtime, settings] = await Promise.all([
        collect(this.admin.listSubscriptionsRuntimeProperties(topic, signal())), collect(this.admin.listSubscriptions(topic, signal()))]);
      const status = new Map(settings.map((s) => [s.subscriptionName, s.status]));
      return runtime.map((s) => ({ name: s.subscriptionName, status: status.get(s.subscriptionName) ?? null, counts: counts(s) }));
    });
  }

  /** Counts and settings of one queue or subscription; null when the policy may not read them. */
  async entity(entity) {
    return this.#run(async () => {
      if (!this.admin) return null;
      try {
        const [r, p] = await Promise.all(entity.queue !== undefined
          ? [this.admin.getQueueRuntimeProperties(entity.queue, signal()), this.admin.getQueue(entity.queue, signal())]
          : [this.admin.getSubscriptionRuntimeProperties(entity.topic, entity.subscription, signal()), this.admin.getSubscription(entity.topic, entity.subscription, signal())]);
        return {
          status: p.status ?? null,
          sizeInBytes: r.sizeInBytes ?? null,
          counts: counts(r),
          createdAt: iso(r.createdAt),
          modifiedAt: iso(r.modifiedAt),
          accessedAt: iso(r.accessedAt),
          settings: {
            maxSizeInMegabytes: p.maxSizeInMegabytes ?? null,
            maxDeliveryCount: p.maxDeliveryCount ?? null,
            lockDuration: p.lockDuration ?? null,
            defaultMessageTimeToLive: p.defaultMessageTimeToLive ?? null,
            autoDeleteOnIdle: p.autoDeleteOnIdle ?? null,
            deadLetteringOnMessageExpiration: p.deadLetteringOnMessageExpiration ?? null,
            requiresSession: p.requiresSession ?? null,
            requiresDuplicateDetection: p.requiresDuplicateDetection ?? null,
            duplicateDetectionHistoryTimeWindow: p.duplicateDetectionHistoryTimeWindow ?? null,
            enablePartitioning: p.enablePartitioning ?? null,
            forwardTo: p.forwardTo ?? null,
            forwardDeadLetteredMessagesTo: p.forwardDeadLetteredMessagesTo ?? null,
          },
        };
      } catch (e) {
        if (isDenied(e)) return null;
        throw e;
      }
    });
  }

  async messages(entity, sub, max, from) {
    return this.#run(() => this.#peek(entity, sub, max, from));
  }

  /** The newest messages, or the newest of those before a sequence number. */
  async latest(entity, sub, max, before) {
    return this.#run(() => this.#receiver(entity, sub, async (receiver) => {
      const peek = (count, from) => receiver.peekMessages(count, { fromSequenceNumber: Long.fromString(String(from)), ...signal() });
      const found = await peekLatest(peek, (m) => BigInt(m.sequenceNumber.toString()), max, before === null ? null : BigInt(before));
      return found.map(toMessage);
    }));
  }

  async #receiver(entity, sub, work) {
    const options = { receiveMode: 'peekLock', ...(sub === 'deadletter' ? { subQueueType: 'deadLetter' } : {}) };
    const receiver = entity.queue !== undefined
      ? this.client.createReceiver(entity.queue, options)
      : this.client.createReceiver(entity.topic, entity.subscription, options);
    try {
      return await work(receiver);
    } finally {
      await receiver.close().catch(() => {});
    }
  }

  async #peek(entity, sub, max, from) {
    return this.#receiver(entity, sub, async (receiver) => {
      const out = [];
      let next = Long.fromString(from);
      // One call can return fewer messages than asked for, so keep going until the queue has no more
      while (out.length < max) {
        const batch = await receiver.peekMessages(max - out.length, { fromSequenceNumber: next, ...signal() });
        if (!batch.length) break;
        out.push(...batch);
        next = Long.fromValue(batch[batch.length - 1].sequenceNumber).add(1);
      }
      return out.map(toMessage);
    });
  }

  async close() {
    await this.client.close().catch(() => {});
  }
}
