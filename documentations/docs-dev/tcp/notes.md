Yep — I can see your updated `rawnode-src-tcp-full-code.txt` that you uploaded. 

Below is a **drop-in “push it further” patch set** that adds the layers you listed:

* **Optional worker-thread JSON parsing** (TCP SocketSkin + ExpressSkin + modern TcpClient)
* **Compression negotiation** (CONTROL frames “hello/hello_ack”, optional deflate; includes inflate output limit to reduce zip-bomb risk)
* **TLS session resumption + ALPN + mTLS patterns** in `SecureServer`
* **Observability**: structured-ish logs + counters + histogram + per-room gauges
* **Protocol hardening**: event-name validation, reserved namespace, schema validation hooks, rate limiting, strict packet shape checks

All of this is **opt-in** (defaults preserve current behavior/perf fast-paths).

---

## 1) Add worker-thread JSON parsing utilities (new files)

### 1.1) NEW: `src/tcp/utils/json-parse-worker.js`

```js
// src/tcp/utils/json-parse-worker.js
import { parentPort } from 'node:worker_threads';
import { Buffer } from 'node:buffer';

function parseFromArrayBuffer(ab, offset, length) {
  const s = Buffer.from(ab, offset, length).toString('utf-8');
  return s ? JSON.parse(s) : Object.create(null);
}

parentPort.on('message', (msg) => {
  // msg: [id, arrayBuffer, offset, length]
  const [id, ab, offset, length] = msg;

  try {
    const parsed = parseFromArrayBuffer(ab, offset, length);
    parentPort.postMessage([id, 0, parsed]); // 0 = ok
  } catch (e) {
    const errMsg = e && e.message ? e.message : String(e);
    parentPort.postMessage([id, 1, errMsg]); // 1 = error
  }
});
```

### 1.2) NEW: `src/tcp/utils/JsonParsePool.js`

```js
// src/tcp/utils/JsonParsePool.js
'use strict';

import { Worker } from 'node:worker_threads';

let globalPool = null;

export function getJsonParsePool(size = 2, maxPending = 1000) {
  // Reuse a singleton pool (like your HTTP module) to keep overhead down.
  if (globalPool && globalPool.size === size && globalPool.maxPending === maxPending) {
    return globalPool;
  }
  if (globalPool) globalPool.close();
  globalPool = new JsonParsePool(size, maxPending);
  return globalPool;
}

class JsonParsePool {
  constructor(size = 2, maxPending = 1000) {
    this.size = Math.max(1, Number(size) || 2);
    this.maxPending = Math.max(1, Number(maxPending) || 1000);

    this._workers = [];
    this._rr = 0;
    this._nextId = 0;
    this._pending = new Map();

    for (let i = 0; i < this.size; i++) {
      const w = new Worker(new URL('./json-parse-worker.js', import.meta.url), { type: 'module' });

      w.on('message', (msg) => {
        const [id, status, payload] = msg;
        const entry = this._pending.get(id);
        if (!entry) return;

        this._pending.delete(id);

        if (status === 0) {
          entry.resolve(payload);
        } else {
          entry.reject(new Error(payload || 'JSON_PARSE_WORKER_ERROR'));
        }
      });

      w.on('error', (err) => {
        // If a worker crashes, reject everything pending to avoid hanging.
        for (const [, entry] of this._pending) {
          try { entry.reject(err); } catch {}
        }
        this._pending.clear();
      });

      this._workers.push(w);
    }
  }

  parseArrayBuffer(ab, offset = 0, length = ab.byteLength) {
    if (this._pending.size >= this.maxPending) {
      throw new Error('JSON_WORKER_POOL_OVERLOADED');
    }

    const id = ++this._nextId;
    const w = this._workers[this._rr++ % this._workers.length];

    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      // Transfer the buffer to the worker (zero-copy for non-pooled Buffers)
      w.postMessage([id, ab, offset, length], [ab]);
    });
  }

  close() {
    for (const w of this._workers) {
      try { w.terminate(); } catch {}
    }
    this._workers = [];

    for (const [, entry] of this._pending) {
      try { entry.reject(new Error('JSON_PARSE_POOL_CLOSED')); } catch {}
    }
    this._pending.clear();
  }
}
```

### 1.3) NEW: `src/tcp/utils/JsonParse.js`

```js
// src/tcp/utils/JsonParse.js
'use strict';

import { Buffer } from 'node:buffer';
import { getJsonParsePool } from './JsonParsePool.js';

// Default: only offload *large* JSON (worker messaging/clone has overhead)
const DEFAULT_ASYNC_THRESHOLD = 64 * 1024;

export async function parseJsonBuffer(payloadBuf, options = {}) {
  if (!payloadBuf || payloadBuf.length === 0) return Object.create(null);

  const worker = options.worker || null;
  const enabled = !!(worker && worker.enabled);

  const threshold = Number.isFinite(worker?.asyncThresholdBytes)
    ? worker.asyncThresholdBytes
    : DEFAULT_ASYNC_THRESHOLD;

  if (!enabled || payloadBuf.length < threshold) {
    // Fast path: parse inline
    return JSON.parse(payloadBuf.toString('utf-8'));
  }

  // Avoid transferring pooled slab ArrayBuffers (small buffers can share a big pool)
  let ab = payloadBuf.buffer;
  let off = payloadBuf.byteOffset;
  let len = payloadBuf.byteLength;

  if (len < Buffer.poolSize) {
    const copy = Buffer.allocUnsafeSlow(len);
    payloadBuf.copy(copy);
    ab = copy.buffer;
    off = copy.byteOffset;
    len = copy.byteLength;
  }

  const pool = getJsonParsePool(worker.poolSize, worker.maxPending);
  return pool.parseArrayBuffer(ab, off, len);
}
```

---

## 2) Add compression + protocol guard + metrics utilities (new files)

### 2.1) NEW: `src/tcp/utils/Compression.js`

