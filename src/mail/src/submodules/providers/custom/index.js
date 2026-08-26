"use strict";

// src/core/modules/mail/providers/custom/index.js

/**
 * CustomProvider — Config-driven adapter for HTTP APIs or SMTP delegate.
 * CommonJS, zero-deps (Node core only).
 *
 * Contract: extends Provider; uses Provider._dispatch() for queue/rate/retry/idempotency.
 * Delegates to SMTPProvider when transport === 'smtp'.
 *
 * Refs: Provider base contract & hooks. :contentReference[oaicite:0]{index=0}
 *       SMTPProvider delegate usage.     :contentReference[oaicite:1]{index=1}
 */

const Provider = require("../../provider"); // src/submodules/provider/index.js
const SMTPProvider = require("../smtp"); // src/submodules/providers/smtp/index.js
const http = require("http");
const https = require("https");
const http2 = require("http2");
const { URL } = require("url");
const { Readable, PassThrough, Transform, pipeline } = require("stream");
const crypto = require("crypto");
const { setTimeout: sleep } = require("timers/promises");


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class CustomProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "custom" }, opts));
        this._transport = "http"; // 'http' | 'smtp'
        this._http = {
            endpoint: null, // string | string[] | {url,weight?}[]
            method: "POST",
            headers: Object.create(null),
            query: Object.create(null),
            auth: null, // { type: 'basic'|'bearer'|'oauth2'|'hmac', params:{} }
            encoder: "json", // 'json'|'form'|'multipart'|'raw'
            mapper: null,
            attachments: { mode: "stream-base64", field: "files[]", maxBytes: 15 * 1024 * 1024 },
            success: { status: [200, 201], jsonPath: "id" },
            errors: { retryOn: [429, 502, 503, 504], permanentOn: [400, 401, 403, 422] },
            rateHints: { header: "Retry-After", unit: "seconds" },
            tls: null,
            limits: { recipientsMax: 1000, messageMaxBytes: 24 * 1024 * 1024 },
            h2: false,
        };
        this._smtp = null; // optional delegate
        this._redact = { headers: [/authorization/i], paths: [] };
        this._xf = { beforeEncode: [], afterEncode: [], beforeSend: [], afterSend: [] };

        // Endpoint health (simple circuit breaker / weighted RR)
        this._ep = { rr: 0, state: new Map() }; // url -> { fails, openUntil }
        this._ep.alias = null; // weighted-endpoint alias table (built on .endpoint([...]))  :contentReference[oaicite:0]{index=0}

        // dynamic transport hooks: keep Provider._dispatch() decision intact
        this._sendHTTP = this._sendHTTPImpl.bind(this);
        this._sendSMTP = Provider.prototype._sendSMTP; // do NOT implement unless transport === 'smtp' (see .transport)
    }

    // -------- Fluent, chainable config --------
    transport(v) {
        const next = v === "smtp" ? "smtp" : "http";
        this._transport = next;
        if (next === "http") {
            this._sendHTTP = this._sendHTTPImpl.bind(this);
            this._sendSMTP = Provider.prototype._sendSMTP;
        } else {
            // SMTP path is handled by delegate
            this._sendHTTP = Provider.prototype._sendHTTP;
            this._sendSMTP = this._sendSMTPImpl.bind(this);
        }
        return this;
    }
    endpoint(u) {
        this._http.endpoint = u;
        if (Array.isArray(u) === true) {
            this._rebuildEndpointAlias();
        } else {
            this._ep.alias = null;
        } // keep config-driven  :contentReference[oaicite:1]{index=1}

        return this;
    }
    method(m) {
        this._http.method = String(m || "POST").toUpperCase();
        return this;
    }
    headers(h) {
        if (h && typeof h === "object") Object.assign(this._http.headers, h);
        return this;
    }
    query(q) {
        if (q && typeof q === "object") Object.assign(this._http.query, q);
        return this;
    }
    auth(a) {
        this._http.auth = a || null;
        return this;
    }
    body(enc) {
        this._http.encoder = enc || "json";
        return this;
    }
    map(fn) {
        this._http.mapper = typeof fn === "function" ? fn : null;
        return this;
    }
    attachments(cfg) {
        this._http.attachments = Object.assign(this._http.attachments, cfg || {});
        return this;
    }
    success(spec) {
        this._http.success = Object.assign(this._http.success, spec || {});
        return this;
    }
    errors(spec) {
        this._http.errors = Object.assign(this._http.errors, spec || {});
        return this;
    }
    rateHints(h) {
        this._http.rateHints = Object.assign(this._http.rateHints, h || {});
        return this;
    }
    limits(l) {
        this._http.limits = Object.assign(this._http.limits, l || {});
        return this;
    }
    tls(t) {
        this._http.tls = Object.assign({}, t || {});
        return this;
    }
    smtp(cfg) {
        this._smtp = new SMTPProvider(cfg || {});
        return this;
    }
    redact(r) {
        if (r && typeof r === "object") {
            if (Array.isArray(r.headers)) this._redact.headers = r.headers;
            if (Array.isArray(r.paths)) this._redact.paths = r.paths;
        }
        return this;
    }

    beforeEncode(fn) {
        if (typeof fn === "function") this._xf.beforeEncode.push(fn);
        return this;
    }
    afterEncode(fn) {
        if (typeof fn === "function") this._xf.afterEncode.push(fn);
        return this;
    }
    beforeSend(fn) {
        if (typeof fn === "function") this._xf.beforeSend.push(fn);
        return this;
    }
    afterSend(fn) {
        if (typeof fn === "function") this._xf.afterSend.push(fn);
        return this;
    }


      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // configure(): declarative loader → fluent chain (uses Provider hooks/rate/retry). :contentReference[oaicite:2]{index=2}
    // SMTP delegate wire-up via SMTPProvider.                                                    :contentReference[oaicite:3]{index=3}
    configure(spec) {
        if (spec == null || typeof spec !== "object") {
            return this;
        }

        // Transport + core HTTP/SMTP knobs
        if (typeof spec.transport === "string") {
            this.transport(spec.transport);
        }
        if (Object.prototype.hasOwnProperty.call(spec, "endpoint")) {
            this.endpoint(spec.endpoint);
        }
        if (typeof spec.method === "string") {
            this.method(spec.method);
        }
        if (spec.headers && typeof spec.headers === "object") {
            this.headers(spec.headers);
        }
        if (spec.query && typeof spec.query === "object") {
            this.query(spec.query);
        }
        if (spec.auth && typeof spec.auth === "object") {
            this.auth(spec.auth);
        }
        if (typeof spec.body === "string") {
            this.body(spec.body);
        }
        if (spec.attachments && typeof spec.attachments === "object") {
            this.attachments(spec.attachments);
        }
        if (spec.success && typeof spec.success === "object") {
            this.success(spec.success);
        }
        if (spec.errors && typeof spec.errors === "object") {
            this.errors(spec.errors);
        }
        if (spec.rateHints && typeof spec.rateHints === "object") {
            this.rateHints(spec.rateHints);
        }
        if (spec.limits && typeof spec.limits === "object") {
            this.limits(spec.limits);
        }
        if (spec.tls && typeof spec.tls === "object") {
            this.tls(spec.tls);
        }
        if (spec.redact && typeof spec.redact === "object") {
            this.redact(spec.redact);
        }
        if (spec.smtp && typeof spec.smtp === "object") {
            this.smtp(spec.smtp);
        }
        if (spec.h2 === true || spec.http2 === true) {
            this._http.h2 = true;
        }

        // Mapper: function or declarative map-spec ({ providerKey: "normalized.path" })
        if (typeof spec.map === "function") {
            this.map(spec.map);
        } else if (spec.map && typeof spec.map === "object") {
            this.map(_buildMapperFromSpec(spec.map, spec.merge || null));
        }

        // Transforms (optional; available in code configs, not JSON-only)
        if (Array.isArray(spec.beforeEncode) === true) {
            for (const fn of spec.beforeEncode) {
                if (typeof fn === "function") {
                    this.beforeEncode(fn);
                }
            }
        }
        if (Array.isArray(spec.afterEncode) === true) {
            for (const fn of spec.afterEncode) {
                if (typeof fn === "function") {
                    this.afterEncode(fn);
                }
            }
        }
        if (Array.isArray(spec.beforeSend) === true) {
            for (const fn of spec.beforeSend) {
                if (typeof fn === "function") {
                    this.beforeSend(fn);
                }
            }
        }
        if (Array.isArray(spec.afterSend) === true) {
            for (const fn of spec.afterSend) {
                if (typeof fn === "function") {
                    this.afterSend(fn);
                }
            }
        }

        return this;
    }

    // Build O(1) alias sampler for weighted endpoints (Walker/Vose).  :contentReference[oaicite:2]{index=2}
    _rebuildEndpointAlias() {
        const listIn = this._http && Array.isArray(this._http.endpoint) ? this._http.endpoint : null;
        if (listIn === null) {
            this._ep.alias = null;
            return;
        }

        const items = [];
        const weights = [];
        for (let i = 0; i < listIn.length; i++) {
            const v = listIn[i];
            let url = null;
            let w = 1;
            if (typeof v === "string") {
                url = v;
                w = 1;
            } else if (v && typeof v === "object") {
                url = String(v.url || "");
                const ww = Number(v.weight);
                w = Number.isFinite(ww) === true && ww > 0 ? ww : 1;
            }
            if (url !== null && url !== undefined && url.length > 0) {
                items.push(url);
                weights.push(w);
            }
        }
        const n = items.length | 0;
        if (n === 0) {
            this._ep.alias = null;
            return;
        }

        let sum = 0;
        for (let i = 0; i < n; i++) {
            sum += weights[i];
        }
        if (!(Number.isFinite(sum) === true) || sum <= 0) {
            for (let i = 0; i < n; i++) (weights[i] = 1), (sum = n);
        }

        const scaled = new Array(n);
        for (let i = 0; i < n; i++) {
            scaled[i] = (weights[i] * n) / sum;
        }

        const small = [],
            large = [];
        for (let i = 0; i < n; i++) {
            (scaled[i] < 1 ? small : large).push(i);
        }

        const prob = new Array(n).fill(1);
        const alias = new Array(n).fill(0);

        while ((small.length | 0) > 0 && (large.length | 0) > 0) {
            const s = small.pop();
            const l = large.pop();
            prob[s] = scaled[s];
            alias[s] = l;
            scaled[l] = scaled[l] + scaled[s] - 1;
            if (scaled[l] < 1) small.push(l);
            else large.push(l);
        }
        while ((large.length | 0) > 0) {
            const l = large.pop();
            prob[l] = 1;
            alias[l] = l;
        }
        while ((small.length | 0) > 0) {
            const s = small.pop();
            prob[s] = 1;
            alias[s] = s;
        }

        this._ep.alias = { items, prob, alias, n };
    }

    // O(1) draw from alias table; returns URL or "" if unavailable.  :contentReference[oaicite:3]{index=3}
    _aliasPick() {
        const a = this._ep && this._ep.alias ? this._ep.alias : null;
        if (a === null || typeof a.n !== "number" || (a.n | 0) === 0) {
            return "";
        }
        const n = a.n | 0;
        const i = Math.floor(Math.random() * n);
        const r = Math.random();
        const idx = r < a.prob[i] ? i : a.alias[i];
        const url = a.items[idx];
        return typeof url === "string" && url.length > 0 ? url : "";
    }

    // -------- SMTP delegate --------
    async _sendSMTPImpl(n, ctx) {
      
        if (this._smtp == null) {
            throw Object.assign(new Error("SMTP delegate not configured"), { code: "CFG" });
        }

        return this._smtp._sendSMTP(n, ctx); // Delegate. :contentReference[oaicite:2]{index=2}
    }

    // -------- HTTP transport --------
    async _sendHTTPImpl(n, ctx) {
        // enforce recipients & bytes limits (policy-level)
        if (this._http.limits && typeof this._http.limits.recipientsMax === "number") {
            const maxR = this._http.limits.recipientsMax | 0;
            if (maxR > 0 && n.envelope && Array.isArray(n.envelope.to) && n.envelope.to.length > maxR) {
                throw Object.assign(new Error("PolicyViolationError: too many recipients"), { code: "POLICY", transient: false });
            }
        }

        const tctx = { env: process.env || {}, meta: (ctx && ctx.meta) || {}, secrets: (ctx && ctx.secrets) || {} };
       

        // Endpoint (allow failover/weighted RR)
        const ep = Array.isArray(this._http.endpoint) ? this._pickHealthyEndpoint() : String(this._http.endpoint || "");
        if (ep === null || ep === undefined || ep.length === 0) {
            //if (!ep || ep.length === 0) {
            throw Object.assign(new Error("ConfigError: endpoint required"), { code: "CFG" });
        }

        const urlStr = this._tmpl(ep, tctx);
        const u = new URL(urlStr);
        // merge query
        for (const k of Object.keys(this._http.query)) {
            const v = this._http.query[k];
            if (Array.isArray(v) === true) {
                for (const it of v) u.searchParams.append(k, this._tmpl(String(it), tctx));
            } else {
                u.searchParams.append(k, this._tmpl(String(v), tctx));
            }
        }

        // Build headers (sanitize CR/LF)
        const headers = Object.create(null);
        for (const hk of Object.keys(this._http.headers)) {
            const hv = this._tmpl(String(this._http.headers[hk]), tctx);
            _enforceNoCrlf(hk, hv);
            headers[hk] = hv;
        }
        headers["Accept"] = headers["Accept"] || "application/json, text/plain;q=0.8, */*;q=0.5";
        // Propagate idempotency key to upstream if caller didn't set one explicitly
if (n && n.idempotencyKey && (headers["Idempotency-Key"] === undefined || headers["Idempotency-Key"] === null)) {
    headers["Idempotency-Key"] = n.idempotencyKey;
}


        // Map payload
        let mapped = this._http.mapper ? this._http.mapper(n) : _defaultMap(n);
        for (const fn of this._xf.beforeEncode) {
            // user transform (sync or promise)
            const x = fn(mapped, n, ctx);
            mapped = x && typeof x.then === "function" ? await x : x;
        }

        // Encode body
        const enc = String(this._http.encoder || "json").toLowerCase();
        let bodyStream,
            contentType,
            boundary = null;
        if (enc === "raw") {
            // raw MIME built by base (streamed)  :contentReference[oaicite:3]{index=3}
            bodyStream = this._buildMime(n, { sign: !!this._dkim });
            contentType = "message/rfc822";
        } else if (enc === "json") {
            const json = JSON.stringify(mapped == null ? {} : mapped);
            bodyStream = Readable.from(Buffer.from(json, "utf8"));
            contentType = "application/json; charset=utf-8";
        } else if (enc === "form") {
            const flat = _flattenForm(mapped);
            const encStr = _toFormUrlEncoded(flat);
            bodyStream = Readable.from(Buffer.from(encStr, "utf8"));
            contentType = "application/x-www-form-urlencoded; charset=utf-8";
        } else if (enc === "multipart") {
            boundary = `rnmp_${crypto.randomBytes(8).toString("hex")}`;
            contentType = `multipart/form-data; boundary=${boundary}`;
            const pt = new PassThrough();
            bodyStream = pt;
            // Stream fields + attachments without buffering
            (async () => {
                const flatPairs = _flattenMultipart(mapped);
                for (let i = 0; i < flatPairs.length; i++) {
                    const [name, value] = flatPairs[i];
                    pt.write(Buffer.from(`--${boundary}\r\n`, "utf8"));
                    pt.write(Buffer.from(`Content-Disposition: form-data; name="${_q(name)}"\r\n\r\n`, "utf8"));
                    pt.write(Buffer.from(String(value), "utf8"));
                    pt.write(Buffer.from("\r\n", "utf8"));
                    if ((i | 0) % 12 === 0) {
                        await _yield();
                    }
                }

                // Attachments from normalized message (stream-base64)
                const files = Array.isArray(n.attachments) ? n.attachments : [];
                for (let i = 0; i < files.length; i++) {
                    const a = files[i];
                    pt.write(Buffer.from(`--${boundary}\r\n`, "utf8"));
                    const partName = this._http.attachments && this._http.attachments.field ? String(this._http.attachments.field) : "files[]";
                    const disp = `Content-Disposition: form-data; name="${_q(partName)}"; filename="${_q(a.filename)}"`;
                    const ctype = a.contentType || "application/octet-stream";
                    if ((this._http.attachments && this._http.attachments.mode) === "stream-base64") {
                        pt.write(Buffer.from(`${disp}\r\nContent-Type: ${ctype}\r\nContent-Transfer-Encoding: base64\r\n\r\n`, "utf8"));
                        await _pipelineP(a.stream, new _B64Transform(), pt); // streamed base64 with backpressure
                        

                        pt.write(Buffer.from("\r\n", "utf8"));
                    } else {
                        pt.write(Buffer.from(`${disp}\r\nContent-Type: ${ctype}\r\n\r\n`, "utf8"));
                        await _pipelineP(a.stream, pt);
                        

                        pt.write(Buffer.from("\r\n", "utf8"));
                    }
                    // --- micro‑yield during multipart streaming (avoid long sync loops) ---
                    // PATCH B (micro‑yield): In `_sendHTTP` while streaming attachments (inside the loop)
                    if ((i | 0) % 8 === 0) {
                        await _yield();
                    } // ✔ complies with non-blocking policy
                }
                pt.write(Buffer.from(`--${boundary}--\r\n`, "utf8"));
                pt.end();
            })().catch((e) => pt.destroy(e));
        } else {
            throw Object.assign(new Error("ConfigError: unsupported encoder"), { code: "CFG" });
        }

        for (const fn of this._xf.afterEncode) {
            const x = fn({ bodyStream, contentType, boundary, mapped, n, ctx });
            const r = x && typeof x.then === "function" ? await x : x;
            if (r && r.bodyStream) bodyStream = r.bodyStream;
            if (r && r.contentType) contentType = r.contentType;
        }

        //if (contentType && headers["Content-Type"] == null) {
        if (contentType && (headers["Content-Type"] === undefined || headers["Content-Type"] === null)) {
            headers["Content-Type"] = contentType;
        }

        // Auth
        _applyAuth(headers, this._http.auth, this._http.method, u, enc, tctx, mapped);

        // ---- Request dispatch (http/https/http2) ----
        for (const fn of this._xf.beforeSend) {
            const x = fn({ url: u, headers, method: this._http.method, n, ctx });
            if (x && typeof x.then === "function") {
                await x;
            }
        }

        const isHttps = u.protocol === "https:";
        const useH2 = isHttps === true && this._http.h2 === true;

        const result = await new Promise((resolve, reject) => {
            let aborted = false;
            // Node core request
            const reqOptions = {
                protocol: u.protocol,
                hostname: u.hostname,
                port: u.port ? Number(u.port) : undefined,
                method: this._http.method,
                path: u.pathname + (u.search || ""),
                headers,
                agent: false,
            };
            // TLS options (client certs / minVersion)
            if (isHttps === true && this._http.tls) {
                const t = this._http.tls;
                if (t.minVersion) reqOptions.minVersion = t.minVersion;
                if (t.ca) reqOptions.ca = t.ca;
                if (t.cert) reqOptions.cert = t.cert;
                if (t.key) reqOptions.key = t.key;
            }

            const onResponse = async (res, h2cleanup) => {
                // Collect small response body (cap ~1MB)
                const cap = Math.min(this._security && this._security.maxBytes ? this._security.maxBytes : 25 * 1024 * 1024, 1024 * 1024);
                let size = 0;
                let body = "";
                res.setEncoding("utf8");
                const headersObj = res.headers || {};
                res.on("data", (chunk) => {
                    if (size < cap) {
                        body += chunk;
                        size += Buffer.byteLength(chunk, "utf8");
                    }
                });
                res.on("end", async () => {
                    if (typeof h2cleanup === "function") {
                        try {
                            h2cleanup();
                        } catch (_e) {}
                    }
                    // PATCH A (rate-limit hints → base limiter):
                    // In `custom.js` after parsing HTTP response headers into `res`
                    // Wire provider-specific Retry-After (seconds) to the local limiter + hook.

                    // const ra = _readRetryAfter(headersObj, this._http.rateHints);
                    // if (ra > 0) {
                    //     const waitMs = ra;
                    //     this.emit("limit", { waitMs });
                    //     await this._runHook("onRateLimit", { waitMs, type: "retry-after" });
                    //     await sleep(waitMs);
                    // }


                    // Honor provider-specific Retry-After even on successful responses (quota hint)
const raOk = _readRetryAfter(headersObj, this._http.rateHints);
if ((raOk | 0) > 0) {
    const waitMs = raOk | 0;
    this.emit("limit", { waitMs, scope: "provider" });
    await this._runHook("onRateLimit", { waitMs, type: "retry-after" });
    await sleep(waitMs);
}


                    const status = res.statusCode | 0;
                    let parsed = null;
                    try {
                        parsed = body && body.length ? JSON.parse(body) : null;
                    } catch (_) {}

                    const ok = Array.isArray(this._http.success && this._http.success.status) ? this._http.success.status.indexOf(status) !== -1 : status >= 200 && status < 300;
                    if (ok === true) {
                        const msgId = parsed && this._http.success && this._http.success.jsonPath ? _jsonPick(parsed, this._http.success.jsonPath) : null;
                        // healthy endpoint
                        this._markEndpointSuccess(ep);

                        // metrics
                        this.metrics.counters.custom_http_sends_total = (this.metrics.counters.custom_http_sends_total | 0) + 1;

                        const out = {
                            id: msgId || n.idempotencyKey,
                            provider: this.name,
                            status: "sent",
                            accepted: n.envelope && Array.isArray(n.envelope.to) ? n.envelope.to.slice(0) : [],
                            rejected: [],
                            headers: headersObj,
                            statusCode: status,
                            response: parsed != null ? parsed : body,
                        };

                        for (const fn of this._xf.afterSend) {
                            const x = fn({ url: u, reqHeaders: headers, resHeaders: headersObj, status, body, parsed, result: out, n, ctx });
                            if (x && typeof x.then === "function") {
                                await x;
                            }
                        }
                        resolve(out);
                        return;
                    }

                    // classify error per policy
                    const e = new Error(`HTTP ${status}`);
                    e.code = status;
                    const spec = this._http.errors || {};
                    const retryOn = Array.isArray(spec.retryOn) ? spec.retryOn : [];
                    const permanentOn = Array.isArray(spec.permanentOn) ? spec.permanentOn : [];
                    if (retryOn.indexOf(status) !== -1) e.transient = true;
                    else if (permanentOn.indexOf(status) !== -1) e.transient = false;
                    else e.transient = status >= 500; // default
                    // resetAt from Retry-After header
                    const resetMs = _readRetryAfter(headersObj, this._http.rateHints);
                    if (resetMs > 0) e.resetAt = Date.now() + resetMs;

                    // mark endpoint failure (circuit breaker)
                    this._markEndpointFailure(ep, e);

                    reject(e);
                });
                res.on("error", (err) => {
                    if (typeof h2cleanup === "function") {
                        try {
                            h2cleanup();
                        } catch (_e) {}
                    }
                    reject(err);
                });
            };

            let req = null;
            if (useH2 === true) {
                let session = null;
                try {
                    session = http2.connect(u.origin, {
                        ca: this._http.tls && this._http.tls.ca ? this._http.tls.ca : undefined,
                        cert: this._http.tls && this._http.tls.cert ? this._http.tls.cert : undefined,
                        key: this._http.tls && this._http.tls.key ? this._http.tls.key : undefined,
                        minVersion: this._http.tls && this._http.tls.minVersion ? this._http.tls.minVersion : undefined,
                    });
                    session.on("error", (e) => {
                        /* surfacing via stream */
                    });

                    const h2req = session.request(Object.assign({ ":method": this._http.method, ":path": u.pathname + (u.search || "") }, _lowerHeaderKeys(headers)));
                    h2req.on("response", (h) => {
                        const pseudo = {};
                        const normal = {};
                        for (const k of Object.keys(h)) {
                            if (k[0] === ":") pseudo[k] = h[k];
                            else normal[k] = h[k];
                        }
                        const fakeRes = new PassThrough();
                        fakeRes.statusCode = Number(pseudo[":status"]) || 0;
                        fakeRes.headers = _lowerHeaderKeys(normal);
                        h2req.setEncoding("utf8");
                        h2req.on("data", (d) => fakeRes.emit("data", d));
                        h2req.on("end", () => fakeRes.emit("end"));
                        h2req.on("error", (e) => fakeRes.emit("error", e));
                        onResponse(fakeRes, () => {
                            try {
                                session.close();
                            } catch (_e) {}
                        });
                    });

                    // body → h2req
                    _pipelineP(bodyStream, h2req).catch((e) => {
                        try {
                            h2req.close();
                        } catch (_) {}
                        reject(e);
                    });
                } catch (e) {
                    if (session) {
                        try {
                            session.close();
                        } catch (_) {}
                    }
                    reject(e);
                }
            } else {
                req = (isHttps === true ? https : http).request(reqOptions, (res) => onResponse(res));
                req.on("error", reject);

                // Abort handling
                if (ctx && ctx.signal) {
                    const onAbort = () => {
                        if (aborted === false) {
                            aborted = true;
                            req.destroy(Object.assign(new Error("Aborted"), { code: "ABORT", transient: true }));
                        }
                    };
                    if (ctx.signal.aborted === true) onAbort();
                    else ctx.signal.addEventListener("abort", onAbort, { once: true });
                }

                // pipe body
                _pipelineP(bodyStream, req).catch(reject);
            }
        });

        return result;
    }

    // -------- Endpoint strategy (weighted RR + simple breaker) --------
    _pickHealthyEndpoint() {
        const listIn = this._http && this._http.endpoint ? this._http.endpoint : null;
        if (Array.isArray(listIn) === false || (listIn.length | 0) === 0) {
            return "";
        }

        const now = Date.now();

        // Weighted alias table available → try a few O(1) picks, respect breaker.
        if (this._ep && this._ep.alias && typeof this._ep.alias.n === "number" && (this._ep.alias.n | 0) > 0) {
            const tries = Math.max(1, Math.min(this._ep.alias.n | 0, 8));
            for (let t = 0; t < tries; t++) {
                const candUrl = this._aliasPick();
                if (candUrl !== "") {
                    const st = this._ep.state.get(candUrl);
                    if (st === undefined || st === null || (st.openUntil | 0) <= now) {
                        return candUrl;
                    }
                }
            }
            // Fallback linear scan to find any healthy URL
            const items = this._ep.alias.items;
            for (let k = 0; k < items.length; k++) {
                const u = items[k];
                const st = this._ep.state.get(u);
                if (st === undefined || st === null || (st.openUntil | 0) <= now) {
                    return u;
                }
            }
            // All open → earliest to recover
            let best = items[0];
            let minReset = Infinity;
            for (let k = 0; k < items.length; k++) {
                const st = this._ep.state.get(items[k]);
                const until = st ? st.openUntil | 0 : 0;
                if (until < minReset) {
                    minReset = until;
                    best = items[k];
                }
            }
            return best;
        }

        // No alias table → preserve RR + breaker behavior.
        const list = listIn.map((v) => (typeof v === "string" ? { url: v, weight: 1 } : { url: String(v.url), weight: v.weight | 0 || 1 }));
        if ((list.length | 0) === 0) {
            return "";
        }

        for (let k = 0; k < list.length; k++) {
            const i = ((this._ep.rr++ % list.length) + list.length) % list.length;
            const cand = list[i];
            const st = this._ep.state.get(cand.url);
            if (st === undefined || st === null || (st.openUntil | 0) <= now) {
                return cand.url;
            }
        }
        let best = list[0];
        let minReset = Infinity;
        for (let i = 0; i < list.length; i++) {
            const st = this._ep.state.get(list[i].url);
            const until = st ? st.openUntil | 0 : 0;
            if (until < minReset) {
                minReset = until;
                best = list[i];
            }
        }
        return best.url;
    }

    _markEndpointFailure(url, err) {
        const st = this._ep.state.get(url) || { fails: 0, openUntil: 0 };
        st.fails = (st.fails | 0) + 1;
        const backoff = Math.min(30000, Math.pow(2, Math.min(8, st.fails)) * 100); // capped
        st.openUntil = Date.now() + backoff;
        this._ep.state.set(url, st);
    }
    _markEndpointSuccess(url) {
        const st = this._ep.state.get(url);
        //if (st) {
        if (st !== undefined && st !== null) {
            st.fails = 0;
            st.openUntil = 0;
            this._ep.state.set(url, st);
        }
    }

    _tmpl(s, ctx) {
        return String(s).replace(/\$\{([^}]+)\}/g, (_, m) => {
            const expr = String(m || "").trim();
            let fn = null,
                key = expr;
            const i = expr.indexOf(":");
            if (i !== -1) {
                fn = expr.slice(0, i).trim();
                key = expr.slice(i + 1).trim();
            }
            const val = _lookup(key, ctx);
            const str = val == null ? "" : String(val);
            if (fn === "upper") return str.toUpperCase();
            if (fn === "lower") return str.toLowerCase();
            if (fn === "urlencode") return encodeURIComponent(str);
            return str;
        });
    }
}

