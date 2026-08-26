

"use strict";
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import crypto from "node:crypto";
import path from "node:path";
import * as __ns_timers from "node:timers";
import { EventEmitter } from "node:events";
import { pipeline } from "node:stream";
import { PassThrough, Readable } from "node:stream";


import { fileURLToPath } from "node:url";

// ESM-safe __filename/__dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);



const clearTimeoutSafe = __ns_timers.clearTimeout;// moved import for { pipeline }

const PATHS = {
  aesgcm: path.join(__dirname, "./decrypt/aesgcm.v1.js"),
  rsaHybrid: path.join(__dirname, "./decrypt/rsa-oaep.a256.v1.js"),
  envProvider: path.join(__dirname, "./providers/env/index.js"),
  memoryProvider: path.join(__dirname, "./providers/memory/index.js"),
  fileProvider: path.join(__dirname, "./providers/file/index.js"),
  errors: path.join(__dirname, "./decrypt/errors/index.js"),
  utils: path.join(__dirname, "./decrypt/utils/index.js"),
  cache: path.join(__dirname, "./decrypt/cache/index.js"),
};


 const Errors = await import(PATHS.errors);
const Util = await import(PATHS.utils);

function _tryRequire(...candidates) {
  for (const p of candidates) {
    try {
      return require(p);
    } catch {
      /* ignore */
    }
  }
  return null;
}

class DecryptorRegistry extends EventEmitter {
  constructor(opts = {}) {
    super();

    // Options with defaults
    this._options = {
      lruMax: typeof opts.lruMax === "number" ? opts.lruMax : 256,
      lruTtlMs: typeof opts.lruTtlMs === "number" ? opts.lruTtlMs : 300000,
      maxInputBytes: typeof opts.maxInputBytes === "number" ? opts.maxInputBytes : 8 * 1024 * 1024,
      logger: opts.logger || null,
      redact: typeof opts.redact === "function" ? opts.redact : (k) => /(key|passphrase|secret|cek)/i.test(k),
      dynamicCache: !!opts.dynamicCache,
      batchEvictEvents: !!opts.batchEvictEvents,
      traceMax: typeof opts.traceMax === "number" ? opts.traceMax : 32,
      latMax: typeof opts.latMax === "number" ? opts.latMax : 128,
    };

    // Legacy compatibility
    this.registry = new Map();
    this.cache = new Map();

    // New registry state
    this._decryptors = new Map();
    this._schemeIndex = new Map();
    this._providers = new Map();

    // LRU caches



// LRU caches
const mod = _tryRequire(PATHS.cache) || require(PATHS.cache);
const LRU = mod.default || mod;

this._evictBatch = [];

this._envCache = new LRU({
  max: this._options.lruMax,
  ttlMs: this._options.lruTtlMs,
  onEvict: (k) => {
    if (this._options.batchEvictEvents) {
      this._evictBatch.push({ kind: "envelope", k });
      if (this._evictBatch.length >= 10) {
        this.emit("cache:evict:batch", this._evictBatch);
        this._evictBatch = [];
      }
    } else {
      this.emit("cache:evict", { kind: "envelope", k });
    }
  },
});

  
    this._derivedKeyCache = new LRU({
      max: this._options.lruMax,
      ttlMs: this._options.lruTtlMs,
      onEvict: (k) => {
        if (this._options.batchEvictEvents) {
          this._evictBatch.push({ kind: "derivedKey", k });
          if (this._evictBatch.length >= 10) {
            this.emit("cache:evict:batch", this._evictBatch);
            this._evictBatch = [];
          }
        } else {
          this.emit("cache:evict", { kind: "derivedKey", k });
        }
      },
    });

    // Observability
    this._counters = Object.create(null);
    this._latencies = [];
    this._traces = [];
    this._hooks = null;

    // Built-in decryptors and providers
    const aesgcm = _tryRequire(PATHS.aesgcm);
    if (aesgcm && typeof aesgcm.name === "string") this.registerDecryptor(aesgcm);

    const rsaHybrid = _tryRequire(PATHS.rsaHybrid);
    if (rsaHybrid && typeof rsaHybrid.name === "string") this.registerDecryptor(rsaHybrid);

    const envProvider = _tryRequire(PATHS.envProvider);
    if (envProvider && typeof envProvider.getKey === "function") this.registerKeyProvider(envProvider);

    const memoryProvider = _tryRequire(PATHS.memoryProvider);
    if (memoryProvider && typeof memoryProvider.getKey === "function") this.registerKeyProvider(memoryProvider);

    const createFileProvider = _tryRequire(PATHS.fileProvider);
    if (typeof createFileProvider === "function") {
      const fpOpts = opts?.fileProvider || { roots: [process.cwd()], sizeCap: 1024 * 1024 };
      const fileProvider = createFileProvider(fpOpts);
      if (fileProvider && typeof fileProvider.getKey === "function") this.registerKeyProvider(fileProvider);
    }

    // Dynamic cache adjustment
    if (this._options.dynamicCache) {
      setInterval(() => {
        const mem = process.memoryUsage().heapUsed / 1024 / 1024;
        const newMax = mem > 100 ? Math.max(64, this._options.lruMax / 2) : this._options.lruMax;
        this._envCache.max = newMax;
        this._derivedKeyCache.max = newMax;
      }, 60000).unref();
    }
  }

