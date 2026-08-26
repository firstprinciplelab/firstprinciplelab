"use strict";

// src/core/modules/mail/providers/postmark/index.js

const Provider = require("../../provider");
const https = require("https");
const { URL } = require("url");
const { Transform, PassThrough, pipeline } = require("stream");
const crypto = require("crypto");


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class PostmarkProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "postmark" }, opts));
        this._token = String((opts && opts.token) || "");
        this._base = String((opts && opts.base) || "https://api.postmarkapp.com");
        this._agent = new https.Agent({ keepAlive: true, maxSockets: 64 });
        this._dx = Object.seal({
            tag: undefined,
            metadata: undefined,
            stream: undefined,
            track: undefined,
            headers: undefined,
            templateId: undefined,
            templateModel: undefined,
            inlineCss: undefined,
            scheduleAt: undefined,
        });
    }

    // ---- Fluent DX ----
    tag(t) {
        this._dx.tag = String(t);
        return this;
    }
    metadata(o) {
        this._dx.metadata = Object.assign({}, this._dx.metadata || {}, o || {});
        return this;
    }
    stream(name) {
        this._dx.stream = String(name);
        return this;
    }
    track(t) {
        this._dx.track = Object.assign({}, this._dx.track || {}, t || {});
        return this;
    }
    headers(h) {
        this._dx.headers = Object.assign({}, this._dx.headers || {}, h || {});
        return this;
    }
    template(id) {
        this._dx.templateId = String(id);
        return this;
    }
    model(m) {
        this._dx.templateModel = Object.assign({}, this._dx.templateModel || {}, m || {});
        return this;
    }
    inlineCss(b) {
        this._dx.inlineCss = b === true;
        return this;
    }
    schedule(when) {
        this._dx.scheduleAt = when instanceof Date ? when.getTime() : when | 0;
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

    // Ensure scheduleAt applies before queueing
    async send(message, cfg) {
        const msg = Object.assign({}, message || {});
        if (this._dx.scheduleAt > 0 && (msg.scheduleAt == null || (msg.scheduleAt | 0) === 0)) {
            msg.scheduleAt = this._dx.scheduleAt;
        }
        return await super.send(msg, cfg);
    }

    // ---- Core transport hook (HTTP) ----
    async _sendHTTP(n, ctx) {
        const useTemplate = this._dx.templateId != null;
        const endpoint = new URL(this._base + (useTemplate ? "/email/withTemplate" : "/email"));
        const payload = useTemplate ? await this._buildTemplatePayload(n) : await this._buildStandardPayload(n);
        const headers = {
            "X-Postmark-Server-Token": this._token,
            "Content-Type": "application/json",
            "Idempotency-Key": n.idempotencyKey,
        };

        const res = await this._httpsPost(endpoint, headers, Buffer.from(JSON.stringify(payload), "utf8"), ctx);

        // Hint local limiter from Postmark rate headers
        const rem = Number(res && res.headers && res.headers["x-ratelimit-remaining"]);
        const reset = Number(res && res.headers && res.headers["x-ratelimit-reset"]);
        if (Number.isFinite(rem) && rem >= 0) this._rateState.tokens = Math.min(this._rate.burst | 0 || 20, rem | 0);
        if (Number.isFinite(reset) && reset > 0) this._rateState.last = Date.now();

        // Success (HTTP 200)
        if ((res.status | 0) === 200) {
            let id = null;
            try {
                const j = JSON.parse(res.text || "{}");
                id = j && j.MessageID ? j.MessageID : null;
            } catch (_) {}
            return {
                id,
                accepted: (n.to || []).map((x) => x.address),
                rejected: [],
                provider: this.name,
                status: "ok",
                headers: res.headers || {},
            };
        }

        // Retryable (429/5xx)
        if (res.status === 429 || (res.status | 0) >= 500) {
            const e = new Error("Transient");
            e.transient = true;
            e.code = res.status;
            e.body = res.text;
            throw e;
        }

        // Permanent (422/other 4xx)
        const e = new Error("Permanent");
        e.transient = false;
        e.code = res.status;
        e.body = res.text;
        throw e;
    }

    // ---- Payload builders ----
    async _buildStandardPayload(n) {
        const fields = this._commonAddressFields(n);
        const p = {
            From: fields.From,
            To: fields.To,
            Cc: fields.Cc,
            Bcc: fields.Bcc,
            Subject: n.subject || "",
            Tag: this._dx.tag || (Array.isArray(n.tags) && n.tags.length ? n.tags[0] : undefined),
            MessageStream: this._dx.stream,
            Headers: this._headersArray(this._dx.headers || n.headers),
            TrackOpens: this._boolOrUndefined(this._dx.track && this._dx.track.opens),
            TrackLinks: this._dx.track && this._dx.track.links, // 'HtmlOnly'|'TextOnly'|'HtmlAndText'|'None'
            Metadata: Object.assign({}, n.metadata || {}, this._dx.metadata || {}),
        };
        const content = this._content(n);
        Object.assign(p, content);
        if (Array.isArray(n.attachments) === true && n.attachments.length > 0) {
            p.Attachments = await this._encodeAttachments(n.attachments, this._security && this._security.maxBytes);
        }
        if (this._dx.inlineCss === true) p.InlineCss = true;

        this._pruneUndefined(p);
        return p;
    }

    async _buildTemplatePayload(n) {
        const fields = this._commonAddressFields(n);
        const p = {
            From: fields.From,
            To: fields.To,
            Cc: fields.Cc,
            Bcc: fields.Bcc,
            TemplateId: this._dx.templateId,
            TemplateModel: Object.assign({}, this._dx.templateModel || {}, (n.metadata && n.metadata.vars) || {}),
            Tag: this._dx.tag || (Array.isArray(n.tags) && n.tags.length ? n.tags[0] : undefined),
            MessageStream: this._dx.stream,
            Headers: this._headersArray(this._dx.headers || n.headers),
            Metadata: Object.assign({}, n.metadata || {}, this._dx.metadata || {}),
            TrackOpens: this._boolOrUndefined(this._dx.track && this._dx.track.opens),
            TrackLinks: this._dx.track && this._dx.track.links,
        };
        if (Array.isArray(n.attachments) === true && n.attachments.length > 0) {
            p.Attachments = await this._encodeAttachments(n.attachments, this._security && this._security.maxBytes);
        }
        if (this._dx.inlineCss === true) p.InlineCss = true;

        this._pruneUndefined(p);
        return p;
    }

    _content(n) {
        const out = {};
        if (typeof n.text === "string" && n.text.length > 0) out.TextBody = n.text;
        if (typeof n.html === "string" && n.html.length > 0) out.HtmlBody = n.html;
        if (n && n.headers && n.headers["Reply-To"]) out.ReplyTo = n.headers["Reply-To"];
        if (n && n.from) out.From = n.from.header;
        return out;
    }

    _headersArray(obj) {
        if (!obj || typeof obj !== "object") return undefined;
        const arr = [];
        for (const k of Object.keys(obj)) {
            arr.push({ Name: k, Value: String(obj[k]) });
        }
        return arr.length ? arr : undefined;
    }

    _commonAddressFields(n) {
        const fmt = (list) => (list && list.length ? list.map((v) => v.header).join(", ") : undefined);
        return {
            From: n.from && n.from.header,
            To: fmt(n.to),
            Cc: fmt(n.cc),
            Bcc: fmt(n.bcc),
        };
    }

    _boolOrUndefined(v) {
        return v === true ? true : v === false ? false : undefined;
    }

    _pruneUndefined(o) {
        for (const k of Object.keys(o)) {
            if (o[k] === undefined || o[k] === null) delete o[k];
        }
    }

    async _encodeAttachments(list, maxBytes) {
        const encOne = async (a) => {
            const b64 = await new Promise((resolve, reject) => {
                const b64t = new _B64NoWrapTransform();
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

                pipeline(a.stream, b64t, sink, (err) => {
                    if (err) reject(err);
                });
            });

            return {
                Name: a.filename,
                Content: b64,
                ContentType: a.contentType || "application/octet-stream",
                ContentID: a.cid || undefined,
            };
        };

        const out = [];
        for (const a of list) {
            // eslint-disable-next-line no-await-in-loop
            out.push(await encOne(a));
            // micro‑yield every 16 to avoid long sync loops
            if ((out.length | 0) % 16 === 0) {
                // eslint-disable-next-line no-await-in-loop
                await new Promise((r) => setImmediate(r));
            }
        }
        return out;
    }

    _httpsPost(url, headers, body, ctx) {
        return new Promise((resolve, reject) => {
            const req = https.request(
                {
                    protocol: url.protocol,
                    hostname: url.hostname,
                    port: url.port || 443,
                    path: url.pathname + url.search,
                    method: "POST",
                    headers,
                    agent: this._agent,
                    timeout: 30000,
                },
                (res) => {
                    const chunks = [];
                    res.on("data", (c) => chunks.push(c));
                    res.on("end", () =>
                        resolve({
                            status: res.statusCode | 0,
                            headers: res.headers,
                            text: Buffer.concat(chunks).toString("utf8"),
                        })
                    );
                }
            );
            req.on("error", reject);

            if (ctx && ctx.signal) {
                const abort = () => {
                    try {
                        req.destroy(new Error("Aborted"));
                    } catch (_) {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }

            req.end(body);
        });
    }

    // ---- Webhook signature (HMAC-SHA256 → base64) ----
    static verifyWebhook({ signature, timestamp, payload }, { secret, maxSkewSec = 300 }) {
        try {
            const now = Math.floor(Date.now() / 1000);
            if (!timestamp || Math.abs(now - Number(timestamp)) > (maxSkewSec | 0)) return false;

            const mac = crypto.createHmac("sha256", String(secret || ""));
            mac.update(String(timestamp));
            mac.update(Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload || ""), "utf8"));
            const expectedB64 = mac.digest("base64");

            const provided = Buffer.from(String(signature || ""), "base64");
            const expected = Buffer.from(expectedB64, "base64");
            return provided.length === expected.length && crypto.timingSafeEqual(expected, provided);
        } catch (_) {
            return false;
        }
    }
}

// Base64 encoder with carry, no CRLF wrapping
class _B64NoWrapTransform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
    }
    _transform(chunk, enc, cb) {
        try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            const data = this._carry.length ? Buffer.concat([this._carry, buf]) : buf;
            const rem = data.length % 3;
            const len = data.length - rem;
            if (len > 0) this.push(Buffer.from(data.subarray(0, len).toString("base64"), "utf8"));
            this._carry = rem ? data.subarray(len) : Buffer.alloc(0);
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

module.exports = PostmarkProvider;