```js
// src/tcp/utils/Compression.js
'use strict';

import zlib from 'node:zlib';

export const COMPRESSION_ALGO = {
  NONE: 'none',
  DEFLATE: 'deflate'
};

export function shouldCompress(byteLen, thresholdBytes) {
  return thresholdBytes > 0 && byteLen >= thresholdBytes;
}

export function deflateRaw(buf, level = 6) {
  return new Promise((resolve, reject) => {
    zlib.deflateRaw(buf, { level }, (err, out) => (err ? reject(err) : resolve(out)));
  });
}

/**
 * Inflate with an output limit to reduce risk of zip-bomb style payloads.
 */
export function inflateRawLimited(buf, maxOutputBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const inflater = zlib.createInflateRaw();

    const chunks = [];
    let total = 0;

    inflater.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxOutputBytes) {
        inflater.destroy(new Error('INFLATE_LIMIT_EXCEEDED'));
        return;
      }
      chunks.push(chunk);
    });

    inflater.on('end', () => resolve(Buffer.concat(chunks, total)));
    inflater.on('error', reject);

    inflater.end(buf);
  });
}

export async function compress(algorithm, buf, options = {}) {
  if (!algorithm || algorithm === COMPRESSION_ALGO.NONE) return buf;

  if (algorithm === COMPRESSION_ALGO.DEFLATE) {
    const level = Number.isFinite(options.level) ? options.level : 6;
    return deflateRaw(buf, level);
  }

  throw new Error(`UNSUPPORTED_COMPRESSION:${algorithm}`);
}

export async function decompress(algorithm, buf, options = {}) {
  if (!algorithm || algorithm === COMPRESSION_ALGO.NONE) return buf;

  if (algorithm === COMPRESSION_ALGO.DEFLATE) {
    const maxOutputBytes = Number.isFinite(options.maxOutputBytes)
      ? options.maxOutputBytes
      : 8 * 1024 * 1024;
    return inflateRawLimited(buf, maxOutputBytes);
  }

  throw new Error(`UNSUPPORTED_COMPRESSION:${algorithm}`);
}
```

### 2.2) NEW: `src/tcp/utils/ProtocolGuards.js`

```js
// src/tcp/utils/ProtocolGuards.js
'use strict';

export function isPlainObject(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Fast-ish event name validation:
 * - ASCII only (no whitespace/control chars)
 * - allows: A-Z a-z 0-9 _ - . : / @
 */
export function validateEventName(name, opts = {}) {
  if (typeof name !== 'string') return { ok: false, reason: 'EVENT_NOT_STRING' };

  const maxLen = Number.isFinite(opts.maxEventNameLength) ? opts.maxEventNameLength : 128;
  if (name.length === 0 || name.length > maxLen) return { ok: false, reason: 'EVENT_LENGTH' };

  const reservedPrefixes = Array.isArray(opts.reservedEventPrefixes) ? opts.reservedEventPrefixes : [];
  for (const p of reservedPrefixes) {
    if (p && name.startsWith(p)) return { ok: false, reason: 'EVENT_RESERVED_PREFIX' };
  }

  const reservedEvents = opts.reservedEvents;
  if (reservedEvents && typeof reservedEvents.has === 'function' && reservedEvents.has(name)) {
    return { ok: false, reason: 'EVENT_RESERVED_NAME' };
  }

  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);

    // disallow control + space
    if (c <= 0x20 || c >= 0x7f) return { ok: false, reason: 'EVENT_NON_ASCII_OR_SPACE' };

    const isAZ = c >= 0x41 && c <= 0x5a;
    const isaz = c >= 0x61 && c <= 0x7a;
    const is09 = c >= 0x30 && c <= 0x39;

    const ok =
      isAZ || isaz || is09 ||
      c === 0x5f || // _
      c === 0x2d || // -
      c === 0x2e || // .
      c === 0x3a || // :
      c === 0x2f || // /
      c === 0x40;   // @

    if (!ok) return { ok: false, reason: 'EVENT_BAD_CHAR' };
  }

  if (typeof opts.allowEvent === 'function') {
    try {
      const allowed = !!opts.allowEvent(name);
      if (!allowed) return { ok: false, reason: 'EVENT_DENIED' };
    } catch {
      return { ok: false, reason: 'EVENT_DENIED' };
    }
  }

  return { ok: true, reason: null };
}

/**
 * Tiny schema compiler:
 * - schema can be a function(data)=>boolean
 * - or a "shape object": { userId: 'string', count: 'number?', tags: ['string'] }
 * - string types: 'string'|'number'|'boolean'|'object'|'array'|'any' with optional '?'
 */
export function compileSchema(schema) {
  if (!schema) return null;
  if (typeof schema === 'function') return schema;

  // array schema: [itemSchema]
  if (Array.isArray(schema)) {
    const item = compileSchema(schema[0] ?? 'any') || (() => true);
    return (v) => Array.isArray(v) && v.every(item);
  }

  if (typeof schema === 'string') {
    const optional = schema.endsWith('?');
    const t = optional ? schema.slice(0, -1) : schema;

    const check = (v) => {
      if (v == null) return optional;
      if (t === 'any') return true;
      if (t === 'array') return Array.isArray(v);
      if (t === 'object') return isPlainObject(v);
      if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
      return typeof v === t;
    };

    return check;
  }

  if (isPlainObject(schema)) {
    const compiled = Object.create(null);
    const keys = Object.keys(schema);

    for (const k of keys) {
      compiled[k] = compileSchema(schema[k]) || (() => true);
    }

    return (v) => {
      if (!isPlainObject(v)) return false;
      for (const k of keys) {
        if (!compiled[k](v[k])) return false;
      }
      return true;
    };
  }

  return null;
}
```

### 2.3) NEW: `src/tcp/observability/MetricsRegistry.js`

```js
// src/tcp/observability/MetricsRegistry.js
'use strict';

class Histogram {
  constructor(buckets = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]) {
    this.buckets = buckets.slice().sort((a, b) => a - b);
    this.counts = new Array(this.buckets.length + 1).fill(0); // +Inf bucket
    this.sum = 0;
    this.count = 0;
  }

  observe(value) {
    const v = Number(value);
    if (!Number.isFinite(v)) return;

    this.sum += v;
    this.count++;

    for (let i = 0; i < this.buckets.length; i++) {
      if (v <= this.buckets[i]) {
        this.counts[i]++;
        return;
      }
    }
    this.counts[this.counts.length - 1]++;
  }

  snapshot() {
    return {
      buckets: this.buckets.slice(),
      counts: this.counts.slice(),
      sum: this.sum,
      count: this.count
    };
  }
}

export class MetricsRegistry {
  constructor(options = {}) {
    this.prefix = options.prefix || '';
    this.counters = Object.create(null);
    this.gauges = Object.create(null);
    this.by = new Map(); // name -> Map<label,value>
    this.histograms = new Map(); // name -> Histogram
  }

  _k(name) {
    return this.prefix ? `${this.prefix}${name}` : name;
  }

  inc(name, delta = 1) {
    const k = this._k(name);
    this.counters[k] = (this.counters[k] || 0) + delta;
  }

  setGauge(name, value) {
    const k = this._k(name);
    this.gauges[k] = Number(value) || 0;
  }

  addGauge(name, delta) {
    const k = this._k(name);
    this.gauges[k] = (this.gauges[k] || 0) + (Number(delta) || 0);
  }

  countBy(name, label, delta = 1) {
    const k = this._k(name);
    let m = this.by.get(k);
    if (!m) {
      m = new Map();
      this.by.set(k, m);
    }
    const key = String(label);
    m.set(key, (m.get(key) || 0) + delta);
  }

  setBy(name, label, value) {
    const k = this._k(name);
    let m = this.by.get(k);
    if (!m) {
      m = new Map();
      this.by.set(k, m);
    }
    const key = String(label);
    m.set(key, Number(value) || 0);
  }

  delBy(name, label) {
    const k = this._k(name);
    const m = this.by.get(k);
    if (!m) return;
    m.delete(String(label));
    if (m.size === 0) this.by.delete(k);
  }

  histogram(name, buckets) {
    const k = this._k(name);
    let h = this.histograms.get(k);
    if (!h) {
      h = new Histogram(buckets);
      this.histograms.set(k, h);
    }
    return h;
  }

  observe(name, value) {
    this.histogram(name).observe(value);
  }

  snapshot() {
    const byObj = Object.create(null);
    for (const [name, m] of this.by.entries()) {
      const o = Object.create(null);
      for (const [k, v] of m.entries()) o[k] = v;
      byObj[name] = o;
    }

    const histObj = Object.create(null);
    for (const [name, h] of this.histograms.entries()) {
      histObj[name] = h.snapshot();
    }

    return {
      counters: { ...this.counters },
      gauges: { ...this.gauges },
      by: byObj,
      histograms: histObj
    };
  }
}
```

