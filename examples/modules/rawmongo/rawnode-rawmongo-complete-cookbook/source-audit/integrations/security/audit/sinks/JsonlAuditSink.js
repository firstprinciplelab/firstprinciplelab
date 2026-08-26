'use strict';

import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { stableStringify } from '../../support/safe.js';

/**
 * Backpressure-aware JSONL audit sink.
 * A single FileHandle serializes append operations; no sync filesystem calls
 * occur and the file descriptor is closed during framework teardown.
 */
export class JsonlAuditSink {
  constructor(options = {}) {
    this.name = options.name || 'jsonl';
    this.root = path.resolve(options.root || process.cwd());
    this.file = resolveInside(this.root, options.file || 'storage/logs/security-audit.jsonl');
    this.mode = Number(options.mode) || 0o600;
    this.maxLineBytes = Math.max(1_024, Number(options.maxLineBytes) || 1024 * 1024);
    this.handle = null;
    this.syncOnFlush = options.syncOnFlush === true;
    this.chain = Promise.resolve();
    this.closed = false;
    this.stats = { written: 0, bytes: 0, errors: 0 };
  }

  async ready() {
    if (this.closed) throw new Error('JSONL security audit sink is closed.');
    if (this.handle) return this.handle;
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    this.handle = await open(this.file, 'a', this.mode);
    try { await this.handle.chmod(this.mode); } catch {}
    return this.handle;
  }

  async write(entry) { return await this.writeBatch([entry]); }

  writeBatch(entries) {
    const operation = async () => {
      const lines = [];
      let bytes = 0;
      for (const entry of entries) {
        const line = `${stableStringify(entry)}\n`;
        const size = Buffer.byteLength(line);
        if (size > this.maxLineBytes) throw new Error(`Security audit JSONL line exceeds ${this.maxLineBytes} bytes.`);
        lines.push(line); bytes += size;
      }
      const handle = await this.ready();
      try {
        await writeAll(handle, Buffer.from(lines.join('')));
        if (this.syncOnFlush) await handle.sync();
        this.stats.written += entries.length;
        this.stats.bytes += bytes;
        return entries.length;
      } catch (error) {
        this.stats.errors++;
        throw error;
      }
    };
    this.chain = this.chain.then(operation, operation);
    return this.chain;
  }

  health() { return { ok: !this.closed, ready: !this.closed, live: !this.closed, name: this.name, file: path.relative(this.root, this.file), stats: { ...this.stats } }; }
  snapshot() { return { name: this.name, file: path.relative(this.root, this.file), syncOnFlush: this.syncOnFlush, stats: { ...this.stats } }; }

  async close() {
    if (this.closed) return;
    await this.chain.catch(() => {});
    this.closed = true;
    const handle = this.handle; this.handle = null;
    await handle?.close?.();
  }
}

async function writeAll(handle, buffer) {
  let offset = 0;
  while (offset < buffer.byteLength) {
    const result = await handle.write(buffer, offset, buffer.byteLength - offset);
    const written = Number(result?.bytesWritten) || 0;
    if (written <= 0) throw new Error('Security audit JSONL sink made no forward write progress.');
    offset += written;
  }
}

function resolveInside(root, file) {
  const absolute = path.resolve(root, String(file));
  const relative = path.relative(root, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Security audit file must remain inside the application root.');
  return absolute;
}

export default JsonlAuditSink;
