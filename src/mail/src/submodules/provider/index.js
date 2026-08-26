"use strict";

// src/submodules/provider/index.js

// RawNod Mail Module Provider
// Supports template rendering via rawnode-view TemplateEngine when .views(engine) is attached.  :contentReference[oaicite:10]{index=10}

// -------------------------------------------
// This module is built using only Node.js core APIs (https, tls, etc.) and vanilla JavaScript.
// It implements a unified interface to send emails for user registration, account verification,
// password changes, notifications, invoices, etc., and supports integration with popular email
// providers such as Mailgun, SendGrid, and Gmail via SMTP.
// -------------------------------------------

// Required Node.js core modules
const EventEmitter = require("events");

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { URL } = require("url");
const { Readable, PassThrough, Transform, pipeline } = require("stream");
const { setTimeout: sleep } = require("timers/promises");

// Optional RawNode view/mime integration. The standalone rawnode-mail package
// must not fail to load when embedded outside the full RawNode monorepo.
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../view") || _optionalRequire("../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../mime") || {};

const view = RawView
    ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime })
    : null;

class Provider extends EventEmitter {
    constructor(opts) {
        super();
        // opts: { name, defaults?, rate?, retry?, dkim?, queue?, logger?, metrics? }
        this.name = opts && opts.name ? String(opts.name) : "unknown";
        this.defaults = opts && opts.defaults ? opts.defaults : {};
        this.ready = true;

        // internal policies (safe defaults)
        this._rate = Object.assign({ burst: 20, perSec: 10 }, opts && opts.rate);
        this._retry = Object.assign({ max: 3, baseMs: 200, maxMs: 8000 }, opts && opts.retry);
        this._queue = Object.assign({ max: 5000 }, opts && opts.queue);
        this._dkim = opts && opts.dkim ? opts.dkim : null;

        // in‑mem helpers
        this._idempo = new Map(); // key -> expiresAt
        this._q = []; // priority queue

        // --- added: runtime state & defaults (additive) ---
        this.logger = opts && opts.logger ? opts.logger : { debug() {}, info() {}, warn() {}, error() {} };
        this.metrics = opts && opts.metrics ? opts.metrics : _makeDefaultMetrics();
        this._hooks = Object.create(null);
        this._security = Object.assign({ maxBytes: 25 * 1024 * 1024 }, opts && opts.security);
        this._queue.concurrency = this._queue.concurrency | 0 || 4;
        this._rateState = { tokens: this._rate.burst | 0 || 20, last: Date.now() };
        this._idempoTtl = opts && opts.idempotency && typeof opts.idempotency.ttlMs === "number" ? opts.idempotency.ttlMs | 0 : 60 * 60 * 1000;

        this._inflight = 0;
        this._drainRunning = false;
        this._closing = false;
        this._startedDrain = false;
        // View engine (rawnode-view / TemplateEngine) integration handle  :contentReference[oaicite:0]{index=0}
        //this._viewEngine = null;
        // --- Views (optional, auto) ---  // :contentReference[oaicite:0]{index=0}
        this._viewEngine = view || null;
        this._viewCfg = Object.assign(
            {
                auto: true, // auto‑instantiate when message uses { view:/subjectView:/markdown: }
                modulePath: null, // optional override to locate TemplateEngine
                viewsPath: path.join(process.cwd(), "views"),
                config: { cache: process.env.NODE_ENV === "production", autoEscape: true },
                debug: false,
            },
            opts && opts.views
        );

        // === BEGIN MODIFIED @ file: src/submodules/provider/index.js, line ~45 (inside constructor) ===
        this._rateState = { tokens: this._rate.burst | 0 || 20, last: Date.now() };

        // NEW: per-recipient-domain token-buckets (defaults conservative)
        this._domainRate = Object.assign({ perSec: 5, burst: 10 }, (opts && opts.domainRate) || {});
        this._domainState = new Map(); // domain -> { tokens, lastMs }
        // === END MODIFIED @ file: src/submodules/provider/index.js ===
    }

    // === BEGIN MODIFIED @ file: src/submodules/provider/index.js, line ~160 (add convenience alias next to .views()) ===
    // Convenience alias (DX): .viewEngine(engine) → .views(engine)
    viewEngine(engine = view) {
        if (!engine || typeof engine.render !== "function") {
            throw new Error("InvalidViewEngine: engine with .render required");
        }
        return this.views(engine);
    }
    // === END MODIFIED @ file: src/submodules/provider/index.js ===

    // High level
    async send(message, cfg) {
        if (this.ready === false) {
            throw new Error("ProviderNotReady");
        }
        const ctx = { signal: cfg && cfg.signal ? cfg.signal : undefined, meta: cfg && cfg.meta ? cfg.meta : undefined };
        await this._runHook("beforeNormalize", { message, ctx });
        const n = this._normalize(message);
        await this._runHook("afterNormalize", { normalized: n, ctx });

        /// added

        // Render view/subjectView/markdown into n.html/n.text/n.subject (auto‑engine if needed)
        await this._applyViews(n, { message }); // templating happens before queueing

        // Recompute idempotency if user didn't pin one (after templating)  // :contentReference[oaicite:1]{index=1}
        if (!message || message.idempotencyKey == null) {
            try {
                const h = crypto.createHash("sha256");
                h.update(
                    JSON.stringify({
                        from: n.from.address,
                        to: (n.to || []).map((v) => v.address),
                        cc: (n.cc || []).map((v) => v.address),
                        bcc: (n.bcc || []).map((v) => v.address),
                        subject: n.subject,
                        text: n.text,
                        html: n.html,
                        attachments: (n.attachments || []).map((x) => x.filename),
                    })
                );
                n.idempotencyKey = h.digest("hex");
            } catch (_) {}
        }

        // idempotency short-circuit
        if (n.idempotencyKey && this._idempotencyCheck(n.idempotencyKey) === true) {
            return { id: n.idempotencyKey, provider: this.name, status: "duplicate", accepted: (n.to || []).map((v) => v.address), rejected: [] };
        }
        const p = this._enqueue(n, { priority: n.priority || "normal", scheduleAt: n.scheduleAt || 0, ctx });
        if (this._startedDrain === false) {
            this._startedDrain = true;
            this._drainLoop();
        }
        return p;
    }

    async sendBatch(msgs, cfg) {
        const arr = Array.isArray(msgs) === true ? msgs : [];
        const limit = (cfg && cfg.concurrency | 0) || this._queue.concurrency | 0 || 4;
        const results = new Array(arr.length);
        let idx = 0,
            active = 0;
        return await new Promise((resolve, reject) => {
            const launchNext = () => {
                if (idx >= arr.length && active === 0) {
                    resolve(results);
                    return;
                }
                while (active < limit && idx < arr.length) {
                    const i = idx++;
                    active++;
                    this.send(arr[i], cfg)
                        .then((r) => {
                            results[i] = r;
                            active--;
                            launchNext();
                        })
                        .catch((e) => {
                            results[i] = { error: e && e.message ? e.message : String(e) };
                            active--;
                            launchNext();
                        });
                }
            };
            launchNext();
        });
    }

    async preview(message) {
        const n = this._normalize(message);
        await this._applyViews(n, { message }); // ensure preview respects views/markdown/subjectView  // :contentReference[oaicite:2]{index=2}

        // Render Markdown (if configured) before preview size computation.  :contentReference[oaicite:3]{index=3}
        if (typeof this._maybeRenderMarkdown === "function") {
            await this._maybeRenderMarkdown(n);
        }

        await this._maybeRenderSubject(n); // render subject from view if configured  :contentReference[oaicite:2]{index=2}
        // If a view/template is configured, render it before MIME preview.  :contentReference[oaicite:4]{index=4}
        await this._maybeRenderView(n);

        const mimeStream = this._buildMime(n, { sign: false, preview: true });
        const buf = await _streamToBuffer(mimeStream, this._security.maxBytes | 0);
        return { bytes: buf.length, mime: buf };
    }

    validate(message) {
        try {
            this._normalize(message);
            return { ok: true, errors: [] };
        } catch (e) {
            return { ok: false, errors: [e && e.message ? e.message : String(e)] };
        }
    }