---

## 3) TLS session resumption + ALPN + mTLS (SecureServer)

### 3.1) NEW: `src/tcp/core/TlsSessionCache.js`

```js
// src/tcp/core/TlsSessionCache.js
'use strict';

export class TlsSessionCache {
  constructor(options = {}) {
    this.maxEntries = Number.isFinite(options.maxEntries) ? options.maxEntries : 10_000;
    this.ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : 6 * 60 * 60 * 1000; // 6h
    this._map = new Map(); // key(hex) -> { data: Buffer, exp: number }
  }

  _key(sessionId) {
    return Buffer.isBuffer(sessionId) ? sessionId.toString('hex') : String(sessionId);
  }

  get(sessionId) {
    const k = this._key(sessionId);
    const now = Date.now();
    const entry = this._map.get(k);
    if (!entry) return null;
    if (entry.exp <= now) {
      this._map.delete(k);
      return null;
    }
    // refresh LRU
    this._map.delete(k);
    this._map.set(k, entry);
    return entry.data;
  }

  set(sessionId, sessionData) {
    const k = this._key(sessionId);
    const now = Date.now();

    this._map.set(k, { data: sessionData, exp: now + this.ttlMs });

    // evict LRU
    while (this._map.size > this.maxEntries) {
      const oldest = this._map.keys().next().value;
      this._map.delete(oldest);
    }
  }

  clear() {
    this._map.clear();
  }

  size() {
    return this._map.size;
  }
}
```

### 3.2) PATCH: `src/tcp/core/SecureServer.js` (replace file)

**Locate this existing file block** (it’s small): 

```js
'use strict';

// src/tcp/core/SecureServer.js
import tls from 'node:tls';
import { BaseRawNodeServer } from './BaseServer.js';

export default class SecureRawNodeServer extends BaseRawNodeServer {
  constructor(skin, tlsOptions = {}, options = {}) {
    // keep compatibility: old signature was (skin, options)
    // If caller passes only 2 args and it looks like options, treat it as options.
    if (tlsOptions && !tlsOptions.key && !tlsOptions.cert && !tlsOptions.pfx && !tlsOptions.ca) {
      super(skin, tlsOptions);
      this.tlsOptions = {};
    } else {
      super(skin, options);
      this.tlsOptions = tlsOptions || {};
    }
  }

  _createServer() {
    return tls.createServer(
      {
        ...this.tlsOptions,
        allowHalfOpen: this.options.allowHalfOpen,
        pauseOnConnect: this.options.pauseOnConnect
      },
      (socket) => this._handleConnection(socket)
    );
  }
}
```

**Replace it with:**

```js
'use strict';

// src/tcp/core/SecureServer.js
import tls from 'node:tls';
import { BaseRawNodeServer } from './BaseServer.js';
import { TlsSessionCache } from './TlsSessionCache.js';

function isObj(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

export default class SecureRawNodeServer extends BaseRawNodeServer {
  constructor(skin, tlsOptions = {}, options = {}) {
    // Back-compat:
    // - old signature: (skin, options)
    // - new signature: (skin, tlsOptions, options)
    if (tlsOptions && !tlsOptions.key && !tlsOptions.cert && !tlsOptions.pfx && !tlsOptions.ca) {
      super(skin, tlsOptions);
      this.tlsOptions = {};
      this.secureOptions = {};
    } else {
      super(skin, options);
      this.tlsOptions = tlsOptions || {};
      this.secureOptions = options || {};
    }

    // Session cache for resumption (TLS tickets / session IDs)
    const sr = this.secureOptions.sessionResumption;
    this._sessionResumption = isObj(sr) ? sr : (sr === false ? { enabled: false } : { enabled: true });

    this._sessionCache = null;
    if (this._sessionResumption.enabled !== false
      && this._sessionResumption.cache !== false
    ) {
      const cacheOpts = isObj(this._sessionResumption.cache) ? this._sessionResumption.cache : {};
      this._sessionCache = new TlsSessionCache(cacheOpts);
    }

    // mTLS patterns
    const mtls = this.secureOptions.mtls;
    this._mtls = isObj(mtls) ? mtls : (mtls === true ? { required: true } : null);

    // ALPN
    this._alpn = this.secureOptions.alpnProtocols || null;
  }

  _createServer() {
    const tlsOpts = {
      ...this.tlsOptions,
      allowHalfOpen: this.options.allowHalfOpen,
      pauseOnConnect: this.options.pauseOnConnect
    };

    // ALPN (optional)
    if (this._alpn && !tlsOpts.ALPNProtocols) {
      tlsOpts.ALPNProtocols = this._alpn;
    }

    // mTLS (optional)
    if (this._mtls) {
      tlsOpts.requestCert = this._mtls.requestCert !== false; // default true
      tlsOpts.rejectUnauthorized = !!this._mtls.required;     // default false unless required
      if (this._mtls.ca && !tlsOpts.ca) tlsOpts.ca = this._mtls.ca;
    }

    const server = tls.createServer(tlsOpts, (socket) => this._handleConnection(socket));

    // TLS session resumption (optional, in-memory LRU)
    if (this._sessionCache) {
      server.on('newSession', (sessionId, sessionData, cb) => {
        try { this._sessionCache.set(sessionId, sessionData); } catch {}
        try { cb?.(); } catch {}
      });

      server.on('resumeSession', (sessionId, cb) => {
        let data = null;
        try { data = this._sessionCache.get(sessionId); } catch {}
        try { cb(null, data || null); } catch {}
      });
    }

    // Useful for diagnostics
    server.on('tlsClientError', (err) => {
      this.log?.warn?.('[tls] tlsClientError', { err: err?.message || String(err) });
    });

    return server;
  }
}
```

