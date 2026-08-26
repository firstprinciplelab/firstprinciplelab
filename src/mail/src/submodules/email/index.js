"use strict";

// src/submodules/email/index.js
// Zero-config Email facade over fluent Mail builder.
// - Pre-wires: Providers (from env), Queue, View, Metrics
// - Exposes: Email.using("<provider>") -> Mail instance (chainable)
// - Sugar one-liners: Email.from(...), Email.to(...), etc. return a Mail builder
// Zero dependencies; Node core only.

const path = require("node:path");
const { RawView }  = require('../../../../view');

// tolerant require across layouts (submodules/ vs core/)
function _req() {
    for (let i = 0; i < arguments.length; i++) {
        try {
            return require(arguments[i]);
        } catch {}
    }
    throw new Error("Module not found: " + Array.from(arguments).join(" | "));
}

// Core subsystems (prefer submodules/, fall back to core/ when needed)
const View = _req("../../../../view", "../../core/modules/mail/view");
const MetricsTracker = _req("../metrics", "../../core/modules/mail/metrics");
const MailJobQueue = _req("../queue/mail-job", "../../core/modules/mail/queue/mail-job");
const Mail = _req("../mail", "../../core/modules/mail/mail");

// Providers (instantiate conservatively)
const AmazonSESProvider = _req("../providers/amazon-ses", "../../core/modules/mail/providers/amazon-ses");
const CustomProvider = _req("../providers/custom", "../../core/modules/mail/providers/custom");
const DebugProvider = _req("../providers/debug", "../../core/modules/mail/providers/debug");
const GmailProvider = _req("../providers/gmail", "../../core/modules/mail/providers/gmail");
const MailgunProvider = _req("../providers/mailgun", "../../core/modules/mail/providers/mailgun");
const MicrosoftGraphProvider = _req("../providers/microsoft-graph", "../../core/modules/mail/providers/microsoft-graph");
const PostmarkProvider = _req("../providers/postmark", "../../core/modules/mail/providers/postmark");
const ResendProvider = _req("../providers/resend", "../../core/modules/mail/providers/resend");
const SendGridProvider = _req("../providers/sendgrid", "../../core/modules/mail/providers/sendgrid");
const SMTPProvider = _req("../providers/smtp", "../../core/modules/mail/providers/smtp");
const SparkPostProvider = _req("../providers/sparkpost", "../../core/modules/mail/providers/sparkpost");
const ZohoProvider = _req("../providers/zoho", "../../core/modules/mail/providers/zoho");

// ----- Defaults (env-aware; safe if empty) ----------------------------------
// const view = new RawView({
//     viewsPath: path.join(process.cwd(), "views"),
//     config: { cache: process.env.NODE_ENV === "production", autoEscape: true },
// });

 const view = new RawView({
                root: path.join(process.cwd(), "views"),
                //cache: true, // process.env.NODE_ENV === "production",
                //autoEscape: true,
                watch: !true, // process.env.NODE_ENV !== "production",
                // compiler: "ir",
            });

const metrics = new MetricsTracker().use(process.env.MAIL_METRICS || "console");

// Optional DKIM (read from env)
const dkim = (() => {
    const privateKeyPem = process.env.MAIL_DKIM_PRIVATE_KEY_PEM || "";
    const privateKeyPath = process.env.MAIL_DKIM_KEY_PATH || "";
    if (!privateKeyPem && !privateKeyPath) return null;
    return {
        domain: process.env.MAIL_DKIM_DOMAIN || "",
        selector: process.env.MAIL_DKIM_SELECTOR || "m1",
        privateKeyPem,
        privateKeyPath,
    };
})();

