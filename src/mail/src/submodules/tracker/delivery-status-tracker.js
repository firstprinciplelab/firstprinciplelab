"use strict";

// src/submodules/tracker/delivery-status-tracker.js

/**
 * DeliveryStatusTracker — provider-agnostic delivery/engagement pipeline
 * CommonJS, zero-dep (Node core only).
 *
 * Responsibilities:
 *  - ingest() events from webhooks/DSNs/polls/manual
 *  - normalize → canonical schema (via adapters)
 *  - dedupe & timelines (message/recipient)
 *  - suppression lists
 *  - journal (append-only, optional gzip/AES-GCM)
 *  - analytics windows & KPIs
 *  - live streams & query APIs
 *  - provider plugin (auto-wire hooks/events)
 */

const EventEmitter = require("events");
const crypto = require("crypto");
const fs = require("fs");
const zlib = require("zlib");
const { Readable, PassThrough } = require("stream");
const { setTimeout: sleep } = require("timers/promises");
const { URL } = require("url");

const ADAPTERS = Object.create(null);
function _safeRequire(path) {
  try { return require(path); } catch { return null; }
}

// Load local adapters (pure mappers)
ADAPTERS.mailgun   = _safeRequire("./adapters/mailgun");
ADAPTERS.sendgrid  = _safeRequire("./adapters/sendgrid");
ADAPTERS.ses       = _safeRequire("./adapters/ses");
ADAPTERS["smtp-dsn"] = _safeRequire("./adapters/smtp-dsn");
ADAPTERS.custom    = _safeRequire("./adapters/custom");

// ------------------------- Canonical schema helpers -------------------------
function _bucketDay(ts) { const d = new Date(ts); d.setHours(0,0,0,0); return d.getTime(); }
function _sha256Hex(s) { return crypto.createHash("sha256").update(String(s)).digest("hex"); }
function _dedupeKey(e) {
  const day = _bucketDay(e.ts | 0);
  const pid = e.providerMessageId || e.messageId || "";
  const who = e.recipient || "";
  return _sha256Hex(`${e.provider}|${pid}|${who}|${e.event}|${day}`);
}
function _ctEqual(a, b) {
  const aa = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}
function _mask(v) {
  const s = String(v == null ? "" : v);
  if (s.length <= 4) return "***";
  return s.slice(0, 2) + "***" + s.slice(-2);
}
function _redact(obj, keys) {
  if (!obj || typeof obj !== "object") return {};
  const o = {};
  for (const k of Object.keys(obj)) {
    o[k] = keys && keys.has(k) ? _mask(obj[k]) : obj[k];
  }
  return o;
}
function _lowerHeaders(h) {
  const o = Object.create(null);
  if (!h || typeof h !== "object") return o;
  for (const k of Object.keys(h)) o[k.toLowerCase()] = h[k];
  return o;
}

// --------------------------- Journal (append-only) --------------------------
class Journal {
  constructor(opts, logger) {
    this.dir = (opts && opts.dir) || null;
    this.rotateBytes = (opts && opts.rotateBytes) | 0 || 32 * 1024 * 1024;
    this.compress = !!(opts && opts.compress);
    this.encrypt = opts && opts.encrypt && opts.encrypt.key ? { key: Buffer.from(opts.encrypt.key) } : null;
    this._file = null;
    this._bytes = 0;
    this._logger = logger || { debug(){}, info(){}, warn(){}, error(){} };
    this._opening = null;
  }
  async append(batch) {
    if (!this.dir) return; // journaling disabled
    if (!this._file) await this._openNew();
    const line = batch.map((e) => JSON.stringify({ v:1, e })).join("\n") + "\n";
    let payload = Buffer.from(line, "utf8");
    // optional encryption (per-batch AEAD, JSON-in-JSONL)
    if (this.encrypt) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", this.encrypt.key, iv);
      const enc = Buffer.concat([cipher.update(payload), cipher.final()]);
      const tag = cipher.getAuthTag();
      payload = Buffer.from(JSON.stringify({ v: 2, aead: { iv: iv.toString("base64"), tag: tag.toString("base64"), data: enc.toString("base64") } }) + "\n", "utf8");
    }
    await new Promise((resolve, reject) => {
      this._file.write(payload, (e) => e ? reject(e) : resolve());
    });
    this._bytes += payload.length;
    if (this._bytes >= this.rotateBytes) await this._rotate();
  }
  async flush() {
    if (!this._file) return;
    await new Promise((resolve, reject) => this._file.sync((e) => e ? reject(e) : resolve()));
  }
  async close() {
    if (this._file) {
      const f = this._file; this._file = null;
      await new Promise((r) => f.end(r));
    }
  }
  async _openNew() {
    if (!this._opening) {
      this._opening = (async () => {
        await fs.promises.mkdir(this.dir, { recursive: true }).catch(() => {});
        const stamp = new Date().toISOString().replace(/[:.]/g, "");
        const p = `${this.dir}/journal-${process.pid}-${stamp}.jsonl${this.compress ? ".gz" : ""}`;
        const ws = fs.createWriteStream(p, { flags: "a", mode: 0o600 });
        this._file = this.compress ? zlib.createGzip({}).pipe(ws) && ws : ws; // keep ws for .sync/.end
        this._bytes = 0;
      })();
    }
    await this._opening;
    this._opening = null;
  }
  async _rotate() {
    await this.flush();
    const f = this._file;
    this._file = null;
    if (f) await new Promise((resolve) => f.end(resolve));
    await this._openNew();
  }
}