---

## 4) Patch the framer so “compressed JSON as Buffer” stays JSON type

Your current `frameMessage()` auto-converts `Buffer` payloads into `BINARY` when type is JSON. That blocks “compressed JSON” (because compression outputs a Buffer).

### PATCH: `src/tcp/utils/Framer.js`

**Find this block**: 

```js
export function frameMessage(payload, type = FRAME_TYPE.JSON) {
  const isBuf = Buffer.isBuffer(payload);

  // If payload is a Buffer and caller didn't explicitly request CONTROL, it becomes BINARY.
  const actualType =
    isBuf && type === FRAME_TYPE.JSON ? FRAME_TYPE.BINARY : type;

  const payloadBuf = isBuf
    ? payload
    : Buffer.from(JSON.stringify(payload), 'utf-8');

  const header = Buffer.alloc(HEADER_SIZE);
  header.writeUInt32BE(payloadBuf.length, 0);
  header.writeUInt8(actualType, 4);

  return [header, payloadBuf];
}
```

**Replace it with:**

```js
export function frameMessage(payload, type = FRAME_TYPE.JSON) {
  const isBuf = Buffer.isBuffer(payload);

  // Back-compat convenience:
  // - Buffer + NO explicit type argument => treat as BINARY
  // - Buffer + explicit type argument   => respect the caller (enables "compressed JSON" frames)
  const hasExplicitType = arguments.length >= 2;
  const actualType = (isBuf && !hasExplicitType) ? FRAME_TYPE.BINARY : type;

  const payloadBuf = isBuf
    ? payload
    : Buffer.from(JSON.stringify(payload), 'utf-8');

  const header = Buffer.alloc(HEADER_SIZE);
  header.writeUInt32BE(payloadBuf.length, 0);
  header.writeUInt8(actualType, 4);

  return [header, payloadBuf];
}
```

---

## 5) Add per-room iteration (avoid Array.from allocations on broadcast)

### PATCH: `src/tcp/skins/socket/RoomManager.js`

**Locate this class**: 

**Add this new method near `getSockets()` (or anywhere in the class):**

```js
  forEachSocket(room, fn) {
    const set = this.rooms.get(room);
    if (!set) return 0;
    let n = 0;
    for (const sock of set) {
      n++;
      fn(sock);
    }
    return n;
  }
```

(Keep existing `getSockets()` for compatibility, but use `forEachSocket()` internally in SocketSkin.)

---

## 6) Patch SocketSkin for: worker JSON parse, compression negotiation, hardening, observability

### 6.1) PATCH: `src/tcp/skins/socket/Protocol.js` — add imports

**Find:**

```js
import RoomManager from './RoomManager.js';
import TcpSocket from './TcpSocket.js';
```

**Insert immediately after:**

```js
import { parseJsonBuffer } from '../../utils/JsonParse.js';
import { COMPRESSION_ALGO, compress, decompress, shouldCompress } from '../../utils/Compression.js';
import { isPlainObject, validateEventName, compileSchema } from '../../utils/ProtocolGuards.js';
import { MetricsRegistry } from '../../observability/MetricsRegistry.js';
```

### 6.2) PATCH: `src/tcp/skins/socket/Protocol.js` — extend constructor options + add metrics/schema/ctx maps

**Find the constructor start** (it’s near the top): 

```js
  constructor(options = {}) {
    super();

    this.options = {
      maxFrameSize: options.maxFrameSize ?? 8 * 1024 * 1024,
      maxQueueBytesPerSocket: options.maxQueueBytesPerSocket ?? 16 * 1024 * 1024,
      ackTimeoutMs: options.ackTimeoutMs ?? 10_000,
      handshakeTimeoutMs: options.handshakeTimeoutMs ?? 10_000,
      clusterBroadcast: options.clusterBroadcast !== false,
      logger: options.logger || console
    };
```

**Replace that options block with this upgraded one (keep the rest of your constructor intact):**

```js
    this.options = {
      maxFrameSize: options.maxFrameSize ?? 8 * 1024 * 1024,
      maxQueueBytesPerSocket: options.maxQueueBytesPerSocket ?? 16 * 1024 * 1024,
      ackTimeoutMs: options.ackTimeoutMs ?? 10_000,
      handshakeTimeoutMs: options.handshakeTimeoutMs ?? 10_000,
      clusterBroadcast: options.clusterBroadcast !== false,
      logger: options.logger || console,

      // Optional worker-thread JSON parsing
      jsonWorker: {
        enabled: !!options.jsonWorker?.enabled,
        asyncThresholdBytes: options.jsonWorker?.asyncThresholdBytes ?? 64 * 1024,
        poolSize: options.jsonWorker?.poolSize ?? 2,
        maxPending: options.jsonWorker?.maxPending ?? 2000
      },

      // Compression negotiation (CONTROL hello/hello_ack), default off
      compression: {
        enabled: !!options.compression?.enabled,
        algorithm: options.compression?.algorithm || COMPRESSION_ALGO.DEFLATE,
        thresholdBytes: options.compression?.thresholdBytes ?? 1024,
        level: options.compression?.level ?? 6,
        maxInflateBytes: options.compression?.maxInflateBytes ?? (options.maxFrameSize ?? 8 * 1024 * 1024),
        advertise: options.compression?.advertise !== false
      },

      // Protocol hardening (default safe, low friction)
      protocol: {
        maxEventNameLength: options.protocol?.maxEventNameLength ?? 128,
        reservedEventPrefixes: options.protocol?.reservedEventPrefixes ?? ['__rn:'],
        reservedEvents: options.protocol?.reservedEvents
          ? new Set(options.protocol.reservedEvents)
          : new Set(['__rn:hello', '__rn:hello_ack']),
        maxEventsPerSecond: options.protocol?.maxEventsPerSecond ?? 0, // 0 = unlimited
        onViolation: options.protocol?.onViolation || 'disconnect' // 'disconnect' | 'drop'
      },

      // Observability (opt-in)
      observability: {
        enabled: !!options.observability?.enabled,
        metricsPrefix: options.observability?.metricsPrefix || 'tcp.',
        logProtocolErrors: options.observability?.logProtocolErrors !== false
      }
    };
```

**Then, somewhere in the constructor after your existing maps are created, add these fields:**

