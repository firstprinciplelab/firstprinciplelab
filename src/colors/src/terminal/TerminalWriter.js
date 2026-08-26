'use strict';

import { BackpressureQueue } from './BackpressureQueue.js';

function createClosedError(message = 'TerminalWriter is closed.') {
  const error = new Error(message);
  error.code = 'COLORS_TERMINAL_WRITER_CLOSED';
  return error;
}

export class TerminalWriter {
  constructor(stream = process.stdout, options = {}) {
    this.stream = stream;
    this.metrics = options.metrics || null;
    this.queue = new BackpressureQueue({
      maxBytes: options.maxPendingBytes,
      maxItems: options.maxPendingItems,
      overflow: options.overflow || 'coalesce',
      metrics: this.metrics,
    });
    this.drainTimeoutMs = Math.max(0, Number(options.drainTimeoutMs ?? 30_000));
    this._draining = false;
    this._closed = false;
    this._closing = false;
    this._flushWaiters = [];
  }

  get pendingBytes() { return this.queue.bytes; }
  get pendingItems() { return this.queue.size; }
  get maxPendingBytes() { return this.queue.maxBytes; }
  get maxPendingItems() { return this.queue.maxItems; }
  get closed() { return this._closed; }

  write(value, options = {}) {
    if (this._closed || this._closing) return Promise.reject(createClosedError());
    const text = String(value ?? '');

    return new Promise((resolve, reject) => {
      try {
        this.queue.push(text, {
          key: options.coalesceKey,
          resolve,
          reject,
        });
        this.metrics?.gauge?.('pending_output_bytes', this.queue.bytes);
        this.metrics?.gauge?.('pending_output_items', this.queue.size);
        void this._drain();
      } catch (error) {
        reject(error);
      }
    });
  }

  writeln(value = '', options = {}) {
    return this.write(`${String(value ?? '')}\n`, options);
  }

  async flush() {
    if (!this._draining && this.queue.size === 0) return;
    await new Promise((resolve) => this._flushWaiters.push(resolve));
  }

  async close(options = {}) {
    if (this._closed || this._closing) return;
    this._closing = true;
    try {
      if (options.flush !== false) await this.flush();
    } finally {
      this._closed = true;
      this._closing = false;
      this.queue.clear(createClosedError());
      this._resolveFlushWaiters();
    }
  }

  snapshot() {
    return {
      closed: this._closed,
      closing: this._closing,
      draining: this._draining,
      pendingBytes: this.queue.bytes,
      pendingItems: this.queue.size,
      maxPendingBytes: this.queue.maxBytes,
      maxPendingItems: this.queue.maxItems,
      overflow: this.queue.overflow,
    };
  }

  async _drain() {
    if (this._draining || this._closed) return;
    this._draining = true;
    const stop = this.metrics?.timer?.('writer_drain_duration_ms');

    try {
      while (!this._closed) {
        const item = this.queue.shift();
        if (!item) break;

        if (!this.stream || typeof this.stream.write !== 'function') {
          item.resolve?.({ written: false, reason: 'stream_unavailable' });
          continue;
        }

        try {
          const accepted = this.stream.write(item.value);
          if (accepted === false) await this._waitForDrain();
          this.metrics?.increment?.('bytes_written_total', item.bytes);
          this.metrics?.increment?.('writes_total');
          item.resolve?.({ written: true, bytes: item.bytes, backpressured: accepted === false });
        } catch (error) {
          item.reject?.(error);
          this.metrics?.recordError?.(error, 'terminal.write');
          // A stream that throws or cannot drain is not safe for subsequent
          // queued writes. Reject the bounded queue rather than leaking it.
          this.queue.clear(error);
          break;
        }
      }
    } finally {
      stop?.();
      this._draining = false;
      this.metrics?.gauge?.('pending_output_bytes', this.queue.bytes);
      this.metrics?.gauge?.('pending_output_items', this.queue.size);
      if (this.queue.size > 0 && !this._closed) queueMicrotask(() => { void this._drain(); });
      else this._resolveFlushWaiters();
    }
  }

  async _waitForDrain() {
    const started = performance.now();

    try {
      if (!this.stream || typeof this.stream.once !== 'function') {
        const error = new Error('Terminal stream cannot signal drain.');
        error.code = 'COLORS_TERMINAL_DRAIN_UNAVAILABLE';
        throw error;
      }

      await new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;

        const cleanup = () => {
          if (timer) clearTimeout(timer);
          this.stream.removeListener?.('drain', onDrain);
          this.stream.removeListener?.('error', onError);
          this.stream.removeListener?.('close', onClose);
        };
        const finish = (callback, value) => {
          if (settled) return;
          settled = true;
          cleanup();
          callback(value);
        };
        const onDrain = () => finish(resolve);
        const onError = (error) => finish(reject, error);
        const onClose = () => {
          const error = new Error('Terminal stream closed before draining.');
          error.code = 'COLORS_TERMINAL_STREAM_CLOSED';
          finish(reject, error);
        };

        this.stream.once('drain', onDrain);
        this.stream.once('error', onError);
        this.stream.once('close', onClose);

        if (this.drainTimeoutMs > 0) {
          timer = setTimeout(() => {
            const error = new Error(`Terminal stream did not drain within ${this.drainTimeoutMs}ms.`);
            error.code = 'COLORS_TERMINAL_DRAIN_TIMEOUT';
            finish(reject, error);
          }, this.drainTimeoutMs);
        }
      });
    } finally {
      this.metrics?.observe?.('backpressure_duration_ms', performance.now() - started);
    }
  }

  _resolveFlushWaiters() {
    for (const resolve of this._flushWaiters.splice(0)) resolve();
  }
}

export default TerminalWriter;