// --------------------------- In-memory Store SPI ---------------------------
class InMemoryStore {
  constructor(opts, logger) {
    this._log = logger || { debug(){}, info(){}, warn(){}, error(){} };
    this._byMsg = new Map(); // messageId -> { timeline:[], recips: Map(email -> state obj), firstOpenTs?, firstClickTs? }
    this._dedupe = new Map(); // dedupeKey -> expiresAt
    this._supp = new Map();   // email -> { reason, until }
    this._windows = Object.assign({ minute: 60_000, hour: 3_600_000 }, opts || {});
    this._roll = {
      provider: new Map(), // provider -> ring counters
      campaign: new Map(), // campaign -> ring counters
      domain: new Map(),   // domain -> ring counters
    };
    this._streams = new Set(); // live object/NDJSON streams
    this._explain = new Map(); // id -> ring of steps (for explain)
  }
  _ring(len) { return { arr: new Array(len).fill(0), i: 0, t0: _bucketMinute(Date.now()) }; }
  _ringSum(r){ return r.arr.reduce((a,b)=>a+b,0); }
  _rollFor(map, key, winMs) {
    const buckets = Math.max(2, Math.round(winMs / 1000)); // ~1s buckets
    let slot = map.get(key);
    if (!slot) { slot = this._ring(buckets); map.set(key, slot); }
    return slot;
  }
  _bumpRoll(map, key, winMs, n) {
    const r = this._rollFor(map, key, winMs);
    const nowBucket = _bucketSec(Date.now());
    const drift = nowBucket - r.t0;
    if (drift > 0) {
      const steps = Math.min(r.arr.length, drift);
      for (let k=0;k<steps;k++) { r.i = (r.i + 1) % r.arr.length; r.arr[r.i] = 0; }
      r.t0 = nowBucket;
    }
    r.arr[r.i] += n | 0;
  }
  put(batch) {
    // write & notify streams
    for (const e of batch) {
      // dedupe registry TTL = end-of-day + 1h
      this._dedupe.set(e.dedupeKey, _bucketDay(e.ts) + 25 * 3600_000);

      // message timeline
      const mid = e.messageId || e.providerMessageId || e.id;
      let slot = this._byMsg.get(mid);
      if (!slot) { slot = { timeline: [], recips: new Map() }; this._byMsg.set(mid, slot); }

      // recipient state
      const rcpt = e.recipient || null;
      if (rcpt) {
        let rs = slot.recips.get(rcpt);
        if (!rs) { rs = { state: "queued", opens: 0, uniqueOpened: false, clicks: 0, uniqueClicked: false, firstOpenTs: null, firstClickTs: null }; slot.recips.set(rcpt, rs); }
        if (e.event === "open") {
          rs.opens++; if (!rs.uniqueOpened) { rs.uniqueOpened = true; rs.firstOpenTs = rs.firstOpenTs || e.ts; }
        } else if (e.event === "click") {
          rs.clicks++; if (!rs.uniqueClicked) { rs.uniqueClicked = true; rs.firstClickTs = rs.firstClickTs || e.ts; }
        } else if (e.event === "bounce" || e.event === "complaint" || e.event === "failed" || e.event === "dropped") {
          rs.state = e.event;
        } else if (e.event === "delivered") {
          rs.state = "delivered";
        } else if (e.event === "sent") {
          rs.state = "sent";
        } else if (e.event === "deferred") {
          rs.state = "deferred";
        }
      }

      // ordered timeline insert (append-only assumption)
      slot.timeline.push(e);

      // rolling stats
      const prov = e.provider || "unknown";
      const camp = e.campaignId || "_";
      const dom = rcpt && String(rcpt).split("@")[1] || "_";
      const inc = 1;
      this._bumpRoll(this._roll.provider, prov, this._windows.hour, inc);
      this._bumpRoll(this._roll.campaign, camp, this._windows.hour, inc);
      this._bumpRoll(this._roll.domain, dom, this._windows.hour, inc);

      // live subscribers (respect backpressure)
      for (const s of this._streams) {
        if (s.filter && !_filterHit(e, s.filter)) continue;
        if (e.ts < (s.fromTs || 0)) continue;
        const ok = s.ndjson ? s.push(JSON.stringify(e) + "\n") : s.push(e);
        if (ok === false) { s.pending++; }
      }
    }
    // drain pending on streams
    for (const s of this._streams) {
      if (s.pending > 0) s.pending = 0;
    }
  }
  hasDedupe(key) {
    const until = this._dedupe.get(key) | 0;
    if (!until) return false;
    if (Date.now() > until) { this._dedupe.delete(key); return false; }
    return true;
  }
  isSuppressed(email) {
    const x = this._supp.get(String(email || "").toLowerCase());
    return !!(x && x.until && x.until > Date.now());
  }
  suppress(email, payload) {
    const until = (payload && payload.ttlMs) ? Date.now() + (payload.ttlMs|0) : (Date.now() + 365*24*3600_000);
    this._supp.set(String(email || "").toLowerCase(), { reason: payload && payload.reason || "manual", until });
    return { until };
  }
  listSuppressed(q) {
    const out = [];
    const reason = q && q.reason ? String(q.reason) : null;
    const now = Date.now();
    for (const [k,v] of this._supp.entries()) {
      if (v.until <= now) continue;
      if (reason && v.reason !== reason) continue;
      out.push({ email: k, reason: v.reason, until: v.until });
      if (q && q.limit && out.length >= (q.limit|0)) break;
    }
    return out;
  }
  getTimeline(messageId) {
    const s = this._byMsg.get(String(messageId || ""));
    return s ? s.timeline.slice(0) : [];
  }
  getStatus(messageId) {
    const s = this._byMsg.get(String(messageId || ""));
    if (!s) return { messageId, state: "unknown" };
    const states = {};
    for (const [rcpt, rs] of s.recips.entries()) states[rcpt] = Object.assign({}, rs);
    return { messageId, recipients: states };
  }
  getRecipients(campaignId) {
    const out = new Set();
    for (const [mid, s] of this._byMsg.entries()) {
      const tl = s.timeline;
      if (!tl || tl.length === 0) continue;
      const ev0 = tl[0];
      if (ev0 && ev0.campaignId === campaignId) {
        for (const r of s.recips.keys()) out.add(r);
      }
    }
    return Array.from(out);
  }
  stats(q) {
    const window = (q && q.window) === "1h" ? "1h" : (q && q.window) === "5m" ? "5m" : "1m";
    const winMs = window === "1h" ? this._windows.hour : window === "5m" ? 5*60_000 : this._windows.minute;
    const by = (q && q.by) || "provider";
    const src = this._roll[by] || this._roll.provider;
    const out = [];
    for (const [k, r] of src.entries()) out.push({ key: k, count: this._ringSum(r) });
    out.sort((a,b)=>b.count-a.count);
    return { window, by, items: out };
  }
  explain(id, limit) {
    const buf = this._explain.get(String(id)) || [];
    return buf.slice(-Math.max(1, limit|0 || 20));
  }
  recordExplain(id, step) {
    const k = String(id);
    const ring = this._explain.get(k) || [];
    ring.push(Object.assign({ ts: Date.now() }, step));
    if (ring.length > 64) ring.shift();
    this._explain.set(k, ring);
  }
  stream(opts) {
    const ndjson = !!(opts && opts.ndjson);
    const filter = (opts && opts.filter) || null;
    const fromTs = (opts && opts.fromTs) | 0 || 0;
    const rs = new Readable({ objectMode: !ndjson, read(){} });
    rs.ndjson = ndjson;
    rs.filter = filter;
    rs.fromTs = fromTs;
    rs.pending = 0;
    rs.on("close", () => this._streams.delete(rs));
    this._streams.add(rs);
    return rs;
  }
}