  /**
   * Register a legacy decryptor
   * @param {string} name - Decryptor name
   * @param {Function} fn - Decryption function
   * @returns {this}
   */
  register(name, fn) {
    this.registry.set(name, fn);
    this._options.logger?.warn("Legacy decrypt API is deprecated; use registerDecryptor instead");
    this.emit("register:decryptor", { legacy: true, name });
    return this;
  }

  /**
   * Decrypt data with a registered decryptor
   * @param {string|Buffer|string} nameOrInput - Decryptor name (legacy) or input data
   * @param {Buffer|Object} dataOrOpts - Data (legacy) or options
   * @param {Object} [maybeOpts] - Options (legacy)
   * @param {number} [ttlMs=300000] - Cache TTL (legacy)
   * @returns {Promise<Buffer>} Decrypted data
   * @throws {Error|DecryptError|ParseError|KeyNotFoundError}
   */
  async decrypt(nameOrInput, dataOrOpts, maybeOpts, ttlMs = 300000) {
  //  const Errors = await import(PATHS.errors);
  //  const Util = await import(PATHS.utils);

    // Legacy path
    if (typeof nameOrInput === "string" && Buffer.isBuffer(dataOrOpts)) {
      this._options.logger?.warn("Legacy decrypt API is deprecated; use new decrypt(input, opts)");
      const name = nameOrInput;
      const data = dataOrOpts;
      const options = maybeOpts || {};
      const key = `${name}:${data.toString("base64")}`;
      const entry = this.cache.get(key);
      if (entry && Date.now() < entry.expires) {
        this.emit("cache:hit", { kind: "legacy" });
        return entry.plain;
      }
      const fn = this.registry.get(name);
      if (!fn) throw new Error(`Decryptor '${name}' not registered`);
      const plain = await fn(data, options);
      this.cache.set(key, { plain, expires: Date.now() + ttlMs });
      this.emit("cache:miss", { kind: "legacy" });
      return plain;
    }

    // New path
    const input = nameOrInput;
    const opts = dataOrOpts || {};
    if (Util.inputSize(input) > this._options.maxInputBytes) {
      throw new Errors.PolicyViolationError("MAX_INPUT", "Input exceeds maxInputBytes", {
        size: Util.inputSize(input),
        max: this._options.maxInputBytes,
      });
    }

    const started = Date.now();
    const trace = { id: Util.randId(), steps: [], started };

    try {
      trace.steps.push({ at: Date.now(), op: "parse:start" });
      const env = this.parse(input);
      trace.steps.push({ at: Date.now(), op: "parse:done", algo: env.algo });
      const scheme = env.algo.split(":")[0];

      let keyObj = opts.key;
      if (!keyObj) {
        const hint = opts.keyHint || env.keyId;
        keyObj = await this.getKey(hint, [scheme]);
      }
      trace.steps.push({ at: Date.now(), op: "key:done" });

      const d = this._decryptors.get(env.algo);
      if (!d) throw new Errors.ParseError("NO_DECRYPTOR", `No decryptor registered for algo ${env.algo}`);

      if (this._hooks?.beforeDecrypt) this._hooks.beforeDecrypt(env);
      this.emit("decrypt:start", { algo: env.algo });

      const keyForAlgo = d.deriveKey ? await d.deriveKey(env, keyObj, { cacheStore: this._derivedKeyCache }) : keyObj;

      const plain = await this._raceDeadline(d.decrypt(env, keyForAlgo, opts), opts);
      trace.steps.push({ at: Date.now(), op: "decrypt:done", bytes: Buffer.isBuffer(plain) ? plain.length : 0 });

      this._recordLatency(Date.now() - started);
      if (this._hooks?.afterDecrypt) this._hooks.afterDecrypt({ ok: true, bytes: plain.length });
      this.emit("decrypt:success", { algo: env.algo });
      this._bump(`dr_decrypt_total:${env.algo}`);

      this._traces.push(trace);
      if (this._traces.length > this._options.traceMax) this._traces.shift();

      return plain;
    } catch (e) {
      this._recordLatency(Date.now() - started);
      trace.error = { code: e.code || "DECRYPT", message: e.message || String(e) };
      this._traces.push(trace);
      if (this._traces.length > this._options.traceMax) this._traces.shift();
      this.emit("decrypt:error", { error: e.message || String(e) });
      this._bump(`dr_errors_total:${e.code || "DECRYPT"}`);
      throw new Errors.DecryptError("DECRYPT", "Decryption failed", { cause: e });
    }
  }

