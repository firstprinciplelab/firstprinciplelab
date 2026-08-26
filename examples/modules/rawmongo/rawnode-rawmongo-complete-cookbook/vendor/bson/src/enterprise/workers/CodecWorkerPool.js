'use strict';

const { Worker } = require('node:worker_threads');
const { availableParallelism } = require('node:os');
const path = require('node:path');
const { EJSON } = require('../../extented-json');
const { BSONConfigurationError, BSONLimitError } = require('../errors');

function containsBsonValue(root) {
  const seen = new Set();
  const stack = [root];
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    if (typeof value._bsontype === 'string' || value instanceof Date || value instanceof RegExp || value instanceof Map) return true;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) continue;
    for (const key of Object.keys(value)) stack.push(value[key]);
  }
  return false;
}


function unpackGraph(root) {
  function unpack(value) {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    const tag = value.__rawnodeBsonPacked;
    if (tag === 'bigint') return BigInt(value.value);
    if (tag === 'bson') return EJSON.deserialize(value.value, { relaxed: false });
    if (tag === 'date') return new Date(value.value);
    if (tag === 'regexp') return new RegExp(value.source, value.flags);
    if (tag === 'buffer') return Buffer.from(value.value.buffer, value.value.byteOffset, value.value.byteLength);
    if (tag === 'uint8array') return new Uint8Array(value.value.buffer, value.value.byteOffset, value.value.byteLength);
    if (tag === 'null-object') {
      const output = Object.create(null);
      for (const key of Object.keys(value.value || {})) output[key] = unpack(value.value[key]);
      return output;
    }
    if (Array.isArray(value)) return value.map(unpack);
    const output = {};
    for (const key of Object.keys(value)) output[key] = unpack(value[key]);
    return output;
  }
  return unpack(root);
}

function requiresMainThreadSerialization(root) {
  const seen = new Set();
  const stack = [root];
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);

    let current = value;
    let toBSON = null;
    let bsonType = null;
    while (current != null && (!toBSON || !bsonType)) {
      const toBSONDescriptor = Object.getOwnPropertyDescriptor(current, 'toBSON');
      if (toBSONDescriptor && !toBSON) {
        if (!('value' in toBSONDescriptor)) return true;
        toBSON = toBSONDescriptor.value;
      }
      const bsonDescriptor = Object.getOwnPropertyDescriptor(current, '_bsontype');
      if (bsonDescriptor && !bsonType) {
        if ('value' in bsonDescriptor) bsonType = bsonDescriptor.value;
        else {
          try { bsonType = bsonDescriptor.get?.call(value); }
          catch { return true; }
        }
      }
      current = Object.getPrototypeOf(current);
    }
    if (typeof toBSON === 'function' && typeof bsonType !== 'string') return true;

    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
      if (!descriptor.enumerable) continue;
      if (!('value' in descriptor)) return true;
      stack.push(descriptor.value);
    }
  }
  return false;
}

function workerOptions(options = {}) {
  const output = { ...options };
  delete output.signal;
  delete output.forceWorker;
  delete output.worker;
  return output;
}

class CodecWorkerPool {
  constructor(runtime, options = {}) {
    this.runtime = runtime;
    this.options = options;
    this.size = Math.max(1, Number(options.size) || Math.max(1, availableParallelism() - 1));
    this.maxQueued = Math.max(1, Number(options.maxQueued) || 32);
    this.timeoutMs = Math.max(1, Number(options.timeoutMs) || 30_000);
    this.workers = [];
    this.queue = [];
    this.pending = new Map();
    this.nextId = 0;
    this.closed = false;
    for (let index = 0; index < this.size; index++) this.#spawn();
  }