// Instantiate providers (only configured ones will actually be used)
const providers = {
    gmail: new GmailProvider({
        name: "gmail",
        mode: process.env.GMAIL_MODE === "smtp" ? "smtp" : "api",
        oauth: {
            clientId: process.env.GMAIL_CLIENT_ID || "",
            clientSecret: process.env.GMAIL_CLIENT_SECRET || "",
            refreshToken: process.env.GMAIL_REFRESH_TOKEN || "",
            user: process.env.GMAIL_USER || "",
        },
        dkim,
    }).views(view),
    mailgun: new MailgunProvider({
        name: "mailgun",
        domain: process.env.MAILGUN_DOMAIN || process.env.MG_DOMAIN || "",
        apiKey: process.env.MAILGUN_API_KEY || process.env.MG_KEY || "",
        // region: (process.env.MAILGUN_REGION || process.env.MG_REGION || "us").toLowerCase() === "eu" ? "eu" : "us",
        // dkim,
                region: (process.env.MAILGUN_REGION || process.env.MG_REGION || "us").toLowerCase() === "eu" ? "eu" : "us",
        base: process.env.MAILGUN_BASE || process.env.MG_BASE || "",
        dkim,
    }).views(view),
    sendgrid: new SendGridProvider({ name: "sendgrid", apiKey: process.env.SENDGRID_API_KEY || "", dkim }).views(view),
    postmark: new PostmarkProvider({ name: "postmark", token: process.env.POSTMARK_TOKEN || "", dkim }).views(view),
    sparkpost: new SparkPostProvider({ name: "sparkpost", apiKey: process.env.SPARKPOST_API_KEY || "", dkim }).views(view),
    ses: new AmazonSESProvider({
        name: "ses",
        region: process.env.AWS_SES_REGION || "us-east-1",
        credentials: {
            accessKeyId: process.env.AWS_ID || "",
            secretAccessKey: process.env.AWS_SECRET || "",
            sessionToken: process.env.AWS_SESSION || undefined,
        },
        dkim,
    }).views(view),
    msgraph: new MicrosoftGraphProvider({
        name: "msgraph",
        tenant: process.env.AZ_TENANT || "common",
        oauth: {
            clientId: process.env.AZ_ID || "",
            clientSecret: process.env.AZ_SECRET || "",
            refreshToken: process.env.AZ_REFRESH || "",
        },
        dkim,
    }).views(view),
    zoho: new ZohoProvider({ name: "zoho" }).views(view),
    smtp: new SMTPProvider({
        name: "smtp",
        host: process.env.SMTP_HOST || null,
        port: Number(process.env.SMTP_PORT || 0) || undefined,
        secure: String(process.env.SMTP_SECURE || "").toLowerCase() === "true",
        ehlo: process.env.SMTP_EHLO || "rawnode.local",
        auth: process.env.SMTP_USER || process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : process.env.SMTP_XOAUTH2 ? { xoauth2: process.env.SMTP_XOAUTH2 } : null,
        pool: { max: Number(process.env.SMTP_POOL_MAX || 4) },
        timeouts: { connectMs: 8000, cmdMs: 8000, idleMs: 45000 },
        dkim,
    }).views(view),
    resend: new ResendProvider({ name: "resend", apiKey: process.env.RESEND_KEY || "", dkim }).views(view),
    custom: new CustomProvider({ name: "custom" }).views(view),
    debug: new DebugProvider({ name: "debug" }).views(view),
};

// Default routing: env override else first healthy; MS domains → Graph
function _defaultSelectProvider(job) {
    const msg = job && job.message ? job.message : {};
    const s = String((msg && msg.to) || "");
    if (/@(?:outlook|hotmail|live|office|microsoft)\./i.test(s) && providers.msgraph && process.env.AZ_ID && process.env.AZ_SECRET) return "msgraph";
    //if (/@(?:outlook|hotmail|live|office|microsoft)\./i.test(s) && providers.msgraph) return "msgraph";

    const prefer = String(process.env.MAIL_DEFAULT_PROVIDER || "").toLowerCase();
    if (prefer && providers[prefer]) return prefer;

    if (process.env.GMAIL_CLIENT_ID && providers.gmail) return "gmail";
    if ((process.env.MAILGUN_API_KEY || process.env.MG_KEY) && providers.mailgun) return "mailgun";
    if (process.env.SENDGRID_API_KEY && providers.sendgrid) return "sendgrid";
    if (process.env.POSTMARK_TOKEN && providers.postmark) return "postmark";
    if (process.env.SPARKPOST_API_KEY && providers.sparkpost) return "sparkpost";
    if (process.env.AWS_ID && process.env.AWS_SECRET && providers.ses) return "ses";
    if (process.env.SMTP_HOST && providers.smtp) return "smtp";
    if (process.env.RESEND_KEY && providers.resend) return "resend";
    if (process.env.MAIL_HTTP_ENDPOINT && providers.custom) return "custom";
    //if (providers.custom) return "custom";
    return "debug";
}

