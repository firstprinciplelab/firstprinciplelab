import { cancelIdle, idle } from '../support/async.js';

export class PrefetchManager {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.delayMs = Math.max(0, Number(options.intentDelayMs || 65));
    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent || 2));
    this.respectDataSaver = options.dataSaver !== false;
    this.prefetch = options.prefetch;
    this.pending = new Map();
    this.queue = [];
    this.active = 0;
  }

  allowed() {
    if (!this.enabled || typeof this.prefetch !== 'function') return false;
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (this.respectDataSaver && connection?.saveData) return false;
    if (connection?.effectiveType && ['slow-2g', '2g'].includes(connection.effectiveType)) return false;
    return true;
  }

  schedule(url, options = {}) {
    if (!this.allowed()) return null;
    const key = new URL(url, location.href).href;
    if (this.pending.has(key)) return this.pending.get(key).promise;
    let timer;
    let idleHandle;
    let resolve;
    let reject;
    const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    const record = { key, url: key, options, promise, resolve, reject, cancelled: false, start: () => {
      if (record.cancelled) return resolve(null);
      this.queue.push(record);
      this._drain();
    } };
    timer = setTimeout(() => { idleHandle = idle(record.start, 500); }, Number(options.delayMs ?? this.delayMs));
    record.cancel = () => { record.cancelled = true; clearTimeout(timer); if (idleHandle) cancelIdle(idleHandle); this.pending.delete(key); resolve(null); };
    this.pending.set(key, record);
    return promise;
  }

  cancel(url) { const key = new URL(url, location.href).href; this.pending.get(key)?.cancel?.(); }
  clear() { for (const record of this.pending.values()) record.cancel?.(); this.pending.clear(); this.queue.length = 0; }

  async _drain() {
    while (this.active < this.maxConcurrent && this.queue.length) {
      const record = this.queue.shift();
      if (record.cancelled) continue;
      this.active++;
      Promise.resolve(this.prefetch(record.url, record.options)).then(record.resolve, record.reject).finally(() => {
        this.active--;
        this.pending.delete(record.key);
        this._drain();
      });
    }
  }
}
export default PrefetchManager;
