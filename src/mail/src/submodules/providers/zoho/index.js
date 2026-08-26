"use strict";

// src/submodules/providers/zoho/index.js

/**
 * ZohoProvider — HTTP API transport with graceful SMTP fallback (via SMTPProvider).
 * - Fluent DX: transport/api endpoint/oauth/org/account/timeouts/limits/redact/strict/map/smtpOptions/rawMime
 * - Streaming attachments (base64) with hard caps, micro‑yields for large sets
 * - Status mapping, Retry-After surfacing (base handles rate/retry/idempotency)
 *
 * Base Provider contract & hooks: :contentReference[oaicite:0]{index=0}
 * SMTPProvider pooling/STARTTLS/DSN: :contentReference[oaicite:1]{index=1}
 */

const Provider = require("../../provider");
const https = require("https");
const { URL } = require("url");
const { Readable } = require("stream");


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;


class ZohoProvider extends Provider {
  constructor(opts) {
    super(Object.assign({ name: "zoho" }, opts));
    this._cfg = {
      transport: "api", // 'api' | 'smtp' | 'auto'
      endpoint: null,
      oauth: { accessToken: null, onRefresh: null },
      org: null,
      account: null,
      timeouts: { connectMs: 8000, responseMs: 15000 },
      limits: { messageMaxBytes: 24 * 1024 * 1024, attachmentsMax: 50 },
      redact: { headers: [], paths: [] },
      strict: true,
      mapper: null, // function (normalized) => payload
      smtp: null, // passed to internal SMTPProvider
      rawMime: false, // optional: send message/rfc822 body via API
    };
    this._smtp = null; // lazy SMTPProvider
  }

  // -------- Fluent DX --------
  transport(t) { this._cfg.transport = String(t || "api"); return this; }
  endpoint(u) { this._cfg.endpoint = u ? String(u) : null; return this; }
  oauth(o) { Object.assign(this._cfg.oauth, o || {}); return this; }
  org(id) { this._cfg.org = id == null ? null : String(id); return this; }
  account(a) { this._cfg.account = a == null ? null : String(a); return this; }
  timeouts(t) { Object.assign(this._cfg.timeouts, t || {}); return this; }
  limits(l) { Object.assign(this._cfg.limits, l || {}); return this; }
  redact(r) { Object.assign(this._cfg.redact, r || {}); return this; }
  strict(v) { this._cfg.strict = v !== false; return this; }
  map(fn) { this._cfg.mapper = typeof fn === "function" ? fn : null; return this; }
  smtpOptions(o) { this._cfg.smtp = Object.assign({}, o || {}); return this; }
  rawMime(b) { this._cfg.rawMime = b === true; return this; }


    viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