  /**
   * Create a decryption stream
   * @param {string|Buffer} input - Input data
   * @param {Object} opts - Options
   * @returns {PassThrough} Decryption stream
   * @throws {ParseError|TimeoutError}
   */
  decryptToStream(input, opts = {}) {
    const Errors = require(PATHS.errors);
   // moved import for { PassThrough, Readable }

    const env = this.parse(input);
    const scheme = env.algo.split(":")[0];
    const out = new PassThrough();
    let timer = null;

    const cleanup = () => {
      if (timer) {
        clearTimeoutSafe(timer);
        timer = null;
      }
      if (opts.signal) {
        opts.signal.removeEventListener("abort", onAbort);
      }
    };

    const onAbort = () => {
      cleanup();
      out.destroy(new Errors.TimeoutError("ABORT", "Operation aborted by signal"));
    };

    if (opts.signal?.aborted) {
      onAbort();
      return out;
    }
    if (opts.signal) {
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    const run = async () => {
      try {
        let keyObj = opts.key || (await this.getKey(opts.keyHint || env.keyId, [scheme]));
        const d = this._decryptors.get(env.algo);
        if (!d) {
          throw new Errors.ParseError("NO_DECRYPTOR", `No decryptor registered for algo ${env.algo}`);
        }
        if (d.deriveKey) {
          keyObj = await d.deriveKey(env, keyObj, { cacheStore: this._derivedKeyCache });
        }

        const dec = d.stream(env, keyObj, opts);
        const src = Readable.from([env.ciphertext]);

        const done = (err) => {
          cleanup();
          if (err) out.destroy(err);
        };

        if (opts.deadlineMs > 0) {
          timer = setTimeoutSafe(() => {
            const e = new Errors.TimeoutError("TIMEOUT", "Decryption timed out");
            src.destroy(e);
            dec.destroy(e);
            out.destroy(e);
          }, opts.deadlineMs).unref();
        }

        pipeline(src, dec, out, done);
        this.emit("decrypt:start", { algo: env.algo, streaming: true });
      } catch (e) {
        cleanup();
        out.destroy(e);
      }
    };
    setImmediate(run);
    return out;
  }

  /**
   * Register a decryptor
   * @param {Object} d - Decryptor object
   * @returns {this}
   * @throws {Error}
   */
  registerDecryptor(d) {
    if (typeof d !== "object" || !d.name || !d.version) {
      throw new Error("Invalid decryptor: missing name or version");
    }
    const algo = `${d.name}:${d.version}`;
    this._decryptors.set(algo, d);
    if (Array.isArray(d.schemes)) {
      for (const s of d.schemes) {
        if (!this._schemeIndex.has(s)) this._schemeIndex.set(s, new Set());
        this._schemeIndex.get(s).add(d);
      }
    }
    this.emit("register:decryptor", { legacy: false, algo, schemes: d.schemes || [] });
    return this;
  }

  /**
   * Unregister a decryptor
   * @param {string} name - Decryptor name
   * @param {string} [version] - Optional version
   * @returns {boolean} Success
   */
  unregisterDecryptor(name, version) {
    const algo = version ? `${name}:${version}` : null;
    if (!algo) {
      let removed = false;
      for (const [k, d] of this._decryptors) {
        if (k.startsWith(name + ":")) {
          this._decryptors.delete(k);
          if (Array.isArray(d.schemes)) {
            for (const s of d.schemes) {
              const set = this._schemeIndex.get(s);
              if (set) {
                set.delete(d);
                if (set.size === 0) this._schemeIndex.delete(s);
              }
            }
          }
          removed = true;
        }
      }
      if (removed) this.emit("unregister:decryptor", { name });
      return removed;
    }
    const d = this._decryptors.get(algo);
    if (!d) return false;
    this._decryptors.delete(algo);
    if (Array.isArray(d.schemes)) {
      for (const s of d.schemes) {
        const set = this._schemeIndex.get(s);
        if (set) {
          set.delete(d);
          if (set.size === 0) this._schemeIndex.delete(s);
        }
      }
    }
    this.emit("unregister:decryptor", { algo });
    return true;
  }

  /**
   * Register a key provider
   * @param {Object} p - Key provider
   * @returns {this}
   * @throws {Error}
   */
  registerKeyProvider(p) {
    if (typeof p !== "object" || !p.name || typeof p.getKey !== "function" || (p.schemes && !Array.isArray(p.schemes))) {
      throw new Error("Invalid key provider: missing name, getKey, or invalid schemes");
    }
    this._providers.set(p.name, p);
    this.emit("register:key", { provider: p.name, schemes: p.schemes?.slice(0) || [] });
    return this;
  }

  /**
   * Unregister a key provider
   * @param {string} name - Provider name
   * @returns {boolean} Success
   */
  unregisterKeyProvider(name) {
    const ok = this._providers.delete(name);
    if (ok) this.emit("unregister:key", { provider: name });
    return ok;
  }

  /**
   * Check if input can be handled
   * @param {string|Buffer} input - Input data
   * @returns {boolean}
   */
  canHandle(input) {
    const Util = require(PATHS.utils);
    if (Util.inputSize(input) > this._options.maxInputBytes) {
      return false;
    }
    for (const [, d] of this._decryptors) {
      try {
        if (d.canParse?.(input)) return true;
      } catch {
        /* ignore */
      }
    }
    return false;
  }

  /**
   * Parse input into an envelope
   * @param {string|Buffer} input - Input data
   * @returns {Object} Envelope
   * @throws {ParseError|PolicyViolationError}
   */
  parse(input) {
  //   const Errors = require(PATHS.errors);
  //  const Util = await import(PATHS.utils);
    const size = Util.inputSize(input);
    if (size > this._options.maxInputBytes) {
      throw new Errors.PolicyViolationError("MAX_INPUT", "Input exceeds maxInputBytes", { size, max: this._options.maxInputBytes });
    }
    const cached = this._envCache.get(Util.inputFingerprint(input));
    if (cached) {
      this.emit("cache:hit", { kind: "envelope" });
      return cached;
    }
    this.emit("cache:miss", { kind: "envelope" });
    let lastErr = null;
    for (const [, d] of this._decryptors) {
      try {
        if (d.canParse?.(input)) {
          this._hooks?.beforeParse?.(input);
          const env = d.parse(input);
          const norm = d.normalize ? d.normalize(env) : env;
          this._envCache.set(Util.inputFingerprint(input), norm);
          this._hooks?.afterParse?.(norm);
          this._bump(`dr_parse_total:${norm.algo.split(":")[0]}`);
          return norm;
        }
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    throw new Errors.ParseError("NO_MATCH", "No decryptor could parse input");
  }

  /**
   * Resolve a key for decryption
   * @param {string|Object} hint - Key hint
   * @param {string[]} schemes - Supported schemes
   * @returns {Promise<Object>} Key
   * @throws {KeyNotFoundError}
   */
  async getKey(hint, schemes) {
    const Errors = require(PATHS.errors);
    this.emit("key:resolve:start", this._redactCtx({ hint, schemes }));
    this._hooks?.beforeKey?.(hint);

    const candidates = [];
    for (const [, p] of this._providers) {
      if (!schemes || (p.schemes && p.schemes.some((s) => schemes.includes(s)))) {
        candidates.push(p);
      }
    }
    if (!candidates.length) {
      this._bump("dr_key_resolve_total:none");
      const err = new Errors.KeyNotFoundError("NO_PROVIDER", "No key provider available for requested schemes");
      this.emit("key:resolve:error", this._redactCtx({ code: err.code, message: err.message }));
      throw err;
    }

    let preferName = null;
    if (hint?.provider) preferName = hint.provider;
    else if (typeof hint === "string") {
      if (hint.startsWith("file:") || /\.pem$|\.key$/.test(hint)) preferName = "file";
    }
    const providers = preferName ? candidates.sort((a, b) => (a.name === preferName ? -1 : b.name === preferName ? 1 : 0)) : candidates;

    let lastErr = null;
    for (const p of providers) {
      try {
        const mappedHint = this._mapHintForProvider(hint, p);
        const key = await p.getKey(mappedHint);
        const fp = p.fingerprint ? p.fingerprint(key) : this._fingerprintKey(key);
        this._hooks?.afterKey?.({ provider: p.name, fp });
        this.emit("key:resolve:success", this._redactCtx({ provider: p.name, fingerprint: fp?.slice(0, 8) + "..." }));
        this._bump(`dr_key_resolve_total:${p.name}`);
        return key;
      } catch (e) {
        lastErr = e;
        this.emit("key:resolve:error", { provider: p.name, error: e.message || String(e) });
        this._bump(`dr_errors_total:${e.code || "KEY_RESOLVE"}`);
      }
    }

    throw new Errors.KeyNotFoundError("NO_KEY", "Key could not be resolved by any provider", { cause: lastErr });
  }

  /**
   * Get decryption stats
   * @returns {Object} Stats
   */
  stats() {
    return {
      decryptors: this._decryptors.size,
      providers: this._providers.size,
      caches: { envelopes: this._envCache.size || 0, derivedKeys: this._derivedKeyCache.size || 0 },
      counters: { ...this._counters },
      latencies: this._latencies.slice(0),
    };
  }

  /**
   * Explain decryption traces
   * @param {string} [id] - Trace ID
   * @returns {Object[]} Traces
   */
  explain(id) {
    return id ? this._traces.filter((t) => t.id === id).slice(0) : this._traces.slice(0);
  }

  /**
   * Pretty-print traces
   * @param {string} [id] - Trace ID
   * @returns {string} Formatted traces
   */
  explainPretty(id) {
    const traces = id ? this._traces.filter((t) => t.id === id) : this._traces.length ? [this._traces[this._traces.length - 1]] : [];
    if (!traces.length) return "no traces";
    const out = [];
    for (const t of traces) {
      const startISO = new Date(t.started).toISOString();
      out.push(`explain ${t.id} @ ${startISO}`);
      for (const s of t.steps) {
        const dt = (s.at || 0) - t.started;
        if (s.op === "parse:done") out.push(`  +${dt}ms parse → algo=${s.algo}`);
        else if (s.op === "key:done") out.push(`  +${dt}ms key: resolved`);
        else if (s.op === "decrypt:done") out.push(`  +${dt}ms decrypt: bytes=${s.bytes}`);
        else out.push(`  +${dt}ms ${s.op}`);
      }
      if (t.error) out.push(`  error: ${t.error.code} ${t.error.message}`);
    }
    return out.join("\n");
  }

  /**
   * Set hooks
   * @param {Object} h - Hooks
   * @returns {this}
   */
  hooks(h) {
    this._hooks = h;
    return this;
  }

  /**
   * Use a plugin
   * @param {Function} plugin - Plugin function
   * @param {Object} opts - Options
   * @returns {this}
   */
  use(plugin, opts) {
    if (typeof plugin === "function") {
      try {
        plugin(this, opts || {});
      } catch {
        /* ignore */
      }
    }
    return this;
  }

  /**
   * Race a promise with a deadline
   * @private
   */
  _raceDeadline(promise, opts) {
    const Errors = require(PATHS.errors);
    if (!opts || opts.deadlineMs < 10) return promise;

    return new Promise((resolve, reject) => {
      let timer = null;
      const onAbort = () => {
        cleanup();
        reject(new Errors.TimeoutError("ABORT", "Operation aborted by signal"));
      };

      if (opts.signal?.aborted) return onAbort();
      if (opts.signal) opts.signal.addEventListener("abort", onAbort, { once: true });

      timer = setTimeoutSafe(() => {
        cleanup();
        reject(new Errors.TimeoutError("TIMEOUT", "Decryption timed out"));
      }, opts.deadlineMs).unref();

      promise.then(
        (v) => {
          cleanup();
          resolve(v);
        },
        (e) => {
          cleanup();
          reject(e);
        }
      );

      function cleanup() {
        if (timer) clearTimeoutSafe(timer);
        if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
      }
    });
  }

  /**
   * Record latency
   * @private
   */
  _recordLatency(ms) {
    this._latencies.push(ms);
    if (this._latencies.length > this._options.latMax && this._latencies.length % 100 === 0) {
      this._latencies.splice(0, this._latencies.length - this._options.latMax);
    }
  }

  /**
   * Increment counter
   * @private
   */
  _bump(name) {
    this._counters[name] = (this._counters[name] || 0) + 1;
  }

  /**
   * Fingerprint a key
   * @private
   */
  _fingerprintKey(key) {
    try {
      let h;
      if (key?.type === "secret") {
        const raw = key.export();
        h = crypto.createHash("sha256").update(raw).digest("hex");
        raw.fill(0);
      } else if (key?.type === "private") {
        const der = key.export({ format: "der", type: "pkcs8" });
        h = crypto.createHash("sha256").update(der).digest("hex");
        der.fill(0);
      } else if (key?.type === "public") {
        const der = key.export({ format: "der", type: "spki" });
        h = crypto.createHash("sha256").update(der).digest("hex");
        der.fill(0);
      } else if (Buffer.isBuffer(key)) {
        h = crypto.createHash("sha256").update(key).digest("hex");
        key.fill(0);
      } else {
        h = "unknown";
      }
      return h;
    } catch {
      return "unknown";
    }
  }

  /**
   * Redact sensitive context
   * @private
   */
  _redactCtx(obj) {
    const out = {};
    for (const k of Object.keys(obj || {})) {
      out[k] = this._options.redact(k) ? "****" : obj[k];
    }
    return out;
  }

  /**
   * Map hint for provider
   * @private
   */
  _mapHintForProvider(hint, provider) {
    if (provider?.name === "file") {
      if (typeof hint === "string") return hint;
      return hint?.path || hint?.file || hint?.location || hint;
    }
    if (provider?.name === "env") {
      if (typeof hint === "string") return hint;
      return hint?.envVar || hint?.name || hint?.key || hint?.var || hint;
    }
    if (provider?.name === "memory") {
      if (typeof hint === "string") return hint;
      return hint?.id || hint;
    }
    return hint;
  }
}

export default DecryptorRegistry;
