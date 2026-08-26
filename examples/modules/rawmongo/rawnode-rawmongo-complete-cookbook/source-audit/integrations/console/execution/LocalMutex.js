'use strict';

import { CommandLockError } from '../errors/ConsoleError.js';

const queues = new Map();

export class LocalMutex {
  constructor(key, release) {
    this.key = String(key);
    this.released = false;
    this._release = release;
  }

  static acquire(key, options = {}) {
    const name = String(key);
    const timeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
    const signal = options.signal || null;
    let queue = queues.get(name);
    if (!queue) {
      queue = { locked: false, waiters: [] };
      queues.set(name, queue);
    }

    if (!queue.locked) {
      queue.locked = true;
      return Promise.resolve(createLease(name, queue));
    }

    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null, abort: null, settled: false };
      const remove = () => {
        const index = queue.waiters.indexOf(waiter);
        if (index !== -1) queue.waiters.splice(index, 1);
      };
      const fail = (error) => {
        if (waiter.settled) return;
        waiter.settled = true;
        remove();
        if (waiter.timer) clearTimeout(waiter.timer);
        if (waiter.abort) signal?.removeEventListener?.('abort', waiter.abort);
        reject(error);
        if (!queue.locked && queue.waiters.length === 0) queues.delete(name);
      };
      waiter.grant = () => {
        if (waiter.settled) return false;
        waiter.settled = true;
        if (waiter.timer) clearTimeout(waiter.timer);
        if (waiter.abort) signal?.removeEventListener?.('abort', waiter.abort);
        resolve(createLease(name, queue));
        return true;
      };

      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => fail(new CommandLockError(options.command || name, name)), timeoutMs);
        waiter.timer.unref?.();
      }
      if (signal) {
        waiter.abort = () => fail(signal.reason instanceof Error
          ? signal.reason
          : new DOMException('Command lock acquisition aborted.', 'AbortError'));
        if (signal.aborted) return waiter.abort();
        signal.addEventListener('abort', waiter.abort, { once: true });
      }
      queue.waiters.push(waiter);
    });
  }

  release() {
    if (this.released) return false;
    this.released = true;
    return this._release?.() !== false;
  }

  async [Symbol.asyncDispose]() { this.release(); }
}

function createLease(name, queue) {
  return new LocalMutex(name, () => {
    while (queue.waiters.length) {
      const waiter = queue.waiters.shift();
      if (waiter?.grant?.()) return true;
    }
    queue.locked = false;
    queues.delete(name);
    return true;
  });
}

export default LocalMutex;