    // Introspection / control
    capabilities() {
        const caps = [];
        if (this._sendHTTP !== Provider.prototype._sendHTTP) caps.push("http");
        if (this._sendSMTP !== Provider.prototype._sendSMTP) caps.push("smtp");
        if (this._sendSMTP !== Provider.prototype._sendSMTP && this.name === "sendmail") {
            caps.push("sendmail");
        }

        if (this._dkim) caps.push("dkim");
        caps.push("queue", "rate", "retry", "idempotency", "metrics", "hooks");
        return caps;
    }

    stats() {
        return {
            provider: this.name,
            queueDepth: this._q.length | 0,
            inflight: this._inflight | 0,
            rateTokens: this._rateState.tokens,
            idempotencySize: this._idempo.size,
            ready: this.ready === true,
            bytesTotal: this.metrics && this.metrics.counters ? this.metrics.counters.mail_bytes_total || 0 : 0,
        };
    }

    close() {
        this.ready = false;
        this._closing = true;
        return new Promise((resolve) => {
            const tick = () => {
                if ((this._q.length | 0) === 0 && (this._inflight | 0) === 0) {
                    resolve();
                    return;
                }
                setImmediate(tick);
            };
            tick();
        });
    }

    // Plugins & hooks
    use(plugin, opts) {
        if (typeof plugin === "function") {
            try {
                plugin(this, opts || {});
            } catch (e) {
                this.logger.warn && this.logger.warn("plugin error", e);
            }
        }
        return this;
    }

    hooks(h) {
        if (h && typeof h === "object") {
            for (const k of Object.keys(h)) {
                this._hooks[k] = typeof h[k] === "function" ? h[k] : this._hooks[k];
            }
        }
        return this;
    }

    // Chainable: attach a view engine instance (expects .render(name, data) and optional .renderStream)  :contentReference[oaicite:1]{index=1}
    views(engine) {
        if (!engine || typeof engine.render !== "function") {
            throw new Error("InvalidViewEngine: engine with .render(name,data) required");
        }
        this._viewEngine = engine;
        return this;
    }

        // DX alias: same semantics as .views(engine) (keeps provider-level viewEngine sugar uniform)
    viewEngine(engine) {
        return this.views(engine);
    }

    // === BEGIN MODIFIED @ file: src/submodules/provider/index.js, line ~780 (add new helpers at class scope, after existing methods) ===
    async _domainGate(n) {
        try {
            const domains = [];
            if (n && n.to) for (const r of n.to) domains.push(r.domain);
            if (n && n.cc) for (const r of n.cc) domains.push(r.domain);
            if (n && n.bcc) for (const r of n.bcc) domains.push(r.domain);
            if (domains.length === 0) return;

            // pick the most constrained domain (max pressure)
            const seen = new Set();
            for (const d of domains) {
                if (seen.has(d) === true) continue;
                seen.add(d);
                const key = String(d || "");
                const now = Date.now();
                let s = this._domainState.get(key);
                if (!s) {
                    s = { tokens: this._domainRate.burst | 0 || 10, lastMs: now };
                    this._domainState.set(key, s);
                }
                // refill
                const perSec = this._domainRate.perSec | 0 || 5;
                if (perSec > 0) {
                    const elapsed = Math.max(0, now - s.lastMs);
                    const refill = (elapsed / 1000) * perSec;
                    if (refill > 0) {
                        s.tokens = Math.min(this._domainRate.burst | 0 || 10, s.tokens + refill);
                        s.lastMs = now;
                    }
                }
                // take one token—or tiny sleep until available
                while (s.tokens < 1) {
                    await new Promise((r) => setTimeout(r, 2));
                    const t = Date.now();
                    const elapsed = Math.max(0, t - s.lastMs);
                    const refill = (elapsed / 1000) * (this._domainRate.perSec | 0 || 5);
                    if (refill > 0) {
                        s.tokens = Math.min(this._domainRate.burst | 0 || 10, s.tokens + refill);
                        s.lastMs = t;
                    }
                }
                s.tokens -= 1;
            }
        } catch (_) {
            /* never throw */
        }
    }

    // Health probe (subclasses may override)
    async probe(_ctx) {
        return { ok: true, rttMs: 0, caps: this.capabilities() };
    }

    // Alias to keep API explicit without breaking existing code
    async sendOne(message, cfg) {
        return this.send(message, cfg);
    }
    // === END MODIFIED @ file: src/submodules/provider/index.js ===