const queue = new MailJobQueue({
    providers,
    concurrency: {
        global: Number(process.env.MAIL_CONCURRENCY_GLOBAL || 16),
        perProvider: { gmail: 4, mailgun: 10, sendgrid: 10, postmark: 10, sparkpost: 10, ses: 8, msgraph: 8, zoho: 6, smtp: 4, resend: 10, custom: 6, debug: 32 },
    },
    failover: ["sendgrid", "postmark", "mailgun", "sparkpost", "ses", "smtp", "zoho", "resend", "custom", "debug"],
    selectProvider: _defaultSelectProvider,
    maxQueue: Number(process.env.MAIL_QUEUE_MAX || 50000),
    maxInflight: Number(process.env.MAIL_INFLIGHT_MAX || 1024),
});

// === BEGIN MODIFIED @ file: src/submodules/email/index.js, before the line: "function _builder(defProvider) {" ===
let _sandbox = false;
// snapshot original queue selector so we can restore it when sandbox is turned off
const _origSelectProvider = typeof queue !== "undefined" && queue && queue._selectProvider ? queue._selectProvider : null;
let _restoreSelectProvider = null;
// === END MODIFIED @ file: src/submodules/email/index.js ===

// --- Email facade ------------------------------------------------------------
// Returns a *fresh* Mail builder with providers+queue bound and default provider picked.
// Use Email.using("<name>") to force a provider.
function _builder(defProvider) {
    //return Mail.create({ providers, defaultProvider: defProvider || _defaultSelectProvider({ message: {} }), queue });

    const chosen = _sandbox ? "debug" : defProvider || _defaultSelectProvider({ message: {} });
    //const chosen = defProvider || (_sandbox ? "debug" : _defaultSelectProvider({ message: {} }));
    return Mail.create({ providers, defaultProvider: chosen, queue });
}

let _sandboxDefaults = {
    dir: process.env.MAIL_DEBUG_DIR || ".mailbox",
    rotateAfter: "50MB",
    port: 0,
};

