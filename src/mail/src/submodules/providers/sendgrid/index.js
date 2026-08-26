"use strict";

// src/core/modules/mail/providers/sendgrid/index.js
const https = require("https");
const { URL } = require("url");
const { Transform, PassThrough, pipeline, Readable } = require("stream");
const crypto = require("crypto");
const Provider = require("../../provider"); // base provider (queue/rate/retry/hooks/metrics/idempotency)


const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

/**
 * SendGridProvider — zero-dep, event-loop friendly HTTP adapter for SendGrid v3 Mail Send API.
 * CommonJS only. Node >= 18.
 */
class SendGridProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "sendgrid" }, opts || {}));
        this._apiKey = String((opts && opts.apiKey) || "");
        this._base = String((opts && opts.base) || "https://api.sendgrid.com/v3");
        this._agent = new https.Agent({ keepAlive: true, maxSockets: 64 });
        // chainable DX sugar state (per-instance; snapshot per send)
        this._dx = Object.seal({
            templateId: undefined,
            vars: undefined,
            categories: undefined,
            customArgs: undefined,
            asm: undefined,
            track: undefined,
            scheduleAt: undefined,
            batchId: undefined,
            ipPool: undefined,
        });
    }

    // ---- DX sugar (chainable) ------------------------------------------------
    template(id) {
        this._dx.templateId = String(id);
        return this;
    }
    vars(v) {
        this._dx.vars = Object.assign({}, this._dx.vars || {}, v || {});
        return this;
    }
    categories(...c) {
        const x = Array.isArray(c[0]) ? c[0] : c;
        this._dx.categories = (this._dx.categories || []).concat(x.filter(Boolean));
        return this;
    }
    customArgs(o) {
        this._dx.customArgs = Object.assign({}, this._dx.customArgs || {}, o || {});
        return this;
    }
    asm(cfg) {
        this._dx.asm = Object.assign({}, cfg || {});
        return this;
    } // { groupId, groupsToDisplay? }
    track(t) {
        this._dx.track = Object.assign({}, this._dx.track || {}, t || {});
        return this;
    } // { opens, clicks, subscriptionTracking }
    schedule(when) {
        const s = when instanceof Date ? Math.floor(when.getTime() / 1000) : Math.floor((Number(when) || 0) / 1000);
        this._dx.scheduleAt = s > 0 ? s : undefined;
        return this;
    }
    batch(id) {
        this._dx.batchId = String(id);
        return this;
    }
    ipPool(name) {
        this._dx.ipPool = String(name);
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

    // ---- Core HTTP transport hook -------------------------------------------
    async _sendHTTP(n, ctx) {
        const payload = await this._buildJsonPayload(n, ctx);
        const bodyBuf = Buffer.from(JSON.stringify(payload), "utf8");

        const endpoint = new URL(this._base + "/mail/send");
        const headers = {
            Authorization: "Bearer " + this._apiKey,
            "Content-Type": "application/json",
            "Content-Length": String(bodyBuf.length),
            "Idempotency-Key": n.idempotencyKey,
        };

        const res = await this._httpsPost(endpoint, headers, bodyBuf, ctx);

        // 202 => accepted
        if ((res.status | 0) === 202) {
            const id = (res.headers && (res.headers["x-message-id"] || res.headers["x-message-id".toLowerCase()])) || n.headers["Message-ID"];

            // surfaced rate hint
            const ra = res && res.headers && res.headers["retry-after"];
            const waitMs = _parseRetryAfterMs(ra);
            if (waitMs > 0) {
                this.emit("limit", { waitMs });
                this.metrics.counters.sendgrid_rate_hints_total = (this.metrics.counters.sendgrid_rate_hints_total | 0) + 1;
            }

            return {
                id,
                provider: this.name,
                status: "ok",
                accepted: []
                    .concat(n.to || [])
                    .concat(n.cc || [])
                    .concat(n.bcc || [])
                    .map((x) => x.address),
                rejected: [],
                headers: res.headers,
            };
        }

        // classify for retry policy
        if (res.status === 429 || (res.status | 0) >= 500) {
            const e = new Error("Transient");
            e.transient = true;
            e.code = res.status;
            e.body = res.text;
            // honor Retry-After as absolute reset time for full-jitter backoff
            const ms = _parseRetryAfterMs(res && res.headers && res.headers["retry-after"]);
            if (ms > 0) e.resetAt = Date.now() + ms;
            throw e;
        }

        // 4xx (non-429): permanent failure
        const err = new Error("Permanent");
        err.transient = false;
        err.code = res.status;
        err.body = res.text;
        throw err;
    }

    // ---- Build SendGrid JSON -------------------------------------------------
    async _buildJsonPayload(n /* normalized */, ctx) {
        // snapshot & clear chainable DX to avoid cross-send leakage
        const dx = Object.assign({}, this._dx);
        this.resetDX();

        const p = {
            from: { email: n.from.address, name: n.from.name || undefined },
            reply_to: n.headers && n.headers["Reply-To"] ? _parseReplyToHeader(n.headers["Reply-To"]) : undefined,
            subject: dx.templateId ? undefined : n.subject || undefined,
            personalizations: this._buildPersonalizations(n, dx),
            content: this._buildContent(n),
            categories: dx.categories && dx.categories.length ? dx.categories : n.tags && n.tags.length ? n.tags : undefined,
            custom_args: _compact(Object.assign({}, n.metadata || {}, dx.customArgs || {})),
            send_at: dx.scheduleAt != null ? dx.scheduleAt : n.scheduleAt > 0 ? Math.floor(n.scheduleAt / 1000) : undefined,
            asm: this._mapAsm(dx.asm),
            batch_id: dx.batchId,
            ip_pool_name: dx.ipPool,
            tracking_settings: this._mapTracking(dx.track),
            headers: n.headers && Object.keys(n.headers).length ? _sanitizeHeadersForSendgrid(n.headers) : undefined,
            template_id: dx.templateId,
        };

        if (n.attachments && n.attachments.length > 0) {
            p.attachments = await this._encodeAttachments(n.attachments, this._security && this._security.maxBytes);
        }

        return _compact(p);
    }

    _buildPersonalizations(n, dx) {
        // cc/bcc prepared once (duplicated if per-recipient to keep semantics)
        const cc = n.cc && n.cc.length ? n.cc.map((v) => ({ email: v.address, name: v.name || undefined })) : undefined;
        const bcc = n.bcc && n.bcc.length ? n.bcc.map((v) => ({ email: v.address, name: v.name || undefined })) : undefined;

        const globalVars = (dx && dx.vars) || (n.metadata && n.metadata.vars) || undefined;
        const per = n.metadata && n.metadata.perRecipient && typeof n.metadata.perRecipient === "object" ? n.metadata.perRecipient : null;

        // If per-recipient vars provided, split personalizations by primary "to" recipient
        if (per && Object.keys(per).length > 0) {
            const out = [];
            for (const t of n.to) {
                const vars = per[t.address] || undefined;
                const p = { to: [{ email: t.address, name: t.name || undefined }] };
                if (cc) p.cc = cc.slice(0);
                if (bcc) p.bcc = bcc.slice(0);
                const data = Object.assign({}, globalVars || {}, vars || {});
                if (Object.keys(data).length) p.dynamic_template_data = data;
                out.push(p);
            }
            return out;
        }

        // Single personalization with all recipients
        const p = {
            to: n.to.map((v) => ({ email: v.address, name: v.name || undefined })),
        };
        if (cc) p.cc = cc;
        if (bcc) p.bcc = bcc;
        if (globalVars && Object.keys(globalVars).length) p.dynamic_template_data = globalVars;
        return [p];
    }

    _buildContent(n) {
        const out = [];
        if (typeof n.text === "string" && n.text.length) out.push({ type: "text/plain", value: n.text });
        if (typeof n.html === "string" && n.html.length) out.push({ type: "text/html", value: n.html });
        return out.length ? out : undefined;
    }

    _mapAsm(asm) {
        if (!asm) return undefined;
        const out = {};
        if (asm.groupId != null) out.group_id = Number(asm.groupId);
        if (Array.isArray(asm.groupsToDisplay) && asm.groupsToDisplay.length) out.groups_to_display = asm.groupsToDisplay.map(Number);
        return Object.keys(out).length ? out : undefined;
    }

    _mapTracking(t) {
        if (!t) return undefined;
        const b = (v) => (v === true ? { enable: true } : v === false ? { enable: false } : undefined);
        const o = {};
        if (t.opens != null) o.open_tracking = b(t.opens);
        if (t.clicks != null) o.click_tracking = b(t.clicks);
        if (t.subscriptionTracking != null) o.subscription_tracking = b(t.subscriptionTracking);
        return _compact(o);
    }

    async _encodeAttachments(list, maxBytes) {
        // Each attachment streamed -> base64 (no CRLF), bounded by maxBytes
        const encOne = (a) =>
            new Promise((resolve, reject) => {
                const t = new _B64InlineTransform();
                const sink = new PassThrough();
                let size = 0;
                const chunks = [];
                sink.on("data", (c) => {
                    size += c.length;
                    if (maxBytes && size > (maxBytes | 0)) {
                        sink.destroy(Object.assign(new Error("Oversize"), { code: "OVERSIZE" }));
                        return;
                    }
                    chunks.push(c);
                });
                sink.on("end", () =>
                    resolve({
                        filename: a.filename,
                        type: a.contentType || "application/octet-stream",
                        content: Buffer.concat(chunks).toString("utf8"),
                        disposition: a.inline === true ? "inline" : "attachment",
                        content_id: a.cid || undefined,
                    })
                );
                sink.on("error", reject);
                pipeline(a.stream, t, sink, (err) => {
                    if (err) reject(err);
                });
            });

        const out = [];
        for (const a of list) {
            // micro-yield to avoid monopolizing the loop
            // eslint-disable-next-line no-await-in-loop
            out.push(await encOne(a));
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
                    timeout: 30_000,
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
                        req.destroy(Object.assign(new Error("Aborted"), { code: "ABORT", transient: true }));
                    } catch {}
                };
                if (ctx.signal.aborted === true) return abort();
                ctx.signal.addEventListener("abort", abort, { once: true });
            }
            req.end(body);
        });
    }

    // ---- SendGrid Event Webhook verification (Ed25519 or HMAC-SHA256) -------
    /**
     * verifyWebhook({ headers?, signature?, timestamp?, payload, id? }, cfg)
     * cfg: { publicKey? (PEM|KeyObject), secret?, maxSkewSec?, replayTtlMs? }
     */
    static verifyWebhook(input, cfg) {
        const headers = (input && input.headers) || {};
        const ts = (input && input.timestamp) || headers["x-twilio-email-event-webhook-timestamp"] || headers["x-sendgrid-timestamp"] || headers["X-Twilio-Email-Event-Webhook-Timestamp"] || headers["X-Sendgrid-Timestamp"];
        const sig = (input && input.signature) || headers["x-twilio-email-event-webhook-signature"] || headers["x-sendgrid-signature"] || headers["X-Twilio-Email-Event-Webhook-Signature"] || headers["X-Sendgrid-Signature"];

        if (!ts || !sig) return false;
        const now = Math.floor(Date.now() / 1000);
        const skew = Math.abs(now - Number(ts));
        const maxSkew = (cfg && cfg.maxSkewSec) | 0 || 300;
        if (skew > maxSkew) return false;

        const payloadBuf = Buffer.isBuffer(input.payload) ? input.payload : Buffer.from(String(input.payload || ""), "utf8");
        const msg = Buffer.concat([Buffer.from(String(ts), "utf8"), payloadBuf]);

        // replay cache (ts+sig or provided id)
        const key = String(input && input.id) || String(ts) + "|" + String(sig);
        const ttlMs = (cfg && cfg.replayTtlMs) | 0 || 15 * 60 * 1000;
        if (!SendGridProvider._replay) SendGridProvider._replay = new Map();
        // purge opportunistically
        if ((SendGridProvider._replay.size | 0) > 10_000) {
            const nowMs = Date.now();
            for (const [k, exp] of SendGridProvider._replay) {
                if (nowMs > (exp | 0)) SendGridProvider._replay.delete(k);
            }
        }
        if (SendGridProvider._replay.has(key) === true && Date.now() < (SendGridProvider._replay.get(key) | 0)) {
            return false;
        }

        if (cfg && cfg.publicKey) {
            try {
                const ok = crypto.verify(null, msg, cfg.publicKey, Buffer.from(String(sig), "base64"));
                if (ok) SendGridProvider._replay.set(key, Date.now() + ttlMs);
                return ok;
            } catch {
                return false;
            }
        }

        if (cfg && cfg.secret) {
            const mac = crypto.createHmac("sha256", String(cfg.secret)).update(msg).digest("base64");
            const a = Buffer.from(mac, "utf8");
            const b = Buffer.from(String(sig), "utf8");
            if (a.length !== b.length) return false;
            const ok = crypto.timingSafeEqual(a, b);
            if (ok) SendGridProvider._replay.set(key, Date.now() + ttlMs);
            return ok;
        }

        return false;
    }
}

