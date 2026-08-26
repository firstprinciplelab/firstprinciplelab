"use strict";

// src/submodules/providers/mandrill/index.js
// CommonJS, zero‑dep (Node core only)

const https = require("https");
const zlib = require("zlib");
const { URL } = require("url");
const { PassThrough } = require("stream");
const Provider = require("../../provider");
const { writeMandrillJSON, mapProviderResponse, toMandrillSendAt } = require("./payload");

function _observe(metrics, name, label, value) {
  if (!metrics || !metrics.histograms) return;
  const k = `${name}{${label}}`;
  if (!metrics.histograms[k]) metrics.histograms[k] = [];
  metrics.histograms[k].push(Number(value) | 0);
}


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class MandrillProvider extends Provider {
  constructor(opts) {
    super(Object.assign({ name: "mandrill" }, opts));
    // HTTP transport config (TLS-first)
    this._http = Object.assign(
      {
        apiKey: opts && opts.apiKey ? String(opts.apiKey) : "",
        endpoint: opts && opts.endpoint ? String(opts.endpoint) : "https://mandrillapp.com/api/1.0",
        timeouts: Object.assign({ connectMs: 8000, headersMs: 8000, readMs: 20000 }, (opts && opts.timeouts) || {}),
        ip_pool: opts && opts.ip_pool ? String(opts.ip_pool) : null,
        subaccount: opts && opts.subaccount ? String(opts.subaccount) : null,
        async: opts && opts.async === true,
      },
      {}
    );

    // one-shot fluent overlay for DX helpers
    this._fluent = null;

    // Apply fluent overlay just before normalization; preserve message mutability.
    this.hooks({
      beforeNormalize: ({ message, ctx }) => {
        // overlay defaults from fluent helpers (one-shot)
        if (this._fluent && typeof this._fluent === "object") {
          if (Array.isArray(this._fluent.tags) && this._fluent.tags.length > 0) {
            message.tags = Array.isArray(message.tags) ? message.tags.concat(this._fluent.tags) : this._fluent.tags.slice(0);
          }
          if (this._fluent.metadata && typeof this._fluent.metadata === "object") {
            message.metadata = Object.assign({}, message.metadata || {}, this._fluent.metadata);
          }
          ctx._mandrill = Object.assign({}, ctx && ctx._mandrill, {
            template: this._fluent.template || (message.template || null),
            sendAt: this._fluent.sendAt || message.sendAt || null,
            mergeVars: this._fluent.mergeVars || message.mergeVars || null,
          });
          this._fluent = null; // one-shot
        } else if (message && (message.template || message.sendAt || message.mergeVars)) {
          ctx._mandrill = Object.assign({}, ctx && ctx._mandrill, {
            template: message.template || null,
            sendAt: message.sendAt || null,
            mergeVars: message.mergeVars || null,
          });
        }
      },
    });
  }

  // -------- Fluent DX (chainable) --------
  withTemplate(name, model) {
    this._fluent = this._fluent || {};
    this._fluent.template = { name: String(name), model: model && typeof model === "object" ? model : {} };
    return this;
  }
  withTags(tags) {
    this._fluent = this._fluent || {};
    if (!Array.isArray(this._fluent.tags)) this._fluent.tags = [];
    if (Array.isArray(tags)) {
      for (const t of tags) {
        if (t != null) this._fluent.tags.push(String(t));
      }
    } else if (tags != null) {
      this._fluent.tags.push(String(tags));
    }
    return this;
  }
  withMeta(obj) {
    this._fluent = this._fluent || {};
    this._fluent.metadata = Object.assign({}, this._fluent.metadata || {}, obj || {});
    return this;
  }
  schedule(iso) {
    this._fluent = this._fluent || {};
    this._fluent.sendAt = String(iso);
    return this;
  }


    viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

  // -------- Core HTTP transport hook --------
  async _sendHTTP(n, ctx) {
    // Decide endpoint by template presence (kept in ctx by hook)
    const extras = (ctx && ctx._mandrill) || {};
    const hasTemplate = !!(extras && extras.template && extras.template.name);
    const base = this._http.endpoint.replace(/\/+$/, "");
    const endpoint = base + (hasTemplate === true ? "/messages/send-template.json" : "/messages/send.json");
    const url = new URL(endpoint);

    const headers = {
      "Content-Type": "application/json",
      "User-Agent": "rawnode-mail/mandrill (rawnode-mail/http)",
    };
    if (n && n.idempotencyKey) {
      headers["X-Idempotency-Key"] = String(n.idempotencyKey);
    }

    // gzip when beneficial (html/text size or has attachments/images)
    const shouldGzip =
      (typeof n.html === "string" && n.html.length > 1024) ||
      (typeof n.text === "string" && n.text.length > 2048) ||
      (Array.isArray(n.attachments) && n.attachments.length > 0);
    if (shouldGzip === true) headers["Content-Encoding"] = "gzip";

    const reqOpts = {
      method: "POST",
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: url.pathname + url.search,
      headers,
      timeout: 0, // we manage granular timers below
    };

    // ---- Metrics (counters/timers) ----
    this.metrics.counters.mail_http_requests_total = (this.metrics.counters.mail_http_requests_total | 0) + 1;
    const t0 = Date.now();
    let tConnect = 0;
    let tTLS = 0;
    let tFirstByte = 0;
    let bytesSent = 0;
    let bytesRecv = 0;

    const req = https.request(reqOpts);
    // granular connect/tls timing
    req.on("socket", (sock) => {
      let connTimer = setTimeout(() => {
        req.destroy(Object.assign(new Error("ConnectTimeout"), { code: "ETIMEDOUT", transient: true }));
      }, (this._http.timeouts && this._http.timeouts.connectMs) | 0 || 8000);

      sock.once("connect", () => {
        if (tConnect === 0) tConnect = Date.now() - t0;
        if (connTimer) {
          clearTimeout(connTimer);
          connTimer = null;
        }
      });
      sock.once("secureConnect", () => {
        if (tTLS === 0) tTLS = Date.now() - t0;
      });
      sock.once("close", () => {
        if (connTimer) {
          clearTimeout(connTimer);
          connTimer = null;
        }
      });
    });

    // headers timeout (first byte of response)
    const headersTimer = setTimeout(() => {
      req.destroy(Object.assign(new Error("HeadersTimeout"), { code: "ETIMEDOUT", transient: true }));
    }, (this._http.timeouts && this._http.timeouts.headersMs) | 0 || 8000);

    // total read timeout (inactive response)
    req.setTimeout((this._http.timeouts && this._http.timeouts.readMs) | 0 || 20000, () => {
      req.destroy(Object.assign(new Error("ReadTimeout"), { code: "ETIMEDOUT", transient: true }));
    });

    // AbortSignal support
    if (ctx && ctx.signal && ctx.signal.aborted === true) {
      req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
    } else if (ctx && ctx.signal) {
      const onAbort = () => req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
      ctx.signal.addEventListener("abort", onAbort, { once: true });
      req.once("close", () => {
        if (ctx && ctx.signal && ctx.signal.removeEventListener) ctx.signal.removeEventListener("abort", onAbort);
      });
    }

    // Stream wiring (body -> [gzip] -> req)
    const body = new PassThrough();
    body.on("data", (c) => (bytesSent += c.length));

    if (shouldGzip === true) {
      const gz = zlib.createGzip({});
      body.pipe(gz).pipe(req);
    } else {
      body.pipe(req);
    }

    const responseP = new Promise((resolve, reject) => {
      req.on("response", (res) => {
        clearTimeout(headersTimer);
        tFirstByte = Date.now() - t0;
        const cap = (this._security && this._security.maxBytes) | 0 || 25 * 1024 * 1024;
        const chunks = [];
        let size = 0;

        res.on("data", (c) => {
          bytesRecv += c.length;
          size += c.length;
          if (cap && size > cap) {
            res.destroy(Object.assign(new Error("OversizeResponse"), { code: "EMAX" }));
            return;
          }
          chunks.push(c);
        });
        res.on("error", reject);
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          let json = null;
          try {
            json = JSON.parse(buf.toString("utf8"));
          } catch (_) {}
          const mapped = mapProviderResponse(res, json);
          mapped.headers = res.headers || {};

          // metrics
          this.metrics.counters.mail_http_bytes_recv_total = (this.metrics.counters.mail_http_bytes_recv_total | 0) + (buf.length | 0);
          _observe(this.metrics, "mail_http_duration_ms", "connect", tConnect);
          _observe(this.metrics, "mail_http_duration_ms", "tls", tTLS);
          _observe(this.metrics, "mail_http_duration_ms", "firstByte", tFirstByte);
          _observe(this.metrics, "mail_http_duration_ms", "total", Date.now() - t0);

          resolve(mapped);
        });
      });
      req.on("error", reject);
    });

    // Build and stream JSON payload (attachments/images are streamed base64)
    const sendAt = toMandrillSendAt(extras && extras.sendAt, n && n.scheduleAt);
    writeMandrillJSON(
      n,
      {
        apiKey: this._http.apiKey,
        template: hasTemplate === true ? extras.template : null,
        ip_pool: this._http.ip_pool,
        subaccount: this._http.subaccount,
        async: this._http.async,
        send_at: sendAt,
      },
      body,
      ctx && ctx.signal,
      this.logger
    )
      .then(() => body.end())
      .catch((e) => {
        body.destroy(e);
        req.destroy(e);
      });

    const out = await responseP;
    this.metrics.counters.mail_http_bytes_sent_total = (this.metrics.counters.mail_http_bytes_sent_total | 0) + (bytesSent | 0);

    // Error mapping returned? Throw for Provider._retryLoop/_classifyError logic.  :contentReference[oaicite:0]{index=0}
    if (out && out.error) {
      if (typeof out.resetAt === "number") {
        out.error.resetAt = out.resetAt;
      }
      throw out.error;
    }
    return out;
  }

  // ---- Webhooks (static) ----
  static verifyWebhook(headers, rawBody, { secret }) {
    const { verifyWebhook } = require("./webhook");
    return verifyWebhook(headers, rawBody, { secret });
  }

  static handleWebhook(req, res, { secret, onEvent, maxBytes, debounceMs }) {
    const { handleWebhook } = require("./webhook");
    return handleWebhook(req, res, { secret, onEvent, maxBytes, debounceMs });
  }
}

module.exports = MandrillProvider ;


