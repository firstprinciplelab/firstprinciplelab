"use strict";

// src/submodules/providers/smtp/index.js

/**
 * SMTPProvider — TLS-first, STARTTLS, AUTH (PLAIN/LOGIN/XOAUTH2), PIPELINING-aware,
 * BDAT CHUNKING (fallback to DATA), DSN, SMTPUTF8/8BITMIME, MX resolution, pooling.
 *
 * Base Provider contract reference: src/submodules/provider/index.js  :contentReference[oaicite:1]{index=1}
 */

const Provider = require("../../provider");
const dns = require("dns");
const { SMTPPool } = require("./smtp-pool");

const path = require("path");
function _optionalRequire(id) {
    try { return require(id); } catch (_) { return null; }
}
const rawViewModule = _optionalRequire("../../../../../view") || {};
const RawView = rawViewModule.RawView || rawViewModule.TemplateEngine || null;
const mime = _optionalRequire("../../../../../mime") || {};

const view = RawView ? new RawView({ root: path.join(process.cwd(), "resources/views"), watch: process.env.NODE_ENV !== "production", mime }) : null;

class SMTPProvider extends Provider {
    constructor(opts) {
        super(Object.assign({ name: "smtp" }, opts));
        this._cfg = Object.assign(
            {
                host: opts && opts.host ? String(opts.host) : null,
                port: (opts && Number(opts.port)) || null,
                secure: opts && opts.secure === true,
                ehlo: (opts && opts.ehlo) || "rawnode.local",
                requireTLS: opts && opts.requireTLS === true,
                starttls: opts && opts.starttls !== false,
                auth: (opts && opts.auth) || null, // { user, pass } or { xoauth2 }
                pool: Object.assign({ max: 4, idleMs: 30000 }, (opts && opts.pool) || {}),
                timeouts: Object.assign({ connectMs: 8000, cmdMs: 8000, idleMs: 45000 }, (opts && opts.timeouts) || {}),
            },
            {}
        );
        this._dsn = null;
        this._wantUtf8 = false;
        this._sizeHint = 0;
        this._pool = new SMTPPool(this._cfg, this, this.metrics);
        // Init counters (additive; no behavior change)
        this.metrics.counters.smtp_sessions_total = this.metrics.counters.smtp_sessions_total | 0;
        this.metrics.counters.smtp_auth_total = this.metrics.counters.smtp_auth_total | 0;
    }

    // -------- Fluent DX --------
    host(h) {
        this._cfg.host = String(h);
        return this;
    }
    port(p) {
        this._cfg.port = Number(p);
        return this;
    }
    secure(s) {
        this._cfg.secure = s === true;
        return this;
    }
    ehloAs(n) {
        this._cfg.ehlo = String(n);
        return this;
    }
    auth(a) {
        this._cfg.auth = a;
        return this;
    }
    xoauth2(tok) {
        this._cfg.auth = { xoauth2: String(tok) };
        return this;
    }
    pool(cfg) {
        Object.assign(this._cfg.pool, cfg || {});
        return this;
    }
    requireTLS(b) {
        this._cfg.requireTLS = b === true;
        return this;
    }
    starttls(b) {
        this._cfg.starttls = b !== false;
        return this;
    }
    dsn(cfg) {
        this._dsn = cfg || {};
        return this;
    }
    utf8(b) {
        this._wantUtf8 = b === true;
        return this;
    }
    sizeHint(n) {
        this._sizeHint = Number(n) || 0;
        return this;
    }

    viewEngine(engine = view) {
        this.views && this.views(engine);
        return this;
    } // DX alias → same as .views(...)  :contentReference[oaicite:7]{index=7}

    // -------- Core transport hook --------
    async _sendSMTP(n, ctx) {
        // Resolve candidate targets (direct or MX)
        const candidates = await this._resolveTargets(n);
        let lastErr = null;
        for (const target of candidates) {
            let conn = null;
            try {
                conn = await this._pool.acquire(target, ctx && ctx.signal);
                this.metrics.counters.smtp_sessions_total = (this.metrics.counters.smtp_sessions_total | 0) + 1;

                //const feats = await conn.ehlo(this._cfg.ehlo);
                let feats = await conn.ehlo(this._cfg.ehlo);

                if (feats.starttls === true && conn.secure === false && this._cfg.starttls === true) {
                    await conn.starttls(this._cfg.requireTLS === true);
                    // refresh features after TLS upgrade (many servers advertise AUTH only post‑TLS)  :contentReference[oaicite:0]{index=0}
                    feats = conn.features;
                } else if (this._cfg.requireTLS === true && conn.secure === false) {
                    throw Object.assign(new Error("TLSRequired"), { code: "POLICY", transient: false });
                }
                if (this._cfg.auth && conn.authed !== true) {
                    await conn.auth(this._cfg.auth, feats);
                    this.metrics.counters.smtp_auth_total = (this.metrics.counters.smtp_auth_total | 0) + 1;
                }
                const res = await conn.send(n, {
                    wantUtf8: this._wantUtf8 === true,
                    sizeHint: this._sizeHint | 0,
                    dsn: this._dsn || null,
                    ctx,
                });
                //this.emit(res.status === "partial" ? "partial" : "sent", res);
                // Avoid duplicate "sent" (Provider emits it on success); keep a dedicated "partial" signal.  :contentReference[oaicite:0]{index=0}
                if (res && res.status === "partial") {
                    this.emit("partial", res);
                }

                return res;
            } catch (e) {
                lastErr = e;
                // classify and try next MX on transient
                this.emit("error", e);
                if (!(e && e.transient === true)) {
                    break; // permanent error: stop
                }
                this.metrics.counters.smtp_retries_total_transient = (this.metrics.counters.smtp_retries_total_transient | 0) + 1;
            } finally {
                if (conn) this._pool.release(target, conn);
            }
        }
        throw lastErr || new Error("SMTPUnknownError");
    }

    // -------- Target resolution (direct or MX) --------
    async _resolveTargets(n) {
        if (this._cfg.host) {
            return [
                {
                    host: this._cfg.host,
                    port: this._cfg.port || (this._cfg.secure === true ? 465 : 587),
                    secure: this._cfg.secure === true,
                },
            ];
        }
        // MX resolve based on first recipient
        const firstRcpt = (n && n.envelope && Array.isArray(n.envelope.to) && n.envelope.to[0]) || null;
        if (!firstRcpt || String(firstRcpt).indexOf("@") === -1) {
            throw Object.assign(new Error("NoRecipientDomain"), { code: "CFG" });
        }
        const domain = String(firstRcpt).split("@")[1];
        const mx = await _resolveMx(domain);
        if (!mx || mx.length === 0) {
            // direct A/AAAA fallback
            return [{ host: domain, port: 25, secure: false }];
        }
        // Sort by priority (lowest preference first)
        mx.sort((a, b) => (a.priority | 0) - (b.priority | 0));
        // Build candidates (try implicit TLS 465, then submission 587 STARTTLS, then 25 STARTTLS/plain)
        const out = [];
        for (const r of mx) {
            out.push({ host: r.exchange, port: 465, secure: true });
            out.push({ host: r.exchange, port: 587, secure: false });
            out.push({ host: r.exchange, port: 25, secure: false });
        }
        return out;
    }
}

async function _resolveMx(domain) {
    try {
        return await new Promise((resolve, reject) => {
            dns.resolveMx(String(domain), (err, recs) => (err ? reject(err) : resolve(Array.isArray(recs) ? recs : [])));
        });
    } catch (_) {
        return [];
    }
}

module.exports = SMTPProvider;