// --- helpers (internal to provider) -----------------------------------------
function _parseRetryAfterMs(val) {
    if (!val) return 0;
    const s = String(val).trim();
    if (/^\d+$/.test(s)) {
        const n = Number(s);
        return Number.isFinite(n) && n > 0 ? n * 1000 : 0;
    }
    const t = Date.parse(s);
    return Number.isFinite(t) ? Math.max(0, t - Date.now()) : 0;
}

function _parseReplyToHeader(h) {
    // "Name" <addr@dom>  OR addr@dom
    const m = String(h || "").match(/^(.*)<([^>]+)>$/);
    if (m) {
        const name = String(m[1] || "")
            .trim()
            .replace(/^"|"$/g, "");
        return { email: String(m[2] || "").trim(), name: name || undefined };
    }
    return { email: String(h || "").trim() };
}

function _sanitizeHeadersForSendgrid(h) {
    const out = {};
    for (const k of Object.keys(h || {})) {
        const kn = String(k);
        if (kn.toLowerCase() === "content-type" || kn.toLowerCase() === "mime-version") continue;
        if (kn.toLowerCase() === "message-id" || kn.toLowerCase() === "date") continue;
        out[kn] = String(h[k]);
    }
    return Object.keys(out).length ? out : undefined;
}

function _compact(obj) {
    const o = Object.assign({}, obj || {});
    for (const k of Object.keys(o)) {
        if (o[k] === undefined || o[k] === null || (Array.isArray(o[k]) && o[k].length === 0)) {
            delete o[k];
        }
    }
    return o;
}

// Base64 stream with carry; outputs continuous base64 (no CRLF)
class _B64InlineTransform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
    }
    _transform(chunk, enc, cb) {
        try {
            const data = Buffer.concat([this._carry, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8")]);
            const rem = data.length % 3;
            const end = data.length - rem;
            if (end > 0) {
                // encode full 3-byte blocks only
                const slice = data.subarray(0, end);
                this.push(slice.toString("base64"));
            }
            this._carry = data.subarray(end);
            cb();
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) {
                this.push(this._carry.toString("base64"));
            }
            this._carry = Buffer.alloc(0);
            cb();
        } catch (e) {
            cb(e);
        }
    }
}

module.exports = SendGridProvider;


