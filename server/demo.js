// Made-up data for trying the viewer without an Azure account. It answers the same calls as AzureProvider.
import { UserError } from './settings.js';
import { toMessage } from './messages.js';

const MINUTE = 60000;
const NAMES = ['Avery Stone', 'Riley Chen', 'Jordan Blake', 'Sam Rivera', 'Casey Novak', 'Morgan Patel'];
const SKUS = ['KB-104 keyboard', 'MS-220 mouse', 'MN-27Q monitor', 'HD-1TB drive', 'CB-USBC cable'];

const bytes = (value) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
const id = (seed) => {
  const hex = (seed * 2654435761 % 4294967296).toString(16).padStart(8, '0');
  return `${hex}-0000-4000-8000-${String(seed).padStart(12, '0')}`;
};

function order(n) {
  const quantity = 1 + (n % 4);
  const price = 19.5 + (n % 7) * 12.25;
  return {
    eventType: 'OrderPlaced', orderId: `ORD-${10400 + n}`, customer: { name: NAMES[n % NAMES.length], tier: n % 3 ? 'standard' : 'gold' },
    items: [{ sku: SKUS[n % SKUS.length], quantity, unitPrice: price }], total: Number((quantity * price).toFixed(2)), currency: 'USD', express: n % 5 === 0,
  };
}

function build(count, make, minutesApart = 7, firstSequence = 1) {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => {
    const n = firstSequence + i;
    return {
      sequenceNumber: BigInt(n), enqueuedSequenceNumber: BigInt(n), messageId: id(n), correlationId: id(9000 + n), state: 'active', deliveryCount: 0,
      enqueuedTimeUtc: new Date(now - (count - i) * minutesApart * MINUTE), expiresAtUtc: new Date(now + 14 * 1440 * MINUTE), contentType: 'application/json', ...make(n),
    };
  });
}

function createData() {
  const settings = (more = {}) => ({
    maxSizeInMegabytes: 1024, maxDeliveryCount: 10, lockDuration: 'PT1M', defaultMessageTimeToLive: 'P14D', autoDeleteOnIdle: null, deadLetteringOnMessageExpiration: false,
    requiresSession: false, requiresDuplicateDetection: false, duplicateDetectionHistoryTimeWindow: 'PT10M', enablePartitioning: false, forwardTo: null, forwardDeadLetteredMessagesTo: null, ...more,
  });
  const orders = build(128, (n) => ({ subject: 'OrderPlaced', body: bytes(order(n)), applicationProperties: { region: ['east', 'west', 'north'][n % 3], priority: n % 5 === 0 ? 'high' : 'normal', attempt: 1 } }));
  orders.push(...build(2, (n) => ({ subject: 'OrderReminder', state: 'scheduled', scheduledEnqueueTimeUtc: new Date(Date.now() + n * MINUTE), body: bytes({ eventType: 'OrderReminder', orderId: `ORD-${10400 + n}` }) }), 1, 129));
  const failures = [
    ['MaxDeliveryCountExceeded', 'Message could not be consumed after 10 delivery attempts.'],
    ['TTLExpiredException', 'The message expired and was dead lettered.'],
    ['ValidationFailed', 'Field "customer.email" is required.'],
  ];
  return {
    queues: {
      'orders': { active: orders, dead: build(6, (n) => ({ subject: 'OrderPlaced', deliveryCount: 10, body: bytes(order(n)), deadLetterReason: failures[n % 3][0], deadLetterErrorDescription: failures[n % 3][1], applicationProperties: { region: 'east' } }), 95, 40), settings: settings({ requiresDuplicateDetection: true, deadLetteringOnMessageExpiration: true }) },
      'invoices': { active: build(17, (n) => ({ subject: 'InvoiceCreated', contentType: 'application/xml', body: bytes(`<invoice id="INV-${2200 + n}">\n  <customer>${NAMES[n % NAMES.length]}</customer>\n  <amount currency="USD">${(80 + n * 13.4).toFixed(2)}</amount>\n</invoice>`), applicationProperties: { source: 'billing' } }), 42), dead: [], settings: settings({ defaultMessageTimeToLive: 'P30D' }) },
      'notifications': { active: build(43, (n) => ({ subject: n % 2 ? 'email' : 'sms', contentType: 'text/plain', body: bytes(`Hello ${NAMES[n % NAMES.length]}, your order ORD-${10400 + n} is on its way.`), applicationProperties: { channel: n % 2 ? 'email' : 'sms' } }), 3), dead: build(1, () => ({ subject: 'sms', contentType: 'text/plain', deliveryCount: 10, body: bytes('Hello, your order is on its way.'), deadLetterReason: failures[0][0], deadLetterErrorDescription: failures[0][1] }), 400, 9), settings: settings() },
      'thumbnails': { active: build(3, (n) => ({ subject: 'ImageReady', contentType: 'image/png', body: Uint8Array.from({ length: 96 }, (_, i) => (i * 37 + n * 11) % 256) }), 20), dead: [], settings: settings() },
      'archive': { active: [], dead: [], settings: settings({ enablePartitioning: true }) },
    },
    topics: {
      'shipments': {
        'warehouse': { active: build(24, (n) => ({ subject: 'ShipmentCreated', body: bytes({ eventType: 'ShipmentCreated', shipmentId: `SHP-${700 + n}`, orderId: `ORD-${10400 + n}`, carrier: n % 2 ? 'Fast Freight' : 'Blue Parcel' }) }), 11), dead: [], settings: settings() },
        'tracking': { active: build(9, (n) => ({ subject: 'ShipmentMoved', sessionId: `SHP-${700 + (n % 3)}`, body: bytes({ eventType: 'ShipmentMoved', shipmentId: `SHP-${700 + (n % 3)}`, status: ['packed', 'in transit', 'delivered'][n % 3] }) }), 16), dead: build(2, (n) => ({ subject: 'ShipmentMoved', deliveryCount: 10, body: bytes({ eventType: 'ShipmentMoved', shipmentId: null }), deadLetterReason: failures[2][0], deadLetterErrorDescription: 'Field "shipmentId" is required.' }), 60, 4), settings: settings({ requiresSession: true }) },
      },
      'audit': { 'long-term-storage': { active: build(61, (n) => ({ subject: 'UserSignedIn', body: bytes({ eventType: 'UserSignedIn', user: NAMES[n % NAMES.length], at: new Date(1767225600000 + n * MINUTE).toISOString() }) }), 5), dead: [], settings: settings({ maxDeliveryCount: 5 }) } },
    },
  };
}

