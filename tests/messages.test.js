import Long from 'long';
import { describe, expect, it } from 'vitest';
import { describeBody, plain, toMessage } from '../server/messages.js';

const bytes = (t) => new TextEncoder().encode(t);

describe('describeBody', () => {
  it('keeps JSON exactly as it was sent', () => {
    const text = '{"id": 12345678901234567890, "a":1.0}';
    expect(describeBody(bytes(text))).toMatchObject({ kind: 'json', text, size: text.length });
  });
  it.each([['<a>1</a>', 'xml'], ['hello', 'text'], ['{not json', 'text'], ['', 'empty']])('recognises %j as %s', (text, kind) => {
    expect(describeBody(bytes(text)).kind).toBe(kind);
  });
  it('counts bytes, not characters', () => expect(describeBody(bytes('é€')).size).toBe(5));
  it('shows bytes that are not text as Base64', () => {
    expect(describeBody(Uint8Array.of(0xff, 0xfe, 1))).toMatchObject({ kind: 'binary', text: '//4B', size: 3 });
    expect(describeBody(Uint8Array.of(65, 0, 66)).kind).toBe('binary');
  });
  it('accepts bodies that the library has already decoded', () => {
    expect(describeBody({ n: Long.fromString('9007199254740993') }).text).toBe('{"n":"9007199254740993"}');
    expect(describeBody(undefined).kind).toBe('empty');
  });
  it('cuts very large bodies and says so', () => {
    const body = describeBody(bytes(`[${'1,'.repeat(600000)}1]`));
    expect(body).toMatchObject({ kind: 'text', truncated: true, size: 1200003 });
    expect(body.text.length).toBe(1024 * 1024);
  });
});

it('turns special property values into plain JSON', () => {
  expect(plain({ d: new Date(0), l: Long.fromString('9223372036854775807'), b: Buffer.from('hi'), n: null, bad: new Date(NaN), list: [1n] }))
    .toEqual({ d: '1970-01-01T00:00:00.000Z', l: '9223372036854775807', b: 'aGk=', n: null, bad: null, list: ['1'] });
});

it('converts a message, treating a far-away expiry as never', () => {
  const m = toMessage({ sequenceNumber: Long.fromString('72057594037927937'), messageId: 7, body: bytes('x'), expiresAtUtc: new Date(Date.UTC(9999, 11, 31)), enqueuedTimeUtc: new Date(0) });
  expect(m).toMatchObject({ sequenceNumber: '72057594037927937', messageId: '7', expiresAt: null, state: 'active', deliveryCount: 0, properties: {} });
});