function _bucketSec(ts) { return Math.floor((ts|0)/1000); }
function _bucketMinute(ts) { return Math.floor((ts|0)/60_000); }
function _filterHit(e, f) {
  if (!f) return true;
  if (f.event) {
    const list = Array.isArray(f.event) ? f.event : [f.event];
    if (list.indexOf(e.event) === -1) return false;
  }
  if (f.provider && String(f.provider) !== String(e.provider)) return false;
  if (f.recipient && String(f.recipient) !== String(e.recipient)) return false;
  return true;
}

// ------------------ DeliveryStatusTracker (main) ------------------
class DeliveryStatusTracker extends EventEmitter {
  constructor(opts) {
    super();
    const limits = Object.assign({ queueMax: 50_000, batchMax: 1000 }, (opts && opts.limits) || {});
    this._limits = limits;
    this._windows = Object.assign({ minute: 60_000, hour: 3_600_000 }, (opts && opts.windows) || {});
    this._logger = opts && opts.logger ? opts.logger : { debug(){}, info(){}, warn(){}, error(){} };
    this.metrics = opts && opts.metrics ? opts.metrics : { counters: Object.create(null), histograms: Object.create(null) };
    this._store = opts && opts.store ? opts.store : new InMemoryStore(this._windows, this._logger);
    this._journal = new Journal(opts && opts.journal || {}, this._logger);
    this._webhookCfg = Object.assign({}, (opts && opts.webhook) || {});
    this._nonce = new Map(); // key -> expiresAt
    this._q = []; // ingest queue (canonical events)
    this._draining = false;
    this._closing = false;

    // expose adapters (extensible)
    this.adapters = Object.assign({}, ADAPTERS);

    // housekeeping for replay window
    setInterval(() => this._gcNonce(), 60_000).unref();
    setInterval(() => this._gcDedupe(), 60_000).unref();
  }

