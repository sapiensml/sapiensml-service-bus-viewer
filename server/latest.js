// Service Bus can only peek forward, from a sequence number on. This finds the newest messages with a few small peeks,
// instead of reading a long queue from its start.

const MAX_SEQUENCE = 9223372036854775807n;
const min = (a, b) => (a < b ? a : b);
const max = (a, b) => (a > b ? a : b);

/**
 * @param peek (count, from) => messages in ascending order, starting at sequence number `from`; may return fewer than exist
 * @param sequenceOf message => its sequence number as a BigInt
 * @param count how many messages to return
 * @param before only messages older than this sequence number; null for the newest of all
 * @returns the messages in ascending order
 */
export async function peekLatest(peek, sequenceOf, count, before = null) {
  const [first] = await peek(1, 0n);
  if (!first) return [];
  const lowest = sequenceOf(first);
  let end = before ?? await findEnd(peek, sequenceOf, lowest, BigInt(count));

  // Walk back in windows. Numbers can have gaps (received messages, partitions), so thin windows grow.
  let found = [];
  let width = BigInt(count);
  while (found.length < count && end > lowest) {
    const start = max(end - width, lowest);
    const window = await readWindow(peek, sequenceOf, start, end);
    found = [...window, ...found];
    if (window.length * 4 < width) width *= 8n;
    end = start;
  }
  return found.slice(-count);
}

/** A number just after the newest message: big steps until there is nothing, then halve the distance. */
async function findEnd(peek, sequenceOf, lowest, near) {
  let last = lowest;
  let step = 1024n;
  let empty = MAX_SEQUENCE;
  while (last + step < empty) {
    const [m] = await peek(1, last + step);
    if (!m) { empty = last + step; break; }
    last = sequenceOf(m);
    step *= 8n;
  }
  while (empty - last > near) {
    const middle = last + (empty - last) / 2n;
    const [m] = await peek(1, middle);
    if (m) last = sequenceOf(m);
    else empty = middle;
  }
  return empty;
}

async function readWindow(peek, sequenceOf, start, end) {
  const out = [];
  let from = start;
  while (from < end) {
    const batch = await peek(Number(min(end - from, 500n)), from);
    if (!batch.length) break;
    const inside = batch.filter((m) => sequenceOf(m) < end);
    out.push(...inside);
    if (inside.length < batch.length) break;
    from = sequenceOf(batch[batch.length - 1]) + 1n;
  }
  return out;
}
