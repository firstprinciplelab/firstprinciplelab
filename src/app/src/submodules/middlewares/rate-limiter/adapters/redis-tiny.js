"use strict";
import net from "net";


// src/submodules/middleware/rate-limiter/adapters/redis-tiny.js

/**
 * TinyRedisAdapter
 * - Zero-dependency Redis client over net sockets.
 * - Provides get/put/incrWithTTL for RateLimiter adapters.
 * - Stores bucket state as JSON (GET/SET PX).
 * - Uses EVAL for atomic INCRBY + PEXPIRE (single round-trip).
 *
 * NOTE: This is a minimal client intended for rate-limit storage only.
 */
// moved import for net

function respEncode(args) {
  // RESP array: *N\r\n$len\r\narg\r\n...
  let out = `*${args.length}\r\n`;
  for (const a of args) {
    const s = Buffer.isBuffer(a) ? a.toString("utf8") : String(a);
    out += `$${Buffer.byteLength(s)}\r\n${s}\r\n`;
  }
  return Buffer.from(out, "utf8");
}

class TinyRedis {
  constructor({ host = "127.0.0.1", port = 6379, connectTimeoutMs = 3000 } = {}) {
    this.host = host;
    this.port = port;
    this.connectTimeoutMs = connectTimeoutMs;
    this.sock = null;
    this._buf = Buffer.alloc(0);
    this._queue = []; // [{resolve,reject}]
    this._connecting = null;
  }

  async connect() {
    if (this.sock && !this.sock.destroyed) return;
    if (this._connecting) return this._connecting;

    this._connecting = new Promise((resolve, reject) => {
      const s = net.createConnection({ host: this.host, port: this.port }, () => {
        this.sock = s;
        this._wire();
        resolve();
      });
      const to = setTimeout(() => {
        try { s.destroy(); } catch {}
        reject(new Error("TinyRedis connect timeout"));
      }, this.connectTimeoutMs);
      if (to.unref) to.unref();
      s.on("error", (e) => { clearTimeout(to); reject(e); });
      s.on("close", () => { /* allow reconnect on next send */ });
      s.on("connect", () => clearTimeout(to));
    });

    try { await this._connecting; } finally { this._connecting = null; }
  }

  _wire() {
    this.sock.on("data", (chunk) => {
      this._buf = Buffer.concat([this._buf, chunk]);
      this._drain();
    });
    this.sock.on("error", (e) => {
      // Fail all in-flight
      while (this._queue.length) {
        const p = this._queue.shift();
        p.reject(e);
      }
    });
  }

  _drain() {
    // Parse one reply per queued command (simple incremental parser)
    while (this._queue.length) {
      const parsed = parseRESP(this._buf);
      if (!parsed) return; // need more data
      const { value, rest } = parsed;
      this._buf = rest;
      const p = this._queue.shift();
      if (value instanceof Error) p.reject(value);
      else p.resolve(value);
    }
  }

  async send(args) {
    await this.connect();
    return new Promise((resolve, reject) => {
      this._queue.push({ resolve, reject });
      const buf = respEncode(args);
      this.sock.write(buf);
    });
  }

  async get(key) {
    const v = await this.send(["GET", key]);
    if (v === null || v === undefined) return null;
    if (typeof v !== "string") return null;
    try { return JSON.parse(v); } catch { return null; }
  }

  async put(key, state, ttlMs) {
    const payload = JSON.stringify(state);
    if (ttlMs && ttlMs > 0) {
      const ok = await this.send(["SET", key, payload, "PX", ttlMs]);
      return ok === "OK";
    } else {
      const ok = await this.send(["SET", key, payload]);
      return ok === "OK";
    }
  }

  async incrWithTTL(key, delta, ttlMs) {
    // EVAL script does: INCRBY key delta; PEXPIRE key ttl; return new value
    const script = "local v=redis.call('INCRBY', KEYS[1], ARGV[1]); redis.call('PEXPIRE', KEYS[1], ARGV[2]); return v";
    const out = await this.send(["EVAL", script, "1", key, String(delta), String(Math.max(1, ttlMs|0))]);
    // Expect integer
    if (typeof out === "number") return out;
    if (typeof out === "string" && /^\d+$/.test(out)) return Number(out);
    // Fallback: try GET if unexpected (shouldn't happen)
    const cur = await this.send(["GET", key]);
    return Number(cur || 0);
  }

  async quit() {
    try { await this.send(["QUIT"]); } catch {}
    try { this.sock && this.sock.end(); } catch {}
  }
}

function parseRESP(buf) {
  if (buf.length < 1) return null;
  const t = buf[0];
  if (t === 43 /* '+' simple string */) {
    const i = buf.indexOf("\r\n");
    if (i === -1) return null;
    const str = buf.slice(1, i).toString("utf8");
    return { value: str, rest: buf.slice(i + 2) };
  }
  if (t === 45 /* '-' error */) {
    const i = buf.indexOf("\r\n");
    if (i === -1) return null;
    const str = buf.slice(1, i).toString("utf8");
    return { value: new Error(str), rest: buf.slice(i + 2) };
  }
  if (t === 58 /* ':' integer */) {
    const i = buf.indexOf("\r\n");
    if (i === -1) return null;
    const n = Number(buf.slice(1, i).toString("utf8"));
    return { value: n, rest: buf.slice(i + 2) };
  }
  if (t === 36 /* '$' bulk */) {
    const i = buf.indexOf("\r\n");
    if (i === -1) return null;
    const len = Number(buf.slice(1, i).toString("utf8"));
    if (len === -1) return { value: null, rest: buf.slice(i + 2) };
    const start = i + 2;
    const end = start + len;
    if (buf.length < end + 2) return null;
    const bulk = buf.slice(start, end).toString("utf8");
    return { value: bulk, rest: buf.slice(end + 2) };
  }
  if (t === 42 /* '*' array */) {
    const i = buf.indexOf("\r\n");
    if (i === -1) return null;
    const n = Number(buf.slice(1, i).toString("utf8"));
    let rest = buf.slice(i + 2);
    const arr = [];
    for (let k = 0; k < n; k++) {
      const p = parseRESP(rest);
      if (!p) return null;
      arr.push(p.value);
      rest = p.rest;
    }
    return { value: arr, rest };
  }
  return null;
}

/** Adapter wrapper */
class TinyRedisAdapter {
  constructor(opts) {
    this.client = new TinyRedis(opts);
  }
  async get(key) { return this.client.get(key); }
  async put(key, state, ttlMs) { return this.client.put(key, state, ttlMs); }
  async incrWithTTL(key, delta, ttlMs) { return this.client.incrWithTTL(key, delta, ttlMs); }
  async close() { return this.client.quit(); }
}

export default { TinyRedisAdapter, TinyRedis };