  #spawn() {
    const worker = new Worker(path.join(__dirname, 'codec-worker.js'));
    const slot = { worker, busy: false, jobId: null };
    worker.on('message', (message) => this.#complete(slot, message));
    worker.on('error', (error) => this.#failSlot(slot, error));
    worker.on('exit', (code) => {
      if (slot.jobId != null) this.#reject(slot.jobId, new Error(`BSON worker exited with code ${code}`));
      this.workers = this.workers.filter((item) => item !== slot);
      if (!this.closed) this.#spawn();
    });
    this.workers.push(slot);
  }

  #enqueue(operation, payload, options, transferList = [], signal, encoding) {
    if (this.closed) return Promise.reject(new BSONConfigurationError('BSON worker pool is closed'));
    if (this.queue.length + this.pending.size >= this.maxQueued + this.size) {
      return Promise.reject(new BSONLimitError('BSON worker queue is full', {
        code: 'BSON_WORKER_QUEUE_FULL', expected: this.maxQueued,
        actual: this.queue.length + this.pending.size,
      }));
    }
    if (signal?.aborted) return Promise.reject(signal.reason || new Error('BSON worker operation aborted'));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const job = { id, operation, payload, options, transferList, signal, encoding, resolve, reject };
      if (signal) {
        job.abort = () => {
          const reason = signal.reason || new Error('BSON worker operation aborted');
          const pending = this.pending.get(id);
          if (pending) {
            clearTimeout(pending.timer);
            this.pending.delete(id);
            pending.slot.jobId = null;
            pending.slot.busy = true;
            pending.signal?.removeEventListener('abort', pending.abort);
            pending.reject(reason);
            // Worker threads cannot be interrupted safely mid-codec operation.
            // Terminate this worker; the exit handler replaces the slot.
            pending.slot.worker.terminate().catch(() => {});
            return;
          }
          const queued = this.queue.indexOf(job);
          if (queued >= 0) this.queue.splice(queued, 1);
          job.signal?.removeEventListener('abort', job.abort);
          job.reject(reason);
        };
        signal.addEventListener('abort', job.abort, { once: true });
      }
      this.queue.push(job);
      this.#dispatch();
    });
  }

  #dispatch() {
    for (const slot of this.workers) {
      if (slot.busy) continue;
      const job = this.queue.shift();
      if (!job) break;
      slot.busy = true;
      slot.jobId = job.id;
      const timer = setTimeout(() => {
        this.#reject(job.id, new Error(`BSON worker operation timed out after ${this.timeoutMs}ms`));
        slot.worker.terminate().catch(() => {});
      }, this.timeoutMs);
      timer.unref?.();
      this.pending.set(job.id, { ...job, timer, slot });
      slot.worker.postMessage({
        id: job.id,
        operation: job.operation,
        payload: job.payload,
        options: job.options,
        profile: this.runtime.profile,
        encoding: job.encoding,
      }, job.transferList);
    }
  }

  #complete(slot, message) {
    const entry = this.pending.get(message.id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(message.id);
    entry.signal?.removeEventListener('abort', entry.abort);
    slot.busy = false;
    slot.jobId = null;
    if (message.ok) entry.resolve(message);
    else {
      const error = new Error(message.error?.message || 'BSON worker failed');
      error.name = message.error?.name || 'Error';
      error.code = message.error?.code;
      error.stack = message.error?.stack || error.stack;
      entry.reject(error);
    }
    this.#dispatch();
  }

  #reject(id, error) {
    const pending = this.pending.get(id);
    if (pending) {
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.slot.busy = false;
      pending.slot.jobId = null;
      pending.signal?.removeEventListener('abort', pending.abort);
      pending.reject(error);
      this.#dispatch();
      return;
    }
    const index = this.queue.findIndex((job) => job.id === id);
    if (index >= 0) {
      const [job] = this.queue.splice(index, 1);
      job.signal?.removeEventListener('abort', job.abort);
      job.reject(error);
    }
  }

  #failSlot(slot, error) {
    if (slot.jobId != null) this.#reject(slot.jobId, error);
  }

  async serialize(document, options = {}) {
    if (options.serializeFunctions === true || requiresMainThreadSerialization(document)) {
      return this.runtime.serialize(document, options);
    }
    const bsonTypes = containsBsonValue(document);
    const payload = bsonTypes ? EJSON.stringify(document, { relaxed: false }) : document;
    const response = await this.#enqueue(
      'serialize', payload, workerOptions(options), [], options.signal,
      bsonTypes ? 'ejson' : 'clone',
    );
    return Buffer.from(response.payload);
  }

  async deserialize(input, options = {}) {
    const source = input instanceof Uint8Array ? input : new Uint8Array(input);
    const exact = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
    const response = await this.#enqueue(
      'deserialize', exact, workerOptions(options), [exact], options.signal,
    );
    return unpackGraph(response.payload);
  }

  snapshot() {
    return Object.freeze({ size: this.size, queued: this.queue.length, pending: this.pending.size, closed: this.closed });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(new Error('BSON worker pool closed'));
    for (const [id] of this.pending) this.#reject(id, new Error('BSON worker pool closed'));
    await Promise.allSettled(this.workers.map(({ worker }) => worker.terminate()));
    this.workers.length = 0;
  }
}

module.exports = { CodecWorkerPool, containsBsonValue, unpackGraph, requiresMainThreadSerialization };
