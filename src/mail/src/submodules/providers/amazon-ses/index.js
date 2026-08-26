"use strict";


// src/core/modules/mail/providers/amazon-ses/index.js

/**
 * AmazonSESProvider (SES v2, HTTPS SigV4, Simple/Raw/Bulk)
 * Zero-dependency, CommonJS, event-loop friendly.
 *
 * Contract + shared facilities come from the base Provider.  References:
 * - Provider base (queue/rate/retry/mime/dkim/hooks/metrics)  :contentReference[oaicite:0]{index=0}
 * - SMTPProvider style & conventions (fluent DX, pooling opts layout)  :contentReference[oaicite:1]{index=1}
 */

const Provider = require("../../provider");
const https = require("https");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Transform, Readable } = require("stream");
const { setTimeout: sleep } = require("timers/promises");


function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class AmazonSESProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "ses" }, opts));
        // Transport/config (additive, backward-compatible)
        this._cfg = Object.assign(
            {
                region: (opts && opts.region) || "us-east-1",
                credentials:
                    (opts &&
                        opts.credentials && {
                            accessKeyId: String(opts.credentials.accessKeyId || ""),
                            secretAccessKey: String(opts.credentials.secretAccessKey || ""),
                            sessionToken: opts.credentials.sessionToken ? String(opts.credentials.sessionToken) : undefined,
                        }) ||
                    null,
                endpoint: null, // computed from region
                keepAlive: true,
                bulk: false,
                bulkThreshold: (opts && opts.bulkThreshold | 0) || 50,
                timeouts: Object.assign({ connectMs: 8000, responseMs: 20000 }, (opts && opts.timeouts) || {}),
            },
            {}
        );

        this._configSet = (opts && opts.configurationSet) || null;
        this._fromArn = (opts && opts.fromArn) || null;
        this._returnPath = (opts && opts.returnPath) || null;
        this._feedback = Object.assign({ forwarding: true }, (opts && opts.feedback) || {});
        this._tagsDefault = Object.assign({}, (opts && opts.tags) || {});

        this._agent =
            (opts && opts.agent) ||
            new https.Agent({
                keepAlive: true,
                maxSockets: 64,
            });

        this._updateEndpoint();
    }

    // -------- Fluent DX --------
    region(r) {
        this._cfg.region = String(r);
        this._updateEndpoint();
        return this;
    }
    credentials(c) {
        if (c && typeof c === "object") {
            this._cfg.credentials = {
                accessKeyId: String(c.accessKeyId || ""),
                secretAccessKey: String(c.secretAccessKey || ""),
                sessionToken: c.sessionToken ? String(c.sessionToken) : undefined,
            };
        }
        return this;
    }
    configurationSet(name) {
        this._configSet = name ? String(name) : null;
        return this;
    }
    fromArn(arn) {
        this._fromArn = arn ? String(arn) : null;
        return this;
    }
    feedback(cfg) {
        Object.assign(this._feedback, cfg || {});
        return this;
    }
    tags(obj) {
        Object.assign(this._tagsDefault, obj || {});
        return this;
    }
    headers(obj) {
        this.defaults.headers = Object.assign({}, this.defaults.headers || {}, obj || {});
        return this;
    }
    replyTo(addr) {
        this.defaults.replyTo = String(addr || "");
        return this;
    }
    returnPath(addr) {
        this._returnPath = addr ? String(addr) : null;
        return this;
    }
    bulk(b) {
        this._cfg.bulk = b === true;
        return this;
    }
    schedule(whenMs) {
        this.defaults.scheduleAt = Number(whenMs) | 0;
        return this;
    }

      viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // -------- Core transport hook (Provider will prefer HTTP when present) --------
    async _sendHTTP(n, ctx) {
        const cred = this._cfg.credentials || {};
        if (!cred.accessKeyId || !cred.secretAccessKey) {
            throw Object.assign(new Error("CredentialsRequired"), { code: "CFG" });
        }

        // Decide which form to use
        const hasAttachments = Array.isArray(n.attachments) && n.attachments.length > 0;
        const hasCustomHeaders =
            n.headers &&
            Object.keys(n.headers).some((k) => {
                const low = k.toLowerCase();
                return low !== "date" && low !== "message-id" && low !== "mime-version" && low !== "reply-to";
            });

        const totalRcpts = (n.to.length | 0) + (n.cc.length | 0) + (n.bcc.length | 0);
        const wantBulk = (this._cfg.bulk === true || totalRcpts > (this._cfg.bulkThreshold | 0)) && hasAttachments === false && hasCustomHeaders === false;

        // Simple if no atts/custom headers; Raw otherwise; Bulk only if eligible
        if (wantBulk === true) {
            return await this._sendBulkHTTP(n, ctx, cred);
        }

        const useRaw = hasAttachments === true || hasCustomHeaders === true;

        const endpoint = this._cfg.endpoint;
        const pathname = "/v2/email/outbound-emails";
        let bodyInfo;

        if (useRaw === true) {
            // Stream MIME -> base64 (no CRLF) into a temp JSON file to compute hash without unbounded memory
            bodyInfo = await this._buildRawBodyToTempFile(n, cred);
        } else {
            const bodyStr = JSON.stringify(this._buildSimpleBody(n));
            bodyInfo = { type: "buffer", buf: Buffer.from(bodyStr, "utf8"), sha256Hex: _sha256Hex(bodyStr) };
        }

        const amz = _amzDates(new Date());
        const signed = this._sigV4({
            method: "POST",
            host: endpoint.host,
            path: pathname,
            amzdate: amz.amzdate,
            datestamp: amz.datestamp,
            region: this._cfg.region,
            service: "ses",
            bodySha256Hex: bodyInfo.sha256Hex,
            sessionToken: cred.sessionToken,
            accessKeyId: cred.accessKeyId,
            secretAccessKey: cred.secretAccessKey,
        });

        const headers = {
            host: endpoint.host,
            "content-type": "application/json",
            "x-amz-date": amz.amzdate,
            "x-amz-content-sha256": bodyInfo.sha256Hex,
            Authorization: signed.authorization,
        };
        if (cred.sessionToken) headers["x-amz-security-token"] = cred.sessionToken;

        let contentLength = 0;
        if (bodyInfo.type === "buffer") contentLength = bodyInfo.buf.length;
        if (bodyInfo.type === "file") contentLength = bodyInfo.size | 0;
        headers["content-length"] = String(contentLength);

        const reqOpts = {
            host: endpoint.host,
            path: pathname,
            method: "POST",
            headers,
            agent: this._agent,
        };

        const res = await new Promise((resolve, reject) => {
            const req = https.request(reqOpts, (resp) => {
                const chunks = [];
                let size = 0;
                const cap = 1024 * 1024; // 1MB cap for response
                resp.on("data", (c) => {
                    size += c.length;
                    if (size > cap) {
                        req.destroy(Object.assign(new Error("OversizeProviderResponse"), { code: "EMAX" }));
                        return;
                    }
                    chunks.push(c);
                });
                resp.on("end", () => {
                    const body = Buffer.concat(chunks).toString("utf8");
                    resolve({ statusCode: resp.statusCode | 0, headers: _lowerHeaders(resp.headers || {}), body });
                });
            });
            req.on("error", reject);

            // Abort support
            if (ctx && ctx.signal) {
                const onAbort = () => req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
                if (ctx.signal.aborted === true) {
                    onAbort();
                } else {
                    ctx.signal.addEventListener("abort", onAbort, { once: true });
                }
            }

            // Write body
            if (bodyInfo.type === "buffer") {
                req.end(bodyInfo.buf);
            } else {
                // Stream from temp file; clean up file on completion
                const rs = fs.createReadStream(bodyInfo.tmpPath);
                rs.on("error", (e) => req.destroy(e));
                req.on("close", () => {
                    try {
                        fs.unlink(bodyInfo.tmpPath, () => {});
                    } catch {}
                });
                rs.pipe(req);
            }
        });

        // ---- Honor HTTP Retry-After hints (SES throttling) ----
        // (PATCH A)
        const ra = Number(res && res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]));
        if (Number.isFinite(ra) && ra > 0) {
            const waitMs = ra * 1000;
            this.emit("limit", { waitMs });
            await this._runHook("onRateLimit", { waitMs, type: "retry-after" });
            await require("timers/promises").setTimeout(waitMs);
        }
        // ---- Feed local rate limiter from AWS headers (if exposed) ----
        // (PATCH C)
        const rem = Number(res.headers && res.headers["x-amzn-ratelimit-remaining"]);
        const reset = Number(res.headers && res.headers["x-amzn-ratelimit-reset"]);
        if (Number.isFinite(rem) && rem >= 0) this._rateState.tokens = Math.min(this._rate.burst | 0 || 20, rem | 0);
        if (Number.isFinite(reset) && reset > 0) this._rateState.last = Date.now();

        // Classify response
        if (res.statusCode >= 200 && res.statusCode < 300) {
            // success
            let parsed = null;
            try {
                parsed = JSON.parse(res.body || "{}");
            } catch {}
            const id = parsed && typeof parsed.MessageId === "string" ? parsed.MessageId : n.idempotencyKey;
            this.metrics.counters.ses_sends_total = (this.metrics.counters.ses_sends_total | 0) + 1;
            this.metrics.counters.ses_sends_total_simple = (this.metrics.counters.ses_sends_total_simple | 0) + (useRaw ? 0 : 1);
            this.metrics.counters.ses_sends_total_raw = (this.metrics.counters.ses_sends_total_raw | 0) + (useRaw ? 1 : 0);
            this.metrics.counters.ses_bytes_total = (this.metrics.counters.ses_bytes_total | 0) + (contentLength | 0);

            // hint idempotency
            if (n.idempotencyKey) this._rememberIdempotency(n.idempotencyKey);

            return {
                id,
                provider: this.name,
                status: "sent",
                accepted: Array.isArray(n.envelope && n.envelope.to) ? n.envelope.to.slice(0) : [],
                rejected: [],
                headers: res.headers,
            };
        }

        // Error mapping
        let code = res.statusCode | 0;
        let errMsg = "SESRequestFailed";
        let aws = null;
        try {
            aws = JSON.parse(res.body || "{}");
        } catch {}
        if (aws && aws.message) errMsg = String(aws.message);
        if (aws && aws.code) code = String(aws.code);

        const permanent = code === "MessageRejected" || code === "AccessDeniedException" || (typeof code === "number" && code >= 400 && code < 429);
        const transient = !permanent;

        const e = Object.assign(new Error(errMsg), { code, transient });
        // Surface server-provided reset hints
        const retryAfter = res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]);
        if (retryAfter && /^\d+$/.test(String(retryAfter))) {
            e.resetAt = Date.now() + Number(retryAfter) * 1000;
        }
        this.metrics.counters.ses_errors_total = (this.metrics.counters.ses_errors_total | 0) + 1;
        this.metrics.counters.ses_errors_total_code = this.metrics.counters.ses_errors_total_code || {};
        this.metrics.counters.ses_errors_total_code[String(code)] = (this.metrics.counters.ses_errors_total_code[String(code)] | 0) + 1;

        throw e;
    }

    // -------- Bulk API (SendBulkEmail) --------
    async _sendBulkHTTP(n, ctx, cred) {
        const endpoint = this._cfg.endpoint;
        //const pathname = "/v2/email/outbound-emails/bulk";
        const pathname = "/v2/email/outbound-bulk-emails";


        // Build DefaultContent (Simple only)
        //const defContent = this._makeSimpleContent(n);
        const defContent = this._makeBulkDefaultContent(n);

        // const entries = [];
        // for (let i = 0; i < n.to.length; i++) {
        //     const rcpt = n.to[i];
        //     entries.push({
        //         Destination: { ToAddresses: [rcpt.address] },
        //         // ReplacementEmailContent, ReplacementTags optional — keeping minimal for now
        //     });
        //     if ((i & 31) === 31) {
        //         // micro-yield control for very large batches
        //         // (no long sync loops)
        //         // eslint-disable-next-line no-await-in-loop
        //         await new Promise((r) => setImmediate(r));
        //     }
        // }

        const entries = [];
// -- added: normalize overrides into a fast lookup map (lowercased keys)
const _ovrRaw = n && n.bulkOverrides && typeof n.bulkOverrides === "object" ? n.bulkOverrides : null;
const _ovr = _ovrRaw
    ? Object.keys(_ovrRaw).reduce((acc, k) => {
        acc[String(k).toLowerCase()] = _ovrRaw[k] || {};
        return acc;
      }, Object.create(null))
    : null;

const _toReplacementData = (o) => {
    if (!o || typeof o !== "object") return undefined;
    const data = {};
    if (typeof o.subject === "string") data.__subject = o.subject;
    if (typeof o.html === "string")    data.__html    = o.html;
    if (typeof o.text === "string")    data.__text    = o.text;
    return Object.keys(data).length ? JSON.stringify(data) : undefined;
};
const _toTags = (t) => {
    if (!t) return undefined;
    const out = [];
    if (Array.isArray(t)) {
        for (const v of t) if (v != null) out.push({ Name: "tag", Value: String(v).slice(0, 256) });
    } else if (typeof t === "object") {
        for (const k of Object.keys(t)) out.push({ Name: String(k).slice(0, 256), Value: String(t[k]).slice(0, 256) });
    }
    return out.length ? out : undefined;
};

for (let i = 0; i < n.to.length; i++) {
    const rcpt = n.to[i];
    const addr = rcpt && rcpt.address ? rcpt.address : null;
    const key = addr ? addr.toLowerCase() : "";
    const o = _ovr && key ? _ovr[key] || _ovr[addr] : null;

    const entry = { Destination: { ToAddresses: [addr] } };

    // per-recipient content override via ReplacementTemplateData
    const rtd = _toReplacementData(o);
    if (rtd) {
        entry.ReplacementEmailContent = { ReplacementTemplate: { ReplacementTemplateData: rtd } };
    }

    // per-recipient tags override
    const rtags = _toTags(o && (o.tags || o.tag));
    if (rtags) {
        entry.ReplacementTags = rtags;
    }

    entries.push(entry);

    if ((i & 31) === 31) {
        // micro-yield control for very large batches (event-loop friendly)
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setImmediate(r));
    }
}


        const payload = {
            FromEmailAddress: n.from.address,
            Destination: undefined, // not used in bulk
            FromEmailAddressIdentityArn: this._fromArn || undefined,
            ConfigurationSetName: this._configSet || undefined,
            FeedbackForwardingEmailAddress: this._returnPath || undefined,
            ReplyToAddresses: this._replyToList(n),
            DefaultEmailTags: this._emailTags(n),
            DefaultContent: defContent,
            BulkEmailEntries: entries,
            ClientToken: n.idempotencyKey,
        };

        // Remove undefined keys (safe stringify)
        const bodyStr = JSON.stringify(_compact(payload));
        const amz = _amzDates(new Date());
        const sha = _sha256Hex(bodyStr);

        const signed = this._sigV4({
            method: "POST",
            host: endpoint.host,
            path: pathname,
            amzdate: amz.amzdate,
            datestamp: amz.datestamp,
            region: this._cfg.region,
            service: "ses",
            bodySha256Hex: sha,
            sessionToken: cred.sessionToken,
            accessKeyId: cred.accessKeyId,
            secretAccessKey: cred.secretAccessKey,
        });

        const headers = {
            host: endpoint.host,
            "content-type": "application/json",
            "x-amz-date": amz.amzdate,
            "x-amz-content-sha256": sha,
            Authorization: signed.authorization,
            "content-length": String(Buffer.byteLength(bodyStr, "utf8")),
        };
        if (cred.sessionToken) headers["x-amz-security-token"] = cred.sessionToken;

        const res = await new Promise((resolve, reject) => {
            const req = https.request({ host: endpoint.host, path: pathname, method: "POST", headers, agent: this._agent }, (resp) => {
                const chunks = [];
                resp.on("data", (c) => chunks.push(c));
                resp.on("end", () => resolve({ statusCode: resp.statusCode | 0, headers: _lowerHeaders(resp.headers || {}), body: Buffer.concat(chunks).toString("utf8") }));
            });
            req.on("error", reject);
            if (ctx && ctx.signal) {
                const onAbort = () => req.destroy(Object.assign(new Error("Aborted"), { transient: true, code: "ABORT" }));
                if (ctx.signal.aborted === true) onAbort();
                else ctx.signal.addEventListener("abort", onAbort, { once: true });
            }
            req.end(bodyStr);
        });

        // (PATCH A) — honor Retry-After on throttling
        const ra = Number(res && res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]));
        if (Number.isFinite(ra) && ra > 0) {
            const waitMs = ra * 1000;
            this.emit("limit", { waitMs });
            await this._runHook("onRateLimit", { waitMs, type: "retry-after" });
            await require("timers/promises").setTimeout(waitMs);
        }
        // (PATCH C) — feed local rate limiter from AWS headers
        const rem = Number(res.headers && res.headers["x-amzn-ratelimit-remaining"]);
        const reset = Number(res.headers && res.headers["x-amzn-ratelimit-reset"]);
        if (Number.isFinite(rem) && rem >= 0) this._rateState.tokens = Math.min(this._rate.burst | 0 || 20, rem | 0);
        if (Number.isFinite(reset) && reset > 0) this._rateState.last = Date.now();

        if (res.statusCode >= 200 && res.statusCode < 300) {
            let parsed = null;
            try {
                parsed = JSON.parse(res.body || "{}");
            } catch {}
            const results = Array.isArray(parsed && parsed.BulkEmailEntryResults) ? parsed.BulkEmailEntryResults : [];
            const accepted = [];
            const rejected = [];
            for (let i = 0; i < results.length; i++) {
                const r = results[i] || {};
                if (r.Status === "SUCCESS" && typeof r.MessageId === "string") accepted.push(n.to[i] && n.to[i].address);
                else rejected.push({ address: n.to[i] && n.to[i].address, error: r.Error || "Unknown" });
            }
            this.metrics.counters.ses_sends_total = (this.metrics.counters.ses_sends_total | 0) + 1;
            this.metrics.counters.ses_sends_total_bulk = (this.metrics.counters.ses_sends_total_bulk | 0) + 1;
            this.metrics.counters.ses_bytes_total = (this.metrics.counters.ses_bytes_total | 0) + Buffer.byteLength(res.body || "", "utf8");

            if (n.idempotencyKey) this._rememberIdempotency(n.idempotencyKey);

            return {
                id: n.idempotencyKey,
                provider: this.name,
                status: rejected.length === 0 ? "sent" : "partial",
                accepted: accepted.filter(Boolean),
                rejected,
                headers: res.headers,
            };
        }

        let code = res.statusCode | 0;
        let msg = "SESBulkRequestFailed";
        let aws = null;
        try {
            aws = JSON.parse(res.body || "{}");
        } catch {}
        if (aws && aws.message) msg = String(aws.message);
        if (aws && aws.code) code = String(aws.code);

        const permanent = code === "MessageRejected" || code === "AccessDeniedException" || (typeof code === "number" && code >= 400 && code < 429);
        const transient = !permanent;

        const e = Object.assign(new Error(msg), { code, transient });
        const retryAfter = res.headers && (res.headers["retry-after"] || res.headers["Retry-After"]);
        if (retryAfter && /^\d+$/.test(String(retryAfter))) {
            e.resetAt = Date.now() + Number(retryAfter) * 1000;
        }
        this.metrics.counters.ses_errors_total = (this.metrics.counters.ses_errors_total | 0) + 1;
        throw e;
    }

    // -------- Internal helpers --------
    _updateEndpoint() {
        const region = String(this._cfg.region || "us-east-1");
        const isCn = /-cn-/.test(region);
        const isGov = /-gov-/.test(region);
        const suffix = isCn ? "amazonaws.com.cn" : "amazonaws.com";
        const host = `email.${region}.${suffix}`;
        this._cfg.endpoint = { host, service: "ses" };
    }

    _replyToList(n) {
        const rt = n && n.headers && n.headers["Reply-To"];
        if (!rt) return undefined;
        // "Name <addr>" or "<addr>"
        const m = String(rt).match(/<([^>]+)>/);
        const addr = m ? m[1] : String(rt).trim().replace(/^"|"$/g, "");
        return addr ? [addr] : undefined;
        // (Reply-To can also live in Raw MIME; for Simple/Bulk we supply dedicated field)
    }

    _emailTags(n) {
        // Merge defaults + n.tags (array) + metadata (object)
        const out = [];
        for (const k of Object.keys(this._tagsDefault)) {
            out.push({ Name: String(k).slice(0, 256), Value: String(this._tagsDefault[k]).slice(0, 256) });
        }
        if (Array.isArray(n.tags)) {
            for (const v of n.tags) {
                if (v != null) out.push({ Name: "tag", Value: String(v).slice(0, 256) });
            }
        }
        if (n.metadata && typeof n.metadata === "object") {
            for (const k of Object.keys(n.metadata)) {
                const val = n.metadata[k];
                if (val != null) out.push({ Name: String(k).slice(0, 256), Value: String(val).slice(0, 256) });
            }
        }
        return out.length ? out : undefined;
    }

    _makeSimpleContent(n) {
        const subject = { Data: String(n.subject || ""), Charset: "UTF-8" };
        const Body = {};
        if (typeof n.text === "string") Body.Text = { Data: String(n.text), Charset: "UTF-8" };
        if (typeof n.html === "string") Body.Html = { Data: String(n.html), Charset: "UTF-8" };
        return { Simple: { Subject: subject, Body } };
    }

    _buildSimpleBody(n) {
        const Destination = {
            ToAddresses: n.to.map((v) => v.address),
            CcAddresses: n.cc.map((v) => v.address),
            BccAddresses: n.bcc.map((v) => v.address),
        };
        const body = {
            FromEmailAddress: n.from.address,
            FromEmailAddressIdentityArn: this._fromArn || undefined,
            Destination,
            ReplyToAddresses: this._replyToList(n),
            FeedbackForwardingEmailAddress: this._returnPath || undefined,
            ConfigurationSetName: this._configSet || undefined,
            EmailTags: this._emailTags(n),
            Content: this._makeSimpleContent(n),
            ClientToken: n.idempotencyKey,
        };
        return _compact(body);
    }

    _makeBulkDefaultContent(n) {
    // Build DefaultContent using Template with inline TemplateContent and default TemplateData.
    // This enables per-recipient overrides via ReplacementTemplateData while keeping defaults.
    // Base contract & hook flow provided by Provider.  :contentReference[oaicite:1]{index=1}
    const subj = typeof n.subject === "string" ? n.subject : "";
    const html = typeof n.html === "string" ? n.html : "";
    const text = typeof n.text === "string" ? n.text : "";

    return {
        Template: {
            TemplateContent: {
                Subject: "{{__subject}}",
                Html: "{{__html}}",
                Text: "{{__text}}",
            },
            // Default substitutions (per-recipient overrides replace selectively)
            TemplateData: JSON.stringify({
                __subject: subj,
                __html: html,
                __text: text,
            }),
        },
    };
}


    async _buildRawBodyToTempFile(n, cred) {
        // Prepare JSON prefix/suffix; stream MIME as base64 (unwrapped) between quotes
        const dest = {
            ToAddresses: n.to.map((v) => v.address),
            CcAddresses: n.cc.map((v) => v.address),
            BccAddresses: n.bcc.map((v) => v.address),
        };
        const parts = [];
        const pushKV = (k, v) => {
            if (v == null) return;
            parts.push(`"${k}":${JSON.stringify(v)}`);
        };
        pushKV("FromEmailAddress", n.from.address);
        pushKV("FromEmailAddressIdentityArn", this._fromArn || undefined);
        pushKV("Destination", dest);
        pushKV("ReplyToAddresses", this._replyToList(n));
        pushKV("FeedbackForwardingEmailAddress", this._returnPath || undefined);
        pushKV("ConfigurationSetName", this._configSet || undefined);
        pushKV("EmailTags", this._emailTags(n));
        pushKV("ClientToken", n.idempotencyKey);

        const pre = Buffer.from(`{${parts.join(",")},"Content":{"Raw":{"Data":"`, "utf8");
        const post = Buffer.from(`"}}}`, "utf8");

        const tmpPath = path.join(os.tmpdir(), `rn-ses-${crypto.randomBytes(8).toString("hex")}.json`);
        const ws = fs.createWriteStream(tmpPath);
        const hash = crypto.createHash("sha256");

        // prefix
        await _writeAll(ws, pre, hash);

        // MIME -> base64(JSON-safe; no CRLF)
        const mime = this._buildMime(n, { sign: !!this._dkim });
        const b64 = new _B64JSONTransform();
        const sizeRef = { size: pre.length };

        await new Promise((resolve, reject) => {
            b64.on("data", (c) => {
                ws.write(c);
                hash.update(c);
                sizeRef.size += c.length;
            });
            b64.on("error", reject);
            b64.on("end", resolve);
            mime.on("error", reject);
            mime.pipe(b64);
        });

        // suffix
        await _writeAll(ws, post, hash);
        await _finalizeWrite(ws);

        return { type: "file", tmpPath, size: sizeRef.size, sha256Hex: hash.digest("hex") };
    }

    _sigV4({ method, host, path, amzdate, datestamp, region, service, bodySha256Hex, sessionToken, accessKeyId, secretAccessKey }) {
        const canonicalHeaders = "content-type:application/json\n" + `host:${host}\n` + `x-amz-content-sha256:${bodySha256Hex}\n` + `x-amz-date:${amzdate}\n` + (sessionToken ? `x-amz-security-token:${sessionToken}\n` : "");
        const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date" + (sessionToken ? ";x-amz-security-token" : "");
        const canonicalRequest = [method, path, "", canonicalHeaders, signedHeaders, bodySha256Hex].join("\n");
        const scope = `${datestamp}/${region}/${service}/aws4_request`;
        const stringToSign = ["AWS4-HMAC-SHA256", amzdate, scope, _sha256Hex(canonicalRequest)].join("\n");

        // kDate -> kRegion -> kService -> kSigning
        const kDate = _hmac(Buffer.from("AWS4" + secretAccessKey, "utf8"), datestamp);
        const kRegion = _hmac(kDate, region);
        const kService = _hmac(kRegion, service);
        const kSigning = _hmac(kService, "aws4_request");
        const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

        return {
            authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
        };
    }

    // ---- SNS Webhook (bounces/complaints/deliveries) verification ----
    static async verifySNSNotification(rawBody, opts) {
        const body = typeof rawBody === "string" ? rawBody : String(rawBody || "");
        let msg;
        try {
            msg = JSON.parse(body);
        } catch {
            return false;
        }
        const now = Date.now();
        const maxSkew = (opts && Number(opts.maxSkewSec)) || 300;
        const allowHosts = (opts && opts.allowHosts) || [/^sns\.[\w-]+\.amazonaws\.com(\.cn)?$/];
        const certCacheTtlMs = (opts && Number(opts.certCacheTtlMs)) || 10 * 60 * 1000;

        if (!msg.Signature || !msg.SigningCertURL || !msg.SignatureVersion) return false;
        if (Math.abs(now - new Date(msg.Timestamp || 0).getTime()) > maxSkew * 1000) return false;

        // Host allow-list
        try {
            const url = new URL(String(msg.SigningCertURL));
            if (allowHosts.some((re) => re.test(url.host)) === false) return false;
        } catch {
            return false;
        }

        const stringToSign = _snsStringToSign(msg);
        if (!stringToSign) return false;

        const pem = await _fetchCertPem(msg.SigningCertURL, certCacheTtlMs);
        if (!pem) return false;

        const algo = String(msg.SignatureVersion) === "1" ? "RSA-SHA1" : "RSA-SHA256";
        const ver = crypto.createVerify(algo);
        ver.update(stringToSign, "utf8");
        const sig = Buffer.from(String(msg.Signature), "base64");
        const ok = ver.verify(pem, sig);

        return ok === true;
    }
}