  // -------- Core transport hook (HTTP primary, SMTP via delegation) --------
  async _sendHTTP(n, ctx) {
    const want = this._cfg.transport;
    // SMTP path or AUTO fallback when token/endpoint not present
    if ((want === "smtp") || (want === "auto" && (this._cfg.oauth.accessToken == null || this._cfg.endpoint == null))) {
      // lazy‑compose internal SMTP provider (pooling/DSN/TLS)
      if (this._smtp === null) {
        this._smtp = new (require("../smtp"))(Object.assign({ name: "zoho-smtp" }, this._cfg.smtp || {}));
      }
      if (this._cfg.smtp && this._cfg.smtp.dsn) {
        try { this._smtp.dsn(this._cfg.smtp.dsn); } catch (_) {}
      }
      const mime = ctx && ctx.mime ? ctx.mime : this._buildMime(n, { sign: !!this._dkim });
      return await this._smtp._sendSMTP(n, Object.assign({}, ctx, { mime }));
    }

    // --- API path ---
    if (this._cfg.endpoint == null) {
      throw Object.assign(new Error("EndpointRequired"), { code: "CONFIG", transient: false });
    }
    if (this._cfg.oauth.accessToken == null) {
      throw Object.assign(new Error("AccessTokenRequired"), { code: "AUTH", transient: false });
    }

    const url = new URL(this._cfg.endpoint);
    const headers = Object.create(null);
    headers["Authorization"] = "Bearer " + this._cfg.oauth.accessToken;
    headers["Accept"] = "application/json";
    headers["Idempotency-Key"] = n.idempotencyKey;
    if (this._cfg.org) headers["X-Org"] = this._cfg.org;
    if (this._cfg.account) headers["X-Account"] = this._cfg.account;

    let res;

    if (this._cfg.rawMime === true) {
      // Send raw MIME body (streamed) — parity with SMTP
      headers["Content-Type"] = "message/rfc822";
      const mime = ctx && ctx.mime ? ctx.mime : this._buildMime(n, { sign: !!this._dkim });
      res = await this._requestStream({ url, method: "POST", headers, bodyStream: mime, timeouts: this._cfg.timeouts, signal: ctx && ctx.signal });
    } else {
      const payload = await this._shape(n); // normalized → API payload (streamed b64 for atts, micro‑yields)
      const bodyBuf = Buffer.from(JSON.stringify(payload));
      if (bodyBuf.length > (this._cfg.limits.messageMaxBytes | 0)) {
        const e = Object.assign(new Error("OversizeMessage"), { code: "OVERSIZE", transient: false });
        throw e;
      }
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = String(bodyBuf.length);

      const _res = await this._requestJson({ url, method: "POST", headers, body: bodyBuf, timeouts: this._cfg.timeouts, signal: ctx && ctx.signal });
      // Intentionally leave headers intact; base Provider interprets Retry-After and rate limit hints.
      res = _res;
    }

    // Map status → success/error (base retry loop classifies by numeric code)
    if (!(res.statusCode >= 200 && res.statusCode < 300)) {
      const err = new Error("ZohoHTTPError");
      err.code = res.statusCode | 0;
      err.headers = res.headers || {};
      err.body = res.body;
      err.transient = (err.code === 429) || (err.code >= 500);
      // Optional absolute reset hint if provider returns seconds delta
      const ra = res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]);
      if (ra != null) {
        const s = String(ra).trim();
        const num = Number(s);
        if (Number.isFinite(num) && num > 0) {
          err.resetAt = Date.now() + Math.max(0, num * 1000);
        } else {
          const dt = Date.parse(s);
          if (Number.isFinite(dt)) err.resetAt = dt;
        }
      }
      this.metrics.counters.zoho_errors_total = (this.metrics.counters.zoho_errors_total | 0) + 1;
      throw err;
    }

    // Success envelope for base Provider
    this.metrics.counters.zoho_sends_total_ok = (this.metrics.counters.zoho_sends_total_ok | 0) + 1;
    return {
      id: (res.body && (res.body.id || res.body.messageId || (res.body.data && (res.body.data.id || res.body.data.messageId)))) || n.idempotencyKey,
      provider: this.name,
      status: "ok",
      accepted: (n.to || []).map((x) => x.address),
      rejected: [],
      headers: res.headers || Object.create(null),
    };
  }

  // -------- Payload shaping (attachments streamed, micro‑yields) --------
  async _shape(n) {
    if (typeof this._cfg.mapper === "function") {
      const shaped = await this._cfg.mapper(n);
      return shaped || {};
    }

    const toEntry = (x) => ({ email: x.address, name: x.name || undefined });
    const to = [];
    for (let i = 0; i < (n.to || []).length; i++) {
      to.push(toEntry(n.to[i]));
      if (((i | 0) % 64) === 0) { await new Promise((r) => setImmediate(r)); } // micro‑yield (large recipient lists)
    }
    const cc = [];
    for (let i = 0; i < (n.cc || []).length; i++) {
      cc.push(toEntry(n.cc[i]));
      if (((i | 0) % 64) === 0) { await new Promise((r) => setImmediate(r)); }
    }
    const bcc = [];
    for (let i = 0; i < (n.bcc || []).length; i++) {
      bcc.push(toEntry(n.bcc[i]));
      if (((i | 0) % 64) === 0) { await new Promise((r) => setImmediate(r)); }
    }

    if (this._cfg.strict === true && !(typeof n.text === "string" || typeof n.html === "string")) {
      throw Object.assign(new Error("ValidationError: text or html required"), { code: "VALIDATION", transient: false });
    }

    const maxAtt = this._cfg.limits.attachmentsMax | 0;
    const attsIn = Array.isArray(n.attachments) ? n.attachments.slice(0, maxAtt > 0 ? maxAtt : 0) : [];
    const attachments = [];
    const totalRef = { bytes: 0 };
    for (let i = 0; i < attsIn.length; i++) {
      const a = attsIn[i];
      const b64 = await this._toBase64String(a && a.stream ? a.stream : Readable.from([]), this._cfg.limits.messageMaxBytes | 0, totalRef);
      attachments.push({
        filename: a.filename,
        content: b64,
        encoding: "base64",
        contentType: a.contentType || "application/octet-stream",
        cid: a.cid || undefined,
        inline: a.inline === true || (a.cid != null) || undefined,
      });
      if (((i | 0) % 2) === 0) { await new Promise((r) => setImmediate(r)); } // cooperative yield on heavy runs
    }

    return {
      from: { email: n.from && n.from.address, name: (n.from && n.from.name) || undefined },
      to,
      cc,
      bcc,
      subject: n.subject,
      text: n.text || undefined,
      html: n.html || undefined,
      headers: n.headers || {},
      metadata: n.metadata || {},
      attachments,
    };
  }

  // -------- HTTP helpers (zero‑dep) --------
  async _requestJson({ url, method, headers, body, timeouts, signal }) {
    return await new Promise((resolve, reject) => {
      const req = https.request({
        protocol: url.protocol || "https:",
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: method || "POST",
        headers: headers || {},
      });

      // response timeout
      req.setTimeout((timeouts && timeouts.responseMs) | 0 || 15000, () => {
        req.destroy(Object.assign(new Error("Timeout"), { code: "TIMEOUT", transient: true }));
      });

      // connect timeout
      const connectTimer = setTimeout(() => {
        try { req.destroy(Object.assign(new Error("ConnectTimeout"), { code: "ETIMEDOUT", transient: true })); } catch {}
      }, (timeouts && timeouts.connectMs) | 0 || 8000);

      req.on("socket", (s) => {
        const clear = () => { try { clearTimeout(connectTimer); } catch {} };
        s.once("secureConnect", clear);
        s.once("connect", clear);
        s.once("error", () => { try { clearTimeout(connectTimer); } catch {} });
      });

      const onAbort = () => { try { req.destroy(Object.assign(new Error("Aborted"), { code: "ABORT", transient: true })); } catch {} };
      if (signal) {
        if (signal.aborted === true) return onAbort();
        signal.addEventListener("abort", onAbort, { once: true });
        req.once("close", () => signal.removeEventListener("abort", onAbort));
      }

      req.on("error", reject);
      req.on("response", (res) => {
        const chunks = [];
        res.on("data", (c) => { chunks.push(c); });
        res.on("end", () => {
          let parsed = null;
          try {
            const raw = Buffer.concat(chunks).toString("utf8");
            parsed = raw.length ? JSON.parse(raw) : null;
          } catch (_) {}
          resolve({ statusCode: res.statusCode | 0, headers: res.headers || {}, body: parsed });
        });
      });

      req.end(body);
    });
  }

  async _requestStream({ url, method, headers, bodyStream, timeouts, signal }) {
    return await new Promise((resolve, reject) => {
      const req = https.request({
        protocol: url.protocol || "https:",
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: method || "POST",
        headers: headers || {},
      });

      // response timeout
      req.setTimeout((timeouts && timeouts.responseMs) | 0 || 15000, () => {
        req.destroy(Object.assign(new Error("Timeout"), { code: "TIMEOUT", transient: true }));
      });

      // connect timeout
      const connectTimer = setTimeout(() => {
        try { req.destroy(Object.assign(new Error("ConnectTimeout"), { code: "ETIMEDOUT", transient: true })); } catch {}
      }, (timeouts && timeouts.connectMs) | 0 || 8000);

      req.on("socket", (s) => {
        const clear = () => { try { clearTimeout(connectTimer); } catch {} };
        s.once("secureConnect", clear);
        s.once("connect", clear);
        s.once("error", () => { try { clearTimeout(connectTimer); } catch {} });
      });

      const onAbort = () => { try { req.destroy(Object.assign(new Error("Aborted"), { code: "ABORT", transient: true })); } catch {} };
      if (signal) {
        if (signal.aborted === true) return onAbort();
        signal.addEventListener("abort", onAbort, { once: true });
        req.once("close", () => signal.removeEventListener("abort", onAbort));
      }

      req.on("error", reject);
      req.on("response", (res) => {
        const chunks = [];
        res.on("data", (c) => { chunks.push(c); });
        res.on("end", () => {
          let parsed = null;
          try {
            const raw = Buffer.concat(chunks).toString("utf8");
            parsed = raw.length ? JSON.parse(raw) : null;
          } catch (_) {}
          resolve({ statusCode: res.statusCode | 0, headers: res.headers || {}, body: parsed });
        });
      });

      bodyStream.on("error", (e) => req.destroy(e));
      bodyStream.pipe(req);
    });
  }

  // -------- Base64 (stream → base64 string) with bounded growth --------
  async _toBase64String(stream, cap, totalRef) {
    let carry = Buffer.alloc(0);
    let out = "";
    return await new Promise((resolve, reject) => {
      const bail = (e) => { try { stream.destroy(e); } catch {} reject(e); };
      stream.on("data", (chunk) => {
        const input = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const data = carry.length ? Buffer.concat([carry, input]) : input;
        const rem = data.length % 3;
        const enc = rem ? data.subarray(0, data.length - rem) : data;
        if (enc.length > 0) {
          const s = enc.toString("base64");
          out += s;
          if (totalRef && typeof totalRef.bytes === "number") {
            totalRef.bytes = (totalRef.bytes | 0) + s.length;
            if (cap && (totalRef.bytes | 0) > (cap | 0)) {
              return bail(Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: "EMAX" }));
            }
          }
        }
        carry = rem ? data.subarray(data.length - rem) : Buffer.alloc(0);
      });
      stream.on("end", () => {
        if (carry.length) {
          const s = carry.toString("base64");
          out += s;
          if (totalRef && typeof totalRef.bytes === "number") {
            totalRef.bytes = (totalRef.bytes | 0) + s.length;
            if (cap && (totalRef.bytes | 0) > (cap | 0)) {
              return reject(Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: "EMAX" }));
            }
          }
        }
        resolve(out);
      });
      stream.on("error", reject);
    });
  }
}

module.exports = ZohoProvider;


