'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();
let installed = false;
let originalStdoutWrite = null;
let originalStderrWrite = null;

function normalizeChunk(chunk, encoding) {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (chunk instanceof Uint8Array) return Buffer.from(chunk);
  return Buffer.from(String(chunk ?? ''), typeof encoding === 'string' ? encoding : 'utf8');
}

function install() {
  if (installed) return;
  installed = true;
  originalStdoutWrite = process.stdout.write.bind(process.stdout);
  originalStderrWrite = process.stderr.write.bind(process.stderr);

  process.stdout.write = function capturedStdout(chunk, encoding, callback) {
    const active = storage.getStore();
    if (!active) return originalStdoutWrite(chunk, encoding, callback);
    active.push('stdout', normalizeChunk(chunk, encoding));
    const cb = typeof encoding === 'function' ? encoding : callback;
    if (typeof cb === 'function') queueMicrotask(() => cb(null));
    return true;
  };

  process.stderr.write = function capturedStderr(chunk, encoding, callback) {
    const active = storage.getStore();
    if (!active) return originalStderrWrite(chunk, encoding, callback);
    active.push('stderr', normalizeChunk(chunk, encoding));
    const cb = typeof encoding === 'function' ? encoding : callback;
    if (typeof cb === 'function') queueMicrotask(() => cb(null));
    return true;
  };
}

export class OutputCapture {
  constructor(options = {}) {
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 4 * 1024 * 1024);
    this.stdout = [];
    this.stderr = [];
    this.bytes = { stdout: 0, stderr: 0 };
    this.truncated = { stdout: false, stderr: false };
  }

  push(channel, buffer) {
    const remaining = Math.max(0, this.maxBytes - this.bytes[channel]);
    if (remaining <= 0) { this.truncated[channel] = true; return; }
    const value = buffer.length > remaining ? buffer.subarray(0, remaining) : buffer;
    this[channel].push(value);
    this.bytes[channel] += value.length;
    if (value.length < buffer.length) this.truncated[channel] = true;
  }

  async run(callback) {
    install();
    return await storage.run(this, callback);
  }

  snapshot() {
    return {
      stdout: Buffer.concat(this.stdout).toString('utf8'),
      stderr: Buffer.concat(this.stderr).toString('utf8'),
      bytes: { ...this.bytes },
      truncated: { ...this.truncated },
    };
  }
}

export function writeUncaptured(channel, value) {
  install();
  return channel === 'stderr' ? originalStderrWrite(value) : originalStdoutWrite(value);
}

export function runOutsideOutputCapture(callback) {
  if (typeof callback !== 'function') throw new TypeError('runOutsideOutputCapture() requires a callback.');
  install();
  return storage.run(null, callback);
}

export default OutputCapture;
