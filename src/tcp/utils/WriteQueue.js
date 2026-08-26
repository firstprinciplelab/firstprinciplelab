'use strict';

import { EventEmitter } from 'node:events';
import { BoundedRingQueue } from '../flow/BoundedRingQueue.js';
import { TcpCapacityError, TcpDeliveryError } from '../errors/TcpError.js';

export class WriteQueue extends EventEmitter {
  constructor(socket, options = {}) {
    super();
    this.socket = socket;
    this.maxQueueBytes = Number.isFinite(options.maxQueueBytes) ? Math.max(1, options.maxQueueBytes) : 16 * 1024 * 1024;
    this.maxQueueItems = Number.isFinite(options.maxQueueItems) ? Math.max(1, options.maxQueueItems) : 10_000;
    this.maxSocketWritableBytes = Number.isFinite(options.maxSocketWritableBytes) ? Math.max(0, options.maxSocketWritableBytes) : 64 * 1024 * 1024;
    this.destroyOnOverflow = options.destroyOnOverflow !== false;
    this.overflow = options.overflow || (this.destroyOnOverflow ? 'disconnect' : 'reject');
    this.memoryBudget = options.memoryBudget || null;
    this._queue = new BoundedRingQueue(this.maxQueueItems);
    this._queueBytes = 0;
    this._backpressured = false;
    this._closed = false;
    this._closeError = null;
    this._idleWaiters = [];
    this._drainWaiters = [];
    this._writtenFrames = 0;
    this._writtenBytes = 0;
    this._overflows = 0;
    this._onDrain = this._onDrain.bind(this);
    this._onClose = this._onClose.bind(this);
    socket.on('drain', this._onDrain);
    socket.on('close', this._onClose);
    socket.on('error', this._onClose);
  }

  get queuedBytes() { return this._queueBytes; }
  get queuedItems() { return this._queue.size; }
  get backpressured() { return this._backpressured; }
  get closed() { return this._closed; }
  get writableLength() { return Number(this.socket?.writableLength) || 0; }
  get bufferedBytes() { return this._queueBytes + this.writableLength; }

  write(header, body) { return this._submit(header, body, false).accepted && !this._backpressured; }
  tryWrite(header, body) { return this._submit(header, body, false); }
  writeAsync(header, body, options = {}) {
    const result = this._submit(header, body, true, options);
    return result.promise || (result.accepted ? Promise.resolve(result) : Promise.reject(result.error));
  }

  _submit(header, body, asyncMode, options = {}) {
    if (!Buffer.isBuffer(header) || !Buffer.isBuffer(body)) throw new TypeError('WriteQueue.write requires Buffer header and body');
    if (this._closed || this.socket.destroyed) {
      const error = this._closeError || new TcpDeliveryError('Socket is closed', { code: 'TCP_WRITE_CLOSED', delivery: 'not_admitted' });
      return { accepted: false, queued: false, error, promise: asyncMode ? Promise.reject(error) : null };
    }
    const bytes = header.length + body.length;
    if (this.maxSocketWritableBytes > 0 && this.writableLength > this.maxSocketWritableBytes) return this._overflow(header, body, bytes, asyncMode, options, 'socket');
    if (this._backpressured || this._queue.size > 0) return this._enqueue(header, body, bytes, asyncMode, options);

    let release = null;
    try { release = this.memoryBudget?.reserve?.(bytes, { phase: 'outbound' }) || null; }
    catch (error) { return this._overflow(header, body, bytes, asyncMode, options, 'global', error); }

    let ok;
    try { ok = this._writePair(header, body); }
    catch (error) {
      release?.();
      const wrapped = new TcpDeliveryError('Socket write failed', { code: 'TCP_WRITE_FAILED', cause: error, delivery: 'ambiguous' });
      return { accepted: false, queued: false, error: wrapped, promise: asyncMode ? Promise.reject(wrapped) : null };
    }
    release?.();
    this._writtenFrames++; this._writtenBytes += bytes;
    if (ok) return { accepted: true, queued: false, backpressured: false, bytes, promise: asyncMode ? Promise.resolve({ accepted: true, queued: false, bytes }) : null };
    this._backpressured = true;
    this.emit('backpressure', this.snapshot());
    if (!asyncMode) return { accepted: true, queued: false, backpressured: true, bytes, promise: null };
    const promise = new Promise((resolve, reject) => {
      const waiter = { resolve, reject, bytes, signal: options.signal, onAbort: null };
      if (options.signal) {
        if (options.signal.aborted) {
          reject(options.signal.reason || new Error('ABORTED'));
          return;
        }
        waiter.onAbort = () => {
          const index = this._drainWaiters.indexOf(waiter);
          if (index >= 0) this._drainWaiters.splice(index, 1);
          options.signal.removeEventListener('abort', waiter.onAbort);
          reject(options.signal.reason || new Error('ABORTED'));
          this._notifyIdle();
        };
        options.signal.addEventListener('abort', waiter.onAbort, { once: true });
      }
      this._drainWaiters.push(waiter);
    });
    return { accepted: true, queued: false, backpressured: true, bytes, promise };
  }

