'use strict';

import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { canonicalJson, sha256, nowIso } from '../Support/canonical.js';
import { IdentityValidationError } from '../Errors/IdentityErrors.js';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

async function atomicWrite(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
  await rename(temporary, path);
}

export default class InstitutionalBackupService {
  constructor({ repository, config, root = process.cwd(), clock = Date }) { this.repository = repository; this.config = config; this.root = root; this.clock = clock; }

  async create({ label = 'manual' } = {}) {
    const snapshot = await this.repository.exportSnapshot();
    const payload = { schema: 'fpl-institutional-backup@1', label, createdAt: nowIso(this.clock), snapshot };
    const canonical = canonicalJson(payload);
    const digest = sha256(canonical);
    const bytes = await gzipAsync(Buffer.from(JSON.stringify({ ...payload, sha256: digest }, null, 2)));
    const file = resolve(this.root, this.config.backup.directory, `${payload.createdAt.replace(/[:.]/g, '-')}-${digest.slice(0, 12)}.json.gz`);
    await atomicWrite(file, bytes);
    return { file, sha256: digest, bytes: bytes.length, records: Object.fromEntries(Object.entries(snapshot).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, value.length])) };
  }

  async inspect(file) {
    const document = JSON.parse((await gunzipAsync(await readFile(file))).toString('utf8'));
    const { sha256: expected, ...payload } = document;
    const actual = sha256(canonicalJson(payload));
    if (actual !== expected) throw new IdentityValidationError('Backup integrity verification failed.');
    return { document, sha256: actual };
  }

  async restore(file, { replace = false } = {}) {
    const { document } = await this.inspect(file);
    return this.repository.restoreSnapshot(document.snapshot, { replace });
  }
}
