// Converts Service Bus messages into plain JSON for the page.

const MAX_BODY = 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });

/** JSON-safe copy: dates as ISO text, 64-bit numbers as text, bytes as base64. */
export function plain(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('base64');
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === 'object') {
    if (value.constructor?.name === 'Long' || typeof value.toNumber === 'function') return value.toString();
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}

/** The body as text the page can show, with what kind of text it is. */
export function describeBody(body, contentType = '') {
  if (body === null || body === undefined) return { kind: 'empty', text: '', size: 0 };
  let text;
  let size;
  if (body instanceof Uint8Array) {
    size = body.byteLength;
    try {
      text = utf8.decode(body);
    } catch {
      text = undefined;
    }
    // Text with control characters is really binary data
    if (text === undefined || /[\u0000-\u0008\u000e-\u001a]/.test(text)) {
      const shown = Buffer.from(body.subarray(0, MAX_BODY));
      return { kind: 'binary', text: shown.toString('base64'), size, truncated: size > MAX_BODY };
    }
  } else {
    text = typeof body === 'string' ? body : JSON.stringify(plain(body));
    size = Buffer.byteLength(text);
  }
  if (!text) return { kind: 'empty', text: '', size };

  let kind = 'text';
  const start = text.trimStart()[0];
  if (start === '{' || start === '[' || /json/i.test(contentType)) {
    try {
      JSON.parse(text);
      kind = 'json';
    } catch { /* not JSON after all */ }
  }
  if (kind === 'text' && start === '<') kind = 'xml';
  const truncated = text.length > MAX_BODY;
  return { kind: truncated && kind === 'json' ? 'text' : kind, text: truncated ? text.slice(0, MAX_BODY) : text, size, truncated };
}

export function toMessage(m) {
  return {
    sequenceNumber: m.sequenceNumber?.toString() ?? null,
    messageId: m.messageId === undefined || m.messageId === null ? null : String(plain(m.messageId)),
    state: m.state ?? 'active',
    subject: m.subject ?? null,
    contentType: m.contentType ?? null,
    correlationId: m.correlationId === undefined || m.correlationId === null ? null : String(plain(m.correlationId)),
    sessionId: m.sessionId ?? null,
    partitionKey: m.partitionKey ?? null,
    to: m.to ?? null,
    replyTo: m.replyTo ?? null,
    replyToSessionId: m.replyToSessionId ?? null,
    enqueuedTime: plain(m.enqueuedTimeUtc),
    enqueuedSequenceNumber: m.enqueuedSequenceNumber?.toString() ?? null,
    scheduledEnqueueTime: plain(m.scheduledEnqueueTimeUtc),
    // Messages without a time to live get a date thousands of years ahead: show those as "never"
    expiresAt: m.expiresAtUtc && m.expiresAtUtc.getUTCFullYear() < 9000 ? plain(m.expiresAtUtc) : null,
    deliveryCount: m.deliveryCount ?? 0,
    deadLetterReason: m.deadLetterReason ?? null,
    deadLetterErrorDescription: m.deadLetterErrorDescription ?? null,
    deadLetterSource: m.deadLetterSource ?? null,
    properties: plain(m.applicationProperties ?? {}),
    body: describeBody(m.body, m.contentType),
  };
}