  _enqueue(header, body, bytes, asyncMode, options = {}) {
    if (this._queue.full || this._queueBytes + bytes > this.maxQueueBytes) return this._overflow(header, body, bytes, asyncMode, options, 'queue');
    let release = null;
    try { release = this.memoryBudget?.reserve?.(bytes, { phase: 'outbound_queue' }) || null; }
    catch (error) { return this._overflow(header, body, bytes, asyncMode, options, 'global', error); }
    let resolve = null; let reject = null;
    const promise = asyncMode ? new Promise((res, rej) => { resolve = res; reject = rej; }) : null;
    const item = { header, body, bytes, release, resolve, reject, signal: options.signal, onAbort: null };
    if (options.signal) {
      if (options.signal.aborted) { release?.(); const error = options.signal.reason || new Error('ABORTED'); return { accepted: false, queued: false, error, promise: asyncMode ? Promise.reject(error) : null }; }
      item.onAbort = () => {
        if (item.cancelled) return;
        item.cancelled = true;
        const removed = this._queue.removeWhere((candidate) => candidate === item);
        if (removed) {
          this._queueBytes = Math.max(0, this._queueBytes - item.bytes);
          item.release?.();
          item.reject?.(options.signal.reason || new Error('ABORTED'));
          this.emit('cancelled', this.snapshot());
          this._notifyIdle();
        }
      };
      options.signal.addEventListener('abort', item.onAbort, { once: true });
    }
    this._queue.push(item); this._queueBytes += bytes;
    this.emit('queued', this.snapshot());
    return { accepted: true, queued: true, backpressured: true, bytes, promise };
  }

  _overflow(header, body, bytes, asyncMode, options, source, cause = null) {
    this._overflows++;
    const error = cause instanceof Error ? cause : new TcpCapacityError('TCP outbound capacity exceeded', {
      code: 'TCP_WRITE_QUEUE_OVERFLOW',
      meta: { source, incomingBytes: bytes, queuedBytes: this._queueBytes, queuedItems: this._queue.size, writableLength: this.writableLength, maxQueueBytes: this.maxQueueBytes, maxQueueItems: this.maxQueueItems, maxSocketWritableBytes: this.maxSocketWritableBytes },
    });
    this.emit('overflow', error, this.snapshot());
    if (this.overflow === 'drop-oldest') {
      const dropped = this._queue.shift();
      if (dropped) {
        dropped.signal?.removeEventListener?.('abort', dropped.onAbort);
        this._queueBytes -= dropped.bytes; dropped.release?.(); dropped.reject?.(error);
        return this._enqueue(header, body, bytes, asyncMode, options);
      }
    }
    if (this.overflow === 'disconnect' || this.destroyOnOverflow) { try { this.socket.destroy(error); } catch {} }
    return { accepted: false, queued: false, error, promise: asyncMode ? Promise.reject(error) : null };
  }

  _writePair(header, body) {
    this.socket.cork?.();
    try { const first = this.socket.write(header); const second = this.socket.write(body); return first && second; }
    finally { this.socket.uncork?.(); }
  }

