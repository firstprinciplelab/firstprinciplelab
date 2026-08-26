"use strict";

// src/submodules/hash/index.js

const EventEmitter = require("events");
const crypto = require("crypto");
const { setTimeout: sleep } = require("timers/promises");

const { HookBus } = require("./hooks");
const { HashError, AlgError, LimitError, AbortError } = require("./errors");
const { base64url, fromBase64url, randomBytes, randomToken, ulid, uuidv4 } = require("./token");
const { sign, verify, timingSafeEqual } = require("./sign");
const { hkdf, pbkdf2, scrypt } = require("./kdf");
const { streamDigest, attachmentsFingerprint } = require("./stream");
const { dkimSign, dkimSignHeaders } = require("./dkim");

// small, shared buffer pool for sync hashing
const _BUF_8K = Buffer.allocUnsafe(8192);

class Hash extends EventEmitter {
  constructor(opts) {
    super();
    this.defaults = Object.assign({ algo: "sha256", encoding: "base64url" }, (opts && opts.defaults) || {});
    this.limits   = Object.assign({ maxBytes: 25 * 1024 * 1024 }, (opts && opts.limits) || {});
    this.logger   = (opts && opts.logger) || { debug(){}, info(){}, warn(){}, error(){} };
    this.metrics  = (opts && opts.metrics) || { counters: Object.create(null), histograms: Object.create(null) };
    this.ready    = true;
    this._hooks   = new HookBus(this.logger, this.metrics);
  }

  // ---------- hooks & plugins ----------
  hooks(map) {
    if (map && typeof map === "object") {
      for (const k of Object.keys(map)) this._hooks.on(k, map[k]);
    }
    return this;
  }
  use(plugin, opts) {
    if (plugin && typeof plugin.register === "function") {
      try { plugin.register(this, opts || {}); } catch (e) { this.logger.warn("plugin error", e && e.message); }
    }
    return this;
  }
  stats() { return { counters: this.metrics.counters, histograms: this.metrics.histograms }; }

