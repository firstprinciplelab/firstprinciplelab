"use strict";

// src/submodules/mailer/WebhookServer.js

const http = require("http");
const crypto = require("crypto");
const { verifyMailgunSignature, verifySendGridSignature } = require("../security/webhook_verify");
const { normalizeMailgun, normalizeSendGrid } = require("../security/webhook_normalize");

function readRawBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on("data", (d) => chunks.push(d));
        req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        req.on("error", reject);
    });
}

function json(res, code, obj) {
    res.statusCode = code;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(obj));
}

function lcHeaders(h) {
    const out = {};
    for (const k of Object.keys(h || {})) out[k.toLowerCase()] = h[k];
    return out;
}

function hexSha256(s) {
    return crypto
        .createHash("sha256")
        .update(String(s || ""), "utf8")
        .digest("hex");
}

function safeEqualHex(aHex, bHex) {
    const a = Buffer.from(String(aHex || ""), "hex");
    const b = Buffer.from(String(bHex || ""), "hex");
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
}

/**
 * HMAC admin check (with digest + nonce):
 *   Required headers:
 *     X-RawNode-Admin-TS: <unix-seconds>
 *     X-RawNode-Admin-Nonce: <opaque nonce string>
 *     X-RawNode-Admin-BodySHA256: <hex sha256 of raw body>   (if requireBodyDigest=true)
 *     X-RawNode-Admin-Key: <hex hmac-sha256 of `${ts}:${nonce}:${method}:${pathname}:${bodysha256}` with secret>
 */
function verifyAdminHmac(req, pathname, rawBody, secret, opts) {
    const { toleranceSec = 300, requireBodyDigest = true, requireNonce = true } = opts || {};
    if (!secret || !secret.trim()) return { ok: false, reason: "admin_hmac_secret_missing" };
    const h = lcHeaders(req.headers || {});
    const tsStr = h["x-rawnode-admin-ts"] || h["x-rawnode-admin-timestamp"];
    const nonce = h["x-rawnode-admin-nonce"];
    const bodyHx = h["x-rawnode-admin-bodysha256"];
    const sig = h["x-rawnode-admin-key"];
    if (!tsStr || !sig) return { ok: false, reason: "missing_admin_headers" };
    if (requireNonce && !nonce) return { ok: false, reason: "missing_nonce" };
    if (requireBodyDigest && !bodyHx) return { ok: false, reason: "missing_body_digest" };

    const ts = parseInt(String(tsStr), 10);
    if (!Number.isFinite(ts)) return { ok: false, reason: "invalid_timestamp" };

    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - ts) > toleranceSec) return { ok: false, reason: "timestamp_out_of_tolerance" };

    const computedBody = hexSha256(rawBody || "");
    if (requireBodyDigest && !safeEqualHex(computedBody, bodyHx)) return { ok: false, reason: "bad_body_digest" };

    const msg = `${ts}:${nonce || ""}:${req.method}:${pathname}:${requireBodyDigest ? computedBody : ""}`;
    const expected = crypto.createHmac("sha256", secret).update(msg, "utf8").digest("hex");
    const ok = safeEqualHex(expected, sig);
    return ok ? { ok: true, ts, nonce: nonce || "", body: computedBody } : { ok: false, reason: "bad_signature" };
}

/**
 * WebhookServer wires provider webhooks to Mailer events,
 * and exposes read-only status endpoints backed by Mailer's in-memory tracker.
 *
 * Routes:
 *   GET  {statusBase}                           -> list statuses (most recent first). Supports ?limit=100
 *   GET  {statusBase}/:id                       -> overall status
 *   GET  {statusBase}/:id/recipients            -> per-recipient statuses
 *   GET  {statusBase}/:id/recipient/:email      -> single recipient status
 *   POST {statusBase}/_admin/prune              -> prune TTL-expired entries  (HMAC+nonce+digest required by default)
 *   POST {statusBase}/_admin/clear              -> clear all statuses         (HMAC+nonce+digest required by default)
 *
 *   GET  {basePath}/health                      -> key presence
 *   POST {basePath}/mailgun                     -> verify + normalize + emit
 *   POST {basePath}/sendgrid                    -> verify + normalize + emit
 */