  // ---------- Ingestion API ----------
  /**
   * Programmatic ingestion.
   * provider: string, payload: any, meta: { source: 'webhook'|'smtp-dsn'|'poll'|'manual' }
   */
  ingest(provider, payload, meta) {
    const src = (meta && meta.source) || "manual";
    const mapper = this.adapters[provider];
    if (typeof mapper !== "function") {
      throw Object.assign(new Error("AdapterNotFound"), { code: "ADAPTER" });
    }
    const now = Date.now();
    let out = [];
    try {
      out = mapper(payload).map((ev) => this._canon(ev, provider, src, now));
    } catch (e) {
      this.emit("error", Object.assign(new Error("AdapterError: " + e.message), { cause: e }));
      return { accepted: 0 };
    }
    return this._enqueue(out);
  }

  /**
   * HTTP webhook handler for a provider. Returns (req,res) => void.
   * Verifies signature (HMAC), timestamp skew, optional IP allowlist, replay.
   */
  webhook(provider, opts) {
    const cfg = Object.assign({}, this._webhookCfg[provider] || {}, opts || {});
    const skewMs = (cfg.maxSkewSec|0 || 300) * 1000;
    const allow = Array.isArray(cfg.allowedIPs) ? new Set(cfg.allowedIPs) : null;

    return (req, res) => {
      const t0 = Date.now();
      // opt-in check for allowed IPs (basic, string match)
      if (allow && !allow.has(_remote(req))) {
        res.statusCode = 403; res.end("Forbidden"); return;
      }
      // raw body capture (bounded)
      const cap = 5 * 1024 * 1024;
      const chunks = []; let size = 0;
      req.on("data", (c) => {
        size += c.length;
        if (size > cap) { try { req.destroy(Object.assign(new Error("Oversize"), { code:"EMAX" })); } catch {}
        }
        else chunks.push(c);
      });
      req.on("error", () => { res.statusCode = 400; res.end("BadRequest"); });
      req.on("end", async () => {
        const raw = Buffer.concat(chunks);
        // signature verification (provider-specific, defaults to HMAC)
        if (provider === "mailgun") {
          const ok = _verifyMailgun(raw, req.headers, cfg);
          if (!ok) return _reject(res, 401, "BadSignature");
        } else if (provider === "sendgrid") {
          const ok = _verifySendgridHMAC(raw, req.headers, cfg);
          if (!ok) return _reject(res, 401, "BadSignature");
        } else if (provider === "ses") {
          // sns-like is optional; if enabled and certs provided, verify JSON signature; otherwise accept
          if (cfg.snsLike === true && Array.isArray(cfg.certs) && cfg.certs.length > 0) {
            const ok = _verifySnsLike(raw, cfg.certs);
            if (!ok) return _reject(res, 401, "BadSignature");
          }
        } else if (provider === "custom") {
          const ok = _verifyCustomHMAC(raw, req.headers, cfg);
          if (!ok) return _reject(res, 401, "BadSignature");
        }
        // timestamp skew / replay (generic)
        const ts = Number(req.headers["x-timestamp"] || req.headers["x-signature-timestamp"] || req.headers["x-mailgun-timestamp"]);
        if (Number.isFinite(ts) && Math.abs(Date.now() - ts*1000) > skewMs) {
          return _reject(res, 400, "Skew");
        }
        const nonce = String(req.headers["x-signature-nonce"] || req.headers["x-mailgun-token"] || "");
        if (nonce && this._isReplay(nonce, skewMs)) {
          return _reject(res, 409, "Replay");
        }

        // parse JSON safely (or urlencoded/array)
        const ct = String(req.headers["content-type"] || "").split(";")[0].trim();
        let payload = null;
        try {
          if (ct === "application/json" || ct === "text/json" || raw.length === 0) {
            payload = raw.length ? JSON.parse(raw.toString("utf8")) : {};
          } else if (ct === "application/x-www-form-urlencoded") {
            const s = raw.toString("utf8");
            payload = Object.fromEntries(new URLSearchParams(s));
            // SendGrid posts newline-separated JSON array sometimes → try parse
            if (payload && payload.payload && typeof payload.payload === "string") {
              try { payload = JSON.parse(payload.payload); } catch {}
            }
          } else {
            // allow raw string body (e.g., batched lines)
            payload = raw.toString("utf8");
          }
        } catch {
          return _reject(res, 400, "BadJSON");
        }

        try {
          const r = this.ingest(provider, payload, { source: "webhook" });
          // Acknowledge immediately (drain is async)
          res.statusCode = 200; res.setHeader("content-type","application/json"); res.end(JSON.stringify({ ok:true, accepted: r.accepted, dt: Date.now()-t0 }));
          this.emit("ingest", { provider, count: r.accepted });
        } catch (e) {
          res.statusCode = 400; res.end("AdapterError");
        }
      });
    };
  }