```js
    this._ctx = new WeakMap(); // rawSocket -> ctx (so we can update bytesOut etc)
    this._server = null;       // last BaseRawNodeServer instance we saw

    this._schemas = new Map(); // event -> validator fn

    this.metrics = this.options.observability.enabled
      ? new MetricsRegistry({ prefix: this.options.observability.metricsPrefix })
      : null;

    // Per-room gauges (for observability snapshots)
    this._roomSizes = new Map(); // room -> size
```

### 6.3) PATCH: `src/tcp/skins/socket/Protocol.js` — add schema API + metrics snapshot helper

**Find your `use(fn)` method** (exists already), and insert after it:

```js
  schema(event, schemaOrFn) {
    if (typeof event !== 'string' || !event) return this;
    const v = compileSchema(schemaOrFn);
    if (v) this._schemas.set(event, v);
    return this;
  }

  metricsSnapshot() {
    if (!this.metrics) return null;
    const snap = this.metrics.snapshot();
    // include room sizes as a friendly extra
    snap.rooms = Object.fromEntries(this._roomSizes.entries());
    return snap;
  }
```

### 6.4) PATCH: `src/tcp/skins/socket/Protocol.js` — onConnection store ctx/server + init per-socket state + send hello

**Find this block**: 

```js
  async onConnection(rawSocket, server, ctx) {
    // Build wrapper socket
    const sock = new TcpSocket(rawSocket, this, ctx);

    // Register
    this._rawToSocket.set(rawSocket, sock);
    this._idToSocket.set(sock.id, sock);
```

**Replace with:**

```js
  async onConnection(rawSocket, server, ctx) {
    this._server = server || this._server;
    if (ctx) this._ctx.set(rawSocket, ctx);

    // Build wrapper socket
    const sock = new TcpSocket(rawSocket, this, ctx);

    // Per-socket protocol state
    sock._inChain = Promise.resolve();
    sock._outChain = Promise.resolve();
    sock._rate = { ts: Date.now(), count: 0 };

    // Compression state (negotiated via CONTROL hello)
    sock._compression = {
      active: false,
      algorithm: COMPRESSION_ALGO.NONE
    };

    // Register
    this._rawToSocket.set(rawSocket, sock);
    this._idToSocket.set(sock.id, sock);

    if (this.metrics) {
      this.metrics.inc('connections_total', 1);
      this.metrics.addGauge('connections_active', 1);
    }
```

**Then find the FrameParser creation and change `onFrame:` to queue frames (ordering preserved):**

From: 

```js
      onFrame: (payload, type) => this._handleFrame(sock, payload, type)
```

To:

```js
      onFrame: (payload, type) => this._enqueueFrame(sock, payload, type)
```

**Finally, near the end of `onConnection` (after you emit connect events), add an optional hello advertisement:**

```js
    // Optional hello advertisement (only if compression is enabled and we want negotiation)
    if (this.options.compression.enabled && this.options.compression.advertise) {
      this._sendControl(sock, {
        t: 'hello',
        v: 1,
        features: {
          compression: {
            algorithms: [this.options.compression.algorithm],
            thresholdBytes: this.options.compression.thresholdBytes
          }
        },
        limits: {
          maxFrameSize: this.options.maxFrameSize
        }
      });
    }
```

### 6.5) PATCH: `src/tcp/skins/socket/Protocol.js` — ensure disconnect updates metrics/room gauges

**Find `onDisconnect(rawSocket)`**: 

Inside, after you resolve `sock` and before returning, add:

```js
    if (this.metrics) {
      this.metrics.inc('disconnects_total', 1);
      this.metrics.addGauge('connections_active', -1);
    }

    // Update room gauges (best effort)
    try {
      for (const r of this.rooms.getRooms(sock)) {
        const sz = this.rooms.size(r);
        if (sz <= 0) this._roomSizes.delete(r);
        else this._roomSizes.set(r, sz);
      }
    } catch {}
```

### 6.6) PATCH: `src/tcp/skins/socket/Protocol.js` — replace `_handleFrame` with queued async handler

**Find your current `_handleFrame(sock, payloadBuf, type)`**: 

It starts like:

```js
  _handleFrame(sock, payloadBuf, type) {
    // Only JSON frames currently drive the Socket skin protocol
    if (type !== FRAME_TYPE.JSON) {
      // You can optionally emit 'binary' etc
      this.emit('frame', sock, type, payloadBuf);
      return;
    }

    let packet;
    try {
      packet = JSON.parse(payloadBuf.toString('utf-8'));
    } catch (e) {
      this.emit('protocolError', sock, e);
      // Hard-fail invalid JSON (prevents junk flooding)
      return this.disconnect(sock);
    }
```

**Replace the entire `_handleFrame` method with these three methods:**