const size = (e) => [...e.active, ...e.dead].reduce((sum, m) => sum + m.body.length + 320, 0);
const counts = (e) => {
  const scheduled = e.active.filter((m) => m.state === 'scheduled').length;
  return { total: e.active.length + e.dead.length, active: e.active.length - scheduled, deadLetter: e.dead.length, scheduled, transfer: 0, transferDeadLetter: 0 };
};

export class DemoProvider {
  settings = { namespace: 'demo-namespace', policy: 'demo', transport: 'websocket', entity: null };
  #data = createData();
  #created = new Date(Date.now() - 90 * 1440 * MINUTE).toISOString();

  async probe() { return 'namespace'; }

  async overview() { return { tier: 'Standard', messagingUnits: null, createdAt: this.#created, modifiedAt: this.#created }; }

  async queues() {
    return Object.entries(this.#data.queues).map(([name, q]) => ({ name, status: 'Active', sizeInBytes: size(q), counts: counts(q) }));
  }

  async topics() {
    return Object.entries(this.#data.topics).map(([name, subs]) => ({ name, status: 'Active', sizeInBytes: Object.values(subs).reduce((s, e) => s + size(e), 0), subscriptionCount: Object.keys(subs).length, scheduled: 0 }));
  }

  async subscriptions(topic) {
    if (!Object.hasOwn(this.#data.topics, topic)) throw new UserError('Azure could not find this queue, topic or subscription.', 'NOT_FOUND', 404);
    return Object.entries(this.#data.topics[topic]).map(([name, s]) => ({ name, status: 'Active', counts: counts(s) }));
  }

  #find({ queue, topic, subscription }) {
    const group = queue !== undefined ? this.#data.queues : Object.hasOwn(this.#data.topics, topic) ? this.#data.topics[topic] : {};
    const name = queue ?? subscription;
    if (!Object.hasOwn(group, name)) throw new UserError('Azure could not find this queue, topic or subscription.', 'NOT_FOUND', 404);
    return group[name];
  }

  async entity(entity) {
    const e = this.#find(entity);
    return { status: 'Active', sizeInBytes: entity.queue !== undefined ? size(e) : null, counts: counts(e), createdAt: this.#created, modifiedAt: this.#created, accessedAt: new Date().toISOString(), settings: e.settings };
  }

  async messages(entity, sub, max, from) {
    const e = this.#find(entity);
    return (sub === 'deadletter' ? e.dead : e.active).filter((m) => m.sequenceNumber >= BigInt(from)).slice(0, max).map(toMessage);
  }

  async latest(entity, sub, max, before) {
    const e = this.#find(entity);
    return (sub === 'deadletter' ? e.dead : e.active).filter((m) => before === null || m.sequenceNumber < BigInt(before)).slice(-max).map(toMessage);
  }

  async close() {}
}