// ---- Streaming Base64 (no CRLF) for JSON ----
class _B64JSONTransform extends Transform {
    constructor() {
        super();
        this._carry = Buffer.alloc(0);
        this._chunks = 0;
    }
    _transform(chunk, enc, cb) {
        try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
            const data = Buffer.concat([this._carry, buf]);
            const block = 3 * 1024; // process in 3kB multiples to align with base64 triplets
            let i = 0;
            for (; i + block <= data.length; i += block) {
                const slice = data.subarray(i, i + block);
                const out = Buffer.from(slice.toString("base64"), "utf8");
                this.push(out);
                this._chunks++;
                // micro‑yield for very large payloads to stay responsive
                if ((this._chunks & 15) === 0) {
                    // (every 16 chunks)
                    // (PATCH B analogue)
                    const self = this;
                    return setImmediate(() => cb(null));
                }
            }
            this._carry = data.subarray(i);
            cb(null);
        } catch (e) {
            cb(e);
        }
    }
    _flush(cb) {
        try {
            if (this._carry.length > 0) {
                this.push(Buffer.from(this._carry.toString("base64"), "utf8"));
                this._carry = Buffer.alloc(0);
            }
            cb(null);
        } catch (e) {
            cb(e);
        }
    }
}

// ---- helpers (local) ----
function _lowerHeaders(h) {
    const out = {};
    for (const k of Object.keys(h || {})) out[String(k).toLowerCase()] = h[k];
    return out;
}
function _sha256Hex(s) {
    return crypto
        .createHash("sha256")
        .update(typeof s === "string" || Buffer.isBuffer(s) ? s : Buffer.from(String(s), "utf8"))
        .digest("hex");
}
function _hmac(key, data) {
    return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}
