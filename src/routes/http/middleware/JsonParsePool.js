import os from "node:os";
import { Worker } from "node:worker_threads";

/**
 * JSON.parse offload pool:
 * - Used only for large bodies (JsonParser decides when)
 * - Keeps the main event-loop free under JSON-heavy workloads
 *
 * NOTE: We transfer ArrayBuffers to avoid copying. Only pass standalone buffers
 * (JsonParser guarantees this by allocating safely when offloading).
 */

const DEFAULT_POOL_SIZE = (() => {
  const n = (os.cpus?.().length || 2) | 0;
  // keep memory sane by default; user can override via JsonParser options
  return Math.max(1, Math.min(n - 1, 4));
})();

const WORKER_URL = new URL("./json-parse-worker.js", import.meta.url);

export class JsonParsePool {
  constructor(options = {}) {
    this.size = (options.size ?? DEFAULT_POOL_SIZE) | 0;
    if (this.size <= 0) this.size = 1;

    this.maxPending = (options.maxPending ?? 4096) | 0;
    if (this.maxPending <= 0) this.maxPending = 4096;

    this._workers = new Array(this.size);
    this._rr = 0;
    this._id = 1 >>> 0;

    /** @type {Map<number, {resolve:Function, reject:Function, worker:Worker}>} */
    this._pending = new Map();

    for (let i = 0; i < this.size; i++) this._workers[i] = this._spawn(i);
  }

  _spawn(index) {
    const w = new Worker(WORKER_URL, { type: "module" });
    w.__rn_index = index;

    w.on("message", (msg) => {
      // msg is: [id, ok(1|0), valueOrError]
      const id = msg[0] >>> 0;
      const ok = msg[1] | 0;

      const p = this._pending.get(id);
      if (!p) return;
      this._pending.delete(id);

      if (ok === 1) {
        p.resolve(msg[2]);
      } else {
        const e = new Error(msg[2] || "Invalid JSON");
        e.statusCode = 400;
        p.reject(e);
      }
    });

    const failWorker = (err) => {
      // reject only tasks assigned to this worker
      for (const [id, p] of this._pending) {
        if (p.worker === w) {
          this._pending.delete(id);
          const e = err instanceof Error ? err : new Error(String(err || "JSON worker failed"));
          p.reject(e);
        }
      }
    };

    w.on("error", failWorker);

    w.on("exit", (code) => {
      // respawn; keep pool alive even if a worker crashes
      if (code !== 0) {
        failWorker(new Error(`JSON worker exited (${code})`));
      }
      this._workers[index] = this._spawn(index);
    });

    return w;
  }

  /**
   * Parse JSON from a transferred ArrayBuffer slice.
   * @param {ArrayBuffer} ab
   * @param {number} byteOffset
   * @param {number} byteLength
   * @returns {Promise<any>}
   */
  parseArrayBuffer(ab, byteOffset, byteLength) {
    if (this._pending.size >= this.maxPending) {
      const e = new Error("JSON parse queue full");
      e.statusCode = 503;
      return Promise.reject(e);
    }

    const id = (this._id++ >>> 0) || 1;

    const w = this._workers[this._rr++ % this._workers.length];

    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject, worker: w });

      // message format: [id, ArrayBuffer, byteOffset, byteLength]
      // Transfer ab to avoid copying.
      w.postMessage([id, ab, byteOffset | 0, byteLength | 0], [ab]);
    });
  }
}

// shared singleton (lazy)
let SHARED = null;

/**
 * Get a shared pool instance (created on first use).
 * @param {number} [size]
 * @param {number} [maxPending]
 */
export function getJsonParsePool(size, maxPending) {
  if (!SHARED) SHARED = new JsonParsePool({ size, maxPending });
  return SHARED;
}


