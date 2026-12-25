export interface Counts { total: number | null; active: number | null; deadLetter: number | null; scheduled: number | null; transfer: number | null; transferDeadLetter: number | null }
export type Entity = { queue: string } | { topic: string; subscription: string };
export interface Connection {
  id: string; name: string; namespace: string; policy: string; entity: Entity | null;
  transport: 'websocket' | 'amqp'; access: 'namespace' | 'entity'; saved: boolean; demo: boolean;
}
export interface AppState { version: string; canRemember: boolean; connections: Connection[] }
export interface Overview { tier: string | null; messagingUnits: number | null; createdAt: string | null; modifiedAt: string | null }
export interface QueueRow { name: string; status: string | null; sizeInBytes: number | null; counts: Counts }
export interface TopicRow { name: string; status: string | null; sizeInBytes: number | null; subscriptionCount: number | null; scheduled: number | null }
export interface SubscriptionRow { name: string; status: string | null; counts: Counts }
export type Setting = string | number | boolean | null;
export interface EntityDetails {
  status: string | null; sizeInBytes: number | null; counts: Counts; createdAt: string | null; modifiedAt: string | null; accessedAt: string | null;
  settings: Record<string, Setting>;
}
export interface Body { kind: 'json' | 'xml' | 'text' | 'binary' | 'empty'; text: string; size: number; truncated?: boolean }
export interface Message {
  sequenceNumber: string; messageId: string | null; state: 'active' | 'deferred' | 'scheduled'; subject: string | null; contentType: string | null;
  correlationId: string | null; sessionId: string | null; partitionKey: string | null; to: string | null; replyTo: string | null; replyToSessionId: string | null;
  enqueuedTime: string | null; enqueuedSequenceNumber: string | null; scheduledEnqueueTime: string | null; expiresAt: string | null; deliveryCount: number;
  deadLetterReason: string | null; deadLetterErrorDescription: string | null; deadLetterSource: string | null;
  properties: Record<string, unknown>; body: Body;
}
export interface NewConnection {
  name?: string; connectionString?: string; namespace?: string; policy?: string; key?: string; entity?: string; transport: string; remember: boolean;
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { 'X-Requested-With': 'service-bus-viewer', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('The viewer is not running any more. Start it again, then refresh this page.');
  }
  const value = await response.json().catch(() => null);
  if (!response.ok) throw new Error(value?.error?.message ?? `The viewer answered with an error (${response.status}).`);
  return value as T;
}

const of = (id: string, what: string, query: Record<string, string> = {}) => {
  const q = new URLSearchParams(query).toString();
  return `connections/${encodeURIComponent(id)}/${what}${q ? `?${q}` : ''}`;
};

export const api = {
  state: () => call<AppState>('state'),
  startDemo: () => call<Connection>('demo', 'POST'),
  connect: (input: NewConnection) => call<Connection>('connections', 'POST', input),
  remove: (id: string) => call<AppState>(`connections/${encodeURIComponent(id)}`, 'DELETE'),
  overview: (id: string) => call<Overview>(of(id, 'overview')),
  queues: (id: string) => call<QueueRow[]>(of(id, 'queues')),
  topics: (id: string) => call<TopicRow[]>(of(id, 'topics')),
  subscriptions: (id: string, topic: string) => call<SubscriptionRow[]>(of(id, 'subscriptions', { topic })),
  entity: async (id: string, entity: Entity) => (await call<{ details: EntityDetails | null }>(of(id, 'entity', { ...entity }))).details,
  /** Forward from a sequence number, or the newest messages, optionally before a sequence number. Always oldest first. */
  messages: async (id: string, entity: Entity, sub: 'active' | 'deadletter', at: { from: string } | { order: 'latest'; before?: string }, max: number) =>
    (await call<{ messages: Message[] }>(of(id, 'messages', { ...entity, sub, ...at, max: String(max) }))).messages,
};