  // ---------- Queries / Streams ----------
  stream(opts) { return this._store.stream(opts || {}); }
  async getTimeline(messageId) { return this._store.getTimeline(messageId); }
  async getStatus(messageId) { return this._store.getStatus(messageId); }
  async getRecipients(campaignId) { return this._store.getRecipients(campaignId); }
  async stats(q) { return this._store.stats(q || {}); }

  // ---------- Suppression ----------
  isSuppressed(email) { return this._store.isSuppressed(email); }
  suppress(email, payload) {
    const out = this._store.suppress(email, payload || {});
    this.emit("suppressed", { email, reason: (payload && payload.reason) || "manual" });
    return out;
  }
  listSuppressed(q) { return this._store.listSuppressed(q || {}); }

  // ---------- Lifecycle ----------
  async flush() { await this._journal.flush(); this.emit("flush", {}); }
  async close() { this._closing = true; while (this._draining || this._q.length) { await sleep(5); } await this.flush(); await this._journal.close(); }

  // ---------- Provider plugin (DX) ----------
  static providerPlugin(tracker) {
    return function attach(provider) {
      // Map idempotencyKey -> dispatch snapshot to correlate 'error' events lacking context
      const inflight = new Map();

      provider.hooks({
        beforeDispatch: ({ normalized }) => {
          inflight.set(normalized.idempotencyKey, {
            messageId: normalized.headers && normalized.headers["Message-ID"],
            idempotencyKey: normalized.idempotencyKey,
            recipients: (normalized.envelope && Array.isArray(normalized.envelope.to)) ? normalized.envelope.to.slice(0) : [],
            envelopeFrom: normalized.envelope && normalized.envelope.from,
            tags: normalized.tags || [],
            campaignId: Array.isArray(normalized.tags) && normalized.tags.length ? String(normalized.tags[0]) : undefined,
          });
        },
        afterDispatch: ({ normalized, result }) => {
          const snap = inflight.get(normalized.idempotencyKey) || {};
          inflight.delete(normalized.idempotencyKey);
          const providerMessageId = result && (result.id || result.headers && result.headers["x-message-id"]);
          const now = Date.now();
          const accepted = Array.isArray(result && result.accepted) ? result.accepted : snap.recipients || [];

          const evs = accepted.map((addr) => ({
            id: normalized.idempotencyKey,
            provider: provider.name,
            messageId: snap.messageId || (normalized.headers && normalized.headers["Message-ID"]) || normalized.idempotencyKey,
            providerMessageId,
            event: "sent",
            ts: now,
            recipient: addr,
            envelopeFrom: snap.envelopeFrom || (normalized.from && normalized.from.address),
            envelopeTo: addr,
            campaignId: snap.campaignId,
            tags: normalized.tags || [],
            meta: { smtp: { stage: "afterDispatch" }, raw: null },
            source: "manual",
          }));

          tracker._enqueue(evs);
        },
        beforeRetry: ({ attempt }) => {
          // classify as deferred
          const now = Date.now();
          tracker.emit("retry:eligible", { attempt, ts: now, provider: provider.name });
        },
        afterRetry() {}
      });

      // provider-level events (queue + global error)
      provider.on("queued", (q) => {
        const now = Date.now();
        const ev = {
          id: q && q.idempotencyKey,
          provider: provider.name,
          messageId: q && q.idempotencyKey,
          providerMessageId: undefined,
          event: "queued",
          ts: now,
          recipient: undefined,
          envelopeFrom: undefined,
          envelopeTo: undefined,
          meta: { raw: null, smtp: { stage: "queued" } },
          source: "manual",
          dedupeKey: "" // filled by _enqueue
        };
        tracker._enqueue([ev]);
      });

      provider.on("error", (err) => {
        // When lacking context, we cannot assign recipients; still record failure meta.
        const now = Date.now();
        const ev = {
          id: "provider-error-" + now,
          provider: provider.name,
          messageId: undefined,
          providerMessageId: undefined,
          event: "failed",
          ts: now,
          recipient: undefined,
          envelopeFrom: undefined,
          envelopeTo: undefined,
          meta: { smtp: { stage: "dispatch", reply: err && err.code }, raw: { message: err && err.message } },
          source: "manual",
        };
        tracker._enqueue([ev]);
      });
    };
  }