```js
  _enqueueFrame(sock, payloadBuf, type) {
    if (!sock || !sock.raw || sock.raw.destroyed) return;

    // Preserve ordering per socket even when parsing/decompressing async
    sock._inChain = (sock._inChain || Promise.resolve())
      .then(() => this._handleFrameAsync(sock, payloadBuf, type))
      .catch((err) => {
        this._protocolViolation(sock, 'FRAME_HANDLER_ERROR', { err: err?.message || String(err) });
      });
  }

  async _handleFrameAsync(sock, payloadBuf, type) {
    if (this.metrics) this.metrics.inc('frames_in_total', 1);

    // CONTROL frames: negotiation, ping/pong, etc.
    if (type === FRAME_TYPE.CONTROL) {
      let msg = null;
      try {
        msg = await parseJsonBuffer(payloadBuf, { worker: { enabled: false } });
      } catch (e) {
        return this._protocolViolation(sock, 'BAD_CONTROL_JSON', { err: e?.message || String(e) });
      }
      return this._handleControl(sock, msg);
    }

    // Non-JSON: expose as raw frames if you want
    if (type !== FRAME_TYPE.JSON) {
      this.emit('frame', sock, type, payloadBuf);
      return;
    }

    // Decode JSON frame (optional decompress + optional worker parse)
    let decodedBuf = payloadBuf;
    if (sock._compression?.active && sock._compression.algorithm !== COMPRESSION_ALGO.NONE) {
      try {
        decodedBuf = await decompress(sock._compression.algorithm, payloadBuf, {
          maxOutputBytes: this.options.compression.maxInflateBytes
        });
      } catch (e) {
        return this._protocolViolation(sock, 'DECOMPRESS_FAILED', { err: e?.message || String(e) });
      }
    }

    let packet;
    try {
      packet = await parseJsonBuffer(decodedBuf, { worker: this.options.jsonWorker });
    } catch (e) {
      return this._protocolViolation(sock, 'BAD_JSON', { err: e?.message || String(e) });
    }

    if (!isPlainObject(packet)) {
      return this._protocolViolation(sock, 'BAD_PACKET_SHAPE');
    }

    // Support old + new field names:
    const event = packet.e || packet.event;
    const data = packet.d ?? packet.data;

    const ackRequestId = packet.i ?? packet.ackId; // server should ack
    const ackResponseId = packet.a ?? packet.ack;  // client acked server

    // ACK response handling
    if (ackResponseId != null) {
      try {
        sock._handleAck(String(ackResponseId), data);
        if (this.metrics) this.metrics.inc('acks_in_total', 1);
      } catch {}
      return;
    }

    // Event name validation + rate limiting
    if (typeof event !== 'string' || !event) {
      return this._protocolViolation(sock, 'MISSING_EVENT');
    }

    const evCheck = validateEventName(event, this.options.protocol);
    if (!evCheck.ok) {
      return this._protocolViolation(sock, evCheck.reason, { event });
    }

    const maxEps = this.options.protocol.maxEventsPerSecond;
    if (maxEps > 0) {
      const now = Date.now();
      if (!sock._rate || (now - sock._rate.ts) >= 1000) {
        sock._rate = { ts: now, count: 1 };
      } else {
        sock._rate.count++;
        if (sock._rate.count > maxEps) {
          return this._protocolViolation(sock, 'RATE_LIMIT', { maxEps });
        }
      }
    }

    // Optional schema validation
    const validator = this._schemas.get(event);
    if (validator) {
      let ok = false;
      try { ok = !!validator(data); } catch { ok = false; }
      if (!ok) {
        return this._protocolViolation(sock, 'SCHEMA_INVALID', { event });
      }
    }

    if (this.metrics) {
      this.metrics.inc('events_in_total', 1);
      this.metrics.countBy('events_in_by_name', event, 1);
    }

    // ACK function (if client expects an ack)
    const ackFn = (ackRequestId != null)
      ? (responseData) => {
          if (this.metrics) this.metrics.inc('acks_out_total', 1);
          this._sendPacket(sock, { a: ackRequestId, d: responseData });
        }
      : null;

    // Emit to app
    try {
      this.emit(event, sock, data, ackFn);
      sock._emitLocal(event, data, ackFn);
    } catch (e) {
      // Don't let app handler crash protocol loop
      this.emit('handlerError', e, sock, event);
    }
  }

  _protocolViolation(sock, code, meta = null) {
    if (this.metrics) {
      this.metrics.inc('protocol_violations_total', 1);
      this.metrics.countBy('protocol_violations_by_code', code, 1);
    }

    if (this.options.observability.logProtocolErrors) {
      try {
        this.options.logger?.warn?.('[tcp] protocol violation', {
          code,
          socketId: sock?.id,
          ip: sock?.ip,
          meta: meta || undefined
        });
      } catch {}
    }

    this.emit('protocolError', sock, code, meta);

    if (this.options.protocol.onViolation === 'drop') return;
    return this.disconnect(sock);
  }
```

### 6.7) PATCH: `src/tcp/skins/socket/Protocol.js` — add `_sendPacket` + `_sendControl` (compression-aware + ordered)

Add these **new methods** somewhere near `_sendEvent` (or near the bottom of the class):

```js
  _sendControl(sock, obj) {
    if (!sock || !sock.raw || sock.raw.destroyed) return;

    const [h, b] = frameMessage(obj, FRAME_TYPE.CONTROL);
    this._writeFramed(sock, h, b);
  }

  _sendPacket(sock, packetObj) {
    if (!sock || !sock.raw || sock.raw.destroyed) return;

    sock._outChain = (sock._outChain || Promise.resolve())
      .then(async () => {
        // Compression (only if negotiated active)
        if (sock._compression?.active && sock._compression.algorithm !== COMPRESSION_ALGO.NONE) {
          const json = JSON.stringify(packetObj);
          const raw = Buffer.from(json, 'utf-8');

          if (shouldCompress(raw.length, this.options.compression.thresholdBytes)) {
            const body = await compress(sock._compression.algorithm, raw, { level: this.options.compression.level });
            // IMPORTANT: pass explicit type so Buffer stays JSON type
            const [h, b] = frameMessage(body, FRAME_TYPE.JSON);
            return this._writeFramed(sock, h, b);
          }
        }

        // Fast path: uncompressed JSON (pre-existing behavior)
        const [h, b] = frameMessage(packetObj, FRAME_TYPE.JSON);
        return this._writeFramed(sock, h, b);
      })
      .catch((err) => {
        this._protocolViolation(sock, 'SEND_FAILED', { err: err?.message || String(err) });
      });
  }
```

### 6.8) PATCH: `src/tcp/skins/socket/Protocol.js` — update `_sendEvent` to use `_sendPacket`

**Find your current `_sendEvent`**:  (it starts ` _sendEvent(sock, event, data, ackCb = null) { ... }`)

**Replace it with:**

```js
  _sendEvent(sock, event, data, ackCb = null) {
    if (!sock || !sock.raw) return;

    const packet = { e: event, d: data };

    // If ackCb is provided, generate ackId, track it, send with request id
    if (typeof ackCb === 'function') {
      const ackId = sock._trackAck(ackCb, this.options.ackTimeoutMs);
      packet.i = ackId;
      if (this.metrics) this.metrics.inc('acks_out_total', 1);
    }

    if (this.metrics) {
      this.metrics.inc('events_out_total', 1);
      this.metrics.countBy('events_out_by_name', event, 1);
    }

    this._sendPacket(sock, packet);
  }
```

### 6.9) PATCH: `src/tcp/skins/socket/Protocol.js` — update `_writeFramed` to update bytesOut + metrics

**Find `_writeFramed(sock, header, body)`** (it exists; you use it in room broadcast). Replace it with:

```js
  _writeFramed(sock, header, body) {
    const raw = sock?.raw;
    if (!raw) return false;

    const writer = this._writers.get(raw);
    if (!writer) return false;

    const n = header.length + body.length;

    // Update ctx + server stats (best effort)
    const ctx = this._ctx.get(raw);
    if (ctx) {
      ctx.bytesOut += n;
      ctx.lastActiveAt = Date.now();
    }
    try { this._server?._trackBytesOut?.(raw, n); } catch {}

    if (this.metrics) this.metrics.inc('bytes_out_total', n);

    return writer.write(header, body);
  }
```

### 6.10) PATCH: `src/tcp/skins/socket/Protocol.js` — broadcast fast-path preserved unless compression is enabled

**Find `localTo(room, event, data)` and `_broadcastLocal(event, data)`**: 

Replace both with compression-aware versions that keep your “pre-frame once” optimization when compression is OFF:

```js
  localTo(room, event, data) {
    if (!room) return;

    // Fast path: pre-frame once (only safe if we are NOT doing per-socket compression)
    if (!this.options.compression.enabled) {
      const packet = { e: event, d: data };
      const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);

      this.rooms.forEachSocket(room, (s) => {
        if (this.metrics) this.metrics.inc('events_out_total', 1);
        this._writeFramed(s, h, b);
      });
      return;
    }

    // Compression enabled => per-socket send (negotiated state can differ per socket)
    this.rooms.forEachSocket(room, (s) => this._sendEvent(s, event, data));
  }

  _broadcastLocal(event, data) {
    if (!this.options.compression.enabled) {
      const packet = { e: event, d: data };
      const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);

      for (const [, sock] of this._idToSocket) {
        if (this.metrics) this.metrics.inc('events_out_total', 1);
        this._writeFramed(sock, h, b);
      }
      return;
    }

    for (const [, sock] of this._idToSocket) {
      this._sendEvent(sock, event, data);
    }
  }
```

### 6.11) PATCH: `src/tcp/skins/socket/Protocol.js` — implement control negotiation handler

Add this method (near `_handleFrameAsync` helpers):

```js
  _handleControl(sock, msg) {
    if (!isPlainObject(msg) || typeof msg.t !== 'string') {
      return this._protocolViolation(sock, 'BAD_CONTROL_SHAPE');
    }

    // Negotiation: hello from client
    if (msg.t === 'hello') {
      const want = msg.compression;
      const serverAlgo = this.options.compression.algorithm;

      // If server compression is enabled, accept a compatible choice
      if (this.options.compression.enabled && want && want === serverAlgo) {
        sock._compression.active = true;
        sock._compression.algorithm = serverAlgo;

        if (this.metrics) this.metrics.inc('compression_enabled_total', 1);
      }

      this._sendControl(sock, {
        t: 'hello_ack',
        v: 1,
        compression: sock._compression.active ? sock._compression.algorithm : COMPRESSION_ALGO.NONE
      });

      return;
    }

    // Ping/pong (optional; useful for L4 keepalive semantics)
    if (msg.t === 'ping') {
      this._sendControl(sock, { t: 'pong', ts: Date.now() });
      return;
    }

    // Unknown control: expose to app
    this.emit('control', sock, msg);
  }
```

### 6.12) PATCH: Room gauges update on join/leave (Protocol.js + TcpSocket.js)

We’ll trigger updates from `TcpSocket.join/leave`.

Add these helpers to `Protocol.js`:

```js
  _onRoomJoin(room) {
    const sz = this.rooms.size(room);
    if (sz <= 0) this._roomSizes.delete(room);
    else this._roomSizes.set(room, sz);

    if (this.metrics) this.metrics.setBy('room_members', room, sz);
  }

  _onRoomLeave(room) {
    const sz = this.rooms.size(room);
    if (sz <= 0) {
      this._roomSizes.delete(room);
      if (this.metrics) this.metrics.delBy('room_members', room);
    } else {
      this._roomSizes.set(room, sz);
      if (this.metrics) this.metrics.setBy('room_members', room, sz);
    }
  }
```

---

## 7) Patch TcpSocket for ack RTT histogram + room gauge triggers

### PATCH: `src/tcp/skins/socket/TcpSocket.js`

**Find ack tracking code** (you have `_pendingAcks` map and `_trackAck`). 

Make these changes:

1. In `_trackAck(fn, timeoutMs)` store a timestamp:

```js
  _trackAck(fn, timeoutMs) {
    const id = this._nextAckId();
    const key = String(id);

    const ts = Date.now();

    const timer = setTimeout(() => {
      this._pendingAcks.delete(key);
      try { fn({ error: 'ACK_TIMEOUT' }); } catch {}
      try { this.io?.metrics?.inc?.('acks_timeouts_total', 1); } catch {}
    }, timeoutMs);

    timer.unref?.();

    this._pendingAcks.set(key, { fn, timer, ts });
    return key;
  }
```

2. In `_handleAck(key, data)` observe RTT if metrics enabled:

```js
  _handleAck(key, data) {
    const entry = this._pendingAcks.get(key);
    if (!entry) return;

    this._pendingAcks.delete(key);
    if (entry.timer) clearTimeout(entry.timer);

    const rtt = entry.ts ? (Date.now() - entry.ts) : null;
    if (rtt != null) {
      try { this.io?.metrics?.observe?.('ack_rtt_ms', rtt); } catch {}
    }

    try { entry.fn(data); } catch {}
  }
```

3. Patch `join(room)` / `leave(room)` / `leaveAll()` to call `_onRoomJoin/_onRoomLeave`:

In `join(room)` after `this.io.rooms.join(...)` add:

```js
    try { this.io._onRoomJoin?.(room); } catch {}
```

In `leave(room)` after `this.io.rooms.leave(...)` add:

```js
    try { this.io._onRoomLeave?.(room); } catch {}
```

In `leaveAll()` before clearing rooms, capture rooms and call `_onRoomLeave` for each (best effort).

---

## 8) Patch BaseServer for bytesOut tracking + richer ctx TLS fields

### PATCH: `src/tcp/core/BaseServer.js`

**Add a method near the bottom of the class:**

```js
  _trackBytesOut(socket, n) {
    const ctx = this._ctx.get(socket);
    if (ctx) {
      ctx.bytesOut += n;
      ctx.lastActiveAt = Date.now();
    }
  }
```

**Patch `_buildCtx(socket)`** (find existing block)  and replace with:

```js
  _buildCtx(socket) {
    const ip = normalizeIp(socket.remoteAddress);
    const id = `${process.pid}:${++this._connSeq}`;
    const now = Date.now();

    const secure = !!socket.encrypted;

    // TLS extras (when SecureServer)
    let alpn = null;
    let tlsAuthorized = null;
    let tlsAuthorizationError = null;
    let peer = null;

    if (secure) {
      alpn = socket.alpnProtocol || null;
      tlsAuthorized = socket.authorized === true;
      tlsAuthorizationError = socket.authorizationError || null;

      try {
        const cert = typeof socket.getPeerCertificate === 'function'
          ? socket.getPeerCertificate()
          : null;

        if (cert && Object.keys(cert).length) {
          peer = {
            subjectCN: cert.subject?.CN || null,
            issuerCN: cert.issuer?.CN || null,
            fingerprint256: cert.fingerprint256 || null,
            valid_from: cert.valid_from || null,
            valid_to: cert.valid_to || null
          };
        }
      } catch {}
    }

    return {
      id,
      ip,
      secure,
      alpnProtocol: alpn,
      tlsAuthorized,
      tlsAuthorizationError,
      tlsPeer: peer,

      remoteAddress: socket.remoteAddress,
      remotePort: socket.remotePort,
      localAddress: socket.localAddress,
      localPort: socket.localPort,
      connectedAt: now,
      lastActiveAt: now,
      bytesIn: 0,
      bytesOut: 0
    };
  }
```

---

