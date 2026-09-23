'use strict';

import { Writable, Readable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';
import FileStore from './FileStore.js';
import { FileConflictError, FileNotFoundError } from '../Errors/FileErrors.js';

class MemorySink extends Writable {
  constructor() { super(); this.chunks = []; this.bytes = 0; this.digest = null; this.hash = createHash('sha256'); }
  _write(chunk, encoding, callback) {
    const value = Buffer.isBuffer(chunk) ? Buffer.from(chunk) : Buffer.from(chunk, encoding);
    this.chunks.push(value); this.bytes += value.length; this.hash.update(value); callback();
  }
  _final(callback) { this.digest = this.hash.digest('hex'); callback(); }
  result() {
    return Object.freeze({ bytes: this.bytes, sha256: this.digest, buffer: Buffer.concat(this.chunks, this.bytes) });
  }
}

export class MemoryFileStore extends FileStore {
  constructor() { super(); this.quarantine = new Map(); this.files = new Map(); }

  async beginQuarantineWrite(versionId) {
    const key = `quarantine/${versionId}/${randomUUID()}`;
    const stream = new MemorySink();
    return Object.freeze({ key, stream, tempPath: null, result: () => stream.result() });
  }

  async commitQuarantine(handle) {
    const result = handle.result();
    this.quarantine.set(handle.key, Buffer.from(result.buffer));
    return Object.freeze({ ...result, quarantineKey: handle.key, buffer: undefined });
  }

  async openQuarantineRead(key) {
    const value = this.quarantine.get(String(key));
    if (!value) throw new FileNotFoundError('Quarantined file bytes were not found.');
    return Readable.from(Buffer.from(value));
  }

  async promote(quarantineKey, storageKey) {
    if (this.files.has(storageKey)) throw new FileConflictError('File storage key already exists.');
    const value = this.quarantine.get(quarantineKey);
    if (!value) throw new FileNotFoundError('Quarantined file bytes were not found.');
    this.files.set(storageKey, Buffer.from(value));
    this.quarantine.delete(quarantineKey);
    return storageKey;
  }

  async openRead(key) {
    const value = this.files.get(String(key));
    if (!value) throw new FileNotFoundError();
    return Readable.from(Buffer.from(value));
  }

  async stat(key) {
    const value = this.files.get(String(key));
    if (!value) throw new FileNotFoundError();
    return Object.freeze({ key: String(key), bytes: value.length });
  }

  async delete(key) { return this.files.delete(String(key)); }
  async deleteQuarantine(key) { return this.quarantine.delete(String(key)); }
  async listKeys(prefix = '') { return [...this.files.keys()].filter((key) => key.startsWith(prefix)).sort(); }
}

export default MemoryFileStore;