class WebhookServer {
    /**
     * @param {EventEmitter} mailer
     * @param {Object} opts
     * @param {number} [opts.port=8080]
     * @param {string} [opts.basePath='/webhooks']
     * @param {string} [opts.statusBase='/status']
     * @param {{signingKey:string}} [opts.mailgun]
     * @param {{publicKey:string}} [opts.sendgrid]
     * @param {{hmacSecret:string, toleranceSec?:number, requireBodyDigest?:boolean, requireNonce?:boolean}} [opts.admin]
     */
    constructor(mailer, opts = {}) {
        this.mailer = mailer;
        this.port = opts.port || Number(process.env.PORT) || 8080;
        this.basePath = (opts.basePath || "/webhooks").replace(/\/+$/, ""); // e.g. '/webhooks'
        this.statusBase = (opts.statusBase || "/status").replace(/\/+$/, ""); // e.g. '/status'
        this.keys = {
            mailgun: { signingKey: (opts.mailgun && opts.mailgun.signingKey) || "" },
            sendgrid: { publicKey: (opts.sendgrid && opts.sendgrid.publicKey) || "" },
        };
        this.admin = {
            hmacSecret: (opts.admin && opts.admin.hmacSecret) || "",
            toleranceSec: (opts.admin && opts.admin.toleranceSec) ?? 300,
            requireBodyDigest: opts.admin && "requireBodyDigest" in opts.admin ? !!opts.admin.requireBodyDigest : true,
            requireNonce: opts.admin && "requireNonce" in opts.admin ? !!opts.admin.requireNonce : true,
        };
        this._adminNonces = new Map(); // nonce -> ts (seconds). Pruned on each check.
        this.server = http.createServer(this._handler.bind(this));
    }

    _pruneNonces(nowSec) {
        const tol = Number(this.admin.toleranceSec) || 300;
        for (const [n, ts] of this._adminNonces.entries()) {
            if (Math.abs(nowSec - ts) > tol) this._adminNonces.delete(n);
        }
    }

    _recordNonceOrFail(nonce, ts) {
        const n = String(nonce || "");
        const t = Number(ts) || Math.floor(Date.now() / 1000);
        this._pruneNonces(t);
        if (!n) return { ok: false, reason: "missing_nonce" };
        if (this._adminNonces.has(n)) return { ok: false, reason: "replay_nonce" };
        this._adminNonces.set(n, t);
        return { ok: true };
    }

    _keysStatus() {
        const mg = typeof this.keys.mailgun.signingKey === "string" && this.keys.mailgun.signingKey.trim().length > 0;
        const sg = typeof this.keys.sendgrid.publicKey === "string" && this.keys.sendgrid.publicKey.trim().length > 0;
        return { mailgunLoaded: mg, sendgridLoaded: sg };
    }

    async _handleMailgun(req, res) {
        const raw = await readRawBody(req);
        let body;
        try {
            body = JSON.parse(raw);
        } catch {
            return json(res, 400, { ok: false, reason: "bad json" });
        }
        const key = this.keys.mailgun.signingKey;
        if (!key) return json(res, 503, { ok: false, reason: "mailgun signing key not configured" });
        const ver = verifyMailgunSignature(body.signature || {}, key, { toleranceSec: 300 });
        if (ver.ok !== true) return json(res, 401, { ok: false, reason: ver.reason });

        const events = normalizeMailgun(body);
        for (const ev of events) {
            this.mailer.emit("webhook", ev);
            if (ev && ev.type) this.mailer.emit(ev.type, ev);
        }
        return json(res, 200, { ok: true, count: events.length });
    }

    async _handleSendgrid(req, res) {
        const raw = await readRawBody(req);
        const key = this.keys.sendgrid.publicKey;
        if (!key) return json(res, 503, { ok: false, reason: "sendgrid public key not configured" });
        const ver = verifySendGridSignature(raw, req.headers, key, { toleranceSec: 300 });
        if (ver.ok !== true) return json(res, 401, { ok: false, reason: ver.reason });
        let body;
        try {
            body = JSON.parse(raw);
        } catch {
            return json(res, 400, { ok: false, reason: "bad json" });
        }

        const events = normalizeSendGrid(body);
        for (const ev of events) {
            this.mailer.emit("webhook", ev);
            if (ev && ev.type) this.mailer.emit(ev.type, ev);
        }
        return json(res, 200, { ok: true, count: events.length });
    }

    _segments(pathname) {
        return (pathname || "/").split("/").filter(Boolean);
    }

