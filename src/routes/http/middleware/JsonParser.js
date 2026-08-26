'use strict';

//src/http/middleware/JsonParser.js

import { getJsonParsePool } from "./JsonParsePool.js";

const METHODS_WITH_BODY = Object.freeze({
  POST: 1,
  PUT: 1,
  PATCH: 1,
});

const EMPTY_BUFFER = Buffer.alloc(0);


// Helper: send error using wrapper if available (to keep headersSent consistent)
function sendError(res, statusCode, message) {
  try {
    if (res && typeof res.status === "function" && typeof res.end === "function") {
      res.status(statusCode).end(message);
      return;
    }
  } catch (_) {}

  try {
    const raw = (res && res.raw) ? res.raw : res;
    raw.statusCode = statusCode;
    raw.end(message);
  } catch (_) {}
}

export class JsonParser {
  constructor(options = {}) {
    // hard limit to avoid memory bombs
    this.maxBytes = options.maxBytes ?? (1024 * 1024); // 1MB

    // Offload JSON.parse+decode to worker threads at/above this size.
    // Keep it high to preserve max RPS on small JSON (most benchmarks).
    this.asyncThresholdBytes = options.asyncThresholdBytes ?? (64 * 1024); // 64KB

    // Worker pool tuning (optional)
    this.workerPoolSize = options.workerPoolSize;     // undefined => default
    this.workerMaxPending = options.workerMaxPending; // undefined => default

    // Compatibility: when body is empty or invalid, return empty object instead of undefined
    this.emptyObjectOnFail = options.emptyObjectOnFail ?? true;

    // If true, invalid JSON responds 400 and stops the pipeline
    this.strict = options.strict ?? false;

    // Optional small-body memoization:
    // Repeated small JSON payloads can skip JSON.parse entirely.
    // IMPORTANT: cached values are reused by reference.
    // Only enable if your app treats req.body as immutable.
    this.cacheSmallBodies = options.cacheSmallBodies ?? false;
    this.cacheMaxBytes = options.cacheMaxBytes ?? 1024;     // only cache <= this many bytes
    this.cacheMaxEntries = options.cacheMaxEntries ?? 2048; // ring size (rounded to power-of-two)
    this.cacheFreeze = options.cacheFreeze ?? false;        // shallow freeze cached objects

    // Internals
    this._pool = null;

    this._cacheMap = null;
    this._cacheKeys = null;
    this._cacheMask = 0;
    this._cachePos = 0;

    if (this.cacheSmallBodies) {
      let n = this.cacheMaxEntries | 0;
      if (n < 64) n = 64;

      // Round up to power-of-two for fast masking (avoid % in hot path)
      n = 1 << (32 - Math.clz32(((n - 1) >>> 0)));

      this._cacheMap = new Map();
      this._cacheKeys = new Array(n);
      this._cacheMask = n - 1;
      this._cachePos = 0;
    }
  }


  _getPool() {
    // lazy init (no worker overhead unless big JSON arrives)
    if (!this._pool) {
      this._pool = getJsonParsePool(this.workerPoolSize, this.workerMaxPending);
    }
    return this._pool;
  }

    _cachePut(key, value) {
    const map = this._cacheMap;
    if (!map) return;

    const keys = this._cacheKeys;
    const idx = this._cachePos & this._cacheMask;

    const oldKey = keys[idx];
    if (oldKey !== undefined) map.delete(oldKey);

    keys[idx] = key;
    map.set(key, value);

    this._cachePos = (this._cachePos + 1) | 0;
  }


