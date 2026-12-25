const number = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const formatNumber = (n: number | null | undefined) => (n === null || n === undefined ? '–' : number.format(n));
export const formatDate = (iso: string | null | undefined) => (iso ? date.format(new Date(iso)) : '–');

export function formatSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '–';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${unit === 0 ? value : value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** ISO 8601 durations such as P14D or PT1M, in words. Azure uses a very long duration to say "never". */
export function formatDuration(iso: string | null): string {
  if (!iso) return '–';
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?)?$/.exec(iso);
  if (!m) return iso;
  if (Number(m[1] ?? 0) > 100000) return 'Never';
  const words = ['day', 'hour', 'minute', 'second']
    .map((unit, i) => [Number(m[i + 1] ?? 0), unit] as const)
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${formatNumber(n)} ${unit}${n === 1 ? '' : 's'}`);
  return words.join(' ') || '0 seconds';
}

/**
 * Indents JSON by working on its text. Parsing and writing it again would change large numbers
 * (12345678901234567890 becomes 12345678901234567000), and a viewer must show what was sent.
 */
export function prettyJson(text: string): string {
  let out = '';
  let depth = 0;
  const line = () => `\n${'  '.repeat(depth)}`;
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i]!;
    if (t === '{' || t === '[') {
      const close = t === '{' ? '}' : ']';
      if (tokens[i + 1] === close) { out += t + close; i += 1; } else { depth += 1; out += t + line(); }
    } else if (t === '}' || t === ']') { depth -= 1; out += line() + t; } else if (t === ',') out += `,${line()}`;
    else if (t === ':') out += ': ';
    else out += t;
  }
  return out;
}