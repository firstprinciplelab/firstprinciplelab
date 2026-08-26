"use strict";

// src/core/modules/mail/providers/resend/index.js

/**
 * ResendProvider — zero-dependency HTTP provider for Resend JSON API.
 *
 * Base Provider contract: src/submodules/provider/index.js  :contentReference[oaicite:0]{index=0}
 * SMTP subclass example (style & DX reference): src/submodules/providers/smtp/index.js  :contentReference[oaicite:1]{index=1}
 */

const Provider = require("../../provider");
const https = require("https");
const { URL } = require("url");
const { Transform, Writable, pipeline } = require("stream");
const { setTimeout: sleep } = require("timers/promises");

// --- local helpers (no deps) -------------------------------------------------
class _B64NoWrap extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
    }
    _transform(chunk, enc, cb) {
        try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            const data = this._carry.length ? Buffer.concat([this._carry, buf]) : buf;
            const rem = data.length % 3;
            const end = data.length - rem;
            if (end > 0) {
                this.push(Buffer.from(data.subarray(0, end).toString("base64"), "utf8"));
            }
            this._carry = rem ? data.subarray(end) : Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) {
                this.push(Buffer.from(this._carry.toString("base64"), "utf8"));
            }
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

class _RequestWriter extends Writable {
    constructor(req, bytesRef) {
        super();
        this._req = req;
        this._bytesRef = bytesRef;
    }
    _write(chunk, _enc, cb) {
        this._bytesRef.out += chunk.length | 0;
        if (this._req.write(chunk) === false) {
            this._req.once("drain", cb);
        } else {
            cb();
        }
    }
}


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