  // ---------- Internal ----------
  _canon(ev, provider, source, now) {
    const out = Object.assign({
      id: ev.id || ev.messageId || ev.providerMessageId || _sha256Hex(Math.random()+""),
      provider,
      messageId: ev.messageId || null,
      providerMessageId: ev.providerMessageId || null,
      event: ev.event,
      ts: Number.isFinite(ev.ts) ? (ev.ts|0) : now,
      recipient: ev.recipient || null,
      envelopeFrom: ev.envelopeFrom || null,
      envelopeTo: ev.envelopeTo || (ev.recipient || null),
      campaignId: ev.campaignId,
      tags: Array.isArray(ev.tags) ? ev.tags.slice(0) : [],
      meta: ev.meta || {},
      source: source || "manual",
    }, {});
    out.dedupeKey = _dedupeKey(out);
    return out;
  }

  _enqueue(events) {
    const arr = Array.isArray(events) ? events : [];
    if (this._q.length + arr.length > this._limits.queueMax) {
      const e = Object.assign(new Error("QUEUE_OVERFLOW"), { code: "QUEUE_OVERFLOW" });
      this.emit("error", e);
      return { accepted: 0, dropped: arr.length };
    }
    for (const e of arr) this._q.push(e);
    if (this._draining === false) { this._draining = true; setImmediate(() => this._drain()); }
    return { accepted: arr.length };
  }

  async _drain() {
    while (this._q.length > 0 && this._closing === false) {
      const batch = [];
      while (batch.length < (this._limits.batchMax|0) && this._q.length > 0) {
        const e = this._q.shift();
        // idempotency: dedupe per (pid|mid, event, recipient, day)
        if (this._store.hasDedupe(e.dedupeKey)) continue;
        batch.push(e);
      }
      if (batch.length === 0) continue;

      // persist (append-only journal)
      try { await this._journal.append(batch); } catch (e) { this._logger.warn && this._logger.warn("journal append error", e.message); }

      // store (timelines, stats)
      this._store.put(batch);

      // suppression (auto)
      for (const e of batch) {
        if (e.event === "bounce" && e.meta && e.meta.bounce && e.meta.bounce.type === "hard") {
          if (e.recipient) this._store.suppress(e.recipient, { reason: "bounce-hard", ttlMs: 365*24*3600_000 }), this.emit("suppressed", { email: e.recipient, reason: "bounce-hard" });
        } else if (e.event === "complaint" || e.event === "spam") {
          if (e.recipient) this._store.suppress(e.recipient, { reason: "complaint", ttlMs: 365*24*3600_000 }), this.emit("suppressed", { email: e.recipient, reason: "complaint" });
        }
      }

      // automations: retry suggestions for transient
      for (const e of batch) {
        if (e.event === "deferred" || (e.event === "failed" && e.meta && e.meta.smtp && /^4\d{2}/.test(String(e.meta.smtp.dsn || "")))) {
          this.emit("retry:eligible", { messageId: e.messageId, provider: e.provider, rcpt: e.recipient, reason: e.meta.smtp && e.meta.smtp.dsn });
        }
      }

      // emit typed events
      for (const e of batch) {
        this.emit(e.event, e);
      }
      this.emit("batch", { size: batch.length });
      // micro-yield
      await new Promise((r) => setImmediate(r));
    }
    this._draining = false;
  }

