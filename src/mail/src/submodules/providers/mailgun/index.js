// src/core/modules/mail/providers/mailgun.js
"use strict";

const Provider = require("../../provider"); // adjust path if different
const https = require("https");
const { URL } = require("url");
const { Readable, PassThrough, pipeline } = require("stream");
const crypto = require("crypto");
const { setTimeout: sleep } = require("timers/promises");

// RFC‑2822 (UTC) helper
function _toRfc2822UTC(d) {
    const w = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const pad = (n) => (n < 10 ? "0" + n : String(n));
    return `${w[d.getUTCDay()]}, ${pad(d.getUTCDate())} ${m[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
}

function _mailgunConfigError(message, extra = {}) {
    const err = new Error(message);
    err.name = "MailgunConfigError";
    err.code = extra.code || "MAILGUN_CONFIG_ERROR";
    err.transient = false;

    for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined) err[key] = value;
    }

    return err;
}

function _cleanMailgunDomain(value) {
    const raw = String(value || "")
        .trim()
        .replace(/^['"]|['"]$/g, "")
        .replace(/\s+/g, "");

    if (!raw) return "";

    if (/^https?:\/\//i.test(raw)) {
        throw _mailgunConfigError(
            'MAILGUN_DOMAIN must be a bare Mailgun sending domain, not a URL.',
            { code: "MAILGUN_DOMAIN_URL", domain: raw }
        );
    }

    if (raw.includes("/") || raw.includes("?") || raw.includes("#")) {
        throw _mailgunConfigError(
            'MAILGUN_DOMAIN must not contain slashes, query strings, or fragments.',
            { code: "MAILGUN_DOMAIN_PATH", domain: raw }
        );
    }

    return raw.replace(/\.$/, "").toLowerCase();
}

function _cleanMailgunBase(value, region) {
    const fallback = region === "eu"
        ? "https://api.eu.mailgun.net/v3"
        : "https://api.mailgun.net/v3";

    const raw = String(value || fallback).trim().replace(/^['"]|['"]$/g, "");

    let url;
    try {
        url = new URL(raw);
    } catch {
        throw _mailgunConfigError(
            "Invalid Mailgun API base URL.",
            { code: "MAILGUN_BASE_INVALID", base: raw }
        );
    }

    if (url.protocol !== "https:") {
        throw _mailgunConfigError(
            "Mailgun API base URL must use https.",
            { code: "MAILGUN_BASE_PROTOCOL", base: raw }
        );
    }

    url.hash = "";
    url.search = "";

    let pathname = url.pathname || "";
    pathname = pathname.replace(/\/+$/, "");

    if (!pathname || pathname === "/") {
        pathname = "/v3";
    } else if (!pathname.endsWith("/v3")) {
        pathname += "/v3";
    }

    url.pathname = pathname;

    return url.toString().replace(/\/+$/, "");
}


const path = require("path");
// const View = require("../../view"); //
// const view = new View({ viewsPath: path.join(process.cwd(), "views"), config: { cache: true } });

function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class MailgunProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "mailgun" }, opts || {}));
        // this._domain = String(opts && opts.domain ? opts.domain : "");
        // this._apiKey = String(opts && opts.apiKey ? opts.apiKey : "");
        // this._region = opts && opts.region === "eu" ? "eu" : "us";
        // this._base = String((opts && opts.base) || (this._region === "eu" ? "https://api.eu.mailgun.net/v3" : "https://api.mailgun.net/v3"));

                const cfg = opts || {};

        this._region = String(cfg.region || "").toLowerCase() === "eu" ? "eu" : "us";
        this._domain = _cleanMailgunDomain(cfg.domain);
        this._apiKey = String(cfg.apiKey || "").trim();
        this._base = _cleanMailgunBase(cfg.base, this._region);
        this._agent = new https.Agent({ keepAlive: true, maxSockets: 64 });
        this._dxTags = undefined;
        this._dxMeta = undefined;
        this._dxTrack = undefined;
        this._dxSchedule = undefined;
    }

    // ----- DX sugar (chainable) -----
    tags(...t) {
        this._dxTags = (this._dxTags || []).concat(t.flat());
        return this;
    }
    meta(obj) {
        this._dxMeta = Object.assign(this._dxMeta || {}, obj || {});
        return this;
    }
    track(cfg) {
        this._dxTrack = Object.assign(this._dxTrack || {}, cfg || {});
        return this;
    }
    schedule(when) {
        const d = when instanceof Date === true ? when : new Date(Number(when));
        this._dxSchedule = _toRfc2822UTC(d);
        return this;
    }

    resetDX() {
        this._dxTags = this._dxMeta = this._dxTrack = this._dxSchedule = undefined;
        return this;
    }

      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

        _assertConfigured() {
        if (!this._domain) {
            throw _mailgunConfigError(
                "MAILGUN_DOMAIN is required for the Mailgun provider.",
                {
                    code: "MAILGUN_DOMAIN_MISSING",
                    base: this._base,
                    region: this._region,
                }
            );
        }

        if (!this._apiKey) {
            throw _mailgunConfigError(
                "MAILGUN_API_KEY is required for the Mailgun provider.",
                {
                    code: "MAILGUN_API_KEY_MISSING",
                    domain: this._domain,
                    base: this._base,
                    region: this._region,
                }
            );
        }

        if (/^https?:\/\//i.test(this._domain) || this._domain.includes("/")) {
            throw _mailgunConfigError(
                "MAILGUN_DOMAIN must be a bare domain such as mg.example.com.",
                {
                    code: "MAILGUN_DOMAIN_INVALID",
                    domain: this._domain,
                    base: this._base,
                    region: this._region,
                }
            );
        }
    }

    _endpoint(action) {
        this._assertConfigured();

        const cleanAction = String(action || "")
            .replace(/^\/+/, "")
            .replace(/\/+$/, "");

        return `${this._base}/${encodeURIComponent(this._domain)}/${cleanAction}`;
    }

    diagnostics() {
        const endpoint = this._domain
            ? `${this._base}/${encodeURIComponent(this._domain)}/messages`
            : null;

        return {
            provider: this.name,
            domain: this._domain || null,
            region: this._region,
            base: this._base,
            endpoint,
            apiKeyLoaded: Boolean(this._apiKey),
            ready: this.ready !== false,
        };
    }

    // ----- Core HTTP transport for Mailgun -----
    async _sendHTTP(n, ctx) {
        const recipients = [].concat(n.to || [], n.cc || [], n.bcc || []);
        const LIMIT = 1000;
        const preferMime = this._preferMime(n);

        const agg = {
            id: undefined,
            accepted: recipients.map((r) => r.address),
            rejected: [],
            provider: this.name,
            status: "ok",
            headers: undefined,
            statusCode: undefined,
        };

        let sent = 0;
        let part = 0;

        try {
            while (sent < recipients.length) {
                const size = Math.min(LIMIT, recipients.length - sent);
                const slice = recipients.slice(sent, sent + size);
                const nChunk = this._sliceRecipients(n, slice);
                part++;
                const partsTotal = Math.ceil(recipients.length / LIMIT);
                nChunk.idempotencyKey = n.idempotencyKey ? `${n.idempotencyKey}:${part}/${partsTotal}` : n.idempotencyKey;

                //const out = preferMime ? await this._sendAsMIME(nChunk, ctx) : await this._sendAsForm(nChunk, ctx);
                // retry same chunk on recipient/rate limit (420/429) using server reset hint
                let out;
                for (;;) {
                    try {
                        out = preferMime ? await this._sendAsMIME(nChunk, ctx) : await this._sendAsForm(nChunk, ctx);
                        break;
                    } catch (e) {
                        if (e && e.transient === true && (e.code === 420 || e.code === 429)) {
                            let resetAt = typeof e.resetAt === "number" ? e.resetAt : NaN;
                            if (!Number.isFinite(resetAt) && e.body) {
                                const m = String(e.body).match(/after\s+([A-Za-z]{3},?\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+UTC)/i);
                                if (m) {
                                    const t = Date.parse(m[1]);
                                    if (Number.isFinite(t)) resetAt = t;
                                }
                            }
                            const now = Date.now();
                            const waitMs = Number.isFinite(resetAt) && resetAt > now ? Math.min(resetAt - now, 5 * 60 * 1000) : 3000;
                            await this._runHook("onRateLimit", { waitMs, type: "recipient", code: e.code });
                            await sleep(waitMs);
                            continue;
                        }
                        throw e;
                    }
                }

                if (agg.id == null) agg.id = out && out.id ? out.id : n.headers && n.headers["Message-ID"];
                if (agg.headers == null && out && out.headers) agg.headers = out.headers;
                if (agg.statusCode == null && out && typeof out.statusCode === "number") agg.statusCode = out.statusCode;

                // Proactive recipient-limit gating based on response headers
                const rem = Number(out && out.headers && out.headers["x-recipient-remaining"]);
                const reset = Number(out && out.headers && out.headers["x-recipient-reset"]);
                if (Number.isFinite(rem) && rem <= 0 && Number.isFinite(reset) && reset > Date.now()) {
                    const waitMs = Math.max(1, Math.min(reset - Date.now(), 5 * 60 * 1000));
                    await this._runHook("onRateLimit", { waitMs, type: "recipient" });
                    await sleep(waitMs);
                }

                sent += size;
                if (sent < recipients.length) {
                    await new Promise((resolve) => setImmediate(resolve));
                }
            }
            return agg;
        } finally {
            this.resetDX();
        }
    }

    // Decide when to prefer /messages.mime
    _preferMime(n) {
        const atts = Array.isArray(n.attachments) ? n.attachments : [];
        const inline = atts.some((a) => a && a.inline === true);
        const many = (atts.length | 0) > 3;
        const headerCount = n.headers ? Object.keys(n.headers).length : 0;
        return inline || many || headerCount > 6;
    }

    _sliceRecipients(n, sliceList) {
        const pick = (arr) => {
            const out = [];
            for (const r of arr || []) {
                if (sliceList.find((x) => x.address === r.address)) out.push(r);
            }
            return out;
        };
        const to = pick(n.to);
        const cc = pick(n.cc);
        const bcc = pick(n.bcc);

        // per‑recipient metadata selection
        const per = n.metadata && typeof n.metadata.perRecipient === "object" ? n.metadata.perRecipient : null;
        const sel = Object.create(null);
        if (per) {
            for (const r of [].concat(to, cc, bcc)) {
                if (per[r.address]) sel[r.address] = per[r.address];
            }
        }
        const meta = Object.assign({}, n.metadata || {});
        if (per) meta.perRecipient = sel;

        return Object.assign({}, n, { to, cc, bcc, metadata: meta });
    }

       async _sendAsForm(n, ctx) {
        const endpoint = this._endpoint("messages");
        const { body, boundary } = await this._buildMultipartForm(n);

        const headers = {
            Authorization: "Basic " + Buffer.from("api:" + this._apiKey).toString("base64"),
            "Content-Type": "multipart/form-data; boundary=" + boundary,
        };

        if (n.idempotencyKey) {
            headers["Idempotency-Key"] = String(n.idempotencyKey);
        }

        const res = await this._httpsPost(endpoint, headers, body, ctx);
        const mapped = this._mapResponse(res, n);
        return Object.assign({ headers: res.headers, statusCode: res.status }, mapped);
    }

    async _sendAsMIME(n, ctx) {
        //const endpoint = `${this._base}/${encodeURIComponent(this._domain)}/messages.mime`;
                const endpoint = this._endpoint("messages.mime");

        // Build multipart/form-data where the MIME goes in a "message" part (Content-Type: message/rfc822)
        const boundary = "----rn_mailgun_" + crypto.randomBytes(12).toString("hex");
        const form = new PassThrough();

        const write = (s) => form.write(Buffer.from(String(s), "utf8"));
        const writeField = (name, value) => {
            write(`--${boundary}\r\n`);
            write(`Content-Disposition: form-data; name="${name}"\r\n\r\n`);
            write(String(value) + "\r\n");
        };

        // Recipients (Mailgun requires recipients even for messages.mime)
        for (const r of n.to || []) writeField("to", r.header);
        for (const r of n.cc || []) writeField("cc", r.header);
        for (const r of n.bcc || []) writeField("bcc", r.header);

        // Tags
        const tagList = this._dxTags || n.tags || [];
        for (const t of tagList) writeField("o:tag", t);

        // Metadata (v:*)
        const metaObj = Object.assign({}, n.metadata || {}, this._dxMeta || {});
        for (const k of Object.keys(metaObj)) {
            const v = metaObj[k];
            writeField("v:" + k, typeof v === "string" ? v : JSON.stringify(v));
        }

        // Tracking
        if (this._dxTrack && typeof this._dxTrack === "object") {
            if (typeof this._dxTrack.opens !== "undefined") {
                writeField("o:tracking-opens", this._dxTrack.opens ? "yes" : "no");
            }
            if (typeof this._dxTrack.clicks !== "undefined") {
                const c = this._dxTrack.clicks;
                writeField("o:tracking-clicks", c === "htmlonly" ? "htmlonly" : c ? "yes" : "no");
            }
        }

        // Schedule (RFC‑2822)
        if (this._dxSchedule || n.scheduleAt > 0) {
            const rfc2822 = this._dxSchedule || _toRfc2822UTC(new Date(Number(n.scheduleAt)));
            writeField("o:deliverytime", rfc2822);
        }

        // Recipient variables
        if (n.metadata && typeof n.metadata.perRecipient === "object") {
            writeField("recipient-variables", JSON.stringify(n.metadata.perRecipient));
        }

        // MIME body part
        const mime = this._buildMime(n, { sign: !!this._dkim });
        write(`--${boundary}\r\n`);
        write(`Content-Disposition: form-data; name="message"; filename="message.eml"\r\n`);
        write(`Content-Type: message/rfc822\r\n\r\n`);
        mime.on("error", (e) => form.destroy(e));
        mime.pipe(form, { end: false });
        mime.on("end", () => {
            write(`\r\n--${boundary}--\r\n`);
            form.end();
        });

        // const headers = {
        //     Authorization: "Basic " + Buffer.from("api:" + this._apiKey).toString("base64"),
        //     "Content-Type": "multipart/form-data; boundary=" + boundary,
        //     "Idempotency-Key": n.idempotencyKey,
        // };

                const headers = {
            Authorization: "Basic " + Buffer.from("api:" + this._apiKey).toString("base64"),
            "Content-Type": "multipart/form-data; boundary=" + boundary,
        };

        if (n.idempotencyKey) {
            headers["Idempotency-Key"] = String(n.idempotencyKey);
        }


        const res = await this._httpsPost(endpoint, headers, form, ctx);
        const mapped = this._mapResponse(res, n);
        return Object.assign({ headers: res.headers, statusCode: res.status }, mapped);
    }

    _httpsPost(endpoint, headers, body, ctx) {
        return new Promise((resolve, reject) => {
            const u = new URL(endpoint);
            const req = https.request(
                {
                    protocol: u.protocol,
                    hostname: u.hostname,
                    port: u.port || 443,
                    path: u.pathname + (u.search || ""),
                    method: "POST",
                    headers,
                    agent: this._agent,
                    timeout: 30_000,
                },
                (res) => {
                    const chunks = [];
                    res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
                    res.on("end", () => {
                        const text = Buffer.concat(chunks).toString("utf8");
                        //console.log(text);
                        //resolve({ status: res.statusCode | 0, headers: res.headers || {}, text });
                                                resolve({
                            status: res.statusCode | 0,
                            headers: res.headers || {},
                            text,
                            endpoint,
                        });
                    });
                }
            );
            req.on("timeout", () => {
                try {
                    req.destroy(Object.assign(new Error("Timeout"), { code: "ETIMEDOUT", transient: true }));
                } catch {}
            });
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

            // Stream request body with back‑pressure
            body.on("error", (e) => {
                try {
                    req.destroy(e);
                } catch {}
            });
            pipeline(body, req, (err) => {
                if (err) {
                    try {
                        req.destroy(err);
                    } catch {}
                }
            });
        });
    }

    async _buildMultipartForm(n) {
        const boundary = "----rn_mailgun_" + crypto.randomBytes(12).toString("hex");
        const pt = new PassThrough();

        const write = (s) => pt.write(Buffer.from(String(s), "utf8"));
        const writeField = (name, value) => {
            write(`--${boundary}\r\n`);
            write(`Content-Disposition: form-data; name="${name}"\r\n\r\n`);
            write(String(value) + "\r\n");
        };
        const copyStream = (src) =>
            new Promise((resolve, reject) => {
                src.on("data", (c) => {
                    if (pt.write(c) === false) {
                        src.pause();
                        pt.once("drain", () => src.resume());
                    }
                });
                src.on("end", resolve);
                src.on("error", reject);
            });

        (async () => {
            try {
                // Core fields
                writeField("from", n.from.header);
                for (const r of n.to || []) writeField("to", r.header);
                for (const r of n.cc || []) writeField("cc", r.header);
                for (const r of n.bcc || []) writeField("bcc", r.header);
                if (n.subject) writeField("subject", n.subject);
                if (typeof n.text === "string") writeField("text", n.text);
                if (typeof n.html === "string") writeField("html", n.html);

                // Mail headers via h:
                for (const k of Object.keys(n.headers || {})) {
                    writeField("h:" + k, n.headers[k]);
                }

                // Tags
                const tagList = Array.isArray(this._dxTags) ? this._dxTags : Array.isArray(n.tags) ? n.tags : [];
                for (const t of tagList) writeField("o:tag", t);

                // Metadata (v:*)
                const meta = Object.assign({}, n.metadata || {}, this._dxMeta || {});
                for (const k of Object.keys(meta)) {
                    const v = meta[k];
                    writeField("v:" + k, typeof v === "string" ? v : JSON.stringify(v));
                }

                // Tracking
                if (this._dxTrack && typeof this._dxTrack === "object") {
                    if (typeof this._dxTrack.opens !== "undefined") writeField("o:tracking-opens", this._dxTrack.opens ? "yes" : "no");
                    if (typeof this._dxTrack.clicks !== "undefined") {
                        const c = this._dxTrack.clicks;
                        writeField("o:tracking-clicks", c === "htmlonly" ? "htmlonly" : c ? "yes" : "no");
                    }
                }

                // Schedule
                if (this._dxSchedule || n.scheduleAt > 0) {
                    const rfc2822 = this._dxSchedule || _toRfc2822UTC(new Date(Number(n.scheduleAt)));
                    writeField("o:deliverytime", rfc2822);
                }

                // Recipient variables
                if (n.metadata && typeof n.metadata.perRecipient === "object") {
                    writeField("recipient-variables", JSON.stringify(n.metadata.perRecipient));
                }

                // Attachments and inline (streamed)
                const atts = Array.isArray(n.attachments) ? n.attachments : [];
                for (const a of atts) {
                    write(`--${boundary}\r\n`);
                    const name = a && a.inline === true ? "inline" : "attachment";
                    write(`Content-Disposition: form-data; name="${name}"; filename="${a.filename}"\r\n`);
                    write(`Content-Type: ${a.contentType}\r\n\r\n`);
                    await copyStream(a.stream);
                    write("\r\n");
                    await new Promise((r) => setImmediate(r));
                }

                // Finalize
                write(`--${boundary}--\r\n`);
                pt.end();
            } catch (e) {
                pt.destroy(e);
            }
        })();

        return { body: pt, boundary };
    }

    _mapResponse(res, n) {
        const status = (res && res.status) | 0;

        if (status === 429 || status === 420 || status >= 500 || (status === 403 && res && typeof res.text === "string" && /probation|limited\s+to\s+\d+\s*messages\s*\/\s*hour|try\s+again\s+after/i.test(res.text))) {
            const err = new Error("Transient");
            err.transient = true;
            err.code = status;
            err.body = res && res.text;

            // header-provided reset hints
            const hdrReset = Number(res && res.headers && (res.headers["x-recipient-reset"] || res.headers["x-ratelimit-reset"]));
            if (Number.isFinite(hdrReset)) {
                err.resetAt = hdrReset;
            }

            // body "enabled in N seconds"
            if (typeof err.resetAt !== "number" && res && typeof res.text === "string") {
                const mSec = res.text.match(/enabled\s+in\s+(\d+)\s*seconds/i);
                if (mSec) {
                    err.resetAt = Date.now() + Number(mSec[1]) * 1000;
                }
                // body "try again after <RFC-2822 UTC>"
                if (typeof err.resetAt !== "number") {
                    const mDate = res.text.match(/after\s+([A-Za-z]{3},?\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+UTC)/i);
                    if (mDate) {
                        const t = Date.parse(mDate[1]);
                        if (Number.isFinite(t)) {
                            err.resetAt = t;
                        }
                    }
                }
            }

            throw err;
        }

                if (!(status >= 200 && status < 300)) {
            const body = res && typeof res.text === "string" ? res.text : "";
            const endpoint = res && res.endpoint ? res.endpoint : undefined;

            let providerMessage = body.trim();
            try {
                const parsed = JSON.parse(body);
                providerMessage = parsed.message || parsed.error || providerMessage;
            } catch {}

            const e = new Error(`MailgunPermanent:${status}`);
            e.name = "MailgunPermanentError";
            e.transient = false;
            e.code = status;
            e.body = body;
            e.provider = this.name;
            e.endpoint = endpoint;
            e.domain = this._domain;
            e.region = this._region;
            e.base = this._base;
            e.providerMessage = providerMessage;

            throw e;
        }

        // if (!(status >= 200 && status < 300)) {
        //     const e = new Error("Permanent");
        //     e.transient = false;
        //     e.code = status;
        //     e.body = res && res.text;
        //     throw e;
        // }
        let id = null;
        try {
            const obj = JSON.parse(res && res.text ? res.text : "{}");
            if (obj && obj.id) id = obj.id;
        } catch {}
        return {
            id: id || (n.headers && n.headers["Message-ID"]),
            accepted: [].concat(n.to || [], n.cc || [], n.bcc || []).map((x) => x.address),
            rejected: [],
            provider: this.name,
            status: "ok",
        };
    }

    // Webhook verification: HMAC-SHA256 of timestamp + token with signing key
    static verifyWebhook({ timestamp, token, signature }, signingKey, opts) {
        const maxSkewSec = (opts && opts.maxSkewSec) | 0 || 300;
        if (!timestamp || !token || !signature || !signingKey) return false;
        const now = Math.floor(Date.now() / 1000);
        if (Math.abs(now - Number(timestamp)) > maxSkewSec) return false;
        const h = crypto.createHmac("sha256", String(signingKey));
        h.update(String(timestamp));
        h.update(String(token));
        const expected = h.digest("hex");
        const a = Buffer.from(expected, "utf8");
        const b = Buffer.from(String(signature), "utf8");
        if (a.length !== b.length) return false;
        try {
            return crypto.timingSafeEqual(a, b);
        } catch {
            return false;
        }
    }
}

module.exports = MailgunProvider;