  // ---------- hashing ----------
  digest(algo, data, { encoding = this.defaults.encoding } = {}) {
    const a = String(algo || this.defaults.algo).toLowerCase();
    const h = crypto.createHash(a);
    const b = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ""), "utf8");
    this.metrics.counters.hash_ops_total = (this.metrics.counters.hash_ops_total | 0) + 1;
    h.update(b);
    const out = h.digest();
    if (encoding === "hex") return out.toString("hex");
    if (encoding === "base64") return out.toString("base64");
    return base64url(out);
  }

  async streamDigest(algo, readable, { encoding = this.defaults.encoding, signal, maxBytes = this.limits.maxBytes } = {}) {
    await this._hooks.emit("beforeHash", { algo, encoding });
    const res = await streamDigest(algo || this.defaults.algo, readable, { encoding, signal, maxBytes });
    this.metrics.counters.hash_stream_ops_total = (this.metrics.counters.hash_stream_ops_total | 0) + 1;
    await this._hooks.emit("afterHash", { algo, encoding, result: res });
    return res;
  }

  // ---------- HMAC ----------
  hmac(algo, key, data, { encoding = this.defaults.encoding } = {}) {
    const a = String(algo || "sha256").toLowerCase();
    const mac = crypto.createHmac(a, Buffer.isBuffer(key) ? key : Buffer.from(String(key || ""), "utf8"));
    const b = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ""), "utf8");
    this.metrics.counters.hmac_ops_total = (this.metrics.counters.hmac_ops_total | 0) + 1;
    mac.update(b);
    const out = mac.digest();
    if (encoding === "hex") return out.toString("hex");
    if (encoding === "base64") return out.toString("base64");
    return base64url(out);
  }
  timingSafeEqual(a, b) { return timingSafeEqual(a, b); }

  // ---------- KDF ----------
  hkdf(o)   { this.metrics.counters.hkdf_ops_total   = (this.metrics.counters.hkdf_ops_total   | 0) + 1; return hkdf(o); }
  pbkdf2(o) { this.metrics.counters.pbkdf2_ops_total = (this.metrics.counters.pbkdf2_ops_total | 0) + 1; return pbkdf2(o); }
  scrypt(o) { this.metrics.counters.scrypt_ops_total = (this.metrics.counters.scrypt_ops_total | 0) + 1; return scrypt(o); }

  // ---------- Sign / Verify ----------
  sign(o)   { this.metrics.counters.sign_ops_total   = (this.metrics.counters.sign_ops_total   | 0) + 1; return sign(o); }
  verify(o) { this.metrics.counters.verify_ops_total = (this.metrics.counters.verify_ops_total | 0) + 1; return verify(o); }

  // ---------- DKIM ----------
  async dkimSign(o) {
      // Emit 'beforeCanonicalize' hook
  await this._hooks.emit("beforeCanonicalize", { input: o });

    await this._hooks.emit("beforeDkim", { input: o });
    const out = await dkimSign(o);
    this.metrics.counters.dkim_sign_total = (this.metrics.counters.dkim_sign_total | 0) + 1;
    await this._hooks.emit("afterDkim", { output: out });
    return out;
  }
  dkimSignHeaders(o) {
    const out = dkimSignHeaders(o);
    this.metrics.counters.dkim_sign_total = (this.metrics.counters.dkim_sign_total | 0) + 1;
    return out;
  }

  // ---------- Idempotency & fingerprints ----------
  async attachmentsFingerprint(streams) {
    const fp = await attachmentsFingerprint(streams, { algo: "sha256", maxBytes: this.limits.maxBytes });
    this.metrics.counters.hash_fp_total = (this.metrics.counters.hash_fp_total | 0) + 1;
    return fp;
  }

  /**
   * Derive stable idempotency key from normalized envelope.
   * n = { from, to, cc, bcc, subject, text, html, attachments?, view?, subjectView?, markdown? }
   */
  idempotencyKey(n, { encoding = "base64url" } = {}) {
    const h = crypto.createHash("sha256");
    const viewKey = n && n.view ? { view: String(n.view.name || ""), data: n.view.data || {} } : null;
    const subjectTpl = n && n.subjectView ? { view: n.subjectView.name, data: n.subjectView.data || {} } : null;
    h.update(JSON.stringify({
      from: n.from && n.from.address,
      to: (n.to || []).map(v => v.address),
      cc: (n.cc || []).map(v => v.address),
      bcc: (n.bcc || []).map(v => v.address),
      subject: n.subject || "",
      subjectView: subjectTpl,
      text: typeof n.text === "string" ? n.text : "",
      html: typeof n.html === "string" ? n.html : "",
      view: viewKey,
      attachments: Array.isArray(n.attachments) ? n.attachments.map(a => a && a.filename || "") : []
    }));
    if (typeof n.markdown === "string") h.update(String(n.markdown));
    if (n.markdownView && n.markdownView.name) {
      h.update(JSON.stringify({ markdownView: { view: n.markdownView.name, data: n.markdownView.data || {} } }));
    }
    const out = h.digest();
    if (encoding === "hex") return out.toString("hex");
    if (encoding === "base64") return out.toString("base64");
    return base64url(out);
  }

  // ---------- Tokens & utilities ----------
  randomBytes(n) { return randomBytes(n); }
  randomToken(n, enc = "base64url") { return randomToken(n, enc); }
  ulid()  { return ulid(); }
  uuidv4(){ return uuidv4(); }

  // ---------- Webhook verification ----------
  /**
   * HMAC timestamp+payload verification with skew window.
   * input: { signature, timestamp, payload, id? }, cfg: { secret, algo='sha256', maxSkewSec=300, replay? Map }
   */
  verifyHmacTimestamped(input, cfg) {
    const now = Math.floor(Date.now()/1000);
    const ts  = Number(input && input.timestamp);
    const maxSkew = (cfg && cfg.maxSkewSec) | 0 || 300;
    if (!Number.isFinite(ts) || Math.abs(now - ts) > maxSkew) return false;
    const secret = cfg && cfg.secret ? cfg.secret : "";
    const mac = crypto.createHmac(String((cfg && cfg.algo) || "sha256"), Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret),"utf8"));
    const msg = Buffer.concat([Buffer.from(String(ts)), Buffer.isBuffer(input.payload) ? input.payload : Buffer.from(String(input.payload || ""), "utf8")]);
    mac.update(msg);
    const expect = mac.digest();
    const got = Buffer.isBuffer(input.signature) ? input.signature :
                /^[A-Za-z0-9\-_]+$/.test(String(input.signature || "")) ? fromBase64url(String(input.signature)) :
                Buffer.from(String(input.signature || ""), "base64");
    if (!(got && got.length)) return false;

    // replay window
    const key = String(input && input.id) || `${ts}|${got.toString("base64")}`;
    const replay = cfg && cfg.replay instanceof Map ? cfg.replay : null;
    if (replay) {
      const ttlMs = (cfg && cfg.replayTtlMs) | 0 || 15*60*1000;
      const exp = replay.get(key);
      const nowMs = Date.now();
      if (exp && nowMs < (exp|0)) return false;
      replay.set(key, nowMs + ttlMs);
      // opportunistic purge
      if (replay.size > 5000) {
        for (const [k, e] of replay) if (nowMs > (e|0)) replay.delete(k);
      }
    }

    try { return crypto.timingSafeEqual(got, expect); } catch { return false; }
  }

  // ---------- Provider integration (no breaking changes) ----------
  /**
   * Wires idempotency & DKIM via Provider hooks. Does NOT change Provider public API.
   * opts: { dkim: { domain, selector, key, alg }, overrideDkim=true }
   * NOTE: Provider already exposes rich hooks and DKIM plumbing in _buildMime/_dkimSign. :contentReference[oaicite:14]{index=14}
   */
  static attachToProvider(provider, opts) {
    if (!provider || typeof provider.hooks !== "function") return () => {};
    const h = new Hash(opts || {});
    // 1) Idempotency (if user didn’t set one): beforeNormalize
    provider.hooks({
      beforeNormalize: ({ message }) => {
        if (!message || message.idempotencyKey != null) return;
        try { message.idempotencyKey = h.idempotencyKey(message, {}); } catch {}
      }
    });

    // 2) DKIM override (optional): patch provider._dkimSign to relaxed/relaxed
    const o = opts && opts.dkim ? opts.dkim : null;
    const override = opts && Object.prototype.hasOwnProperty.call(opts, "overrideDkim") ? opts.overrideDkim !== false : true;
    let restore = null;
    if (override === true && o && o.domain && o.selector && o.key) {
      const prev = provider._dkimSign && provider._dkimSign.bind(provider);
      provider._dkimSign = function(headersPairs, bh) {
        // headersPairs => array of [k,v] accumulated by Provider._buildMime; convert to object
        const hdrObj = {};
        for (const [k,v] of headersPairs) hdrObj[String(k).toLowerCase()] = String(v);
        const order = [];
        for (const [k] of headersPairs) {
          const low = String(k).toLowerCase();
          if (order.indexOf(low) === -1) order.push(low);
        }
        const { header } = h.dkimSignHeaders({ domain: o.domain, selector: o.selector, headers: hdrObj, headerOrder: order, bh, key: o.key, alg: o.alg || "rsa-sha256" });
        return header.replace(/^DKIM-Signature:\s*/i, ""); // Provider expects just the value
      };
      restore = () => { if (prev) provider._dkimSign = prev; };
    } else {
      restore = () => {};
    }
    return () => restore();
  }
}

module.exports = Hash;


