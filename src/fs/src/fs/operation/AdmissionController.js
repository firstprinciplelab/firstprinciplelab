'use strict';

import { performance } from 'node:perf_hooks';
import { RNFSAdmissionRejectedError, RNFSOperationAbortedError } from '../errors.js';
import { DeliveryState } from './DeliveryState.js';
import { parseBytes } from '../utils/bytes.js';

function positive(value, fallback, minimum = 1) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum ? number : fallback;
}

function nonNegative(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

export class AdmissionLease {
  constructor(controller, entry) {
    this.controller = controller;
    this.entry = entry;
    this.released = false;
  }

  get bytes() { return this.entry.bytes; }
  get weight() { return this.entry.weight; }
  get waitedMs() { return this.entry.waitedMs; }

  release() {
    if (this.released) return false;
    this.released = true;
    return this.controller._release(this.entry);
  }

  async [Symbol.asyncDispose]() {
    this.release();
  }
}

export class AdmissionController {
  constructor(options = {}) {
    this.maxConcurrent = positive(options.maxConcurrent, 64);
    this.maxQueue = nonNegative(options.maxQueue ?? options.maxQueued, 1024);
    this.maxInFlightBytes = parseBytes(options.maxInFlightBytes, 256 * 1024 * 1024);
    this.maxQueuedBytes = parseBytes(options.maxQueuedBytes, 512 * 1024 * 1024);
    this.defaultReservationBytes = parseBytes(options.defaultReservationBytes, 64 * 1024);
    this.inFlight = 0;
    this.inFlightBytes = 0;
    this.queuedBytes = 0;
    this.queue = [];
    this.closed = false;
    this.stats = {
      admitted: 0,
      queued: 0,
      rejected: 0,
      cancelled: 0,
      released: 0,
      highWaterConcurrent: 0,
      highWaterInFlightBytes: 0,
      highWaterQueue: 0,
      highWaterQueuedBytes: 0,
    };
  }

  acquire(operation, options = {}) {
    if (this.closed) return Promise.reject(new RNFSAdmissionRejectedError('Filesystem admission controller is closed.', {
      code: 'RNFS_ADMISSION_CLOSED',
    }));

    const weight = positive(options.weight, 1);
    const bytes = nonNegative(options.bytes, this.defaultReservationBytes);
    if (weight > this.maxConcurrent) {
      return Promise.reject(this._reject('Operation weight exceeds maxConcurrent.', operation, { weight, bytes }));
    }
    if (this.maxInFlightBytes > 0 && bytes > this.maxInFlightBytes) {
      return Promise.reject(this._reject('Operation reservation exceeds maxInFlightBytes.', operation, { weight, bytes }));
    }

    const entry = {
      operation,
      weight,
      bytes,
      enqueuedAt: performance.now(),
      waitedMs: 0,
      state: 'new',
      resolve: null,
      reject: null,
      abortListener: null,
    };

    if (this._fits(entry) && this.queue.length === 0) {
      return Promise.resolve(this._grant(entry));
    }

    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(this._reject('Filesystem operation queue is full.', operation, { weight, bytes }));
    }
    if (this.maxQueuedBytes > 0 && this.queuedBytes + bytes > this.maxQueuedBytes) {
      return Promise.reject(this._reject('Filesystem queued-byte budget is exhausted.', operation, { weight, bytes }));
    }

    operation?.markDelivery?.(DeliveryState.QUEUED);
    entry.state = 'queued';
    this.stats.queued++;
    this.queuedBytes += bytes;
    this.queue.push(entry);
    this.stats.highWaterQueue = Math.max(this.stats.highWaterQueue, this.queue.length);
    this.stats.highWaterQueuedBytes = Math.max(this.stats.highWaterQueuedBytes, this.queuedBytes);

    return new Promise((resolve, reject) => {
      entry.resolve = resolve;
      entry.reject = reject;
      const signal = operation?.signal || options.signal;
      if (!signal) return;
      const onAbort = () => {
        if (entry.state !== 'queued') return;
        this._removeQueued(entry);
        entry.state = 'cancelled';
        this.stats.cancelled++;
        const reason = signal.reason instanceof Error
          ? signal.reason
          : new RNFSOperationAbortedError('Filesystem operation aborted while queued.');
        reject(reason);
        this._drain();
      };
      entry.abortListener = onAbort;
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  snapshot() {
    return Object.freeze({
      closed: this.closed,
      limits: Object.freeze({
        maxConcurrent: this.maxConcurrent,
        maxQueue: this.maxQueue,
        maxInFlightBytes: this.maxInFlightBytes,
        maxQueuedBytes: this.maxQueuedBytes,
        defaultReservationBytes: this.defaultReservationBytes,
      }),
      current: Object.freeze({
        inFlight: this.inFlight,
        inFlightBytes: this.inFlightBytes,
        queued: this.queue.length,
        queuedBytes: this.queuedBytes,
      }),
      stats: Object.freeze({ ...this.stats }),
    });
  }

  close(error = null) {
    if (this.closed) return;
    this.closed = true;
    const reason = error instanceof Error ? error : new RNFSAdmissionRejectedError(
      'Filesystem admission controller closed before the operation was admitted.',
      { code: 'RNFS_ADMISSION_CLOSED' },
    );
    for (const entry of this.queue.splice(0)) {
      this.queuedBytes -= entry.bytes;
      entry.state = 'rejected';
      this._detachAbort(entry);
      entry.reject?.(reason);
    }
    this.queuedBytes = 0;
  }

  _fits(entry) {
    if (this.inFlight + entry.weight > this.maxConcurrent) return false;
    if (this.maxInFlightBytes > 0 && this.inFlightBytes + entry.bytes > this.maxInFlightBytes) return false;
    return true;
  }

  _grant(entry) {
    if (entry.state === 'queued') {
      this._removeQueued(entry);
      entry.waitedMs = Math.max(0, performance.now() - entry.enqueuedAt);
    }
    entry.state = 'admitted';
    this._detachAbort(entry);
    this.inFlight += entry.weight;
    this.inFlightBytes += entry.bytes;
    this.stats.admitted++;
    this.stats.highWaterConcurrent = Math.max(this.stats.highWaterConcurrent, this.inFlight);
    this.stats.highWaterInFlightBytes = Math.max(this.stats.highWaterInFlightBytes, this.inFlightBytes);
    entry.operation?.admitted?.(entry.waitedMs);
    return new AdmissionLease(this, entry);
  }

  _release(entry) {
    if (entry.state !== 'admitted') return false;
    entry.state = 'released';
    this.inFlight = Math.max(0, this.inFlight - entry.weight);
    this.inFlightBytes = Math.max(0, this.inFlightBytes - entry.bytes);
    this.stats.released++;
    this._drain();
    return true;
  }

  _drain() {
    if (this.closed || this.queue.length === 0) return;
    let progress = true;
    while (progress && this.queue.length) {
      progress = false;
      for (let index = 0; index < this.queue.length; index++) {
        const entry = this.queue[index];
        if (entry.state !== 'queued') continue;
        if (!this._fits(entry)) continue;
        const lease = this._grant(entry);
        entry.resolve?.(lease);
        progress = true;
        break;
      }
    }
  }

  _removeQueued(entry) {
    const index = this.queue.indexOf(entry);
    if (index !== -1) {
      this.queue.splice(index, 1);
      this.queuedBytes = Math.max(0, this.queuedBytes - entry.bytes);
    }
    this._detachAbort(entry);
  }

  _detachAbort(entry) {
    if (!entry.abortListener) return;
    entry.operation?.signal?.removeEventListener?.('abort', entry.abortListener);
    entry.abortListener = null;
  }

  _reject(message, operation, details) {
    this.stats.rejected++;
    return new RNFSAdmissionRejectedError(message, {
      operation,
      retryAfterMs: 25,
      details: {
        ...details,
        admission: this.snapshot(),
      },
    });
  }
}

export default AdmissionController;
