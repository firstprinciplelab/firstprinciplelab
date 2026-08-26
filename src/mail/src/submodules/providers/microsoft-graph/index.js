"use strict";

// src/core/modules/mail/providers/microsoft-graph/index.js

const Provider = require("../../provider");
const https = require("https");
const { URL } = require("url");
const crypto = require("crypto");
const { Transform, PassThrough, pipeline } = require("stream");


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class MicrosoftGraphProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "msgraph" }, opts));
        this._tenant = String((opts && opts.tenant) || "common");
        this._oauth = Object.assign({}, opts && opts.oauth); // { clientId, clientSecret, refreshToken? }
        this._mode = (opts && opts.mode) || "api"; // 'api' | 'draftUpload' | 'batch' (future)
        this._base = "https://graph.microsoft.com/v1.0";
        this._agent = new https.Agent({ keepAlive: true, maxSockets: 64 });
        this._token = null; // { access_token, expires_at }
        this._dx = Object.seal({ user: "me", saveToSent: true, categories: undefined, headers: undefined, importance: "normal", sensitivity: undefined, scheduleAt: undefined });
    }

    // ---- DX sugar ----
    tenant(t) {
        this._tenant = String(t);
        return this;
    }
    asUser(u) {
        this._dx.user = String(u || "me");
        return this;
    }
    asMe() {
        this._dx.user = "me";
        return this;
    }
    mode(m) {
        this._mode = String(m || "api");
        return this;
    }
    saveToSent(b) {
        this._dx.saveToSent = b !== false;
        return this;
    }
    categories(...c) {
        this._dx.categories = (this._dx.categories || []).concat(c.flat());
        return this;
    }
    headers(h) {
        this._dx.headers = Object.assign({}, this._dx.headers || {}, h || {});
        return this;
    }
    importance(v) {
        this._dx.importance = String(v || "normal");
        return this;
    }
    sensitivity(v) {
        if (v != null) this._dx.sensitivity = String(v);
        return this;
    }
    schedule(when) {
        this._dx.scheduleAt = when instanceof Date ? when.getTime() : when | 0;
        return this;
    }
    resetDX() {
        const keepUser = this._dx.user || "me";
        for (const k of Object.keys(this._dx)) this._dx[k] = undefined;
        this._dx.user = keepUser;
        this._dx.saveToSent = true;
        return this;
    }


      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // ---- Core transport hook (sendMail) ----
    async _sendHTTP(n, ctx) {
        const user = this._dx.user || "me";
        const message = await this._buildMessagePayload(this._applyDX(Object.assign({}, n)), ctx);
        const token = await this._getAccessToken(ctx);

        const seg = user === "me" ? "me" : `users/${encodeURIComponent(user)}`;
        const url = new URL(`${this._base}/${seg}/sendMail`);

        const bodyBuf = Buffer.from(JSON.stringify({ message, saveToSentItems: this._dx.saveToSent !== false }), "utf8");

        const res = await this._httpsPost(
            url,
            {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                "Idempotency-Key": n.idempotencyKey,
            },
            bodyBuf,
            ctx
        );

        if (res.status === 202 || res.status === 200 || res.status === 204) {
            this.metrics.counters.graph_sends_total = (this.metrics.counters.graph_sends_total | 0) + 1;
            return { id: n.headers && n.headers["Message-ID"], accepted: n.to.map((x) => x.address), rejected: [], provider: this.name, status: "ok", headers: res.headers };
        }
        if (res.status === 429 || res.status >= 500 || res.status === 401 || res.status === 403) {
            this.metrics.counters.graph_retry_total = (this.metrics.counters.graph_retry_total | 0) + 1;
            const e = new Error("Transient");
            e.transient = true;
            e.code = res.status;
            e.body = res.text;
            const ra = Number(res.headers && res.headers["retry-after"]);
            if (Number.isFinite(ra) && ra > 0) this.emit("limit", { waitMs: ra * 1000 });
            if (res.status === 401) this._token = null; // force refresh
            throw e;
        }
        this.metrics.counters.graph_errors_total = (this.metrics.counters.graph_errors_total | 0) + 1;
        const e = new Error("Permanent");
        e.transient = false;
        e.code = res.status;
        e.body = res.text;
        throw e;
    }

    _applyDX(n) {
        n.headers = Object.assign({}, n.headers || {}, this._dx.headers || {});
        n.categories = this._dx.categories || n.categories;
        n.importance = this._dx.importance || n.importance;
        n.sensitivity = this._dx.sensitivity || n.sensitivity;
        if (this._dx.scheduleAt > 0) n.scheduleAt = this._dx.scheduleAt;
        return n;
    }

    async _buildMessagePayload(n, ctx) {
        const addr = (v) => ({ emailAddress: { address: v.address, name: v.name || undefined } });
        const to = n.to.map(addr);
        const cc = (n.cc || []).map(addr);
        const bcc = (n.bcc || []).map(addr);

        const body = typeof n.html === "string" && n.html.length > 0 ? { contentType: "HTML", content: n.html } : { contentType: "Text", content: n.text || "" };

        // replyTo from normalized header (if present)
        const replyHeader = n.headers && n.headers["Reply-To"];
        const replyTo = replyHeader ? _parseEmailList(replyHeader) : undefined;

        // internetMessageHeaders from both DX headers and message headers (exclude protected)
        const blocked = new Set(["date", "message-id", "mime-version", "content-type", "reply-to"]);
        const merged = Object.assign({}, this._dx.headers || {}, n.headers || {});
        const internetMessageHeaders = [];
        for (const k of Object.keys(merged)) {
            const kn = String(k).toLowerCase();
            if (blocked.has(kn) === true) continue;
            internetMessageHeaders.push({ name: k, value: String(merged[k]) });
        }

        const msg = {
            subject: n.subject || "",
            body,
            toRecipients: to,
            ccRecipients: cc.length ? cc : undefined,
            bccRecipients: bcc.length ? bcc : undefined,
            from: n.from ? { emailAddress: { address: n.from.address, name: n.from.name || undefined } } : undefined,
            replyTo,
            internetMessageHeaders: internetMessageHeaders.length ? internetMessageHeaders : undefined,
            categories: Array.isArray(n.categories) ? n.categories : undefined,
            importance: n.importance || "normal",
            sensitivity: n.sensitivity || undefined,
        };

        if (n.attachments && n.attachments.length > 0) {
            msg.attachments = await this._encodeAttachments(n.attachments, this._security && this._security.maxBytes);
        }
        for (const k of Object.keys(msg)) {
            if (msg[k] === undefined || msg[k] === null) delete msg[k];
        }
        return msg;
    }

    async _encodeAttachments(list, maxBytes) {
        const encOne = async (a) => {
            const base64 = await new Promise((resolve, reject) => {
                const t = new _B64StringTransform(); // correct base64 streaming (no per-chunk padding)
                const sink = new PassThrough();
                const chunks = [];
                let size = 0;
                sink.on("data", (c) => {
                    size += c.length;
                    if (maxBytes && size > (maxBytes | 0)) {
                        sink.destroy(Object.assign(new Error("Oversize"), { code: "OVERSIZE" }));
                        return;
                    }
                    chunks.push(c);
                });
                sink.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
                sink.on("error", reject);
                pipeline(a.stream, t, sink, (err) => {
                    if (err) reject(err);
                });
            });
            return {
                "@odata.type": "#microsoft.graph.fileAttachment",
                name: a.filename || "attachment",
                contentType: a.contentType || "application/octet-stream",
                isInline: a.inline === true,
                contentId: a.cid || undefined,
                contentBytes: base64,
            };
        };
        const out = [];
        for (const a of list) {
            // eslint-disable-next-line no-await-in-loop
            out.push(await encOne(a));
            if ((out.length | 0) % 16 === 0) {
                await new Promise((r) => setImmediate(r));
            }
        }
        return out;
    }

    async _getAccessToken(ctx) {
        if (this._token && Date.now() < this._token.expires_at - 30_000) return this._token.access_token;
        const form =
            this._oauth && this._oauth.refreshToken
                ? new URLSearchParams({
                      client_id: this._oauth.clientId,
                      client_secret: this._oauth.clientSecret,
                      refresh_token: this._oauth.refreshToken,
                      grant_type: "refresh_token",
                      scope: "https://graph.microsoft.com/.default",
                  }).toString()
                : new URLSearchParams({
                      client_id: this._oauth.clientId,
                      client_secret: this._oauth.clientSecret,
                      grant_type: "client_credentials",
                      scope: "https://graph.microsoft.com/.default",
                  }).toString();
        const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(this._tenant)}/oauth2/v2.0/token`;
        const payload = await this._tokenPost(tokenUrl, form, ctx);
        this._token = { access_token: payload.access_token, expires_at: Date.now() + (payload.expires_in | 0) * 1000 };
        const mode = this._oauth && this._oauth.refreshToken ? "delegated" : "app";
        this.metrics.counters[`graph_tokens_refresh_total_${mode}`] = (this.metrics.counters[`graph_tokens_refresh_total_${mode}`] | 0) + 1;
        this.emit("token:refresh", { mode });
        return this._token.access_token;
    }

    _tokenPost(urlStr, formBody, ctx) {
        return new Promise((resolve, reject) => {
            const url = new URL(urlStr);
            const req = https.request(
                {
                    protocol: url.protocol,
                    hostname: url.hostname,
                    port: url.port || 443,
                    path: url.pathname + url.search,
                    method: "POST",
                    headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": String(Buffer.byteLength(formBody)) },
                    agent: this._agent,
                    timeout: 15_000,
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
                        req.destroy(new Error("Aborted"));
                    } catch {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }
            req.end(formBody);
        });
    }

    _httpsPost(url, headers, body, ctx) {
        return new Promise((resolve, reject) => {
            const req = https.request({ protocol: url.protocol, hostname: url.hostname, port: url.port || 443, path: url.pathname + url.search, method: "POST", headers, agent: this._agent, timeout: 30_000 }, (res) => {
                const chunks = [];
                res.on("data", (c) => chunks.push(c));
                res.on("end", () => resolve({ status: res.statusCode | 0, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }));
            });
            req.on("error", reject);
            if (ctx && ctx.signal) {
                const abort = () => {
                    try {
                        req.destroy(new Error("Aborted"));
                    } catch {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }
            req.end(body);
        });
    }

    // Optional: webhook helpers for change notifications
    static verifyNotification({ validationToken, clientState }, cfg) {
        if (validationToken) return { respond: validationToken }; // echo token in body (text/plain)
        if (cfg && cfg.expectedClientState && typeof clientState === "string") {
            const expected = Buffer.from(String(cfg.expectedClientState));
            const provided = Buffer.from(String(clientState));
            return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
        }
        return false;
    }
}

// Base64 encoder (single string, no CRLF), preserves 3-byte boundaries
class _B64StringTransform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
    }
    _transform(chunk, enc, cb) {
        try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            const data = Buffer.concat([this._carry, buf]);
            const rem = data.length % 3;
            const take = rem === 0 ? data.length : data.length - rem;
            if (take > 0) this.push(Buffer.from(data.subarray(0, take).toString("base64"), "utf8"));
            this._carry = take < data.length ? data.subarray(take) : Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) this.push(Buffer.from(this._carry.toString("base64"), "utf8"));
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

function _parseEmailList(val) {
    const s = String(val || "");
    const parts = s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    const out = [];
    for (const p of parts) {
        const m = p.match(/^(.*)<([^>]+)>$/);
        let name = "",
            address = p;
        if (m) {
            name = String(m[1] || "")
                .trim()
                .replace(/^"|"$/g, "");
            address = String(m[2] || "").trim();
        }
        if (address) out.push({ emailAddress: { address, name: name || undefined } });
    }
    return out.length ? out : undefined;
}

module.exports = MicrosoftGraphProvider;