const Email = {
    // Start a fresh Mail builder, optionally forcing a specific provider (throws if unknown)

    using(name) {
        const n = String(name || "");
        if (n && !providers[n]) {
            throw new Error("UnknownProvider: " + n);
        }
        // pass undefined when empty so _builder() falls back to defaultSelectProvider()
        return _builder(n || undefined);
    },

    // One-liners for convenience — each returns a fresh Mail builder
    from(addr, name) {
        return _builder().from(addr, name);
    },
    to(v, info) {
        return _builder().to(v, info);
    },
    cc(v, info) {
        return _builder().cc(v, info);
    },
    bcc(v, info) {
        return _builder().bcc(v, info);
    },
    subject(v) {
        return _builder().subject(v);
    },
    text(v) {
        return _builder().text(v);
    },
    html(v) {
        return _builder().html(v);
    },
    template(name, data) {
        return _builder().template(name, data);
    },
    view(name, data) {
        return _builder().view(name, data);
    },
    markdown(v, data) {
        return _builder().markdown(v, data);
    },
    header(k, v) {
        return _builder().header(k, v);
    },
    headers(obj) {
        return _builder().headers(obj);
    },
    tag(v) {
        return _builder().tag(v);
    },
    metadata(obj) {
        return _builder().metadata(obj);
    },
    attachStream(f, s, ct, o) {
        return _builder().attachStream(f, s, ct, o);
    },
    attachFile(p, ct, o) {
        return _builder().attachFile(p, ct, o);
    },
    priority(p) {
        return _builder().priority(p);
    },
    scheduleAt(ts) {
        return _builder().scheduleAt(ts);
    },
    idempotencyKey(k) {
        return _builder().idempotencyKey(k);
    },
    // Quick builders for preview & bulk flows (call .preview()/.bulk() at the end of the chain)
    preview() {
        return _builder();
    },
    bulk() {
        return _builder();
    },
    stats() {
        const prov = {};
        for (const [name, p] of Object.entries(providers)) {
            try {
                if (p && typeof p.stats === "function") prov[name] = p.stats();
            } catch {}
        }
        const q = typeof queue.stats === "function" ? queue.stats() : null;
        return {
            providers: prov,
            queue: q,
            defaults: {
                provider: _defaultSelectProvider({ message: {} }),
                effective: _sandbox ? "debug" : _defaultSelectProvider({ message: {} }),
            },
        };
        // return { providers: prov, queue: q, defaults: { provider: _defaultSelectProvider({ message: {} }) } };
    },

    // Sandbox helpers (dev-friendly): set defaults once, then call Email.sandbox(true) with no args.
    sandboxDefaults(o = {}) {
        if (o && typeof o === "object") {
            if (typeof o.dir === "string" && o.dir) _sandboxDefaults.dir = o.dir;
            if (o.rotateAfter != null) _sandboxDefaults.rotateAfter = o.rotateAfter;
            if (typeof o.port === "number") _sandboxDefaults.port = o.port | 0;
        }
        return Email;
    },

    // Toggle local sandbox mode:
    //  - When ON: routes all sends to the DebugProvider ("debug"), turns on the viewer, and persists EMLs to disk.
    //  - When OFF: restores your original provider selection policy and turns the viewer off.
    sandbox(on = true, opts = {}) {
        const enable = on === true;
        const _opts = Object.assign({ dir: _sandboxDefaults.dir, rotateAfter: _sandboxDefaults.rotateAfter, port: _sandboxDefaults.port }, opts || {});
        if (!providers || !providers.debug) {
            throw new Error("SandboxRequiresDebugProvider");
        }

        _sandbox = enable;

        // If caller provided any explicit options, honor them; otherwise use _sandboxDefaults.
        const hasAnyOpt = opts && (typeof opts.dir === "string" || opts.rotateAfter != null || typeof opts.port === "number");

        const dir = hasAnyOpt ? (typeof opts.dir === "string" && opts.dir ? opts.dir : _sandboxDefaults.dir) : _sandboxDefaults.dir;

        const rotateAfter = hasAnyOpt ? opts.rotateAfter || _sandboxDefaults.rotateAfter : _sandboxDefaults.rotateAfter;

        const port = hasAnyOpt ? opts.port | 0 || _sandboxDefaults.port : _sandboxDefaults.port;

        // Flip the tiny viewer and persistence (safe no‑ops if already set)
        try {
            if (typeof providers.debug.viewer === "function") {
                providers.debug.viewer({ enable, port });
            }
            if (enable === true && typeof providers.debug.persist === "function") {
                providers.debug.persist({
                    dir: typeof _opts.dir === "string" && _opts.dir ? _opts.dir : _sandboxDefaults.dir,
                    rotateAfter: _opts.rotateAfter || _sandboxDefaults.rotateAfter,
                });
            }
          
        } catch (_) {
            /* keep toggle robust */
        }

        // Queue‑side routing: while sandbox is ON, force the "debug" provider; otherwise restore.

        if (queue && typeof queue._selectProvider === "function") {
            if (enable === true) {
                _restoreSelectProvider = queue._selectProvider; // snapshot dynamic selector at toggle-on
                queue._selectProvider = function () /* sandboxSelect */ {
                    return "debug";
                };
            } else if (_restoreSelectProvider) {
                queue._selectProvider = _restoreSelectProvider; // restore the latest selector
                _restoreSelectProvider = null;
            } else if (_origSelectProvider) {
                queue._selectProvider = _origSelectProvider; // fallback to boot-time selector
            }
        }
       

        return Email;
    },
    // Introspection helper (does not alter state)
    isSandbox() {
        return _sandbox === true;
    },

    // Expose handles for admin/ops
    providers,
    queue,
    metrics,
    view,

    configure(o = {}) {
        if (typeof o.selectProvider === "function") queue._selectProvider = o.selectProvider;
        if (Array.isArray(o.failover)) queue._failover = o.failover.slice(0);
        if (o.dkim && typeof o.dkim === "object") {
            for (const p of Object.values(providers)) {
                try {
                    p._dkim = o.dkim;
                } catch {}
            }
        }
        return Email;
    },

    // graceful ops
    drain() {
        return queue.drain();
    },
    async close() {
        await queue.close();
    },
};

module.exports = Email;