// ---------- helpers (internal, zero-dep) ----------
function _defaultMap(n) {
    return {
        from: n && n.from ? n.from.header : "",
        to: n && Array.isArray(n.to) ? n.to.map((x) => x.address) : [],
        cc: n && Array.isArray(n.cc) ? n.cc.map((x) => x.address) : [],
        bcc: n && Array.isArray(n.bcc) ? n.bcc.map((x) => x.address) : [],
        subject: n && n.subject ? n.subject : "",
        html: n && n.html ? n.html : null,
        text: n && n.text ? n.text : null,
        metadata: n && n.metadata ? n.metadata : undefined,
        tags: n && n.tags ? n.tags : undefined,
    };
}

function _flattenForm(obj) {
    const out = [];
    const walk = (pfx, v) => {
        if (v == null) return;
        if (Array.isArray(v) === true) {
            for (const it of v) walk(pfx, it);
            return;
        }
        if (typeof v === "object") {
            for (const k of Object.keys(v)) walk(pfx ? `${pfx}[${k}]` : k, v[k]);
            return;
        }
        out.push([pfx, String(v)]);
    };
    for (const k of Object.keys(obj || {})) walk(k, obj[k]);
    return out;
}
function _toFormUrlEncoded(pairs) {
    return pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
}
function _flattenMultipart(obj) {
    const out = [];
    const add = (k, v) => {
        if (v != null) out.push([k, String(v)]);
    };
    for (const k of Object.keys(obj || {})) {
        const v = obj[k];
        if (Array.isArray(v) === true) {
            for (const it of v) add(k, it);
        } else if (typeof v === "object" && v !== null) {
            // flatten one level using dotted keys (providers often accept both)
            for (const kk of Object.keys(v)) add(`${k}.${kk}`, v[kk]);
        } else {
            add(k, v);
        }
    }
    return out;
}
function _q(s) {
    return String(s).replace(/"/g, '\\"');
}
function _enforceNoCrlf(name, val) {
    if (/[\r\n]/.test(String(name)) === true) throw Object.assign(new Error("PolicyViolationError: bad header name"), { code: "POLICY" });
    if (/[\r\n]/.test(String(val)) === true) throw Object.assign(new Error("PolicyViolationError: header newline"), { code: "POLICY" });
}

function _applyAuth(headers, auth, method, urlObj, enc, tctx, mapped) {
    if (!auth || typeof auth !== "object") return;
    const type = String(auth.type || "").toLowerCase();
    const p = auth.params || {};
    if (type === "basic") {
        const user = String(p.user || "");
        const pass = String(p.pass || "");
        headers["Authorization"] = "Basic " + Buffer.from(`${user}:${pass}`, "utf8").toString("base64");
        return;
    }
    if (type === "bearer" || type === "oauth2") {
        const token = String(p.token || "");
        headers["Authorization"] = "Bearer " + token;
        return;
    }
    if (type === "hmac") {
        const keyId = String(p.keyId || "");
        const secret = String(p.secret || "");
        const alg = String(p.alg || "sha256").toLowerCase();
        const ts = Date.now().toString();
        // Very simple canonical string: ts + "\n" + method + "\n" + path + "\n" + (sha256(body) or "")
        let bodyHash = "";
        try {
            if (enc === "json" && mapped) {
                bodyHash = crypto.createHash("sha256").update(JSON.stringify(mapped)).digest("hex");
            }
        } catch (_) {}
        const canonical = [ts, method || "POST", urlObj.pathname, bodyHash].join("\n");
        const mac = crypto.createHmac(alg, secret).update(canonical, "utf8").digest("base64");
        headers["Authorization"] = `HMAC keyId="${keyId}", ts="${ts}", alg="${alg}", signature="${mac}"`;
        return;
    }
}

function _lowerHeaderKeys(h) {
    const out = {};
    for (const k of Object.keys(h || {})) out[String(k).toLowerCase()] = h[k];
    return out;
}
function _readRetryAfter(headers, rateHints) {
    try {
        const name = rateHints && rateHints.header ? String(rateHints.header) : "Retry-After";
        const unit = rateHints && rateHints.unit ? String(rateHints.unit) : "seconds";
        const v = headers && (headers[name] || headers[name.toLowerCase()]);
        if (v == null) return 0;
        const s = String(v).trim();
        const n = Number(s);
        if (Number.isFinite(n) && n > 0) {
            return unit === "milliseconds" ? n : n * 1000;
        }
        const dt = Date.parse(s);
        return Number.isFinite(dt) ? Math.max(1, dt - Date.now()) : 0;
    } catch (_) {
        return 0;
    }
}

// Build a mapper function from a declarative spec:
//   mapSpec: { providerKey: "normalized.path" }  (supports "array[]" segments, e.g., "to[].address")
function _buildMapperFromSpec(mapSpec, mergeObj) {
    return function mapperFromSpec(n) {
        const out = Object.create(null);
        for (const k of Object.keys(mapSpec || {})) {
            out[k] = _getByPathNormalized(n, String(mapSpec[k]));
        }
        if (mergeObj && typeof mergeObj === "object") {
            Object.assign(out, mergeObj);
        }
        return out;
    };
}

// Resolve dotted paths on the normalized message (supports "[]"):
//  - "from.address"        → n.from.address
//  - "to[].address"        → n.to.map(x => x.address)
//  - "cc[].header"         → n.cc.map(x => x.header)
//  - "metadata.orderId"    → n.metadata.orderId
function _getByPathNormalized(root, path) {
    if (root == null || typeof path !== "string" || path.length === 0) {
        return null;
    }
    const segs = path.split(".");
    const walk = (obj, idx) => {
        if (idx >= segs.length) {
            return obj;
        }
        let key = segs[idx];
        const isArr = key.endsWith("[]") === true;
        if (isArr === true) {
            key = key.slice(0, -2);
            const arr = obj && obj[key];
            const rest = segs.slice(idx + 1).join(".");
            if (Array.isArray(arr) === true) {
                if (rest.length === 0) {
                    return arr.slice(0);
                }
                const out = new Array(arr.length);
                for (let i = 0; i < arr.length; i++) {
                    out[i] = _getByPathNormalized(arr[i], rest);
                }
                return out;
            }
            return [];
        }
        const next = obj != null ? obj[key] : undefined;
        return walk(next, idx + 1);
    };
    return walk(root, 0);
}

function _jsonPick(obj, path) {
    try {
        if (obj == null || !path) return null;
        const parts = String(path)
            .split(".")
            .flatMap((p) => p.split("[").map((x) => x.replace(/\]$/, "")))
            .filter(Boolean);
        let cur = obj;
        for (const p of parts) {
            if (cur == null) return null;
            if (/^\d+$/.test(p) === true && Array.isArray(cur)) {
                cur = cur[Number(p)];
            } else {
                cur = cur[p];
            }
        }
        return cur == null ? null : cur;
    } catch (_) {
        return null;
    }
}
function _tmpl(s, ctx) {
    return String(s).replace(/\$\{([^}]+)\}/g, (_, m) => {
        const expr = String(m || "").trim();
        let fn = null,
            key = expr;
        const i = expr.indexOf(":");
        if (i !== -1) {
            fn = expr.slice(0, i).trim();
            key = expr.slice(i + 1).trim();
        }
        const val = _lookup(key, ctx);
        const str = val == null ? "" : String(val);
        if (fn === "upper") return str.toUpperCase();
        if (fn === "lower") return str.toLowerCase();
        if (fn === "urlencode") return encodeURIComponent(str);
        return str;
    });
}
function _lookup(path, ctx) {
    const parts = String(path).split(".");
    let cur = ctx;
    for (const p of parts) {
        if (cur == null) return "";
        cur = cur[p];
    }
    return cur;
}
function _pipelineP(a, b, c) {
    return new Promise((resolve, reject) => {
        if (c) pipeline(a, b, c, (e) => (e ? reject(e) : resolve()));
        else pipeline(a, b, (e) => (e ? reject(e) : resolve()));
    });
}
function _yield() {
    return new Promise((r) => setImmediate(r));
}

// Base64 encoder (76 chars per line, 57 bytes per line) — duplicate of Provider's internal (kept local)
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
            if (this._carry.length > 0) this.push(Buffer.from(this._carry.toString("base64") + "\r\n", "utf8"));
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

module.exports = CustomProvider;


