"use strict";
/* GmailProvider (CommonJS, zero‑dep) — REST API w/ OAuth2 + streaming base64url
   Note: Integrates with Provider.js (_buildMime, queue/rate/retry/hooks/metrics).
   // :contentReference[oaicite:0]{index=0}
*/
const Provider = require("../../provider");
const https = require("https");
const crypto = require("crypto");
const { URL } = require("url");
const { Transform, PassThrough, pipeline } = require("stream");



const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class GmailProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "gmail" }, opts || {}));
        this._mode = (opts && opts.mode) === "smtp" ? "smtp" : "api";
        this._oauth = (opts && opts.oauth) || {};
        this._base = "https://gmail.googleapis.com/gmail/v1";
        this._agent = new https.Agent({ keepAlive: true, maxSockets: 64 });
        this._dx = Object.seal({
            labels: undefined,
            threadId: undefined,
            replyTo: undefined,
            category: undefined,
            headers: undefined,
            scheduleAt: undefined,
        });
        this._token = null; // { access_token, expires_at }
        this._categoryMap = {
            PROMOTIONS: "CATEGORY_PROMOTIONS",
            SOCIAL: "CATEGORY_SOCIAL",
            UPDATES: "CATEGORY_UPDATES",
            FORUMS: "CATEGORY_FORUMS",
            PRIMARY: "CATEGORY_PERSONAL",
        };
    }

    // ---------- DX sugar (chainable) ----------
    labels() {
        this._dx.labels = (this._dx.labels || []).concat([].slice.call(arguments).flat());
        return this;
    }
    thread(id) {
        this._dx.threadId = String(id);
        return this;
    }
    replyTo(msgId) {
        this._dx.replyTo = String(msgId);
        return this;
    }
    category(name) {
        this._dx.category = String(name || "").toUpperCase();
        return this;
    } // promotions|social|updates|forums
    schedule(when) {
        this._dx.scheduleAt = when instanceof Date ? when.getTime() : when | 0;
        return this;
    }
    internalHeaders(h) {
        this._dx.headers = Object.assign({}, this._dx.headers || {}, h || {});
        return this;
    }
    resetDX() {
        for (const k of Object.keys(this._dx)) this._dx[k] = undefined;
        return this;
    }

      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // ---------- SMTP hook (route to HTTP by default) ----------
    async _sendSMTP(n, ctx) {
        // Provider._dispatch prefers _sendSMTP if overridden; delegate to HTTP to reuse ctx.mime
        return this._sendHTTP(n, ctx || {});
    }

    // ---------- HTTP transport (Gmail REST) ----------
    async _sendHTTP(n, ctx) {
        // Apply DX sugar → normalized 'n' (headers/threadId/labels/schedule)
        const nn = this._applyDX(Object.assign({}, n));

        // Optional early size hint (won't remove base cap enforcement)
        if (nn.estimatedBytes && this._security && nn.estimatedBytes > (this._security.maxBytes | 0)) {
            const e = Object.assign(new Error("Oversize"), { code: "OVERSIZE" });
            throw e;
        }

        // Compose MIME (reuse prebuilt ctx.mime from _dispatch->SMTP branch when available)
        const mime = ctx && ctx.mime ? ctx.mime : this._buildMime(nn, { sign: !!this._dkim });

        // Build meta (thread / labels)
        const labelIds = this._collectLabels(nn);
        const meta = { threadId: nn.threadId, labelIds };

        // Acquire OAuth2 access token (refresh-token or service-account)
        const token = await this._getAccessToken(ctx);

        // Stream MIME → base64url → JSON envelope directly into HTTPS request (chunked)
        const endpoint = new URL(this._base + "/users/me/messages/send");
        const headers = {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8",
            "X-Idempotency-Key": nn.idempotencyKey || undefined,
        };

        const bodyStream = this._jsonEnvelopeStream(mime, meta);
        const res = await this._httpsPostStream(endpoint, headers, bodyStream, ctx);

        if ((res.status | 0) === 200) {
            let id,
                threadId,
                parsed = null;
            try {
                parsed = JSON.parse(res.text);
                id = parsed && parsed.id;
                threadId = parsed && parsed.threadId;
            } catch {}
            this.metrics.counters.gmail_sends_total = (this.metrics.counters.gmail_sends_total | 0) + 1;
            return {
                id,
                threadId,
                accepted: (nn.to || []).map((x) => x.address),
                rejected: [],
                provider: this.name,
                status: "ok",
                headers: res.headers,
            };
        }

        // Detect retryable Gmail errors (429/5xx/403 rateLimitExceeded/userRateLimitExceeded)
        const status = res.status | 0;
        const body = res.text || "";
        const isRate = status === 429 || status >= 500 || status === 403 || /rateLimitExceeded|userRateLimitExceeded/i.test(body);
        if (isRate === true) {
            const e = new Error("Transient");
            e.transient = true;
            e.code = status || "RATE";
            e.body = body;
            const ra = Number(res && res.headers && res.headers["retry-after"]);
            if (Number.isFinite(ra) && ra > 0) {
                this.emit("limit", { waitMs: ra * 1000 });
                e.resetAt = Date.now() + ra * 1000;
            }
            throw e;
        }
        const e = new Error("Permanent");
        e.transient = false;
        e.code = status || "ERR";
        e.body = body;
        throw e;
    }

    // ---------- Draft helpers ----------
    async saveDraft(message, cfg) {
        const ctx = { signal: cfg && cfg.signal ? cfg.signal : undefined };
        const n = this._normalize(message);
        const nn = this._applyDX(Object.assign({}, n));
        const mime = this._buildMime(nn, { sign: !!this._dkim });
        const token = await this._getAccessToken(ctx);
        const endpoint = new URL(this._base + "/users/me/drafts");
        const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" };
        const draftBodyStream = this._draftJSONEnvelopeStream(mime, { threadId: nn.threadId, labelIds: this._collectLabels(nn) });
        const res = await this._httpsPostStream(endpoint, headers, draftBodyStream, ctx);
        if ((res.status | 0) === 200) {
            try {
                return JSON.parse(res.text);
            } catch {
                return { ok: true, raw: res.text };
            }
        }
        const e = new Error("DraftError");
        e.code = res.status;
        e.body = res.text;
        throw e;
    }

    async sendDraft(draftId, cfg) {
        const ctx = { signal: cfg && cfg.signal ? cfg.signal : undefined };
        const token = await this._getAccessToken(ctx);
        const endpoint = new URL(this._base + "/users/me/drafts/send");
        const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" };
        const body = Buffer.from(JSON.stringify({ id: String(draftId) }), "utf8");
        const res = await this._httpsPostBuffer(endpoint, headers, body, ctx);
        if ((res.status | 0) === 200) {
            try {
                return JSON.parse(res.text);
            } catch {
                return { ok: true, raw: res.text };
            }
        }
        const e = new Error("DraftSendError");
        e.code = res.status;
        e.body = res.text;
        throw e;
    }

    // ---------- OAuth2 ----------
    async _getAccessToken(ctx) {
        if (this._token && Date.now() < (this._token.expires_at | 0) - 30000) {
            return this._token.access_token;
        }
        let payload;
        if (this._oauth && this._oauth.refreshToken) payload = await this._refreshToken(ctx);
        else if (this._oauth && this._oauth.privateKeyPEM) payload = await this._serviceAccountJWT(ctx);
        else throw new Error("OAuth configuration required");
        this._token = { access_token: payload.access_token, expires_at: Date.now() + (payload.expires_in | 0) * 1000 };
        this.emit("token:refresh", { mode: this._oauth.refreshToken ? "refresh" : "sa" });
        this.metrics.counters.gmail_tokens_refresh_total = (this.metrics.counters.gmail_tokens_refresh_total | 0) + 1;
        return this._token.access_token;
    }

    _refreshToken(ctx) {
        const form = new URLSearchParams({
            client_id: this._oauth.clientId,
            client_secret: this._oauth.clientSecret,
            refresh_token: this._oauth.refreshToken,
            grant_type: "refresh_token",
        }).toString();
        return this._tokenPost("https://oauth2.googleapis.com/token", form, ctx);
    }

    _serviceAccountJWT(ctx) {
        const now = Math.floor(Date.now() / 1000);
        const claims = {
            iss: this._oauth.saEmail,
            sub: this._oauth.user,
            scope: "https://www.googleapis.com/auth/gmail.send",
            aud: "https://oauth2.googleapis.com/token",
            iat: now,
            exp: now + 3600,
        };
        const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
        const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
        const signer = crypto.createSign("RSA-SHA256");
        signer.update(header + "." + body);
        const sig = signer.sign(this._oauth.privateKeyPEM).toString("base64url");
        const jwt = `${header}.${body}.${sig}`;
        const form = new URLSearchParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion: jwt,
        }).toString();
        return this._tokenPost("https://oauth2.googleapis.com/token", form, ctx);
    }

    _tokenPost(urlStr, formBody, ctx) {
        return new Promise((resolve, reject) => {
            const u = new URL(urlStr);
            const req = https.request(
                {
                    protocol: u.protocol,
                    hostname: u.hostname,
                    port: u.port || 443,
                    path: u.pathname + u.search,
                    method: "POST",
                    headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": String(Buffer.byteLength(formBody)) },
                    agent: this._agent,
                    timeout: 15000,
                },
                (res) => {
                    const chunks = [];
                    res.on("data", (c) => chunks.push(c));
                    res.on("end", () => {
                        const txt = Buffer.concat(chunks).toString("utf8");
                        if ((res.statusCode | 0) >= 200 && (res.statusCode | 0) < 300) {
                            try {
                                resolve(JSON.parse(txt));
                            } catch (e) {
                                reject(e);
                            }
                        } else {
                            const e = new Error("OAuthError");
                            e.code = res.statusCode;
                            e.body = txt;
                            reject(e);
                        }
                    });
                }
            );
            req.on("error", reject);
            if (ctx && ctx.signal) {
                const abort = () => {
                    try {
                        req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
                    } catch {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }
            req.end(formBody);
        });
    }

    // ---------- Streamed HTTPS POST (chunked) ----------
    _httpsPostStream(url, headers, bodyReadable, ctx) {
        return new Promise((resolve, reject) => {
            const req = https.request(
                {
                    protocol: url.protocol,
                    hostname: url.hostname,
                    port: url.port || 443,
                    path: url.pathname + url.search,
                    method: "POST",
                    headers: headers || {},
                    agent: this._agent,
                    timeout: 30000,
                },
                (res) => {
                    const chunks = [];
                    res.on("data", (c) => chunks.push(c));
                    res.on("end", () => resolve({ status: res.statusCode | 0, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }));
                }
            );
            req.on("error", reject);
            if (ctx && ctx.signal) {
                const abort = () => {
                    try {
                        req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
                    } catch {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }
            pipeline(bodyReadable, req, (err) => {
                if (err) {
                    try {
                        req.destroy(err);
                    } catch {}
                }
            });
        });
    }

    // Buffer body POST (for small JSON like sendDraft)
    _httpsPostBuffer(url, headers, body, ctx) {
        return new Promise((resolve, reject) => {
            const req = https.request(
                {
                    protocol: url.protocol,
                    hostname: url.hostname,
                    port: url.port || 443,
                    path: url.pathname + url.search,
                    method: "POST",
                    headers: Object.assign({}, headers || {}, { "Content-Length": String(Buffer.byteLength(body)) }),
                    agent: this._agent,
                    timeout: 30000,
                },
                (res) => {
                    const chunks = [];
                    res.on("data", (c) => chunks.push(c));
                    res.on("end", () => resolve({ status: res.statusCode | 0, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }));
                }
            );
            req.on("error", reject);
            if (ctx && ctx.signal) {
                const abort = () => {
                    try {
                        req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
                    } catch {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }
            req.end(body);
        });
    }

    // ---------- MIME → base64url → JSON envelope (streamed) ----------
    _jsonEnvelopeStream(mimeReadable, meta) {
        // Wrap encoder output into: {"raw":"<b64url>", "threadId":"..","labelIds":[...]}
        const wrap = new _JSONWrapTransform({
            before: Buffer.from(
                JSON.stringify({
                    threadId: meta && meta.threadId ? String(meta.threadId) : undefined,
                    labelIds: Array.isArray(meta && meta.labelIds) ? meta.labelIds : undefined,
                }).replace(/\}$/, ',"raw":"'), // replace end-brace with ,"raw":"
                "utf8"
            ),
            after: Buffer.from('"}', "utf8"),
        });
        return pipeline(mimeReadable, new _B64UrlTransform(), wrap, () => {}), wrap;
    }

    _draftJSONEnvelopeStream(mimeReadable, meta) {
        // {"message":{"raw":"...","threadId":"...","labelIds":[...]}}
        const wrap = new _JSONWrapTransform({
            before: Buffer.from(
                JSON.stringify({
                    message: {
                        threadId: meta && meta.threadId ? String(meta.threadId) : undefined,
                        labelIds: Array.isArray(meta && meta.labelIds) ? meta.labelIds : undefined,
                    },
                }).replace(/\}\}$/, ',"raw":"'), // end of inner object
                "utf8"
            ),
            after: Buffer.from('"}}', "utf8"),
        });
        return pipeline(mimeReadable, new _B64UrlTransform(), wrap, () => {}), wrap;
    }

    // ---------- Helpers ----------
    _applyDX(n) {
        // Merge headers (do not override user headers)
        n.headers = Object.assign({}, n.headers || {}, this._dx.headers || {});
        // Reply threading via RFC headers
        if (this._dx.replyTo) {
            n.headers["In-Reply-To"] = `<${this._dx.replyTo}>`;
            n.headers["References"] = `<${this._dx.replyTo}>` + (n.headers["References"] ? " " + n.headers["References"] : "");
        }
        // Category hint → metadata; label applied in _collectLabels
        if (this._dx.category) {
            n.metadata = Object.assign({}, n.metadata || {}, { gmailCategory: this._dx.category });
        }
        // Gmail threadId passthrough
        if (this._dx.threadId) n.threadId = String(this._dx.threadId);
        // Labels collection (merged later)
        if (this._dx.labels) n.labelIds = (n.labelIds || []).concat(this._dx.labels);
        // Schedule (base queue handles delay)
        if ((this._dx.scheduleAt | 0) > 0) n.scheduleAt = this._dx.scheduleAt | 0;
        return n;
    }

    _collectLabels(n) {
        const set = new Set(Array.isArray(n.labelIds) ? n.labelIds.map(String) : []);
        // Category -> Gmail system label
        const cat = n.metadata && n.metadata.gmailCategory ? String(n.metadata.gmailCategory).toUpperCase() : undefined;
        if (cat && this._categoryMap[cat]) set.add(this._categoryMap[cat]);
        // Allow direct system/user labels via DX labels("UNREAD","INBOX","<userLabel>")
        return Array.from(set);
    }

    // ---------- Webhook verification (Google Pub/Sub JWT) ----------
    static verifyPubSubJWT({ token, audience }, { googleCertPEM, maxSkewSec = 300 }) {
        try {
            const [h, p, s] = String(token || "").split(".");
            const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
            const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
            const now = Math.floor(Date.now() / 1000);
            if (Math.abs(now - Number(payload.iat)) > (maxSkewSec | 0)) return false;
            if (payload.aud && audience && payload.aud !== audience) return false;
            const ok = crypto
                .createVerify("RSA-SHA256")
                .update(`${h}.${p}`)
                .end()
                .verify(String(googleCertPEM || ""), Buffer.from(s, "base64url"));
            return ok === true;
        } catch {
            return false;
        }
    }
}

// --- Streaming transforms (zero‑dep) ---
class _B64UrlTransform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
        this._chunksSeen = 0;
    }
    _transform(chunk, enc, cb) {
        try {
            const data = Buffer.concat([this._carry, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8")]);
            // Process in multiples of 3 bytes
            const rem = data.length % 3;
            const len = data.length - rem;
            const step = 48 * 1024; // 48KB per slice to avoid big sync work
            for (let i = 0; i < len; i += step) {
                const end = i + Math.min(step, len - i);
                const slice = data.subarray(i, end);
                // base64 → base64url (no padding)
                const s = slice.toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
                this.push(Buffer.from(s, "utf8"));
                if ((this._chunksSeen = (this._chunksSeen | 0) + 1) % 64 === 0) {
                    // micro‑yield to keep event loop responsive
                    return setImmediate(() => cb());
                }
            }
            this._carry = rem > 0 ? data.subarray(len) : Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) {
                const s = this._carry.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
                this.push(Buffer.from(s, "utf8"));
            }
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

class _JSONWrapTransform extends Transform {
    constructor(parts) {
        super();
        this._before = parts.before || Buffer.from('{"raw":"', "utf8");
        this._after = parts.after || Buffer.from('"}', "utf8");
        this._started = false;
    }
    _transform(chunk, _enc, cb) {
        try {
            if (this._started === false) {
                this.push(this._before);
                this._started = true;
            }
            this.push(chunk);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._started === false) {
                // Empty body case: still emit valid JSON
                this.push(this._before);
            }
            this.push(this._after);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

module.exports = GmailProvider;