// --- Provider ----------------------------------------------------------------
class ResendProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "resend" }, opts));
        this._endpoint = (opts && opts.endpoint) || "https://api.resend.com";
        this._apiKey = (opts && opts.apiKey) || "";
        this._timeouts = Object.assign({ connectMs: 8000, headersMs: 8000, totalMs: 30000 }, (opts && opts.timeouts) || {});
        this._extraHeaders = Object.assign({}, (opts && opts.headers) || {});
        this._sandbox = opts && opts.sandbox === true;
        this._overrides = Object.assign({}, (opts && opts.overrides) || {});
        this._http2 = opts && opts.http2 === true; // reserved (opt-in; https by default)
        this._agent =
            (opts && opts.agent) ||
            new https.Agent({
                keepAlive: true,
                keepAliveMsecs: 1000,
                maxSockets: 64,
                maxFreeSockets: 16,
            });
    }

    // ------------- Fluent DX ---------------
    endpoint(u) {
        this._endpoint = String(u || "https://api.resend.com");
        return this;
    }
    apiKey(k) {
        this._apiKey = String(k || "");
        return this;
    }
    timeouts(t) {
        this._timeouts = Object.assign({ connectMs: 8000, headersMs: 8000, totalMs: 30000 }, t || {});
        return this;
    }
    agent(a) {
        this._agent = a || null;
        return this;
    }
    sandbox(b) {
        this._sandbox = b === true;
        return this;
    }
    headers(h) {
        this._extraHeaders = Object.assign(this._extraHeaders || {}, h || {});
        return this;
    }
    overrides(o) {
        this._overrides = Object.assign(this._overrides || {}, o || {});
        return this;
    }
    http2(b) {
        this._http2 = b === true;
        return this;
    }


      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // ------------- Mapper ------------------
    _toResendJSON(n) {
        const body = Object.create(null);

        // Required basics
        body.from = n && n.from && n.from.header ? n.from.header : n.from.address;
        body.to = (n.to || []).map((v) => (v && v.header ? v.header : v.address));

        // Optionals
        if ((n.cc && n.cc.length) | 0) body.cc = n.cc.map((v) => (v.header ? v.header : v.address));
        if ((n.bcc && n.bcc.length) | 0) body.bcc = n.bcc.map((v) => (v.header ? v.header : v.address));
        if (n.subject) body.subject = n.subject;
        if (typeof n.html === "string" && n.html.length > 0) body.html = n.html;
        if (typeof n.text === "string" && n.text.length > 0) body.text = n.text;

        // Reply-To (flatten to single string or array if multiple later)
        if (n.headers && n.headers["Reply-To"]) {
            body.reply_to = n.headers["Reply-To"];
        }

        // Provider-level custom headers (exclude auto/system)
        const passHeaders = {};
        if (n.headers && typeof n.headers === "object") {
            for (const k of Object.keys(n.headers)) {
                const kl = k.toLowerCase();
                if (kl === "date" || kl === "message-id" || kl === "mime-version" || kl === "content-type" || kl === "reply-to") continue;
                passHeaders[k] = String(n.headers[k]);
            }
        }

        // encode metadata as X-Meta-* headers (passthrough)
        if (n.metadata && typeof n.metadata === "object") {
            for (const mk of Object.keys(n.metadata)) {
                const hk = "X-Meta-" + mk.replace(/[^A-Za-z0-9\-]/g, "-");
                passHeaders[hk] = typeof n.metadata[mk] === "string" ? n.metadata[mk] : JSON.stringify(n.metadata[mk]);
            }
        }
        if (Object.keys(passHeaders).length > 0) {
            body.headers = passHeaders;
        }

        // tags -> Resend expects [{name, value}] (fallback value "1")
        if (Array.isArray(n.tags) && n.tags.length > 0) {
            body.tags = n.tags.map((t) => {
                if (t && typeof t === "object" && t.name) return { name: String(t.name), value: String(t.value != null ? t.value : "1") };
                return { name: String(t), value: "1" };
            });
        }

        // Optional templates (via overrides)
        if (this._overrides && this._overrides.template_id) {
            body.template_id = String(this._overrides.template_id);
            if (this._overrides && this._overrides.variables && typeof this._overrides.variables === "object") {
                body.variables = this._overrides.variables;
            }
        }

        // Sandbox hint via JSON headers (no secret leakage)
        if (this._sandbox === true) {
            body.headers = Object.assign(body.headers || {}, { "X-Resend-Sandbox": "true" });
        }

        return body;
    }

    // ------------- Core HTTP transport -------------
    async _sendHTTP(n, ctx) {
        const start = Date.now();
        const bytesRef = { out: 0, in: 0 };

        const u = new URL(this._endpoint);
        const path = u.pathname.endsWith("/emails") ? u.pathname : u.pathname.replace(/\/$/, "") + "/emails";
        const headers = Object.assign(
            {
                "content-type": "application/json",
                accept: "application/json",
                "user-agent": "rawnode-mail/1.0",
                authorization: this._apiKey ? `Bearer ${this._apiKey}` : undefined,
                "idempotency-key": n.idempotencyKey || undefined,
            },
            this._extraHeaders || {}
        );

        // redact secrets in metrics/logs ONLY; headers object carries real Authorization to the wire.

        const reqOpts = {
            protocol: u.protocol,
            hostname: u.hostname,
            port: u.port || (u.protocol === "https:" ? 443 : 80),
            path,
            method: "POST",
            agent: this._agent || undefined,
            headers,
            servername: u.hostname, // SNI
            minVersion: "TLSv1.2",
            signal: ctx && ctx.signal ? ctx.signal : undefined,
        };

        // Timers (connect, headers, total) -> Abort controller chain
        const ac = new AbortController();
        const upstream = ctx && ctx.signal;
        if (upstream && upstream.aborted === true) {
            const e = Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" });
            throw e;
        }
        const onAbort = () => ac.abort();
        if (upstream) upstream.addEventListener("abort", onAbort, { once: true });

        let connectTimer = null;
        let headersTimer = null;
        let totalTimer = null;

        const clearAllTimers = () => {
            if (connectTimer) clearTimeout(connectTimer), (connectTimer = null);
            if (headersTimer) clearTimeout(headersTimer), (headersTimer = null);
            if (totalTimer) clearTimeout(totalTimer), (totalTimer = null);
        };

        const req = https.request(Object.assign({}, reqOpts, { signal: ac.signal }));

        // connect timeout
        connectTimer = setTimeout(() => {
            req.destroy(Object.assign(new Error("ConnectTimeout"), { code: "ETIMEDOUT", transient: true }));
        }, this._timeouts.connectMs | 0 || 8000);

        req.on("socket", (sock) => {
            const onSecure = () => {
                if (connectTimer) clearTimeout(connectTimer), (connectTimer = null);
            };
            sock.once("secureConnect", onSecure);
            sock.once("connect", onSecure);
        });

        // headers timeout
        headersTimer = setTimeout(() => {
            req.destroy(Object.assign(new Error("HeadersTimeout"), { code: 408, transient: true }));
        }, this._timeouts.headersMs | 0 || 8000);

        // total timeout
        totalTimer = setTimeout(() => {
            req.destroy(Object.assign(new Error("TotalTimeout"), { code: "ETIME", transient: true }));
        }, this._timeouts.totalMs | 0 || 30000);

        // Write JSON body as a streaming document (attachments base64 streamed inline)
        const writeStr = (s) =>
            new Promise((resolve) => {
                const ok = req.write(s);
                bytesRef.out += Buffer.byteLength(s);
                if (ok === false) req.once("drain", resolve);
                else resolve();
            });

        const body = this._toResendJSON(n);

        // Open object
        await writeStr("{");

        // -- primitives & arrays (non-attachments) --
        let first = true;
        const put = async (k, v) => {
            if (first === false) await writeStr(",");
            first = false;
            await writeStr(JSON.stringify(k) + ":" + JSON.stringify(v));
        };
        const putRaw = async (k, rawAlreadyJSONEncoded) => {
            if (first === false) await writeStr(",");
            first = false;
            await writeStr(JSON.stringify(k) + ":" + rawAlreadyJSONEncoded);
        };

        await put("from", body.from);
        if (Array.isArray(body.to) && body.to.length) await put("to", body.to);
        if (Array.isArray(body.cc) && body.cc.length) await put("cc", body.cc);
        if (Array.isArray(body.bcc) && body.bcc.length) await put("bcc", body.bcc);
        if (typeof body.subject === "string") await put("subject", body.subject);
        if (typeof body.text === "string") await put("text", body.text);
        if (typeof body.html === "string") await put("html", body.html);
        if (typeof body.reply_to === "string" || Array.isArray(body.reply_to)) await put("reply_to", body.reply_to);
        if (body.headers && Object.keys(body.headers).length) await put("headers", body.headers);
        if (Array.isArray(body.tags) && body.tags.length) await put("tags", body.tags);
        if (this._overrides && typeof this._overrides === "object") {
            if (body.template_id) await put("template_id", body.template_id);
            if (body.variables) await put("variables", body.variables);
        }

        // Attachments: stream base64 directly into JSON string value
        const atts = Array.isArray(n.attachments) ? n.attachments : [];
        if (atts.length > 0) {
            await writeStr(first === true ? '"attachments":[' : ',"attachments":[');
            first = false;

            for (let i = 0; i < atts.length; i++) {
                const a = atts[i];
                // Validate filename/contentType presence
                const filename = a && a.filename ? String(a.filename) : "attachment";
                const contentType = a && a.contentType ? String(a.contentType) : undefined;

                if (i > 0) await writeStr(",");

                // Open attachment object (filename, content-type?, content)
                if (contentType) {
                    await writeStr('{"filename":' + JSON.stringify(filename) + ',"content_type":' + JSON.stringify(contentType) + ',"content":"');
                } else {
                    await writeStr('{"filename":' + JSON.stringify(filename) + ',"content":"');
                }

                // Stream to base64 (no CRLF), into the request writer
                await new Promise((resolve, reject) => {
                    const b64 = new _B64NoWrap();
                    const dest = new _RequestWriter(req, bytesRef);
                    const onErr = (e) => reject(e);
                    b64.once("error", onErr);
                    dest.once("error", onErr);
                    pipeline(a.stream, b64, dest, (err) => (err ? reject(err) : resolve()));
                });

                // Close "content" string and the object
                await writeStr('"}');
            }

            await writeStr("]");
        }

        // Close object & end request
        await writeStr("}");
        req.end();

        // Collect response
        const res = await new Promise((resolve, reject) => {
            req.on("response", (r) => {
                if (headersTimer) clearTimeout(headersTimer), (headersTimer = null);
                const chunks = [];
                r.on("data", (c) => {
                    bytesRef.in += c.length | 0;
                    chunks.push(c);
                });
                r.on("end", () => resolve({ statusCode: r.statusCode | 0, statusMessage: r.statusMessage || "", headers: r.headers || {}, body: Buffer.concat(chunks) }));
            });
            req.on("error", (e) => reject(e));
        }).finally(() => {
            clearAllTimers();
            if (upstream) upstream.removeEventListener("abort", onAbort);
        });

        // Metrics
        this.metrics.counters.mail_http_requests_total = (this.metrics.counters.mail_http_requests_total | 0) + 1;
        this.metrics.counters.mail_http_bytes_out_total = (this.metrics.counters.mail_http_bytes_out_total | 0) + (bytesRef.out | 0);
        this.metrics.counters.mail_http_bytes_in_total = (this.metrics.counters.mail_http_bytes_in_total | 0) + (bytesRef.in | 0);

        // Parse JSON (best-effort)
        let parsed = null;
        if (res.body && res.body.length > 0) {
            try {
                parsed = JSON.parse(res.body.toString("utf8"));
            } catch (_) {
                // keep parsed = null
            }
        }

        // Handle rate-limit hints (emit + hook)
        const rlRem = Number(res.headers && (res.headers["x-ratelimit-remaining"] || res.headers["x-rate-limit-remaining"]));
        const rlReset = res.headers && (res.headers["x-ratelimit-reset"] || res.headers["x-rate-limit-reset"]);
        if (Number.isFinite(rlRem) && rlRem >= 0) {
            this._rateState.tokens = Math.min(this._rate.burst | 0 || 20, rlRem | 0);
        }
        if (rlReset != null) {
            const resetMs = Number(rlReset) > 1e12 ? Number(rlReset) - Date.now() : Number(rlReset) * 1000;
            if (Number.isFinite(resetMs) && resetMs > 0) {
                this.emit("limit", { waitMs: resetMs });
                await this._runHook("onRateLimit", { waitMs: resetMs, type: "provider" });
            }
        }

        const ok = (res.statusCode | 0) >= 200 && (res.statusCode | 0) < 300;
        if (ok === true) {
            const id = (parsed && (parsed.id || parsed.message || (parsed.data && parsed.data.id))) || n.idempotencyKey;
            const out = {
                id,
                provider: this.name,
                status: "sent",
                accepted: n && n.envelope && Array.isArray(n.envelope.to) ? n.envelope.to.slice(0) : [],
                rejected: [],
                headers: res.headers || {},
                durationMs: Date.now() - start,
            };
            return out;
        }

        // Map error to typed Error (retryable vs not)
        const e = new Error((parsed && (parsed.message || parsed.error || parsed.detail)) || `HTTP ${res.statusCode} ${res.statusMessage}`);
        e.code = res.statusCode | 0;
        // retryables: 408/409/425/429/5xx
        if (e.code === 408 || e.code === 409 || e.code === 425 || e.code === 429 || e.code >= 500) {
            e.transient = true;
            const ra = res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]);
            if (ra) {
                const s = String(ra).trim();
                const n = Number(s);
                if (Number.isFinite(n) && n > 0) {
                    e.resetAt = Date.now() + n * 1000;
                } else {
                    const dt = Date.parse(s);
                    if (Number.isFinite(dt)) e.resetAt = dt;
                }
            }
        } else {
            e.transient = false;
        }
        // never leak Authorization
        e.context = {
            statusCode: res.statusCode | 0,
            headers: Object.assign({}, res.headers, { authorization: "[redacted]" }),
        };
        throw e;
    }
}

module.exports = ResendProvider;


