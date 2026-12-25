// Turns what the user typed (a connection string, or separate fields) into checked connection settings.

/** An error whose message is safe to show to the user. */
export class UserError extends Error {
  constructor(message, code = 'INVALID', status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// The key is only ever sent to these hosts: public Azure, Azure US Government and Azure China.
const AZURE_HOST = /^[a-z0-9][a-z0-9-]*\.servicebus\.(windows\.net|usgovcloudapi\.net|chinacloudapi\.cn)$/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

export function parseConnectionString(text) {
  const parts = {};
  for (const part of String(text).trim().split(';')) {
    const i = part.indexOf('=');
    if (i > 0) parts[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return {
    namespace: parts.endpoint,
    policy: parts.sharedaccesskeyname,
    key: parts.sharedaccesskey,
    entity: parts.entitypath,
    emulator: /^true$/i.test(parts.usedevelopmentemulator || ''),
  };
}

/** "orders" is a queue; "orders/subscriptions/billing" is a topic subscription. */
export function parseEntity(text) {
  const value = String(text || '').trim().replace(/^\/+|\/+$/g, '');
  if (!value) return null;
  const sub = /^(.+)\/subscriptions\/([^/]+)$/i.exec(value);
  return sub ? { topic: sub[1], subscription: sub[2] } : { queue: value };
}

export function entityPath(entity) {
  return entity.queue ?? `${entity.topic}/subscriptions/${entity.subscription}`;
}

export function toSettings(input) {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const cs = text(input.connectionString) ? parseConnectionString(input.connectionString) : {};

  // The namespace field also accepts a full address: https://name.servicebus.windows.net/queue
  const address = (cs.namespace || text(input.namespace)).replace(/^(https?|sb|amqps?):\/\//i, '');
  const slash = address.indexOf('/');
  let namespace = (slash < 0 ? address : address.slice(0, slash)).toLowerCase();
  const pathInAddress = slash < 0 ? '' : address.slice(slash + 1);
  const emulator = cs.emulator === true;
  if (namespace && !namespace.includes('.') && !emulator) namespace += '.servicebus.windows.net';

  const settings = {
    namespace,
    entity: parseEntity(text(input.entity) || cs.entity || pathInAddress),
    policy: cs.policy || text(input.policy),
    key: cs.key || text(input.key),
    // The emulator only speaks plain AMQP
    transport: emulator || input.transport === 'amqp' ? 'amqp' : 'websocket',
    emulator,
  };

  if (!settings.namespace) throw new UserError('Enter the namespace, or paste a connection string.');
  if (!(emulator ? LOCAL_HOST : AZURE_HOST).test(settings.namespace)) {
    throw new UserError(emulator
      ? 'The Service Bus emulator must run on this computer (localhost).'
      : 'The namespace must look like my-namespace.servicebus.windows.net.');
  }
  if (!settings.policy) throw new UserError('Enter the shared access policy name.');
  if (!settings.key) throw new UserError('Enter the shared access key.');
  if (/[;\s]/.test(settings.policy + settings.key)) {
    throw new UserError('The policy name and key cannot contain spaces or semicolons.');
  }
  return settings;
}

export function toConnectionString(s) {
  return `Endpoint=sb://${s.namespace}${s.emulator ? '' : '/'};SharedAccessKeyName=${s.policy};SharedAccessKey=${s.key}`
    + (s.emulator ? ';UseDevelopmentEmulator=true;' : '');
}
