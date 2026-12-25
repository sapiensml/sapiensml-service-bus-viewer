import { expect, it } from 'vitest';
import { peekLatest } from '../server/latest.js';

/** A queue holding the given sequence numbers, answering at most `perCall` messages at a time. */
function queue(numbers, perCall = 250) {
  const q = { calls: 0, peek: async (count, from) => { q.calls += 1; const i = numbers.findIndex((n) => n >= from); return i < 0 ? [] : numbers.slice(i, i + Math.min(count, perCall)); } };
  return q;
}
const range = (from, to, step = 1n) => { const out = []; for (let n = from; n <= to; n += step) out.push(n); return out; };
const latest = (q, count, before) => peekLatest(q.peek, (n) => n, count, before);

it.each([
  ['an empty queue', []],
  ['one message', [68n]],
  ['a short queue', range(23n, 68n)],
  ['exactly one page', range(1n, 100n)],
  ['a long queue', range(5000n, 25000n)],
  ['every tenth message left', range(7n, 60000n, 10n)],
  ['a few old messages far behind', [1n, 2n, 3n, ...range(900000n, 900050n)]],
  ['partitions, with very large numbers', [...range(1n, 80n), ...range(1n << 48n, (1n << 48n) + 30n), ...range(15n << 48n, (15n << 48n) + 40n)]],
  ['the largest number there is', [1n, 9223372036854775806n]],
])('finds the newest in %s, then the older ones', async (_, numbers) => {
  const q = queue(numbers);
  const newest = await latest(q, 100);
  expect(newest).toEqual(numbers.slice(-100));
  expect(q.calls).toBeLessThan(110);
  if (numbers.length > 100) expect(await latest(q, 100, newest[0])).toEqual(numbers.slice(-200, -100));
});

it('needs few calls for a long queue, and works when each call returns little', async () => {
  const long = queue(range(1n, 100000n));
  await latest(long, 100);
  expect(long.calls).toBeLessThan(25);
  const numbers = range(1n, 3000n);
  expect(await latest(queue(numbers, 7), 100)).toEqual(numbers.slice(-100));
});

it('returns nothing before the oldest message', async () => {
  expect(await latest(queue(range(23n, 68n)), 100, 23n)).toEqual([]);
});