  _onDrain() {
    if (this._closed || this.socket.destroyed) return;
    this._backpressured = false;
    const waiters = this._drainWaiters.splice(0);
    for (const waiter of waiters) {
      waiter.signal?.removeEventListener?.('abort', waiter.onAbort);
      waiter.resolve({ accepted: true, queued: false, drained: true, bytes: waiter.bytes });
    }
    this.emit('drain', this.snapshot());
    while (this._queue.size > 0) {
      const item = this._queue.shift();
      this._queueBytes -= item.bytes;
      item.signal?.removeEventListener?.('abort', item.onAbort);
      if (item.cancelled) { item.release?.(); continue; }
      let ok = false;
      try { ok = this._writePair(item.header, item.body); }
      catch (error) { item.release?.(); item.reject?.(new TcpDeliveryError('Queued socket write failed', { cause: error, delivery: 'ambiguous' })); this._onClose(error); return; }
      item.release?.();
      this._writtenFrames++; this._writtenBytes += item.bytes;
      if (ok) item.resolve?.({ accepted: true, queued: true, flushed: true, bytes: item.bytes });
      else {
        this._backpressured = true;
        if (item.resolve) {
          const waiter = { resolve: item.resolve, reject: item.reject, bytes: item.bytes, signal: item.signal, onAbort: null };
          if (item.signal) {
            waiter.onAbort = () => {
              const index = this._drainWaiters.indexOf(waiter);
              if (index >= 0) this._drainWaiters.splice(index, 1);
              item.signal.removeEventListener('abort', waiter.onAbort);
              item.reject?.(item.signal.reason || new Error('ABORTED'));
              this._notifyIdle();
            };
            item.signal.addEventListener('abort', waiter.onAbort, { once: true });
          }
          this._drainWaiters.push(waiter);
        }
        this.emit('backpressure', this.snapshot());
        return;
      }
    }
    this.emit('flushed', this.snapshot()); this._notifyIdle();
  }

  waitForIdle() {
    if (this._queue.size === 0 && !this._backpressured) return Promise.resolve();
    return new Promise((resolve, reject) => this._idleWaiters.push({ resolve, reject }));
  }
  _notifyIdle() {
    if (this._queue.size || this._backpressured) return;
    const waiters = this._idleWaiters.splice(0); for (const waiter of waiters) waiter.resolve();
    this.emit('idle', this.snapshot());
  }
  close(error = null) { this._onClose(error); return this.waitForIdle().catch(() => {}); }
  _onClose(error = null) {
    if (this._closed) return;
    this._closed = true;
    this._backpressured = false;
    this._closeError = error instanceof Error ? error : new TcpDeliveryError('Write queue closed', { code: 'TCP_WRITE_QUEUE_CLOSED', delivery: 'ambiguous' });
    try { this.socket.off('drain', this._onDrain); } catch {}
    try { this.socket.off('close', this._onClose); } catch {}
    try { this.socket.off('error', this._onClose); } catch {}
    this._queue.clear((item) => { item.signal?.removeEventListener?.('abort', item.onAbort); item.release?.(); item.reject?.(this._closeError); });
    this._queueBytes = 0;
    for (const waiter of this._drainWaiters.splice(0)) { waiter.signal?.removeEventListener?.('abort', waiter.onAbort); waiter.reject?.(this._closeError); }
    for (const waiter of this._idleWaiters.splice(0)) waiter.resolve?.();
    this.emit('close', this._closeError);
  }
  snapshot() { return { queuedBytes: this._queueBytes, queuedItems: this._queue.size, writableLength: this.writableLength, bufferedBytes: this.bufferedBytes, backpressured: this._backpressured, closed: this._closed, writtenFrames: this._writtenFrames, writtenBytes: this._writtenBytes, overflows: this._overflows, maxQueueBytes: this.maxQueueBytes, maxQueueItems: this.maxQueueItems, maxSocketWritableBytes: this.maxSocketWritableBytes }; }
}