  handle(req, res, next) {
    if (req.body !== undefined) return next();

    const raw = req.raw || req;
    const method = raw.method;

    // Only parse for methods that usually have bodies
    if (!METHODS_WITH_BODY[method]) {
      req.body = undefined;
      return next();
    }

    const headers = raw.headers || Object.create(null);
    const ct = headers["content-type"] || headers["Content-Type"] || "";

    // Parse JSON + vendor JSON types
    if (!ct || (ct.indexOf("/json") === -1 && ct.indexOf("+json") === -1)) {
      req.body = undefined;
      return next();
    }

    // Fast path: known content-length => single allocation + chunk copy
    const lenHeader = headers["content-length"];
    const expected = lenHeader ? (lenHeader | 0) : 0;

    const shouldOffload = expected > 0 && expected >= this.asyncThresholdBytes;

    const finishOk = () => next();
    const finishErr = (e) => {
      if (this.strict) {
        // invalid json => 400
        sendError(res, 400, "Invalid JSON");
        return;
      }
      req.body = this.emptyObjectOnFail ? Object.create(null) : undefined;
      next();
    };

    // Known length

        // Known length
    if (expected > 0) {
      if (expected > this.maxBytes) {
        req.body = undefined;
        sendError(res, 413, "Payload Too Large");
        return;
      }

      // ------------------------------------------------------------
      // Offload path (big JSON): keep "alloc once + copy" and ensure
      // the buffer is transferable (no pooled slab for tiny transfers).
      // ------------------------------------------------------------
      if (shouldOffload) {
        const useSlowAllocForTransfer = expected < Buffer.poolSize;
        const buf = useSlowAllocForTransfer
          ? Buffer.allocUnsafeSlow(expected)
          : Buffer.allocUnsafe(expected);

        let off = 0;
        let done = false;

        const onData = (chunk) => {
          if (done) return;

          const nextOff = off + chunk.length;
          off = nextOff;

          if (off > expected || off > this.maxBytes) {
            done = true;
            cleanup();
            try { raw.destroy(); } catch (_) {}
            req.body = undefined;
            sendError(res, 413, "Payload Too Large");
            return;
          }

          chunk.copy(buf, nextOff - chunk.length);
        };

        const onEnd = () => {
          if (done) return;
          done = true;
          cleanup();

          const finalBuf = (off === expected) ? buf : buf.subarray(0, off);
          const pool = this._getPool();

          pool.parseArrayBuffer(finalBuf.buffer, finalBuf.byteOffset, finalBuf.byteLength)
            .then((value) => {
              req.body = value;
              finishOk();
            })
            .catch((e) => {
              if (e && e.statusCode === 503) {
                req.body = this.emptyObjectOnFail ? Object.create(null) : undefined;
                return finishOk();
              }
              finishErr(e);
            });
        };

        const onErr = (e) => {
          if (done) return;
          done = true;
          cleanup();
          finishErr(e);
        };

        const cleanup = () => {
          raw.removeListener("data", onData);
          raw.removeListener("end", onEnd);
          raw.removeListener("error", onErr);
        };

        raw.on("data", onData);
        raw.on("end", onEnd);
        raw.on("error", onErr);

        return;
      }

      // ------------------------------------------------------------
      // Sync path (small JSON): deferred allocation
      // - If the body arrives as a single chunk, we avoid alloc+copy.
      // ------------------------------------------------------------
      let buf = null;
      let first = null;
      let off = 0;
      let done = false;

      const onData = (chunk) => {
        if (done) return;

        const nextOff = off + chunk.length;
        off = nextOff;

        if (off > expected || off > this.maxBytes) {
          done = true;
          cleanup();
          try { raw.destroy(); } catch (_) {}
          req.body = undefined;
          sendError(res, 413, "Payload Too Large");
          return;
        }

        if (buf) {
          chunk.copy(buf, nextOff - chunk.length);
          return;
        }

        if (!first) {
          // first chunk (common case: it's the full body)
          first = chunk;
          return;
        }

        // second chunk => allocate once and copy first + this chunk
        buf = Buffer.allocUnsafe(expected);
        const firstLen = first.length;
        first.copy(buf, 0);
        chunk.copy(buf, firstLen);
        first = null;
      };

      const onEnd = () => {
        if (done) return;
        done = true;
        cleanup();

        const finalBuf = buf
          ? ((off === expected) ? buf : buf.subarray(0, off))
          : (first ? ((off === expected) ? first : first.subarray(0, off)) : EMPTY_BUFFER);

        try {
          const str = finalBuf.length ? finalBuf.toString("utf8") : "";
          if (!str) {
            req.body = this.emptyObjectOnFail ? Object.create(null) : undefined;
            return finishOk();
          }

          const cacheMap = this._cacheMap;
          const canCache = !!cacheMap && finalBuf.length <= this.cacheMaxBytes;

          if (canCache) {
            const cached = cacheMap.get(str);
            if (cached !== undefined) {
              req.body = cached;
              return finishOk();
            }
          }

          const val = JSON.parse(str);

          if (canCache) {
            if (this.cacheFreeze && val && typeof val === "object") Object.freeze(val);
            this._cachePut(str, val);
          }

          req.body = val;
          finishOk();
        } catch (e) {
          finishErr(e);
        }
      };

      const onErr = (e) => {
        if (done) return;
        done = true;
        cleanup();
        finishErr(e);
      };

      const cleanup = () => {
        raw.removeListener("data", onData);
        raw.removeListener("end", onEnd);
        raw.removeListener("error", onErr);
      };

      raw.on("data", onData);
      raw.on("end", onEnd);
      raw.on("error", onErr);

      return;
    }

    // if (expected > 0) {
    //   if (expected > this.maxBytes) {
    //     req.body = undefined;
    //     sendError(res, 413, "Payload Too Large");
    //     return;
    //   }

    //   // If we might transfer to a worker, avoid pooled slab buffers for tiny bodies.
    //   // (For our default 64KB threshold this is already safe, but we keep it correct
    //   // if someone tunes asyncThresholdBytes lower.)
    //   const useSlowAllocForTransfer = shouldOffload && expected < Buffer.poolSize;
    //   const buf = useSlowAllocForTransfer ? Buffer.allocUnsafeSlow(expected) : Buffer.allocUnsafe(expected);

    //   let off = 0;
    //   let done = false;

    //   raw.on("data", (chunk) => {
    //     if (done) return;

    //     const nextOff = off + chunk.length;
    //     off = nextOff;

    //     if (off > expected || off > this.maxBytes) {
    //       done = true;
    //       try { raw.destroy(); } catch (_) {}
    //       req.body = undefined;
    //       sendError(res, 413, "Payload Too Large");
    //       return;
    //     }

    //     chunk.copy(buf, nextOff - chunk.length);
    //   });

    //   raw.on("end", () => {
    //     if (done) return;
    //     done = true;

    //     const finalBuf = (off === expected) ? buf : buf.subarray(0, off);

    //     // Offload only for larger bodies to keep small-body RPS maximal.
    //     if (shouldOffload) {
    //       const pool = this._getPool();

    //       // Transfer the underlying ArrayBuffer to avoid copying.
    //       // Safe because we allocated slow for <poolSize, and for >=poolSize Node allocs standalone.
    //       pool.parseArrayBuffer(finalBuf.buffer, finalBuf.byteOffset, finalBuf.byteLength)
    //         .then((value) => {
    //           req.body = value;
    //           finishOk();
    //         })
    //         .catch((e) => {
    //           if (e && e.statusCode === 503) {
    //             // queue full => fail fast (or you can choose 503 here if desired)
    //             req.body = this.emptyObjectOnFail ? Object.create(null) : undefined;
    //             return finishOk();
    //           }
    //           finishErr(e);
    //         });

    //       return;
    //     }

    //     // Sync parse for small bodies (fastest for benchmarks)
    //     try {
    //       const str = finalBuf.toString("utf8");
    //       req.body = str ? JSON.parse(str) : (this.emptyObjectOnFail ? Object.create(null) : undefined);
    //       finishOk();
    //     } catch (e) {
    //       finishErr(e);
    //     }
    //   });

    //   raw.on("error", (e) => {
    //     if (done) return;
    //     done = true;
    //     finishErr(e);
    //   });

    //   return;
    // }

    // Unknown length (chunked): buffer chunks with maxBytes guard
    // We keep this simple; most JSON clients send content-length.
    const chunks = [];
    let bytes = 0;
    let done = false;

    raw.on("data", (chunk) => {
      if (done) return;

      bytes += chunk.length;
      if (bytes > this.maxBytes) {
        done = true;
        try { raw.destroy(); } catch (_) {}
        req.body = undefined;
        sendError(res, 413, "Payload Too Large");
        return;
      }

      chunks.push(chunk);
    });

    raw.on("end", () => {
      if (done) return;
      done = true;

      // Decide offload at the end (we now know size)
      const offload = bytes >= this.asyncThresholdBytes;

      if (offload) {
        // allocate standalone buffer so transfer is safe
        const b = (bytes < Buffer.poolSize) ? Buffer.allocUnsafeSlow(bytes) : Buffer.allocUnsafe(bytes);
        let o = 0;
        for (let i = 0; i < chunks.length; i++) {
          const c = chunks[i];
          c.copy(b, o);
          o += c.length;
        }

        const pool = this._getPool();
        pool.parseArrayBuffer(b.buffer, b.byteOffset, b.byteLength)
          .then((value) => {
            req.body = value;
            finishOk();
          })
          .catch((e) => {
            if (e && e.statusCode === 503) {
              req.body = this.emptyObjectOnFail ? Object.create(null) : undefined;
              return finishOk();
            }
            finishErr(e);
          });

        return;
      }

      // sync parse
            // sync parse
      try {
        const buf = bytes ? Buffer.concat(chunks, bytes) : EMPTY_BUFFER;
        const str = buf.length ? buf.toString("utf8") : "";

        if (!str) {
          req.body = this.emptyObjectOnFail ? Object.create(null) : undefined;
          return finishOk();
        }

        const cacheMap = this._cacheMap;
        const canCache = !!cacheMap && bytes <= this.cacheMaxBytes;

        if (canCache) {
          const cached = cacheMap.get(str);
          if (cached !== undefined) {
            req.body = cached;
            return finishOk();
          }
        }

        const val = JSON.parse(str);

        if (canCache) {
          if (this.cacheFreeze && val && typeof val === "object") Object.freeze(val);
          this._cachePut(str, val);
        }

        req.body = val;
        finishOk();
      } catch (e) {
        finishErr(e);
      }

    });

    raw.on("error", (e) => {
      if (done) return;
      done = true;
      finishErr(e);
    });
  }
}


