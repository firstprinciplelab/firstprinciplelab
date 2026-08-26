'use strict';

import path from 'node:path';
import { mkdir, open, readFile, readdir, rm, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { generationError, snakeCase } from './support.js';

const TIMESTAMP_PATTERN = /^(\d{17})_/;

export function formatMigrationTimestamp(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return [
    pad(date.getUTCFullYear(), 4),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
    pad(date.getUTCMilliseconds(), 3),
  ].join('');
}

export function migrationClassName(name) {
  return snakeCase(name).split('_').filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('') || 'Migration';
}

export class MigrationNameAllocator {
  constructor(options = {}) {
    this.directory = path.resolve(options.directory || './database/migrations');
    this.lockPath = path.resolve(options.lockPath || path.join(this.directory, '.rawnode-migration-generator.lock'));
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 10_000);
    this.retryMs = Math.max(10, Number(options.retryMs) || 40);
    this.staleMs = Math.max(1_000, Number(options.staleMs) || 60_000);
    this.clock = options.clock || (() => new Date());
  }

  async allocate(name, options = {}) {
    const slug = snakeCase(name, 'migration');
    if (!slug) throw generationError('Migration name is required.', 'RAWMONGO_MIGRATION_NAME_REQUIRED');

    // A dry run must not create the migrations directory or its lock file.
    // Filename allocation is advisory in this mode because no write follows.
    if (options.dryRun === true || options.pretend === true) {
      return await this._allocateUnderLease(slug, options, new NoopMigrationNameLease());
    }

    const lease = await this.acquire(options);
    try { return await this._allocateUnderLease(slug, options, lease); }
    catch (error) {
      await lease.release().catch(() => {});
      throw error;
    }
  }

  async _allocateUnderLease(slug, options, lease) {
    const explicit = options.filename ? sanitizeFilename(options.filename) : null;
    if (explicit) return { lease, filename: explicit, slug, timestamp: explicit.match(TIMESTAMP_PATTERN)?.[1] || null };

    const names = new Set(await readdir(this.directory).catch((error) => {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }));
    let date = new Date(this.clock());
    if (Number.isNaN(date.getTime())) date = new Date();
    let timestamp = formatMigrationTimestamp(date);
    let filename = `${timestamp}_${slug}.js`;
    let attempts = 0;
    while (names.has(filename)) {
      if (++attempts > 10_000) {
        throw generationError('Unable to allocate a unique migration filename.', 'RAWMONGO_MIGRATION_NAME_EXHAUSTED');
      }
      date = new Date(date.getTime() + 1);
      timestamp = formatMigrationTimestamp(date);
      filename = `${timestamp}_${slug}.js`;
    }
    return { lease, filename, slug, timestamp };
  }

  async acquire(options = {}) {
    await mkdir(this.directory, { recursive: true, mode: 0o755 });
    const started = Date.now();
    const token = `${process.pid}:${Date.now()}:${randomBytes(12).toString('hex')}`;
    for (;;) {
      options.signal?.throwIfAborted?.();
      let handle = null;
      try {
        handle = await open(this.lockPath, 'wx', 0o600);
        await handle.writeFile(`${JSON.stringify({ token, pid: process.pid, createdAt: new Date().toISOString() })}\n`, 'utf8');
        await handle.sync();
        await handle.close();
        return new MigrationNameLease(this.lockPath, token);
      } catch (error) {
        await handle?.close?.().catch(() => {});
        if (error?.code !== 'EEXIST') throw error;
        await this._recoverStaleLock();
        if (Date.now() - started >= this.timeoutMs) {
          throw generationError(`Timed out waiting for migration generator lock: ${this.lockPath}`, 'RAWMONGO_MIGRATION_GENERATOR_LOCK_TIMEOUT', {
            lockPath: this.lockPath,
            timeoutMs: this.timeoutMs,
          });
        }
        await sleep(this.retryMs, options.signal);
      }
    }
  }

  async _recoverStaleLock() {
    try {
      const info = await stat(this.lockPath);
      if (Date.now() - info.mtimeMs <= this.staleMs) return false;
      let owner = null;
      try { owner = JSON.parse(await readFile(this.lockPath, 'utf8')); } catch {}
      if (Number.isInteger(Number(owner?.pid)) && processIsAlive(Number(owner.pid))) return false;
      await rm(this.lockPath, { force: true });
      return true;
    } catch (error) {
      if (error?.code === 'ENOENT') return false;
      throw error;
    }
  }
}


class NoopMigrationNameLease {
  constructor() { this.released = false; }
  async release() { this.released = true; return true; }
  async [Symbol.asyncDispose]() { await this.release(); }
}

class MigrationNameLease {
  constructor(lockPath, token) {
    this.lockPath = lockPath;
    this.token = token;
    this.released = false;
  }

  async release() {
    if (this.released) return false;
    this.released = true;
    try {
      const current = JSON.parse(await readFile(this.lockPath, 'utf8'));
      if (current?.token !== this.token) return false;
    } catch (error) {
      if (error?.code === 'ENOENT') return false;
      return false;
    }
    await rm(this.lockPath, { force: true });
    return true;
  }

  async [Symbol.asyncDispose]() { await this.release(); }
}

function sanitizeFilename(value) {
  const name = path.basename(String(value || '').trim());
  if (!name || name.startsWith('.') || name.startsWith('_') || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\.m?js$/.test(name)) {
    throw generationError(`Invalid migration filename: ${value}`, 'RAWMONGO_MIGRATION_FILENAME_INVALID');
  }
  return name;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Aborted'));
    let settled = false;
    const cleanup = () => signal?.removeEventListener?.('abort', abort);
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const abort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      reject(signal.reason || new Error('Aborted'));
    };
    // This delay is part of an actively awaited lock acquisition. Keeping the
    // timer referenced prevents a finite CLI process from exiting while the
    // allocation promise is still pending.
    const timer = setTimeout(finish, ms);
    signal?.addEventListener?.('abort', abort, { once: true });
  });
}

function processIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error?.code === 'EPERM'; }
}

export default MigrationNameAllocator;