    _handleStatusList(req, res, urlObj) {
        const limitParam = parseInt(urlObj.searchParams.get("limit") || "100", 10);
        const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(limitParam, 1000)) : 100;
        const all = typeof this.mailer.getAllMessageStatuses === "function" ? this.mailer.getAllMessageStatuses() : [];
        const slice = all.slice(0, limit);
        return json(res, 200, { ok: true, count: slice.length, total: all.length, statuses: slice });
    }

    _handleStatusGet(req, res, pathname) {
        const segs = this._segments(pathname);
        const statusSegs = this._segments(this.statusBase);
        const statusIdx = statusSegs.length; // usually 1 for '/status'

        // Expect: /status/:id[/recipients] or /status/:id/recipient/:email
        const id = segs[statusIdx] ? decodeURIComponent(segs[statusIdx]) : "";
        if (!id) return json(res, 400, { ok: false, reason: "missing message id" });

        const tail1 = segs[statusIdx + 1];
        const tail2 = segs[statusIdx + 2];

        // /status/:id/recipient/:email
        if (tail1 === "recipient" && tail2) {
            const email = decodeURIComponent(tail2);
            const st = this.mailer.getRecipientStatus(id, email);
            if (!st) return json(res, 404, { ok: false, reason: "not found" });
            return json(res, 200, { ok: true, recipient: st });
        }

        // /status/:id/recipients
        if (tail1 === "recipients") {
            const list = this.mailer.getAllRecipientStatuses(id) || [];
            return json(res, 200, { ok: true, recipients: list });
        }

        // /status/:id
        const st = this.mailer.getMessageStatus(id);
        if (!st) return json(res, 404, { ok: false, reason: "not found" });
        return json(res, 200, { ok: true, status: st });
    }

    async _handleStatusAdmin(req, res, pathname) {
        const raw = await readRawBody(req); // read body for digest
        // Verify HMAC (+ nonce + digest)
        const secret = this.admin.hmacSecret;
        if (!secret) return json(res, 503, { ok: false, reason: "admin_hmac_secret_not_configured" });
        const ver = verifyAdminHmac(req, pathname, raw, secret, {
            toleranceSec: this.admin.toleranceSec,
            requireBodyDigest: this.admin.requireBodyDigest,
            requireNonce: this.admin.requireNonce,
        });
        if (ver.ok !== true) return json(res, 401, { ok: false, reason: ver.reason });

        // Replay protection by nonce
        if (this.admin.requireNonce) {
            const nonceRes = this._recordNonceOrFail(ver.nonce, ver.ts);
            if (nonceRes.ok !== true) return json(res, 401, { ok: false, reason: nonceRes.reason });
        }

        if (pathname === `${this.statusBase}/_admin/prune`) {
            const removed = this.mailer.pruneStatuses();
            return json(res, 200, { ok: true, removed });
        }
        if (pathname === `${this.statusBase}/_admin/clear`) {
            if (typeof this.mailer.clearStatuses === "function") {
                this.mailer.clearStatuses();
                return json(res, 200, { ok: true, cleared: true });
            }
            return json(res, 500, { ok: false, reason: "clearStatuses not available" });
        }

        return json(res, 404, { ok: false, reason: "not found" });
    }

    async _handler(req, res) {
        const rawUrl = req.url || "/";
        const urlObj = new URL(rawUrl, "http://localhost");
        const pathname = urlObj.pathname;

        try {
            // ---------- Status endpoints ----------
            if (pathname === this.statusBase) {
                if (req.method === "GET") return this._handleStatusList(req, res, urlObj);
                return json(res, 405, { ok: false, reason: "method not allowed" });
            }
            if (pathname.startsWith(this.statusBase + "/")) {
                // Admin endpoints (HMAC with body digest + nonce)
                if (req.method === "POST" && (pathname === `${this.statusBase}/_admin/prune` || pathname === `${this.statusBase}/_admin/clear`)) {
                    return this._handleStatusAdmin(req, res, pathname);
                }
                // Read-only GET
                if (req.method === "GET") return this._handleStatusGet(req, res, pathname);
                return json(res, 405, { ok: false, reason: "method not allowed" });
            }

            // ---------- Health (no signature) ----------
            if (req.method === "GET" && pathname === `${this.basePath}/health`) {
                const st = this._keysStatus();
                return json(res, st.mailgunLoaded || st.sendgridLoaded ? 200 : 503, { ok: st.mailgunLoaded || st.sendgridLoaded, providers: st });
            }

            // ---------- Mailgun (verify + normalize + emit) ----------
            if (req.method === "POST" && pathname === `${this.basePath}/mailgun`) return this._handleMailgun(req, res);

            // ---------- SendGrid (verify + normalize + emit) ----------
            if (req.method === "POST" && pathname === `${this.basePath}/sendgrid`) return this._handleSendgrid(req, res);

            // Fallback
            res.statusCode = 404;
            res.end("not found");
        } catch (e) {
            json(res, 500, { ok: false, error: e.message });
        }
    }

    start() {
        return new Promise((resolve) => {
            this.server.listen(this.port, () => resolve({ port: this.port, basePath: this.basePath, statusBase: this.statusBase }));
        });
    }

    close() {
        return new Promise((resolve) => this.server.close(() => resolve()));
    }
}

module.exports = { WebhookServer };