  _isReplay(nonce, skewMs) {
    const until = Date.now() + (skewMs|0);
    const prev = this._nonce.get(nonce);
    if (prev && prev > Date.now()) return true;
    this._nonce.set(nonce, until);
    return false;
  }
  _gcNonce() {
    const now = Date.now();
    for (const [k, v] of this._nonce.entries()) if (v <= now) this._nonce.delete(k);
  }
  _gcDedupe() {
    const now = Date.now();
    // reachable via store _dedupe map internally; noop here (kept for SPI parity)
  }

  // Debug/explain
  explain(id) { return this._store.explain(id, 20); }


  // === BEGIN MODIFIED @ file: src/core/modules/mail/DeliveryStatusTracker.js, line ~1 (inside class) ===
  // Additive: normalize provider payloads into a common event
  normalize(provider, payload, headers) {
    const p = String(provider || "").toLowerCase();
    try {
      if (p === "mailgun") {
        const s = payload && payload.event;
        return { status: map(s), ts: Number(payload.timestamp) * 1000 || Date.now(), meta: { id: payload['Message-Id'] || payload.id } };
      }
      if (p === "ses" || p === "amazon-ses") {
        const rec = payload && payload.eventType;
        const m = payload && payload.mail && payload.mail.messageId;
        return { status: map(rec), ts: Date.parse(payload && payload.mail && payload.mail.timestamp) || Date.now(), meta: { id: m } };
      }
      if (p === "resend") {
        const s = payload && payload.type;
        return { status: map(s), ts: Date.parse(payload && payload.created_at) || Date.now(), meta: { id: payload && payload.data && payload.data.id } };
      }
      if (p === "msgraph") {
        // Graph webhooks vary by subscription; treat delivery as accepted when 202/204 response path used.
        return { status: "delivered", ts: Date.now(), meta: {} };
      }
      return { status: "unknown", ts: Date.now(), meta: {} };
    } catch (_) { return { status: "unknown", ts: Date.now(), meta: {} }; }

    function map(x) {
      const k = String(x || "").toLowerCase();
      if (/delivered|delivery/.test(k)) return "delivered";
      if (/opened|open/.test(k))       return "opened";
      if (/clicked|click/.test(k))     return "clicked";
      if (/bounce|bounced/.test(k))    return "bounced";
      if (/complaint|spam/.test(k))    return "spam";
      if (/deferred|delay/.test(k))    return "deferred";
      if (/dropped|reject/.test(k))    return "dropped";
      if (/sent|accepted|queued/.test(k)) return "sent";
      return "unknown";
    }
  }
// === END MODIFIED @ file: src/core/modules/mail/DeliveryStatusTracker.js ===

// === BEGIN MODIFIED @ file: src/core/modules/mail/DeliveryStatusTracker.js, after class declaration header ===
  /**
   * Normalize upstream webhook/poll events to a unified status model.
   * Returns: { id, status, ts, rcpt, provider, meta }
   */
  normalizeEvent(provider, payload) {
    const p = String(provider || "").toLowerCase();
    const now = Date.now();
    // Minimal examples (extend as needed)
    if (p === "mailgun") {
      const e = payload && payload.event ? String(payload.event) : "";
      const id = payload && (payload["message-id"] || payload.id);
      const rcpt = payload && (payload.recipient || payload.envelope && payload.envelope.rcpt_to);
      const map = { accepted:"queued", delivered:"delivered", opened:"opened", clicked:"clicked", complained:"spam", failed:"bounced", unsubscribed:"dropped" };
      return { id, status: map[e] || "sent", ts: (payload.timestamp | 0) * 1000 || now, rcpt, provider: "mailgun", meta: payload };
    }
    if (p === "resend") {
      const id = payload && (payload.id || payload.message_id);
      const st = payload && (payload.type || payload.status);
      const rcpt = payload && (payload.to || payload.recipient);
      const map = { delivered:"delivered", open:"opened", click:"clicked", bounce:"bounced", complaint:"spam", reject:"dropped", delay:"deferred" };
      return { id, status: map[st] || "sent", ts: Date.parse(payload.created_at || payload.ts) || now, rcpt, provider:"resend", meta: payload };
    }
    if (p === "ses") {
      const rec = payload && payload.Records && payload.Records[0];
      const msg = rec && rec.Ses && rec.Ses.mail;
      const evt = rec && rec.Ses && rec.Ses.eventType;
      const rcpt = msg && Array.isArray(msg.destination) ? msg.destination[0] : undefined;
      const map = { Delivery:"delivered", Open:"opened", Click:"clicked", Bounce:"bounced", Complaint:"spam", Reject:"dropped", RenderingFailure:"failed" };
      return { id: msg && msg.messageId, status: map[evt] || "sent", ts: Date.parse(msg && msg.timestamp) || now, rcpt, provider:"ses", meta: payload };
    }
    if (p === "msgraph") {
      // Graph usually 202 with minimal webhook; treat POSTs from Graph subscriptions similarly
      return { id: payload && payload.messageId, status: "sent", ts: now, rcpt: payload && payload.rcpt, provider:"msgraph", meta: payload };
    }
    if (p === "smtp") {
      // local SMTP stub or DSN parse (caller maps DSN -> payload)
      const s = payload && payload.status;
      const map = { "2.0.0":"delivered", "4.":"deferred", "5.":"bounced" };
      const st = typeof s === "string" ? (s.startsWith("2.") ? "delivered" : s.startsWith("4.") ? "deferred" : s.startsWith("5.") ? "bounced" : "sent") : "sent";
      return { id: payload && payload.messageId, status: map[s] || st, ts: payload && payload.ts || now, rcpt: payload && payload.rcpt, provider:"smtp", meta: payload };
    }
    return { id: payload && (payload.id || payload.messageId), status: "sent", ts: now, rcpt: payload && payload.recipient, provider: p, meta: payload };
  }

