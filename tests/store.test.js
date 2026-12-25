import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConnectionStore } from '../server/store.js';

let folder;
beforeEach(async () => { folder = await mkdtemp(path.join(tmpdir(), 'viewer-')); });
afterEach(() => rm(folder, { recursive: true, force: true }));
const meta = { id: 'test-7d1c', name: 'contoso', namespace: 'contoso.servicebus.windows.net', policy: 'reader' };

// Uses the real Windows or macOS protection of the computer that runs the tests
describe.runIf(['win32', 'darwin'].includes(process.platform))('on Windows and macOS', () => {
  it('protects the key, reads it back and forgets it', async () => {
    const key = 'aB3+/x$`&%!=';
    const store = new ConnectionStore({ folder });
    await store.save(meta, key);
    const file = await readFile(store.file, 'utf8');
    expect(file).not.toContain(key);
    expect(file).toContain('contoso');
    const again = new ConnectionStore({ folder });
    expect(await again.list()).toEqual([meta]);
    expect(await again.key(meta.id)).toBe(key);
    await again.remove(meta.id);
    expect(await again.list()).toEqual([]);
    await expect(again.key(meta.id)).rejects.toThrow(/no longer saved/);
  });
});

it('never writes keys where the system cannot protect them', async () => {
  const store = new ConnectionStore({ folder, vault: null });
  expect(store.canRemember).toBe(false);
  expect(await store.list()).toEqual([]);
});

it('does not overwrite a file it cannot understand', async () => {
  const store = new ConnectionStore({ folder, vault: { protect: async () => 'p' } });
  await writeFile(store.file, 'not json');
  await expect(store.save(meta, 'k')).rejects.toThrow();
  expect(await readFile(store.file, 'utf8')).toBe('not json');
});