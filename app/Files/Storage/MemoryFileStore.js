'use strict';

import { Writable, Readable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';
import FileStore from './FileStore.js';
import { FileConflictError, FileNotFoundError } from '../Errors/FileErrors.js';

class MemorySink extends Writable {
  constructor() {
    super();
    this.chunks = [];
    this.bytes = 0;
    this.digest = null;
    this.hash = createHash('sha256');
  }
  _write(chunk, encoding, callback) {
    const value = Buffer.isBuffer(chunk) ? Buffer.from(chunk) : Buffer.from(chunk, encoding);
    this.chunks.push(value);
    this.bytes += value.length;
    this.hash.update(value);
    callback();
  }
  _final(callback) { this.digest = this.hash.digest('hex'); callback(); }
  result() {
    return Object.freeze({
      bytes: this.bytes,
      sha256: this.digest,
      buffer: Buffer.concat(this.chunks, this.bytes),
    });
  }
}

function record(buffer) {
  const now = new Date().toISOString();
  return { buffer: Buffer.from(buffer), createdAt: now, modifiedAt: now };
}

export class MemoryFileStore extends FileStore {
  constructor(options = {}) {
    super();
    this.quarantine = new Map();
    this.files = new Map();
    this.totalBytes = Math.max(1, Number(options.totalBytes || 1024 * 1024 * 1024));
  }

  async beginQuarantineWrite(versionId) {
    const key = `quarantine/${versionId}/${randomUUID()}`;
    const stream = new MemorySink();
    return Object.freeze({ key, stream, tempPath: null, result: () => stream.result() });
  }
  async commitQuarantine(handle) {
    const result = handle.result();
    this.quarantine.set(handle.key, record(result.buffer));
    return Object.freeze({ ...result, quarantineKey: handle.key, buffer: undefined });
  }
  async openQuarantineRead(key) {
    const value = this.quarantine.get(String(key));
    if (!value) throw new FileNotFoundError('Quarantined file bytes were not found.');
    return Readable.from(Buffer.from(value.buffer));
  }
  async promote(quarantineKey, storageKey) {
    if (this.files.has(storageKey)) throw new FileConflictError('File storage key already exists.');
    const value = this.quarantine.get(quarantineKey);
    if (!value) throw new FileNotFoundError('Quarantined file bytes were not found.');
    this.files.set(storageKey, record(value.buffer));
    this.quarantine.delete(quarantineKey);
    return storageKey;
  }
  async openRead(key) {
    const value = this.files.get(String(key));
    if (!value) throw new FileNotFoundError();
    return Readable.from(Buffer.from(value.buffer));
  }
  async stat(key) {
    const value = this.files.get(String(key));
    if (!value) throw new FileNotFoundError();
    return Object.freeze({
      key: String(key), bytes: value.buffer.length,
      createdAt: value.createdAt, modifiedAt: value.modifiedAt,
    });
  }
  async statQuarantine(key) {
    const value = this.quarantine.get(String(key));
    if (!value) throw new FileNotFoundError();
    return Object.freeze({
      key: String(key), bytes: value.buffer.length,
      createdAt: value.createdAt, modifiedAt: value.modifiedAt,
    });
  }
  async delete(key) { return this.files.delete(String(key)); }
  async deleteQuarantine(key) { return this.quarantine.delete(String(key)); }
  async listKeys(prefix = '', options = {}) {
    return [...this.files.keys()]
      .filter((key) => key.startsWith(prefix))
      .sort()
      .slice(0, Math.max(1, Number(options.limit || 100_000)));
  }
  async listQuarantineKeys(prefix = '', options = {}) {
    return [...this.quarantine.keys()]
      .filter((key) => key.startsWith(prefix))
      .sort()
      .slice(0, Math.max(1, Number(options.limit || 100_000)));
  }
  async capacity() {
    const usedBytes = [...this.files.values(), ...this.quarantine.values()]
      .reduce((sum, item) => sum + item.buffer.length, 0);
    return Object.freeze({
      available: true, totalBytes: this.totalBytes, usedBytes,
      freeBytes: Math.max(0, this.totalBytes - usedBytes), driver: 'memory',
    });
  }
  async probe() {
    return Object.freeze({
      available: true, writable: true, readable: true, driver: 'memory',
      files: this.files.size, quarantine: this.quarantine.size,
    });
  }
}

export default MemoryFileStore;
