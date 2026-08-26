"use strict";

// src/core/modules/mail/providers/sparkpost/index.js

/**
 * SparkPostProvider — HTTP transmissions adapter (zero‑dep, CommonJS).
 * Relies on base Provider for queue, rate, retry, idempotency, hooks & DKIM. :contentReference[oaicite:0]{index=0}
 * Mirrors SMTPProvider’s subclassing pattern & DX conventions. :contentReference[oaicite:1]{index=1}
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


class SparkPostProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "sparkpost" }, opts || {}));
        this._cfg = {
            endpoint: "https://api.sparkpost.com/api/v1/transmissions",
            apiKey: null,
            subaccount: null, // -> X-MSYS-SUBACCOUNT
            ipPool: null, // -> X-MSYS-IP-POOL
            options: { click_tracking: true, open_tracking: true, transactional: false },
            sandbox: false,
            strict: true,
            timeouts: { connectMs: 8000, responseMs: 15000 },
            limits: { messageMaxBytes: 24 * 1024 * 1024, attachmentsMax: 50 },
            redact: { headers: [], paths: [] },
            mapper: null,
            rawMime: false,
        };
        // provider-scoped metrics (additive; keys live alongside base counters)
        this.metrics.counters.sparkpost_sends_total_ok = this.metrics.counters.sparkpost_sends_total_ok | 0;
        this.metrics.counters.sparkpost_sends_total_transient = this.metrics.counters.sparkpost_sends_total_transient | 0;
        this.metrics.counters.sparkpost_sends_total_permanent = this.metrics.counters.sparkpost_sends_total_permanent | 0;
        this.metrics.counters.sparkpost_bytes_total_request = this.metrics.counters.sparkpost_bytes_total_request | 0;
        this.metrics.counters.sparkpost_bytes_total_response = this.metrics.counters.sparkpost_bytes_total_response | 0;
        this.metrics.counters.sparkpost_rate_limits_total_retry_after = this.metrics.counters.sparkpost_rate_limits_total_retry_after | 0;
        this.metrics.histograms.sparkpost_duration_ms_request = this.metrics.histograms.sparkpost_duration_ms_request || [];
    }

    // -------- Fluent DX --------
    apiKey(k) {
        this._cfg.apiKey = String(k || "");
        return this;
    }
    endpoint(u) {
        this._cfg.endpoint = String(u || this._cfg.endpoint);
        return this;
    }
    subaccount(id) {
        this._cfg.subaccount = id == null ? null : String(id);
        return this;
    }
    ipPool(name) {
        this._cfg.ipPool = name == null ? null : String(name);
        return this;
    }
    options(o) {
        if (o && typeof o === "object") Object.assign(this._cfg.options, o);
        return this;
    }
    sandbox(v) {
        this._cfg.sandbox = v === true;
        return this;
    }
    strict(v) {
        this._cfg.strict = v !== false;
        return this;
    }
    timeouts(t) {
        if (t && typeof t === "object") Object.assign(this._cfg.timeouts, t);
        return this;
    }
    limits(l) {
        if (l && typeof l === "object") Object.assign(this._cfg.limits, l);
        return this;
    }
    redact(r) {
        if (r && typeof r === "object") Object.assign(this._cfg.redact, r);
        return this;
    }
    map(fn) {
        this._cfg.mapper = typeof fn === "function" ? fn : null;
        return this;
    }
    rawMime(v) {
        this._cfg.rawMime = v === true;
        return this;
    }

      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // -------- Core transport hook (HTTP) --------
    async _sendHTTP(n, ctx) {
        const t0 = Date.now();

        // Shape payload (strict guards + streaming attachments)
        const payload = await this._shape(n);

        // Optional raw MIME path: use base MIME graph to render a full RFC822 message.
        if (this._cfg.rawMime === true) {
            const mimeStream = this._buildMime(n, { sign: !!this._dkim });
            const email_rfc822 = await _streamToUtf8(mimeStream, this._cfg.limits.messageMaxBytes | 0);
            payload.content = { email_rfc822 };
        }

        const url = new URL(this._cfg.endpoint);
        const headers = Object.create(null);
        headers["Authorization"] = sanitizeHeader(String(this._cfg.apiKey || ""));
        headers["Content-Type"] = "application/json";
        headers["Accept"] = "application/json";
        if (this._cfg.subaccount) headers["X-MSYS-SUBACCOUNT"] = this._cfg.subaccount;
        if (this._cfg.ipPool) headers["X-MSYS-IP-POOL"] = this._cfg.ipPool;

        // Build body (bounded)
        const bodyStr = JSON.stringify(payload);
        const body = Buffer.from(bodyStr);
        if (body.length > (this._cfg.limits.messageMaxBytes | 0)) {
            const e = Object.assign(new Error("OversizeMessage"), { code: 413, transient: false });
            throw e;
        }

        // Dispatch
        const res = await this._requestJson({
            url,
            method: "POST",
            headers,
            body,
            timeouts: this._cfg.timeouts,
            signal: ctx && ctx.signal,
        });

        const dt = Date.now() - t0;
        this.metrics.histograms.sparkpost_duration_ms_request.push(dt);
        this.metrics.counters.sparkpost_bytes_total_request += body.length;
        this.metrics.counters.sparkpost_bytes_total_response += Buffer.byteLength(res.raw || "", "utf8");

        // Success
        if (res.statusCode >= 200 && res.statusCode < 300) {
            this.metrics.counters.sparkpost_sends_total_ok += 1;
            return {
                id: (res.body && (res.body.id || (res.body.results && res.body.results.id))) || n.idempotencyKey,
                provider: this.name,
                status: "ok",
                accepted: Array.isArray(n.envelope && n.envelope.to) ? n.envelope.to.slice(0) : (n.to || []).map((t) => t.address),
                rejected: [],
                headers: res.headers || Object.create(null),
            };
        }

        // Non-2xx → map to retry/permanent & throw (base Provider _retryLoop handles)  :contentReference[oaicite:2]{index=2}
        const transient = res.statusCode === 429 || res.statusCode >= 500;
        const err = Object.assign(new Error(_fmtErr(res)), {
            code: res.statusCode | 0,
            transient,
            details: res.body && res.body.errors ? res.body.errors : undefined,
            headers: res.headers || Object.create(null),
        });

        // Parse Retry-After to hint local limiter via _retryLoop(err.resetAt)  :contentReference[oaicite:3]{index=3}
        const ra = res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]);
        if (ra != null) {
            const waitMs = _retryAfterMs(String(ra));
            if (waitMs > 0) {
                err.resetAt = Date.now() + waitMs;
                this.metrics.counters.sparkpost_rate_limits_total_retry_after += 1;
            }
        }

        if (transient === true) {
            this.metrics.counters.sparkpost_sends_total_transient += 1;
        } else {
            this.metrics.counters.sparkpost_sends_total_permanent += 1;
        }
        throw err;
    }

    // -------- Shape normalized → SparkPost transmissions --------
    async _shape(n) {
        if (typeof this._cfg.mapper === "function") {
            // Allow user-provided full override
            return this._cfg.mapper(n);
        }

        if (this._cfg.strict === true) {
            // minimal guards (types; presence)
            if (!n || !n.from || !n.from.header) throw new Error("ShapeError: from required");
            if (!n.subject || typeof n.subject !== "string") throw new Error("ShapeError: subject required");
            if (!n.text && !n.html) throw new Error("ShapeError: text or html required");
            if (!n.to && (!n.envelope || !n.envelope.to)) throw new Error("ShapeError: recipients required");
        }

        // Recipients (to+cc+bcc collapsed). Micro‑yield every 64.  (B)
        const list = [];
        const rcpts = []
            .concat(Array.isArray(n.to) ? n.to : [])
            .concat(Array.isArray(n.cc) ? n.cc : [])
            .concat(Array.isArray(n.bcc) ? n.bcc : []);
        for (let i = 0; i < rcpts.length; i++) {
            const r = rcpts[i];
            list.push({
                address: r && r.address ? r.address : String(r || ""),
                substitution_data: {},
            });
            if ((i | 0) % 64 === 0) {
                await _yield();
            } // micro-yield
        }

        // Attachments (stream → base64 string, bounded)
        const atts = Array.isArray(n.attachments) ? n.attachments.slice(0, this._cfg.limits.attachmentsMax | 0 || 50) : [];
        const attachments = [];
        const inline_images = [];
        for (let i = 0; i < atts.length; i++) {
            const a = atts[i];
            const data = await _streamToB64String(a.stream, this._cfg.limits.messageMaxBytes | 0);
            const item = { name: a.cid ? String(a.cid) : String(a.filename || "attachment"), type: String(a.contentType || "application/octet-stream"), data };
            if (a && a.inline === true) inline_images.push(item);
            else attachments.push(item);
            if ((i | 0) % 8 === 0) {
                await _yield();
            } // cooperative for big files
        }

        // Headers (exclude Bcc to avoid header leak)
        const headers = Object.assign({}, n.headers || {});
        if (headers.Bcc) {
            delete headers.Bcc;
        }

        const payload = {
            options: Object.assign({ sandbox: this._cfg.sandbox }, this._cfg.options),
            campaign_id: Array.isArray(n.tags) && n.tags.length > 0 ? String(n.tags[0]) : undefined,
            metadata: Object.assign({}, n.metadata || {}),
            content: {
                from: n.from && n.from.header,
                subject: n.subject,
                html: typeof n.html === "string" ? n.html : undefined,
                text: typeof n.text === "string" ? n.text : undefined,
                headers,
            },
            recipients: list,
        };

        if (attachments.length > 0) payload.content.attachments = attachments;
        if (inline_images.length > 0) payload.content.inline_images = inline_images;

        return payload;
    }

    // -------- HTTPS JSON helper (bounded, TLS1.3, abort-aware) --------
    async _requestJson({ url, method, headers, body, timeouts, signal }) {
        return await new Promise((resolve, reject) => {
            const req = https.request({
                method: method || "POST",
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname + url.search,
                headers,
                // Security & timeouts
                minVersion: "TLSv1.3",
                ALPNProtocols: ["http/1.1"],
                timeout: (timeouts && timeouts.responseMs) | 0 || 15000,
            });

            // Abort wiring
            if (signal) {
                const onAbort = () => {
                    try {
                        req.destroy(Object.assign(new Error("Aborted"), { code: "ABORT", transient: true }));
                    } catch (_) {}
                };
                if (signal.aborted === true) return onAbort();
                signal.addEventListener("abort", onAbort, { once: true });
                req.once("close", () => {
                    try {
                        signal.removeEventListener("abort", onAbort);
                    } catch (_) {}
                });
            }

            req.on("timeout", () => {
                try {
                    req.destroy(Object.assign(new Error("Timeout"), { code: "ETIMEDOUT", transient: true }));
                } catch (_) {}
            });
            req.on("error", reject);

            const chunks = [];
            req.on("response", (res) => {
                res.on("data", (c) => {
                    chunks.push(c);
                });
                res.on("end", () => {
                    const raw = Buffer.concat(chunks).toString("utf8");
                    let parsed = null;
                    try {
                        parsed = JSON.parse(raw);
                    } catch (_) {}
                    resolve({ statusCode: res.statusCode | 0, headers: res.headers || {}, body: parsed, raw });
                });
            });

            req.end(body);
        });
    }
}

module.exports = SparkPostProvider;

// -------- internal helpers (local, zero‑dep) --------
function sanitizeHeader(v) {
    // CRLF defense
    return String(v || "")
        .replace(/[\r\n]+/g, " ")
        .trim();
}
function _fmtErr(res) {
    const base = `SparkPost ${res.statusCode | 0}`;
    if (res && res.body && Array.isArray(res.body.errors) && res.body.errors.length > 0) {
        const first = res.body.errors[0];
        const msg = first && (first.description || first.message) ? String(first.description || first.message) : "";
        return `${base}: ${msg}`;
    }
    return base;
}
function _retryAfterMs(val) {
    const s = String(val || "").trim();
    const n = Number(s);
    if (Number.isFinite(n) && n > 0) return n * 1000;
    const dt = Date.parse(s);
    if (Number.isFinite(dt)) return Math.max(1, dt - Date.now());
    return 0;
}
async function _yield() {
    await new Promise((r) => setImmediate(r));
}
async function _streamToUtf8(stream, cap) {
    const chunks = [];
    let size = 0;
    return await new Promise((resolve, reject) => {
        stream.on("data", (c) => {
            size += c.length;
            if (cap && size > (cap | 0)) {
                stream.destroy(Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: 413 }));
                return;
            }
            chunks.push(c);
        });
        stream.on("error", reject);
        stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
}
async function _streamToB64String(src, cap) {
    // Stream to base64 string with carry across chunk boundaries, bounded by cap
    const lineBytes = 57; // 76 chars per RFC, matches Provider’s _B64Transform design  :contentReference[oaicite:4]{index=4}
    let carry = Buffer.alloc(0);
    let out = "";
    let size = 0;

    return await new Promise((resolve, reject) => {
        const onData = (chunk) => {
            const data = Buffer.concat([carry, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
            let i = 0;
            for (; i + lineBytes <= data.length; i += lineBytes) {
                const slice = data.subarray(i, i + lineBytes);
                const piece = slice.toString("base64");
                size += piece.length;
                if (cap && size > (cap | 0)) {
                    cleanup();
                    reject(Object.assign(new Error("OversizeError: attachments exceed cap"), { code: 413 }));
                    return;
                }
                out += piece;
            }
            carry = data.subarray(i);
        };
        const onEnd = () => {
            if (carry.length > 0) {
                const piece = carry.toString("base64");
                size += piece.length;
                if (cap && size > (cap | 0)) {
                    cleanup();
                    reject(Object.assign(new Error("OversizeError: attachments exceed cap"), { code: 413 }));
                    return;
                }
                out += piece;
            }
            cleanup();
            resolve(out);
        };
        const onErr = (e) => {
            cleanup();
            reject(e);
        };
        const cleanup = () => {
            try {
                src.removeListener("data", onData);
            } catch (_) {}
            try {
                src.removeListener("end", onEnd);
            } catch (_) {}
            try {
                src.removeListener("error", onErr);
            } catch (_) {}
        };
        src.on("data", onData);
        src.on("end", onEnd);
        src.on("error", onErr);
    });
}