function _amzDates(d) {
    const pad = (n) => String(n).padStart(2, "0");
    const Y = d.getUTCFullYear();
    const M = pad(d.getUTCMonth() + 1);
    const D = pad(d.getUTCDate());
    const h = pad(d.getUTCHours());
    const m = pad(d.getUTCMinutes());
    const s = pad(d.getUTCSeconds());
    const datestamp = `${Y}${M}${D}`;
    const amzdate = `${datestamp}T${h}${m}${s}Z`;
    return { amzdate, datestamp };
}
function _compact(obj) {
    const out = {};
    for (const k of Object.keys(obj || {})) {
        const v = obj[k];
        if (v == null) continue;
        if (Array.isArray(v) && v.length === 0) continue;
        out[k] = v;
    }
    return out;
}
async function _writeAll(ws, buf, hash) {
    await new Promise((resolve, reject) => {
        ws.write(buf, (err) => (err ? reject(err) : resolve()));
    });
    if (hash) hash.update(buf);
}
function _snsStringToSign(m) {
    const type = String(m.Type || "");
    const lines = [];
    const add = (k, v) => {
        if (v != null) {
            lines.push(k);
            lines.push(String(v));
        }
    };
    if (type === "Notification") {
        add("Message", m.Message);
        add("MessageId", m.MessageId);
        if (m.Subject != null) add("Subject", m.Subject);
        add("Timestamp", m.Timestamp);
        add("TopicArn", m.TopicArn);
        add("Type", m.Type);
    } else if (type === "SubscriptionConfirmation" || type === "UnsubscribeConfirmation") {
        add("Message", m.Message);
        add("MessageId", m.MessageId);
        add("SubscribeURL", m.SubscribeURL);
        add("Timestamp", m.Timestamp);
        add("Token", m.Token);
        add("TopicArn", m.TopicArn);
        add("Type", m.Type);
    } else {
        return null;
    }
    return lines.join("\n");
}

const _certCache = new Map(); // url -> { pem, exp }
async function _fetchCertPem(url, ttlMs) {
    const now = Date.now();
    const hit = _certCache.get(url);
    if (hit && hit.exp > now && hit.pem) return hit.pem;

    const { hostname, pathname, search, protocol } = new URL(url);
    if (protocol !== "https:") return null;

    const body = await new Promise((resolve, reject) => {
        const req = https.request({ host: hostname, path: pathname + (search || ""), method: "GET" }, (res) => {
            if ((res.statusCode | 0) !== 200) {
                reject(Object.assign(new Error("BadCertStatus"), { code: res.statusCode | 0 }));
                return;
            }
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        });
        req.on("error", reject);
        req.end();
    });

    _certCache.set(url, { pem: body, exp: Date.now() + (ttlMs | 0 || 600000) });
    return body;
}

module.exports = AmazonSESProvider;