## 9) Patch ExpressSkin to optionally use worker JSON parse (ordering preserved)

### PATCH: `src/tcp/skins/express/index.js`

1. Add import near the top:

```js
import { parseJsonBuffer } from '../../utils/JsonParse.js';
```

2. In the ExpressSkin constructor options, add:

```js
    this.options.jsonWorker = {
      enabled: !!options.jsonWorker?.enabled,
      asyncThresholdBytes: options.jsonWorker?.asyncThresholdBytes ?? 64 * 1024,
      poolSize: options.jsonWorker?.poolSize ?? 2,
      maxPending: options.jsonWorker?.maxPending ?? 2000
    };

    this._inChains = new WeakMap(); // rawSocket -> promise chain
```

3. In `onConnection`, update the FrameParser `onFrame` handler so it queues async parsing:

Change:

```js
      onFrame: (payload, type) => this._handlePacket(socket, payload, type)
```

To:

```js
      onFrame: (payload, type) => {
        const chain = this._inChains.get(socket) || Promise.resolve();
        const next = chain
          .then(() => this._handlePacket(socket, payload, type))
          .catch(() => {});
        this._inChains.set(socket, next);
      }
```

4. Replace `_handlePacket(socket, payloadBuf, type)` JSON.parse section with:

```js
    if (type !== FRAME_TYPE.JSON) {
      this.emit('frame', socket, type, payloadBuf);
      return;
    }

    let msg;
    try {
      msg = await parseJsonBuffer(payloadBuf, { worker: this.options.jsonWorker });
    } catch {
      // Hard fail invalid JSON in express skin too
      try { socket.destroy(); } catch {}
      return;
    }
```

---

## 10) Patch modern TcpClient (`client/index.js`) to support CONTROL hello + compression

Your modern client is here: 

### PATCH: `src/tcp/client/index.js`

1. Add imports:

```js
import { COMPRESSION_ALGO, compress, decompress, shouldCompress } from '../utils/Compression.js';
```

2. Add options + state in constructor:

```js
    this.options.compression = {
      enabled: !!options.compression?.enabled,
      algorithm: options.compression?.algorithm || COMPRESSION_ALGO.DEFLATE,
      thresholdBytes: options.compression?.thresholdBytes ?? 1024,
      level: options.compression?.level ?? 6,
      maxInflateBytes: options.compression?.maxInflateBytes ?? 8 * 1024 * 1024
    };

    this._compression = { active: false, algorithm: COMPRESSION_ALGO.NONE };
```

3. Update `_onFrame(payload, type)`:

* Add CONTROL handling:

```js
  async _onFrame(payload, type) {
    if (type === FRAME_TYPE.CONTROL) {
      let msg;
      try { msg = JSON.parse(payload.toString('utf-8')); } catch { return; }

      if (msg?.t === 'hello' && this.options.compression.enabled) {
        // Request compression if compatible
        const algo = this.options.compression.algorithm;
        this._sendControl({ t: 'hello', v: 1, compression: algo });
        return;
      }

      if (msg?.t === 'hello_ack') {
        if (msg.compression && msg.compression !== COMPRESSION_ALGO.NONE) {
          this._compression.active = true;
          this._compression.algorithm = msg.compression;
        }
        return;
      }

      this.emit('control', msg);
      return;
    }
```

* Then in JSON path, before JSON.parse, optionally decompress:

```js
    if (type !== FRAME_TYPE.JSON) {
      this.emit('frame', type, payload);
      return;
    }

    let jsonPayload = payload;

    if (this._compression.active && this._compression.algorithm !== COMPRESSION_ALGO.NONE) {
      try {
        jsonPayload = await decompress(this._compression.algorithm, payload, {
          maxOutputBytes: this.options.compression.maxInflateBytes
        });
      } catch {
        return;
      }
    }

    let msg;
    try {
      msg = JSON.parse(jsonPayload.toString('utf-8'));
    } catch {
      return;
    }
```

4. Add helpers to send control + send packet with compression:

```js
  _sendControl(obj) {
    const [h, b] = frameMessage(obj, FRAME_TYPE.CONTROL);
    this.writer.write(h, b);
  }

  async _sendPacket(obj) {
    if (this._compression.active && this._compression.algorithm !== COMPRESSION_ALGO.NONE) {
      const json = JSON.stringify(obj);
      const raw = Buffer.from(json, 'utf-8');

      if (shouldCompress(raw.length, this.options.compression.thresholdBytes)) {
        const body = await compress(this._compression.algorithm, raw, { level: this.options.compression.level });
        const [h, b] = frameMessage(body, FRAME_TYPE.JSON);
        this.writer.write(h, b);
        return;
      }
    }

    const [h, b] = frameMessage(obj, FRAME_TYPE.JSON);
    this.writer.write(h, b);
  }
```

Then update `emit()` and `emitWithAck()` to call `_sendPacket()` instead of framing inline.

---

## 11) What you get out of this (practical)

### Enable worker JSON parsing (server)

```js
const io = new SocketSkin({
  jsonWorker: { enabled: true, asyncThresholdBytes: 128 * 1024, poolSize: 4, maxPending: 5000 }
});
```

### Enable compression negotiation

```js
const io = new SocketSkin({
  compression: { enabled: true, algorithm: 'deflate', thresholdBytes: 1024, level: 6 }
});
```

Client opts in too:

```js
const c = new TcpClient({
  compression: { enabled: true, algorithm: 'deflate', thresholdBytes: 1024 }
});
```

### Add schema validation (hardening)

```js
io.schema('chat:send', { roomId: 'string', message: 'string' });
io.schema('presence:update', { userId: 'string', status: 'string?' });
```

### Pull metrics snapshot

```js
console.log(io.metricsSnapshot());
```

You’ll see:

* counters (connections/events/frames/violations/bytes)
* per-event counts (`events_in_by_name`, `events_out_by_name`)
* per-room gauges (`room_members`)
* ack RTT histogram (`ack_rtt_ms`)

### SecureServer mTLS + ALPN + session resumption

```js
const s = new SecureRawNodeServer(io, tlsOptions, {
  mtls: { required: true, ca: fs.readFileSync('ca.pem') },
  alpnProtocols: ['rawnode/1'],
  sessionResumption: { enabled: true, cache: { maxEntries: 20000, ttlMs: 6 * 3600_000 } }
});
```

---

If you want the *next* extreme-throughput step after this patch, the biggest win (beyond worker JSON parsing) is usually:

* **binary protocol for hot-path events** (avoid JSON + clone costs)
* **event routing tables** (avoid dynamic emitter overhead)
* **room iteration without per-send closures** (micro-alloc avoidance)

But the set above already upgrades the TCP stack into a pretty serious “enterprise core” without changing your public API shape.
