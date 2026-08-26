'use strict';

import { EventEmitter } from 'node:events';
import { BoundedRingQueue } from './BoundedRingQueue.js';
import { TcpCapacityError } from '../errors/TcpError.js';

export class IngressController extends EventEmitter {
  constructor(socket, options = {}) {
    super();
    this.socket = socket || null;
    this.maxFrames = Math.max(1, Number(options.maxFrames) || 4096);
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 16 * 1024 * 1024);
    this.highWaterBytes = Math.min(this.maxBytes, Math.max(1, Number(options.highWaterBytes) || Math.floor(this.maxBytes / 2)));
    this.lowWaterBytes = Math.min(this.highWaterBytes, Math.max(0, Number(options.lowWaterBytes) || Math.floor(this.highWaterBytes / 2)));
    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 1);
    this.overflow = options.overflow || 'disconnect';
    this.memoryBudget = options.memoryBudget || null;
    this._queue = new BoundedRingQueue(this.maxFrames);
    this._bytes = 0;
    this._activeCount = 0;
    this._closed = false;
    this._paused = false;
    this._idleWaiters = [];
    this._accepted = 0;
    this._completed = 0;
    this._dropped = 0;
    this._oldestAt = 0;
  }

  get queuedFrames() { return this._queue.size + this._activeCount; }
  get queuedBytes() { return this._bytes; }
  get active() { return this._activeCount > 0; }
  get activeCount() { return this._activeCount; }

  enqueue(payload, type, handler, meta = null) {
    if (this._closed) return false;
    const bytes = payload?.byteLength ?? payload?.length ?? 0;
    if (bytes > this.maxBytes || this._bytes + bytes > this.maxBytes || this.queuedFrames >= this.maxFrames) {
      return this._overflow({ payload, type, handler, bytes, meta });
    }

    let release = null;
    try { release = this.memoryBudget?.reserve?.(bytes, { phase: 'ingress' }) || null; }
    catch (error) { return this._overflow({ payload, type, handler, bytes, meta, error }); }

    const item = { payload, type, handler, bytes, meta, acceptedAt: Date.now(), release };
    if (!this._queue.push(item)) {
      release?.();
      return this._overflow(item);
    }
    this._bytes += bytes;
    this._accepted++;
    if (!this._oldestAt) this._oldestAt = item.acceptedAt;
    this._syncPause();
    this._pump();
    return true;
  }

  _overflow(item) {
    this._dropped++;
    const error = item.error instanceof Error ? item.error : new TcpCapacityError('TCP ingress capacity exceeded', {
      code: 'TCP_INGRESS_CAPACITY_EXCEEDED',
      connectionId: item.meta?.connectionId,
      meta: { queuedBytes: this._bytes, queuedFrames: this.queuedFrames, maxBytes: this.maxBytes, maxFrames: this.maxFrames, incomingBytes: item.bytes },
    });
    this.emit('overflow', error, item.meta || null);
    if (this.overflow === 'drop-oldest') {
      const oldest = this._queue.shift();
      if (oldest) {
        this._bytes -= oldest.bytes;
        oldest.release?.();
        return this.enqueue(item.payload, item.type, item.handler, item.meta);
      }
    }
    if (this.overflow === 'disconnect') {
      try { this.socket?.destroy?.(error); } catch {}
    }
    return false;
  }

  _pump() {
    if (this._closed) return this._idle();
    while (this._activeCount < this.maxConcurrent && this._queue.size > 0) {
      const item = this._queue.shift();
      if (!item) break;
      this._activeCount++;
      void this._run(item);
    }
    if (this._activeCount === 0 && this._queue.size === 0) this._idle();
  }

  async _run(item) {
    try {
      await item.handler(item.payload, item.type, item.meta);
    } catch (error) {
      this.emit('error', error, item.meta || null);
    } finally {
      this._bytes = Math.max(0, this._bytes - item.bytes);
      item.release?.();
      this._completed++;
      this._activeCount = Math.max(0, this._activeCount - 1);
      this._oldestAt = this._queue.peek()?.acceptedAt || 0;
      this._syncPause();
      queueMicrotask(() => this._pump());
    }
  }

  _syncPause() {
    if (!this.socket) return;
    if (!this._paused && this._bytes >= this.highWaterBytes) {
      this._paused = true;
      try { this.socket.pause(); } catch {}
      this.emit('paused', this.snapshot());
    } else if (this._paused && this._bytes <= this.lowWaterBytes && !this._closed) {
      this._paused = false;
      try { this.socket.resume(); } catch {}
      this.emit('resumed', this.snapshot());
    }
  }

  _idle() {
    if (this._activeCount > 0 || this._queue.size) return;
    this._oldestAt = 0;
    const waiters = this._idleWaiters.splice(0);
    for (const resolve of waiters) resolve();
    this.emit('idle');
  }

  waitForIdle() {
    if (this._activeCount === 0 && this._queue.size === 0) return Promise.resolve();
    return new Promise((resolve) => this._idleWaiters.push(resolve));
  }

  close(error = new Error('INGRESS_CLOSED')) {
    if (this._closed) return;
    this._closed = true;
    this._queue.clear((item) => { this._bytes -= item.bytes; item.release?.(); });
    this._bytes = Math.max(0, this._bytes);
    if (this._paused) { this._paused = false; try { this.socket?.resume?.(); } catch {} }
    this.emit('close', error);
    this._idle();
  }

  snapshot() {
    return {
      queuedFrames: this.queuedFrames,
      queuedBytes: this._bytes,
      active: this._activeCount > 0,
      activeHandlers: this._activeCount,
      maxConcurrent: this.maxConcurrent,
      paused: this._paused,
      accepted: this._accepted,
      completed: this._completed,
      dropped: this._dropped,
      oldestAgeMs: this._oldestAt ? Date.now() - this._oldestAt : 0,
      maxFrames: this.maxFrames,
      maxBytes: this.maxBytes,
    };
  }
}
export default IngressController;