    // --- Protected extension points (for subclasses) -------------------------
    async _dispatch(n, ctx) {
        // await this._runHook("beforeDispatch", { normalized: n, ctx });
        // === BEGIN MODIFIED @ file: src/submodules/provider/index.js, line ~190 (inside _dispatch, just after beforeDispatch hook) ===
        await this._runHook("beforeDispatch", { normalized: n, ctx });

        // NEW: per-domain gate before global rate gate (non-blocking micro-waits)
        await this._domainGate(n);

        await this._rateGate();
        // === END MODIFIED @ file: src/submodules/provider/index.js ===

        await this._rateGate();
        const doSend = async (attempt) => {
            if (ctx && ctx.signal && ctx.signal.aborted === true) {
                throw Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" });
            }
            let res;
            // Render view → html/text if requested and engine is present, before building MIME.  :contentReference[oaicite:5]{index=5}
            await this._maybeRenderView(n);

            if (this._sendSMTP !== Provider.prototype._sendSMTP) {
                await this._maybeRenderSubject(n); // subject templating (rawnode-view)  :contentReference[oaicite:3]{index=3}

                // Render Markdown, then any HTML/text views, then subject (if those helpers exist).  :contentReference[oaicite:4]{index=4}
                if (typeof this._maybeRenderMarkdown === "function") {
                    await this._maybeRenderMarkdown(n);
                }
                if (typeof this._maybeRenderView === "function") {
                    await this._maybeRenderView(n);
                }
                if (typeof this._maybeRenderSubject === "function") {
                    await this._maybeRenderSubject(n);
                }

                const mime = this._buildMime(n, { sign: !!this._dkim, attempt });
                res = await this._sendSMTP(n, Object.assign({}, ctx, { mime }));
            } else if (this._sendHTTP !== Provider.prototype._sendHTTP) {
                res = await this._sendHTTP(n, ctx || {});
            } else {
                throw new Error("No transport implemented");
            }
            return res;
        };
        const res = await this._retryLoop(doSend, ctx || {});

        // Hint local rate limiter from generic Retry-After (seconds or HTTP-date)
        {
            const raVal = res && res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]);
            if (raVal != null) {
                let waitMs = 0;
                const s = String(raVal).trim();
                const n = Number(s);
                if (Number.isFinite(n) && n > 0) {
                    waitMs = n * 1000;
                } else {
                    const dt = Date.parse(s);
                    if (Number.isFinite(dt)) {
                        waitMs = Math.max(1, dt - Date.now());
                    }
                }
                if (waitMs > 0) {
                    this.emit("limit", { waitMs });
                    await this._runHook("onRateLimit", { waitMs, type: "retry-after" });
                    await sleep(waitMs);
                }
            }
        }

        // Honor generic HTTP Retry-After hints from providers (e.g., Gmail REST)
        const _ra = Number(res && res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]));
        if (Number.isFinite(_ra) && _ra > 0) {
            const waitMs = _ra * 1000;
            this.emit("limit", { waitMs });
            await this._runHook("onRateLimit", { waitMs, type: "retry-after" });
            await sleep(waitMs);
        }

        // Recipient-limit feedback (Mailgun): if remaining == 0, wait until reset
        const rcptRem = Number(res && res.headers && res.headers["x-recipient-remaining"]);
        const rcptReset = Number(res && res.headers && res.headers["x-recipient-reset"]);
        if (Number.isFinite(rcptRem) && rcptRem <= 0 && Number.isFinite(rcptReset) && rcptReset > Date.now()) {
            const waitMs = Math.max(1, rcptReset - Date.now());
            this.emit("limit", { waitMs });
            await this._runHook("onRateLimit", { waitMs, type: "recipient" });
            await sleep(waitMs);
        }
        // Hint local rate limiter from Mailgun response headers (if present)
        if (res && res.headers) {
            const rem = Number(res.headers["x-ratelimit-remaining"] || res.headers["x-rate-limit-remaining"]);
            const reset = Number(res.headers["x-ratelimit-reset"] || res.headers["x-rate-limit-reset"]);
            if (Number.isFinite(rem) && rem >= 0) {
                this._rateState.tokens = Math.min(this._rate.burst | 0 || 20, rem | 0);
            }
            if (Number.isFinite(reset) && reset > 0) {
                this._rateState.last = Date.now();
            }
        }

        if (n.idempotencyKey) {
            this._rememberIdempotency(n.idempotencyKey);
        }
        await this._runHook("afterDispatch", { normalized: n, ctx, result: res });
        return res;
    }

    async _sendHTTP(n, ctx) {
        throw new Error("HTTP transport not implemented");
    }
    async _sendSMTP(n, ctx) {
        throw new Error("SMTP transport not implemented");
    }

    // --- Protected utilities (shared) ----------------------------------------
    _normalize(msg) {
        const m = Object.assign({}, this.defaults || {}, msg || {});
        // --- address helpers
        const parseOne = (val, field) => {
            const s = String(val || "").trim();
            if (s.length === 0) {
                throw new Error(`ValidationError: ${field} required`);
            }
            if (/[\r\n]/.test(s) === true) {
                throw new Error(`PolicyViolationError: header newline in ${field}`);
            }
            const m = s.match(/^(.*)<([^>]+)>$/);
            let name = "",
                address = s;
            if (m) {
                name = String(m[1] || "")
                    .trim()
                    .replace(/^"|"$/g, "");
                address = String(m[2] || "").trim();
            }
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
                throw new Error(`ValidationError: invalid email in ${field}`);
            }
            const domain = address.split("@")[1];
            const headerName = name && name.length > 0 ? _encodeHeaderValue(name) + " " : "";
            return { name, address, domain, header: `${headerName}<${address}>` };
        };
        const parseMany = (val, field) => {
            const list = Array.isArray(val) ? val : typeof val === "string" && val.length ? val.split(",") : [];
            return list.filter(Boolean).map((v) => parseOne(v, field));
        };

        const from = parseOne(m.from, "from");
        const to = parseMany(m.to, "to");
        const cc = parseMany(m.cc, "cc");
        const bcc = parseMany(m.bcc, "bcc");
        if ((to.length | 0) + (cc.length | 0) + (bcc.length | 0) === 0) {
            throw new Error("ValidationError: at least one recipient");
        }

        // headers
        const headers = {};
        if (m.headers && typeof m.headers === "object") {
            for (const k of Object.keys(m.headers)) {
                const name = String(k || "").trim();
                if (!/^[\x21-\x39\x3B-\x7E]+$/.test(name)) {
                    throw new Error("PolicyViolationError: bad header name");
                }
                const val = String(m.headers[k]);
                if (/[\r\n]/.test(val) === true) {
                    throw new Error("PolicyViolationError: header newline");
                }
                headers[name] = String(val);
            }
        }

        // Template (view) inputs are captured for later rendering (async), without blocking normalization.  :contentReference[oaicite:2]{index=2}
        const viewIn = (() => {
            if (typeof m.view === "string") return { name: m.view, data: m.viewData || m.locals || m.data || {} };
            if (m.view && typeof m.view === "object") {
                return {
                    name: String(m.view.name || m.view.template || ""),
                    data: m.view.data || m.view.locals || m.view.vars || m.viewData || m.locals || m.data || {},
                    textName: m.view.text || m.textView || null,
                    textData: m.view.textData || m.textViewData || null,
                };
            }
            if (typeof m.viewName === "string") return { name: m.viewName, data: m.viewData || m.locals || m.data || {} };
            return null;
        })();

        //const subject = _sanitizeUnicode(String(m.subject || ""));
        let subjectView = null;
        let subject;
        if (m && typeof m.subject === "object" && m.subject && typeof m.subject.view === "string") {
            subjectView = { name: String(m.subject.view), data: m.subject.data && typeof m.subject.data === "object" ? m.subject.data : {} };
            subject = ""; // will be rendered later if a view engine is attached  :contentReference[oaicite:0]{index=0}
        } else if (typeof m.subjectView === "string") {
            subjectView = { name: String(m.subjectView), data: m.subjectViewData || m.subjectData || {} };
            subject = ""; // render later from subjectView  :contentReference[oaicite:1]{index=1}
        } else {
            subject = _sanitizeUnicode(String(m.subject || ""));
        }

        // Capture Markdown view inputs (top-level or inside view{}), rendered later.  :contentReference[oaicite:1]{index=1}

        // Capture Markdown view inputs and/or raw markdown literal.  :contentReference[oaicite:0]{index=0}
        const { markdownRaw, markdownIn } = (() => {
            let markdownRaw = null;
            let markdownIn = null;

            // Heuristic: treat as template name only when it looks like a path token (no spaces, no '#', safe filename chars)
            const looksLikeTpl = (s) => typeof s === "string" && /^[A-Za-z0-9._\-\/]+$/.test(s) && !/\s/.test(s) && s.indexOf("#") === -1;

            // Top-level: markdown (either a raw markdown literal or a template name)
            if (typeof m.markdown === "string") {
                if (m.markdownData || (m.view && m.view.markdown) || looksLikeTpl(m.markdown)) {
                    markdownIn = { name: m.markdown, data: m.markdownData || m.locals || m.data || {} };
                } else {
                    markdownRaw = m.markdown;
                }
            }

            // view: { markdown, markdownData } (always a template)
            if (!markdownIn && m.view && typeof m.view === "object" && typeof m.view.markdown === "string") {
                markdownIn = {
                    name: String(m.view.markdown),
                    data: m.view.markdownData || m.view.data || m.view.locals || m.view.vars || m.viewData || m.locals || m.data || {},
                };
            }

            // Aliases: markdownView/markdownViewData
            if (!markdownIn && typeof m.markdownView === "string") {
                markdownIn = { name: m.markdownView, data: m.markdownViewData || {} };
            }

            return { markdownRaw, markdownIn };
        })();

        const text = typeof m.text === "string" ? String(m.text) : m.text == null ? null : String(m.text);
        const html = typeof m.html === "string" ? String(m.html) : m.html == null ? null : String(m.html);

        // attachments
        const attsIn = Array.isArray(m.attachments) ? m.attachments : [];
        const attachments = [];
        for (const a of attsIn) {
            const filename = a && a.filename ? String(a.filename) : "attachment";
            const contentType = a && a.contentType ? String(a.contentType) : "application/octet-stream";
            const cid = a && a.cid ? String(a.cid) : null;
            let stream = null;
            if (a && a.stream && typeof a.stream.pipe === "function") {
                stream = a.stream;
            } else if (a && a.path) {
                stream = fs.createReadStream(String(a.path));
            } else if (a && a.content != null) {
                const buf = Buffer.isBuffer(a.content) ? a.content : Buffer.from(String(a.content));
                stream = Readable.from(buf);
            } else {
                continue;
            }
            attachments.push({ filename, contentType, cid, stream, inline: cid != null });
        }

        // priority & schedule
        const priority = m.priority === "high" || m.priority === "low" ? m.priority : "normal";
        const scheduleAt = m.scheduleAt instanceof Date ? m.scheduleAt.getTime() : typeof m.scheduleAt === "number" ? m.scheduleAt : 0;

        // idempotency
        let idempotencyKey = m.idempotencyKey;
        if (!idempotencyKey) {
            const h = crypto.createHash("sha256");
            const viewKey = viewIn ? { view: String(viewIn.name || ""), data: viewIn.data || {} } : null; // include template inputs for stable key
            const subjectTpl = subjectView ? { view: subjectView.name, data: subjectView.data || {} } : null;
            h.update(
                JSON.stringify({
                    from: from.address,
                    to: to.map((v) => v.address),
                    cc: cc.map((v) => v.address),
                    bcc: bcc.map((v) => v.address),
                    subject,
                    subjectView: subjectTpl, // include template inputs for stable key
                    text,
                    html,
                    view: viewKey,
                    attachments: attachments.map((x) => x.filename),
                })
            );
            // Include markdown view inputs in the hash for stable idempotency when present.  :contentReference[oaicite:2]{index=2}

            // Include markdown view/raw inputs for stable idempotency.  :contentReference[oaicite:2]{index=2}
            if (markdownIn) {
                h.update(JSON.stringify({ markdownView: { view: markdownIn.name, data: markdownIn.data || {} } }));
            }
            if (markdownRaw != null) {
                h.update(String(markdownRaw));
            }

            idempotencyKey = h.digest("hex");
        }

        // Attach X-Idempotency-Key for upstream visibility when using HTTP providers
        if (headers["X-Idempotency-Key"] == null) {
            headers["X-Idempotency-Key"] = idempotencyKey;
        }

        // Optional compliance headers: List-Unsubscribe / List-Unsubscribe-Post
        if (m && typeof m.list === "object") {
            const lu = [];
            if (m.list.unsubscribeMailto) {
                lu.push(`<mailto:${String(m.list.unsubscribeMailto)}>`);
            }
            if (m.list.unsubscribeUrl) {
                lu.push(`<${String(m.list.unsubscribeUrl)}>`);
            }
            if (lu.length > 0 && headers["List-Unsubscribe"] == null) {
                headers["List-Unsubscribe"] = lu.join(", ");
            }
            if (m.list.post && headers["List-Unsubscribe-Post"] == null) {
                headers["List-Unsubscribe-Post"] = String(m.list.post);
            }
        }

        // auto headers
        const date = new Date();
        const messageId = `<rn.${date.getTime()}.${crypto.randomBytes(8).toString("hex")}@${from.domain}>`;
        headers["Message-ID"] = headers["Message-ID"] || messageId;
        headers["Date"] = headers["Date"] || date.toUTCString();
        headers["MIME-Version"] = headers["MIME-Version"] || "1.0";
        if (m.replyTo) {
            const rt = parseOne(m.replyTo, "replyTo");
            headers["Reply-To"] = rt.header;
        }

        // envelope for SMTP
        const envelope = { from: from.address, to: [].concat(to, cc, bcc).map((v) => v.address) };

        const view = viewIn && viewIn.name ? viewIn : null;

        return {
            envelope,
            from,
            to,
            cc,
            bcc,
            // subject,
            // markdownView: markdownIn && markdownIn.name ? markdownIn : null, // ← NEW
            subject,
            markdown: markdownRaw || null, // ← NEW: raw markdown literal (optional)  :contentReference[oaicite:1]{index=1}
            markdownView: markdownIn && markdownIn.name ? markdownIn : null, // (existing) markdown template descriptor

            subjectView,
            text,
            html,
            attachments,
            headers,
            tags: Array.isArray(m.tags) ? m.tags.slice(0) : [],
            metadata: m.metadata && typeof m.metadata === "object" ? Object.assign({}, m.metadata) : {},
            priority,
            scheduleAt,
            idempotencyKey,
            // -- added: carry bulkOverrides through normalization (additive)  :contentReference[oaicite:0]{index=0}
            bulkOverrides: m && typeof m.bulkOverrides === "object" ? Object.assign({}, m.bulkOverrides) : null,
            view, // ← NEW (holds { name, data, textName?, textData? } when provided)
        };
    }

    _buildMime(n, opts) {
        const sign = opts && opts.sign === true && this._dkim;
        const out = new PassThrough();
        (async () => {
            try {
                const altBoundary = `rn_alt_${crypto.randomBytes(6).toString("hex")}`;
                const relBoundary = `rn_rel_${crypto.randomBytes(6).toString("hex")}`;
                const mixBoundary = `rn_mix_${crypto.randomBytes(6).toString("hex")}`;

                const hasText = typeof n.text === "string" && n.text.length > 0;
                const hasHtml = typeof n.html === "string" && n.html.length > 0;

                const atts = Array.isArray(n.attachments) ? n.attachments : [];
                const inlines = atts.filter((a) => a && a.inline === true);
                const files = atts.filter((a) => !a || a.inline !== true);
                const hasInline = (inlines.length | 0) > 0;
                const hasFiles = (files.length | 0) > 0;
                const hasAtts = hasInline || hasFiles;

                // spool body to temp file while hashing for DKIM bh=
                const tmpPath = path.join(os.tmpdir(), `rnmail-${crypto.randomBytes(8).toString("hex")}.body`);
                const w = fs.createWriteStream(tmpPath);
                const bodyHash = crypto.createHash("sha256");
                const cap = this._security && this._security.maxBytes | 0;
                const writtenRef = { bytes: 0 };

                const writeBuf = (b) => {
                    if (cap && writtenRef.bytes + b.length > (cap | 0)) {
                        const e = Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: "EMAX" });
                        w.destroy(e);
                        throw e;
                    }
                    w.write(b);
                    bodyHash.update(b);
                    writtenRef.bytes += b.length;
                };
                const writeStr = (s) => writeBuf(Buffer.from(s, "utf8"));

                // Compose body with proper MIME graph:
                // multipart/mixed
                //   ├─ multipart/related (if html + inline)
                //   │    ├─ multipart/alternative (if text + html)
                //   │    ├─ text/plain or text/html
                //   │    └─ inline (cid...)*
                //   └─ attachments (non-inline)*

                if (hasAtts === true) {
                    writeStr(`--${mixBoundary}\r\n`);
                    if (hasHtml === true && hasInline === true) {
                        // related part holding alt/html + inline CIDs
                        writeStr(`Content-Type: multipart/related; boundary="${relBoundary}"\r\n\r\n`);

                        if (hasText === true) {
                            writeStr(`--${relBoundary}\r\nContent-Type: multipart/alternative; boundary="${altBoundary}"\r\n\r\n`);
                            writeStr(`--${altBoundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                            await _pipeQP(Readable.from(n.text), w, bodyHash, cap, writtenRef);
                            writeStr(`\r\n--${altBoundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                            await _pipeQP(Readable.from(n.html), w, bodyHash, cap, writtenRef);
                            writeStr(`\r\n--${altBoundary}--\r\n`);
                        } else {
                            writeStr(`--${relBoundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                            await _pipeQP(Readable.from(n.html), w, bodyHash, cap, writtenRef);
                            writeStr(`\r\n`);
                        }

                        for (const a of inlines) {
                            writeStr(`--${relBoundary}\r\n`);
                            const extra = a.cid ? `\r\nContent-ID: <${a.cid}>` : "";
                            writeStr(`Content-Type: ${a.contentType}; name="${_qValue(a.filename)}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: inline; filename="${_qValue(a.filename)}"${extra}\r\n\r\n`);
                            await _pipeB64(a.stream, w, bodyHash, cap, writtenRef);
                            writeStr(`\r\n`);
                        }
                        writeStr(`--${relBoundary}--\r\n`);
                    } else if (hasText === true && hasHtml === true) {
                        writeStr(`Content-Type: multipart/alternative; boundary="${altBoundary}"\r\n\r\n`);
                        writeStr(`--${altBoundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.text), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n--${altBoundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.html), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n--${altBoundary}--\r\n`);
                    } else if (hasHtml === true) {
                        writeStr(`Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.html), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n`);
                    } else {
                        writeStr(`Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.text || ""), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n`);
                    }

                    // non-inline attachments
                    for (const a of files) {
                        writeStr(`--${mixBoundary}\r\n`);
                        writeStr(`Content-Type: ${a.contentType}; name="${_qValue(a.filename)}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${_qValue(a.filename)}"\r\n\r\n`);
                        await _pipeB64(a.stream, w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n`);
                    }
                    writeStr(`--${mixBoundary}--\r\n`);
                } else {
                    // No attachments
                    if (hasText === true && hasHtml === true) {
                        writeStr(`--${altBoundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.text), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n--${altBoundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.html), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n--${altBoundary}--\r\n`);
                    } else if (hasHtml === true) {
                        writeStr(`Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.html), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n`);
                    } else {
                        writeStr(`Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n`);
                        await _pipeQP(Readable.from(n.text || ""), w, bodyHash, cap, writtenRef);
                        writeStr(`\r\n`);
                    }
                }

                await _finalizeWrite(w);
                const bh = bodyHash.digest("base64");

                // Compose headers
                const hdrs = [];
                hdrs.push(["From", n.from.header]);
                if ((n.to.length | 0) > 0) hdrs.push(["To", n.to.map((v) => v.header).join(", ")]);
                if ((n.cc.length | 0) > 0) hdrs.push(["Cc", n.cc.map((v) => v.header).join(", ")]);
                if (n.headers && n.headers["Reply-To"]) hdrs.push(["Reply-To", n.headers["Reply-To"]]);
                hdrs.push(["Subject", _encodeHeaderValue(n.subject || "")]);
                hdrs.push(["Date", n.headers["Date"]]);
                hdrs.push(["Message-ID", n.headers["Message-ID"]]);
                hdrs.push(["MIME-Version", "1.0"]);

                if (hasAtts === true) {
                    hdrs.push(["Content-Type", `multipart/mixed; boundary="${mixBoundary}"`]);
                } else if (hasText === true && hasHtml === true) {
                    hdrs.push(["Content-Type", `multipart/alternative; boundary="${altBoundary}"`]);
                } // single-part sets its own headers in body

                for (const k of Object.keys(n.headers)) {
                    if (k === "Date" || k === "Message-ID" || k === "MIME-Version" || k === "Reply-To") continue;
                    if (k.toLowerCase() === "content-type") continue;
                    hdrs.push([k, String(n.headers[k])]);
                }

                if (sign === true) {
                    const dkimHeader = this._dkimSign(hdrs, bh);
                    if (dkimHeader) hdrs.unshift(["DKIM-Signature", dkimHeader]);
                }

                const headerBlock = Buffer.from(hdrs.map(([k, v]) => `${k}: ${_foldHeader(String(k), String(v))}\r\n`).join("") + `\r\n`, "utf8");
                out.write(headerBlock);
                this.metrics.counters.mail_bytes_total = (this.metrics.counters.mail_bytes_total | 0) + headerBlock.length + (writtenRef.bytes | 0);

                const rs = fs.createReadStream(tmpPath);
                rs.on("error", (e) => out.destroy(e));
                rs.on("close", () => {
                    try {
                        fs.unlink(tmpPath, () => {});
                    } catch {}
                });
                rs.pipe(out);
            } catch (err) {
                out.destroy(err);
            }
        })();
        return out;
    }

    _dkimSign(headers, bh) {
        try {
            const cfg = this._dkim;
            if (!cfg || !cfg.domain || !cfg.selector || !cfg.keyPem) {
                return null;
            }
            const d = String(cfg.domain);
            const s = String(cfg.selector);
            const a = (cfg.algorithm || "rsa-sha256").toLowerCase();
            if (a !== "rsa-sha256" && a !== "ed25519-sha256") {
                return null;
            }
            // choose headers to sign
            const names = ["from", "to", "subject", "date", "message-id", "mime-version", "content-type"];
            const hlist = [];
            for (const [k] of headers) {
                const kn = String(k).toLowerCase();
                if (names.indexOf(kn) !== -1) {
                    hlist.push(kn);
                }
            }
            const htag = hlist.join(":");
            const ts = Math.floor(Date.now() / 1000);
            const base = `v=1; a=${a}; d=${d}; s=${s}; c=relaxed/simple; q=dns/txt; t=${ts}; h=${htag}; bh=${bh}; b=`;
            // canonicalize headers (relaxed)
            const canon = [];
            for (const [k, v] of headers) {
                const hn = k.toLowerCase().trim();
                const hv = String(v)
                    .replace(/\r?\n\s*/g, " ")
                    .replace(/\s+/g, " ")
                    .trim();
                canon.push(`${hn}:${hv}\r\n`);
            }
            const dkimLineCanon = `dkim-signature:${base}\r\n`;
            const signingInput = Buffer.concat([Buffer.from(canon.join(""), "utf8"), Buffer.from(dkimLineCanon, "utf8")]);

            let sig;
            if (a === "rsa-sha256") {
                const signer = crypto.createSign("RSA-SHA256");
                signer.update(signingInput);
                sig = signer.sign(cfg.keyPem);
            } else {
                // ed25519-sha256 signs the header hash (sha256)
                const h = crypto.createHash("sha256").update(signingInput).digest();
                sig = crypto.sign(null, h, cfg.keyPem); // Node supports ed25519 with null algorithm
            }
            const b = sig.toString("base64").replace(/(.{76})/g, "$1\r\n ");
            return `${base}${b}`;
        } catch (e) {
            this.logger.warn && this.logger.warn("dkim sign error", e.message || e);
            return null;
        }
    }

    _idempotencyCheck(key) {
        const k = String(key);
        if (this._idempo.has(k) === false) {
            return false;
        }
        const exp = this._idempo.get(k) | 0;
        if (Date.now() > exp) {
            this._idempo.delete(k);
            return false;
        }
        return true;
    }

    _rememberIdempotency(key) {
        const k = String(key);
        const ttl = this._idempoTtl | 0;
        this._idempo.set(k, Date.now() + (ttl > 0 ? ttl : 60 * 60 * 1000));
    }

    async _rateGate() {
        const perSec = this._rate.perSec | 0 || 10;
        const burst = this._rate.burst | 0 || 20;
        for (;;) {
            const now = Date.now();
            const elapsed = (now - this._rateState.last) / 1000;
            this._rateState.last = now;
            this._rateState.tokens = Math.min(burst, this._rateState.tokens + elapsed * perSec);
            if (this._rateState.tokens >= 1) {
                this._rateState.tokens -= 1;
                return;
            }
            const need = 1 - this._rateState.tokens;
            const ms = Math.max(1, Math.ceil((need / perSec) * 1000));
            this.emit("limit", { waitMs: ms });
            await this._runHook("onRateLimit", { waitMs: ms });
            await sleep(ms);
        }
    }

    _retryLoop(fn, ctx) {
        const max = this._retry.max | 0 || 3;
        const base = this._retry.baseMs | 0 || 200;
        const cap = this._retry.maxMs | 0 || 8000;
        let attempt = 0;
        const run = async () => {
            try {
                const res = await fn(attempt);
                return res;
            } catch (err) {
                const cls = this._classifyError(err);
                if (cls.transient === true && attempt + 1 < max) {
                    const a = attempt;
                    this.emit("retry", { attempt: a, code: cls.code || err.code || "ERR" });
                    this.metrics.counters.mail_retry_total = (this.metrics.counters.mail_retry_total | 0) + 1;

                    await this._runHook("beforeRetry", { attempt: a, error: err, ctx });
                    // Full‑jitter exponential backoff (cap at maxMs)

                    let delay;
                    if (typeof err.resetAt === "number" && err.resetAt > Date.now()) {
                        delay = Math.max(1, err.resetAt - Date.now());
                        await this._runHook("onRateLimit", { waitMs: delay, code: cls.code || err.code || "ERR" });
                    } else {
                        // Full‑jitter exponential backoff (cap at maxMs)
                        delay = Math.min(base * Math.pow(2, a), cap);
                        delay = Math.floor(Math.random() * delay);
                    }
                    await sleep(delay);

                    await this._runHook("afterRetry", { attempt: a, error: err, ctx });
                    attempt++;
                    return run();
                }
                throw err;
            }
        };
        return run();
    }

    _enqueue(n, opts) {
        // Enforce bounded queue to avoid memory pressure
        if ((this._q.length | 0) >= (this._queue.max | 0 || 5000)) {
            throw new Error("PolicyViolationError: queue full");
        }
        const priMap = { high: 0, normal: 1, low: 2 };
        const pri = priMap[opts && opts.priority] != null ? priMap[opts.priority] : 1;
        const at = (opts && opts.scheduleAt | 0) || 0;
        let resolveFn, rejectFn;
        const p = new Promise((resolve, reject) => {
            resolveFn = resolve;
            rejectFn = reject;
        });
        this._q.push({ n, pri, at, ctx: opts && opts.ctx ? opts.ctx : undefined, resolve: resolveFn, reject: rejectFn, created: Date.now() });
        this.emit("queued", { idempotencyKey: n.idempotencyKey, priority: (opts && opts.priority) || "normal", scheduleAt: at });
        return p;
    }

    _drainLoop() {
        if (this._drainRunning === true) {
            return;
        }
        this._drainRunning = true;
        const step = async () => {
            if (this._closing === true && (this._q.length | 0) === 0 && (this._inflight | 0) === 0) {
                this._drainRunning = false;
                return;
            }
            const now = Date.now();
            while ((this._inflight | 0) < (this._queue.concurrency | 0 || 4)) {
                let idx = -1,
                    best = null;
                for (let i = 0; i < this._q.length; i++) {
                    const it = this._q[i];
                    if ((it.at | 0) > now) {
                        continue;
                    }
                    if (best === null || it.pri < best.pri || (it.pri === best.pri && it.created < best.created)) {
                        best = it;
                        idx = i;
                    }
                }
                if (idx === -1) {
                    break;
                }
                const item = this._q.splice(idx, 1)[0];
                this._inflight++;
                (async () => {
                    try {
                        const res = await this._dispatch(item.n, item.ctx || {});
                        this.metrics.counters.mail_sent_total = (this.metrics.counters.mail_sent_total | 0) + 1;
                        item.resolve(res);
                        this.emit("sent", res);
                    } catch (err) {
                        this.metrics.counters.mail_errors_total = (this.metrics.counters.mail_errors_total | 0) + 1;

                                                item.reject(err);

                        // Node treats "error" as a special EventEmitter event.
                        // The promise rejection above is already the caller-facing failure path.
                        // Emit a safe operational event always, and emit "error" only when observed.
                        this.emit("failed", err);

                        if (this.listenerCount("error") > 0) {
                            this.emit("error", err);
                        }
                    } finally {
                        this._inflight--;
                    }
                })();
            }
            setImmediate(step);
        };
        setImmediate(step);
    }

    _classifyError(err) {
        const code = err && err.code != null ? err.code : undefined;
        const msg = err && err.message ? err.message : "";
        const netTransient = ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ENETDOWN", "ENETRESET", "ENETUNREACH", "EHOSTUNREACH", "ECONNABORTED"];
        if (err && err.transient === true) {
            return { transient: true, code };
        }
        if (typeof code === "number") {
            if (code === 429 || code >= 500) {
                return { transient: true, code };
            }
            if (code >= 400 && code < 500) {
                return { transient: false, code };
            }
        }
        if (typeof code === "string" && netTransient.indexOf(code) !== -1) {
            return { transient: true, code };
        }
        if (/^4\d{2}/.test(String(code))) {
            return { transient: true, code };
        } // SMTP 4xx
        return { transient: false, code };
    }

    // Abstract method: sendEmail(options)
    sendEmail(options) {
        throw new Error("sendEmail() must be implemented by the provider.");
    }
}

// --- helpers (internal, zero-dep) ---
function _makeDefaultMetrics() {
    return { counters: { mail_sent_total: 0, mail_bytes_total: 0, mail_retry_total: 0, mail_errors_total: 0 }, histograms: Object.create(null) };
}
async function _finalizeWrite(w) {
    await new Promise((resolve, reject) => {
        w.on("error", reject);
        w.on("finish", resolve);
        w.end();
    });
}
async function _pipeQP(src, w, hash, cap, writtenRef) {
    await new Promise((resolve, reject) => {
        const qp = new _QPTransform();
        qp.on("data", (b) => {
            w.write(b);
            hash.update(b);
            if (writtenRef) {
                writtenRef.bytes = (writtenRef.bytes | 0) + b.length;
            }
            if (cap && writtenRef && (writtenRef.bytes | 0) > (cap | 0)) {
                reject(Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: "EMAX" }));
            }
        });
        qp.on("error", reject);
        qp.on("end", resolve);
        src.pipe(qp);
    });
}

async function _pipeB64(src, w, hash, cap, writtenRef) {
    await new Promise((resolve, reject) => {
        const b64 = new _B64Transform();
        b64.on("data", (b) => {
            w.write(b);
            hash.update(b);
            if (writtenRef) {
                writtenRef.bytes = (writtenRef.bytes | 0) + b.length;
            }
            if (cap && writtenRef && (writtenRef.bytes | 0) > (cap | 0)) {
                reject(Object.assign(new Error("OversizeError: message exceeds maxBytes"), { code: "EMAX" }));
            }
        });
        b64.on("error", reject);
        b64.on("end", resolve);
        src.pipe(b64);
    });
}

function _sanitizeUnicode(s) {
    return s == null ? "" : String(s);
}
function _qValue(s) {
    return String(s).replace(/"/g, '\\"');
}
function _encodeHeaderValue(val) {
    const s = String(val || "");
    if (s.length === 0) return ""; // avoid =?UTF-8?B??=
    if (/^[\x20-\x7E]+$/.test(s) === true) {
        return s;
    }
    return "=?UTF-8?B?" + Buffer.from(s, "utf8").toString("base64") + "?=";
}
function _foldHeader(name, value) {
    const max = 78;
    const raw = String(value);
    if (raw.length <= max) return raw;
    const out = [];
    let line = "";
    for (const ch of raw) {
        if ((line + ch).length > max) {
            out.push(line);
            line = " " + ch;
        } else {
            line += ch;
        }
    }
    if (line.length) out.push(line);
    return out.join("\r\n ");
}
async function _streamToBuffer(stream, cap) {
    const chunks = [];
    let size = 0;
    return await new Promise((resolve, reject) => {
        stream.on("data", (c) => {
            size += c.length;
            if (cap && size > cap) {
                stream.destroy(Object.assign(new Error("OversizeError: preview cap exceeded"), { code: "EMAX" }));
                return;
            }
            chunks.push(c);
        });
        stream.on("error", reject);
        stream.on("end", () => resolve(Buffer.concat(chunks)));
    });
}
// QP encoder (RFC 2045), soft wrap 76
// QP encoder (RFC 2045), soft wrap 76, encode trailing SP/TAB at EOL
class _QPTransform extends Transform {
    constructor() {
        super();
        this._line = 0;
        this._buf = [];
        this._pendingWS = [];
    }
    _pushChunk(str) {
        const b = Buffer.from(str, "utf8");
        this.push(b);
        this._line += b.length;
    }
    _wrap(len) {
        if (this._line + len > 76) {
            this._pushChunk("=\r\n");
            this._line = 0;
        }
    }
    _flushPendingWS(encode) {
        if (this._pendingWS.length === 0) return;
        for (const c of this._pendingWS) {
            if (encode === true) {
                this._wrap(3);
                this._pushChunk("=" + c.toString(16).toUpperCase().padStart(2, "0"));
            } else {
                this._wrap(1);
                this._pushChunk(String.fromCharCode(c));
            }
        }
        this._pendingWS.length = 0;
    }
    _transform(chunk, enc, cb) {
        try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            for (let i = 0; i < buf.length; i++) {
                const c = buf[i];
                if (c === 0x0d) {
                    continue;
                } // ignore CR, normalize on LF
                if (c === 0x0a) {
                    // Encode trailing spaces/tabs at EOL (RFC 2045)
                    this._flushPendingWS(true);
                    this._pushChunk("\r\n");
                    this._line = 0;
                    continue;
                }
                if (c === 0x20 || c === 0x09) {
                    // space or tab
                    this._pendingWS.push(c);
                    continue;
                }
                // Non-whitespace: preserve prior behavior by encoding pending WS
                this._flushPendingWS(true);

                const isPrintable = (c >= 33 && c <= 60) || (c >= 62 && c <= 126);
                if (isPrintable && c !== 0x3d) {
                    // '=' not allowed unencoded
                    this._wrap(1);
                    this._pushChunk(String.fromCharCode(c));
                } else {
                    this._wrap(3);
                    this._pushChunk("=" + c.toString(16).toUpperCase().padStart(2, "0"));
                }
            }
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            // Stream end: encode any trailing spaces/tabs
            this._flushPendingWS(true);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

// Base64 encoder (76 chars per line, 57 bytes per line)
class _B64Transform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
    }
    _transform(chunk, enc, cb) {
        try {
            const data = Buffer.concat([this._carry, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8")]);
            const lineBytes = 57;
            let i = 0;
            for (; i + lineBytes <= data.length; i += lineBytes) {
                const slice = data.subarray(i, i + lineBytes);
                this.push(Buffer.from(slice.toString("base64") + "\r\n", "utf8"));
            }
            this._carry = data.subarray(i);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) {
                this.push(Buffer.from(this._carry.toString("base64") + "\r\n", "utf8"));
            }
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

// --- View integration helpers (async) ----------------------------------------
Provider.prototype._maybeRenderView = async function _maybeRenderView(n) {
    if (!n || !n.view || !n.view.name || !this._viewEngine) return;
    // Do not re-render if html/text already provided explicitly
    const needHtml = !(typeof n.html === "string" && n.html.length > 0);
    const needText = !(typeof n.text === "string" && n.text.length > 0);

    try {
        if (needHtml) {
            const html = await this._viewEngine.render(n.view.name, n.view.data || {}); // rawnode-view TemplateEngine  :contentReference[oaicite:6]{index=6}
            n.html = String(html == null ? "" : html);
        }
        if (needText) {
            if (n.view.textName) {
                const txt = await this._viewEngine.render(n.view.textName, n.view.textData || n.view.data || {});
                n.text = String(txt == null ? "" : txt);
            } else {
                n.text = _htmlToText(n.html || "");
            }
        }
    } catch (e) {
        throw Object.assign(new Error("ViewRenderError: " + (e && e.message ? e.message : e)), { code: "VIEW" });
    }
}; //  :contentReference[oaicite:4]{index=4}

// --- Markdown integration ----------------------------------------------------
// Renders markdownView via rawnode-view, then derives HTML + text.

// Render markdown from either a raw literal (n.markdown) or a template (n.markdownView).
Provider.prototype._maybeRenderMarkdown = async function _maybeRenderMarkdown(n) {
    if (!n) return;
    const needHtml = !(typeof n.html === "string" && n.html.length > 0);
    const needText = !(typeof n.text === "string" && n.text.length > 0);
    if (!needHtml && !needText) return;

    // 1) Raw markdown literal (top-level `markdown: "...markdown..."`)
    if (typeof n.markdown === "string" && n.markdown.length > 0) {
        if (needHtml) n.html = _markdownToHtml(n.markdown);
        if (needText) n.text = _markdownToText(n.markdown);
        return;
    }

    // 2) Markdown view via rawnode-view TemplateEngine  :contentReference[oaicite:4]{index=4}
    if (n.markdownView && n.markdownView.name) {
        if (!this._viewEngine || typeof this._viewEngine.render !== "function") return;
        try {
            const md = await this._viewEngine.render(n.markdownView.name, n.markdownView.data || {});
            if (needHtml) n.html = _markdownToHtml(md);
            if (needText) n.text = _markdownToText(md);
        } catch (e) {
            throw Object.assign(new Error("MarkdownRenderError: " + (e && e.message ? e.message : e)), { code: "VIEW" });
        }
    }
};

// Minimal, email‑friendly Markdown → HTML (safe, no external deps).
function _markdownToHtml(input) {
    const src = String(input || "");

    // 1) Extract fenced code blocks first (```...```) and replace with sentinels
    const fences = [];
    let s = src.replace(/```([\s\S]*?)```/g, (_, code) => {
        fences.push(_escapeHTML(String(code)));
        return `\u0000FENCE${fences.length - 1}\u0000`;
    });

    // 2) Escape HTML to prevent injection (we’ll insert our own tags after)
    s = _escapeHTML(s);

    // 3) Inline code (backticks)
    s = s.replace(/`([^`\n]+)`/g, (_, c) => `<code>${_escapeHTML(c)}</code>`);

    // 4) Images ![alt](url "title")
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)/g, (_, alt, url, title) => {
        const u = _mdSafeUrl(url);
        const t = title ? ` title="${_escapeAttr(title)}"` : "";
        return `<img src="${u}" alt="${_escapeAttr(alt)}"${t} />`;
    });

    // 5) Links [text](url "title")
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)/g, (_, label, url, title) => {
        const u = _mdSafeUrl(url);
        const t = title ? ` title="${_escapeAttr(title)}"` : "";
        return `<a href="${u}"${t}>${label}</a>`;
    });

    // 6) Emphasis / strong
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/_([^_]+)_/g, "<em>$1</em>");

    // 7) Block-level parsing (headings, lists, blockquotes, hr, paragraphs)
    const lines = s.split(/\r?\n/);
    const out = [];
    let inUl = false,
        inOl = false,
        inP = false,
        inQuote = false;

    const closeLists = () => {
        if (inUl) {
            out.push("</ul>");
            inUl = false;
        }
        if (inOl) {
            out.push("</ol>");
            inOl = false;
        }
    };
    const closeQuote = () => {
        if (inQuote) {
            out.push("</blockquote>");
            inQuote = false;
        }
    };
    const endP = () => {
        if (inP) {
            out.push("</p>");
            inP = false;
        }
    };

    for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];

        // FENCE sentinel on its own line
        const fm = ln.match(/^\u0000FENCE(\d+)\u0000$/);
        if (fm) {
            closeLists();
            closeQuote();
            endP();
            const idx = parseInt(fm[1], 10);
            out.push(`<pre><code>${fences[idx] || ""}</code></pre>`);
            continue;
        }

        if (/^\s*$/.test(ln)) {
            closeLists();
            closeQuote();
            endP();
            continue;
        }

        let m;
        if ((m = ln.match(/^\s{0,3}(#{1,6})\s+(.*)$/))) {
            closeLists();
            closeQuote();
            endP();
            const level = m[1].length;
            out.push(`<h${level}>${m[2].trim()}</h${level}>`);
            continue;
        }

        if ((m = ln.match(/^\s{0,3}(\*|\-|\+)\s+(.*)$/))) {
            closeQuote();
            endP();
            if (!inUl) {
                closeLists();
                out.push("<ul>");
                inUl = true;
            }
            out.push(`<li>${m[2].trim()}</li>`);
            continue;
        }

        if ((m = ln.match(/^\s{0,3}\d+\.\s+(.*)$/))) {
            closeQuote();
            endP();
            if (!inOl) {
                closeLists();
                out.push("<ol>");
                inOl = true;
            }
            out.push(`<li>${m[1].trim()}</li>`);
            continue;
        }

        if ((m = ln.match(/^\s{0,3}>\s+(.*)$/))) {
            closeLists();
            if (!inQuote) {
                endP();
                out.push("<blockquote>");
                inQuote = true;
            }
            out.push(`<p>${m[1].trim()}</p>`);
            continue;
        }

        if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) {
            closeLists();
            closeQuote();
            endP();
            out.push("<hr>");
            continue;
        }

        if (!inP) {
            closeLists();
            closeQuote();
            out.push("<p>");
            inP = true;
        }
        out.push(ln.trim());
    }
    closeLists();
    closeQuote();
    endP();

    return out.join("\n");
}

function _markdownToText(input) {
    // Reuse HTML→text converter to keep output tidy.
    return _htmlToText(_markdownToHtml(input));
}

// Small, strict URL sanitizer (http/https/mailto/tel only).
function _mdSafeUrl(v) {
    const s = String(v || "").trim();
    const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (!m) return encodeURI(s);
    const scheme = m[1].toLowerCase();
    if (scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel") {
        return encodeURI(s);
    }
    return "#";
}
function _escapeHTML(html) {
    return String(html).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
function _escapeAttr(v) {
    const s = String(v ?? "");
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/`/g, "&#96;");
}
// ---------------------------------------------------------------------------

/* Render subject via attached view engine (if any). */ Provider.prototype._maybeRenderSubject = async function _maybeRenderSubject(n) {
    if (!n || !this._viewEngine) return;
    const sv = n.subjectView || (n.subject && typeof n.subject === "object" && typeof n.subject.view === "string" ? { name: n.subject.view, data: n.subject.data || {} } : null);
    if (!sv || !sv.name) return;
    try {
        const out = await this._viewEngine.render(String(sv.name), sv.data || {});
        // Subjects must be plain text — strip tags/entities conservatively.
        const plain = String(out == null ? "" : out)
            .replace(/<script[\s\S]*?<\/script>/gi, "")
            .replace(/<style[\s\S]*?<\/style>/gi, "")
            .replace(/<[^>]+>/g, "")
            .replace(/&nbsp;/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/\s+/g, " ")
            .trim();
        n.subject = _sanitizeUnicode(plain);
    } catch (e) {
        throw Object.assign(new Error("SubjectRenderError: " + (e && e.message ? e.message : e)), { code: "VIEW" });
    }
};

// Minimal HTML→text fallback (keeps zero-deps)
function _htmlToText(html) {
    const s = String(html || "");
    const noScript = s.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
    const stripped = noScript
        .replace(/<\/p>/gi, "\n\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "");
    return stripped
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/\r?\n[ \t]+/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

// hooks runner (no-op when unused)
Provider.prototype._runHook = async function _runHook(name, payload) {
    const fn = this._hooks[name];
    if (typeof fn === "function") {
        try {
            await fn(payload, this);
        } catch (e) {
            this.logger.debug && this.logger.debug(`hook ${name} error: ${e && e.message ? e.message : e}`);
        }
    }
};

// webhook verification (HMAC or RSA/Ed25519 signature)
Provider.verifyWebhook = function verifyWebhook(opts) {
    const { type, secret, signature, payload, algorithm, publicKey, toleranceMs, timestamp, compare } = opts || {};
    const safeEq = (a, b) => {
        const ba = Buffer.from(String(a || ""), "utf8");
        const bb = Buffer.from(String(b || ""), "utf8");
        if (ba.length !== bb.length) {
            return false;
        }
        return crypto.timingSafeEqual(ba, bb);
    };
    if (type === "hmac") {
        const algo = (algorithm || "sha256").toLowerCase();
        const mac = crypto
            .createHmac(algo, String(secret || ""))
            .update(Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload || ""), "utf8"))
            .digest("hex");
        const ok = safeEq(mac, String(signature || ""));
        if (ok && typeof toleranceMs === "number" && typeof timestamp !== "undefined") {
            const skew = Math.abs(Date.now() - Number(timestamp));
            if (skew > (toleranceMs | 0)) {
                return false;
            }
        }

        if (ok && typeof compare === "function") {
            compare(true);
        }
        return ok;
    }
    if (type === "signature") {
        const ver = crypto.createVerify(algorithm || "RSA-SHA256");
        ver.update(Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload || ""), "utf8"));
        const ok = ver.verify(String(publicKey || ""), Buffer.isBuffer(signature) ? signature : Buffer.from(String(signature || ""), "base64"));
        if (ok && typeof toleranceMs === "number" && typeof timestamp !== "undefined") {
            const skew = Math.abs(Date.now() - Number(timestamp));
            if (skew > (toleranceMs | 0)) {
                return false;
            }
        }
        return ok;
    }

    return false;
};
Provider.prototype.renderView = async function renderView(name, data) {
    if (!this._viewEngine) throw new Error("NoViewEngine");
    return await this._viewEngine.render(String(name || ""), data || {});
};
// (no change) module.exports = Provider;  :contentReference[oaicite:11]{index=11}
// ----- Optional view engine (rawnode-view) integration (zero‑dep, lazy) -----
// Chainable: .views(engineOrOptions?) — pass an instance to use it, an object to set auto options, or nothing to enable auto.
Provider.prototype.views = function views(engineOrOptions) {
    if (engineOrOptions && typeof engineOrOptions.render === "function") {
        this._viewEngine = engineOrOptions;
        if (this._viewCfg) this._viewCfg.auto = false;
    } else if (engineOrOptions && typeof engineOrOptions === "object") {
        this._viewCfg = Object.assign(this._viewCfg || {}, engineOrOptions, { auto: true });
    } else {
        // No arg → enable auto
        this._viewCfg = Object.assign(this._viewCfg || {}, { auto: true });
    }
    return this;
};

// Internal: lazy load/instantiate TemplateEngine when a message asks for templating.
// Tries common project paths; soft‑fails if TemplateEngine is not present in the tree.  // :contentReference[oaicite:3]{index=3}
Provider.prototype._ensureViewEngine = function _ensureViewEngine() {
    if (this._viewEngine) return this._viewEngine;
    const cfg = this._viewCfg || {};
    if (cfg.auto !== true) return null;

    let TemplateEngine = null;
    const candidates = [];
    if (cfg.modulePath) candidates.push(cfg.modulePath);
    candidates.push(
        // typical locations inside RawNode projects
        path.join(process.cwd(), "src/core/modules/rawnode-view/TemplateEngine"),
        path.join(process.cwd(), "src/submodules/rawnode-view/TemplateEngine"),
        path.join(process.cwd(), "rawnode-view/TemplateEngine"),
        path.join(__dirname, "../../rawnode-view/TemplateEngine"),
        path.join(__dirname, "../../../rawnode-view/TemplateEngine")
    );

    for (const p of candidates) {
        try {
            TemplateEngine = require(p);
            break;
        } catch (_) {}
    }
    if (!TemplateEngine) return null;

    try {
        this._viewEngine = new TemplateEngine({
            viewsPath: cfg.viewsPath || path.join(process.cwd(), "views"),
            config: Object.assign({ cache: process.env.NODE_ENV === "production", autoEscape: true }, cfg.config || {}),
            debug: !!cfg.debug,
        });
        return this._viewEngine;
    } catch (_) {
        this._viewEngine = null;
        return null;
    }
};

// Apply subjectView / view (html+text) / textView / markdown to the normalized message,
// mutating n.subject / n.html / n.text in place.
Provider.prototype._applyViews = async function _applyViews(n, info) {
    const raw = (info && (info.message || info.original)) || {};
    if (!raw || (raw.view == null && raw.subjectView == null && raw.markdown == null && raw.textView == null)) return;

    const engine = this._ensureViewEngine(); // auto‑instantiate on demand  // :contentReference[oaicite:4]{index=4}
    if (!engine) return; // keep silent if engine not available

    // subjectView (templated subject)
    if (typeof raw.subjectView === "string" && raw.subjectView.length > 0) {
        try {
            const svData = raw.subjectViewData && typeof raw.subjectViewData === "object" ? raw.subjectViewData : raw.viewData || {};
            const s = await engine.render(raw.subjectView, svData);
            if (typeof s === "string" && s.trim().length > 0) n.subject = s.trim();
        } catch (_) {}
    }

    // view (HTML body) + optional text view
    if (typeof raw.view === "string") {
        try {
            const data = raw.viewData && typeof raw.viewData === "object" ? raw.viewData : {};
            const html = await engine.render(raw.view, data);
            if (typeof html === "string") n.html = html;
        } catch (_) {}
    } else if (raw.view && typeof raw.view === "object") {
        try {
            if (typeof raw.view.name === "string") {
                const html = await engine.render(raw.view.name, raw.view.data || raw.viewData || {});
                if (typeof html === "string") n.html = html;
            }
            if (typeof raw.view.text === "string") {
                const txt = await engine.render(raw.view.text, raw.view.textData || raw.view.data || raw.viewData || {});
                if (typeof txt === "string") n.text = txt;
            }
        } catch (_) {}
    }

    // textView (explicit plain‑text template)
    if (typeof raw.textView === "string") {
        try {
            const td = raw.textViewData && typeof raw.textViewData === "object" ? raw.textViewData : raw.viewData || {};
            const t = await engine.render(raw.textView, td);
            if (typeof t === "string") n.text = t;
        } catch (_) {}
    }

    // markdown (string literal or { name, data } rendered via view first)
    if (raw.markdown) {
        let md = null;
        if (typeof raw.markdown === "string") {
            md = raw.markdown;
        } else if (raw.markdown && typeof raw.markdown.name === "string") {
            try {
                md = await engine.render(raw.markdown.name, raw.markdown.data || {});
            } catch (_) {}
        }
        if (typeof md === "string" && md.length > 0) {
            n.html = n.html || _mdToHtml(md); // zero‑dep fallback HTML
            n.text = n.text || _mdToText(md); // zero‑dep fallback TEXT
        }
    }
};

// Tiny zero‑dep Markdown → HTML/TEXT fallbacks (good enough for transactional mail)
function _mdToHtml(md) {
    let s = String(md || "");
    s = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    s = s.replace(/^###\s+(.*)$/gm, "<h3>$1</h3>");
    s = s.replace(/^##\s+(.*)$/gm, "<h2>$1</h2>");
    s = s.replace(/^#\s+(.*)$/gm, "<h1>$1</h1>");
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\n{2,}/g, "</p><p>");
    return "<p>" + s.replace(/\n/g, "<br>") + "</p>";
}
function _mdToText(md) {
    return String(md || "").replace(/[_*`#>~-]/g, "");
}

/* Refs:
   - TemplateEngine defaults (autoEscape, viewsPath, cache) and render API.  :contentReference[oaicite:5]{index=5}
   - Provider normalize/preview/send flow integration points.                :contentReference[oaicite:6]{index=6}
*/

module.exports = Provider;


