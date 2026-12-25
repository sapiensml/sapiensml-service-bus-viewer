// Remembers connections between runs. The key itself is protected by the operating system:
//   Windows  encrypted with DPAPI for the signed-in user, inside connections.json
//   macOS    in the login Keychain; connections.json only holds the other fields
//   other    keys are never written to disk, so connections last until the viewer stops
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { UserError } from './settings.js';

const APP = 'sapiensml-service-bus-viewer';

function run(file, args, input, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, timeout: 20000, env });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`${path.basename(file)} ended with code ${code}`))));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

// Started from PowerShell 7, the viewer inherits module folders that Windows PowerShell cannot use. Without the
// variable, Windows PowerShell uses its own.
const withoutModulePath = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'psmodulepath'));

// Keys travel through standard input, never as arguments, which other programs could read.
const windows = {
  powershell: (script, input) => run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], input, withoutModulePath()),
  protect: (id, key) => windows.powershell('ConvertFrom-SecureString (ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force)', key),
  unprotect: (id, saved) => windows.powershell("(New-Object System.Net.NetworkCredential('', (ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim())))).Password", saved),
  forget: async () => {},
};

const mac = {
  async protect(id, key) {
    if (/["\\]/.test(key)) throw new Error('unsupported character in the key');
    await run('/usr/bin/security', ['-i'], `add-generic-password -U -s "${APP}" -a "${id}" -w "${key}"\n`);
    return 'keychain';
  },
  unprotect: (id) => run('/usr/bin/security', ['find-generic-password', '-s', APP, '-a', id, '-w'], ''),
  forget: (id) => run('/usr/bin/security', ['delete-generic-password', '-s', APP, '-a', id], '').catch(() => {}),
};

export function defaultFolder(env = process.env, platform = process.platform) {
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local'), APP);
  if (platform === 'darwin') return path.join(homedir(), 'Library', 'Application Support', APP);
  return path.join(env.XDG_CONFIG_HOME || path.join(homedir(), '.config'), APP);
}

export class ConnectionStore {
  constructor({ folder = defaultFolder(), vault = { win32: windows, darwin: mac }[process.platform] ?? null } = {}) {
    this.file = path.join(folder, 'connections.json');
    this.vault = vault;
  }

  get canRemember() { return this.vault !== null; }

  async #read() {
    let text;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    const list = JSON.parse(text).connections;
    if (!Array.isArray(list)) throw new Error('unexpected content');
    return list;
  }

  async #write(connections) {
    await mkdir(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify({ version: 1, connections }, null, 2), { mode: 0o600 });
    await rename(temporary, this.file);
  }

  /** Saved connections without their keys. */
  async list() {
    if (!this.canRemember) return [];
    return (await this.#read()).map(({ protectedKey, ...rest }) => rest);
  }

  async key(id) {
    const found = (await this.#read()).find((c) => c.id === id);
    if (!found) throw new UserError('This connection is no longer saved.', 'NOT_FOUND', 404);
    try {
      return await this.vault.unprotect(id, found.protectedKey);
    } catch {
      throw new UserError('The saved key could not be read. Remove this connection and add it again.', 'KEY_UNREADABLE', 409);
    }
  }

  async save(connection, key) {
    const protectedKey = await this.vault.protect(connection.id, key);
    const others = (await this.#read()).filter((c) => c.id !== connection.id);
    await this.#write([...others, { ...connection, protectedKey }]);
  }

  async remove(id) {
    if (!this.canRemember) return;
    const all = await this.#read();
    if (!all.some((c) => c.id === id)) return;
    await this.#write(all.filter((c) => c.id !== id));
    await this.vault.forget(id);
  }
}