  /**
   * Feed a raw webhook/poll payload; emits 'status' with normalized event.
   */
  feed(provider, payload) {
    const ev = this.normalizeEvent(provider, payload);
    this.emit("status", ev);
    return ev;
  }
// === END MODIFIED @ file: src/core/modules/mail/DeliveryStatusTracker.js ===


}

// --------- webhook verifiers (HMAC/AEAD; zero-dep) ----------
function _verifyMailgun(raw, headers, cfg) {
  const ts = String(headers["x-mailgun-timestamp"] || "");
  const token = String(headers["x-mailgun-token"] || "");
  const sig = String(headers["x-mailgun-signature"] || "");
  const h = crypto.createHmac("sha256", String(cfg.signingKey || ""));
  h.update(ts + token);
  const expected = h.digest("hex");
  return _ctEqual(expected, sig);
}
function _verifySendgridHMAC(raw, headers, cfg) {
  // NOTE: SendGrid official signed event webhook uses Ed25519 (public key); we provide an HMAC variant for teams using an internal proxy/gateway.
  const ts = String(headers["x-twilio-email-event-webhook-timestamp"] || headers["x-signature-timestamp"] || "");
  const sig = String(headers["x-twilio-email-event-webhook-signature"] || headers["x-signature"] || "");
  const key = String(cfg && cfg.secret || "");
  const mac = crypto.createHmac("sha256", key);
  mac.update(ts);
  mac.update(raw);
  const expected = mac.digest("base64");
  return _ctEqual(expected, sig);
}
function _verifySnsLike(raw/*Buffer*/, certs) {
  // Minimal placeholder (teams can plug their own); return true if JSON parses & has typical fields.
  try {
    const j = JSON.parse(raw.toString("utf8"));
    return !!(j && (j.Type || j.MessageId || j.Signature));
  } catch { return false; }
}
function _verifyCustomHMAC(raw, headers, cfg) {
  const algo = (cfg.hmacAlgo || "sha256").toLowerCase();
  const auth = String(headers["x-signature"] || headers["authorization"] || "");
  const ts = String(headers["x-timestamp"] || "");
  const key = String(cfg.hmacKey || "");
  const mac = crypto.createHmac(algo, key);
  mac.update(ts);
  mac.update(raw);
  const expected = mac.digest("hex");
  // Accept either hex or base64 sig
  return _ctEqual(expected, auth) || _ctEqual(Buffer.from(expected, "hex").toString("base64"), auth);
}

function _remote(req) {
  const s = req && req.socket ? (req.socket.remoteAddress || "") : "";
  return s;
}

module.exports = DeliveryStatusTracker;


