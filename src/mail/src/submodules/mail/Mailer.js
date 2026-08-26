"use strict";

// src/submodules/mail/Mailer.js

const { DurableOutboxFS } = require("../queue/durable_outbox_fs");
const fs = require("fs");
const path = require("path");

const EventEmitter = require("events");
const { InMemoryQueue } = require("../queue/in_memory_queue");
const { WeightedRouter } = require("../util/router");
const { CircuitBreaker } = require("../util/circuit_breaker");
const { createLogger } = require("../util/logger");
const { idempotency } = require("../util/ids");
const { MailMessage } = require("./MailMessage");
const { SmtpDriver } = require("../drivers/smtp");
const { DummyFileDriver } = require("../drivers/dummy_file");
const { MailgunDriver } = require("../drivers/mailgun");
const { SendGridDriver } = require("../drivers/sendgrid");
const { GmailSmtpDriver } = require("../drivers/gmail_smtp");
const { OutlookSmtpDriver } = require("../drivers/outlook_smtp");
const { DeliveryStatusTracker } = require("./status_tracker");

class Mailer extends EventEmitter {
    constructor(config) {
        super();
        this.config = config || {};
        this.logger = this.config.logger || createLogger(process.env.LOG_LEVEL || "info");
        this.queue = new InMemoryQueue({ concurrency: (this.config.queue && this.config.queue.concurrency) || 4 });
        this.drivers = new Map();
        this.router = null;
        this.breakers = new Map();
        this.closed = false;

        this.outbox = null;
        this._replaying = false;
        this._webhookHandlers = [];
        this.status = new DeliveryStatusTracker({
            ttlMs: (this.config.status && this.config.status.ttlMs) || 7 * 24 * 60 * 60 * 1000,
            maxHistory: (this.config.status && this.config.status.maxHistory) || 20,
        });

        // Record "sent" from send() success
        this.on("sent", (e) => {
            try {
                if (e && e.id) this.status.recordSent(e.id, e);
            } catch (_) {}
        });

        // Record normalized webhook events (emitted by WebhookServer)
        const _statusEvents = ["delivered", "bounced", "opened", "clicked", "complained", "unsubscribed", "deferred", "dropped", "processed", "spamreport"];
        for (const t of _statusEvents) {
            this.on(t, (ev) => {
                try {
                    if (ev) this.status.recordWebhookEvent(ev);
                } catch (_) {}
            });
        }
    }

    static async create(config) {
        const m = new Mailer(config);
        await m._init();
        return m;
    }

    async _init() {
        const cfg = this.config;
        // init drivers if configured
        const entries = [];
        const add = async (key, DriverCls, weight = 1, driverCfg) => {
            const drv = new DriverCls();
            await drv.init(driverCfg || {});
            this.drivers.set(key, drv);
            const br = new CircuitBreaker({});
            this.breakers.set(key, br);
            br.on("circuit-open", () => this.emit("circuit-open", { driver: key }));
            br.on("circuit-half-open", () => this.emit("circuit-half-open", { driver: key }));
            br.on("circuit-closed", () => this.emit("circuit-closed", { driver: key }));
            entries.push({
                name: key,
                weight: weight || 1,
                get: () => drv,
                isHealthy: () => br.isAllowingRequests(),
            });
        };

        if (cfg.drivers && cfg.drivers.smtp) await add("smtp", SmtpDriver, (cfg.router && cfg.router.weight_smtp) || 3, cfg.drivers.smtp);
        if (cfg.drivers && cfg.drivers.gmail_smtp) await add("gmail_smtp", GmailSmtpDriver, 1, cfg.drivers.gmail_smtp);
        if (cfg.drivers && cfg.drivers.outlook_smtp) await add("outlook_smtp", OutlookSmtpDriver, 1, cfg.drivers.outlook_smtp);

        // if (cfg.drivers && cfg.drivers.dummy_file) await add("dummy_file", DummyFileDriver, 1, cfg.drivers.dummy_file);
        // if (cfg.drivers && cfg.drivers.mailgun) await add("mailgun", MailgunDriver, 1, cfg.drivers.mailgun);
        // if (cfg.drivers && cfg.drivers.sendgrid) await add("sendgrid", SendGridDriver, 1, cfg.drivers.sendgrid);

        if (cfg.drivers && cfg.drivers.mailgun) await add("mailgun", MailgunDriver, 1, cfg.drivers.mailgun);
        if (cfg.drivers && cfg.drivers.sendgrid) await add("sendgrid", SendGridDriver, 1, cfg.drivers.sendgrid);
        if (cfg.drivers && cfg.drivers.dummy_file) await add("dummy_file", DummyFileDriver, 1, cfg.drivers.dummy_file);

        this.router = new WeightedRouter(entries);
        // Durable outbox (optional)
        if (this.config.outbox && this.config.outbox.fs && this.config.outbox.fs.enabled === true) {
            const dir = this.config.outbox.fs.dir || path.join(process.cwd(), "var", "mail-outbox");
            this.outbox = new DurableOutboxFS(dir, this.config.outbox.fs);
            await this.outbox.init();
            // replay pending (skip those already delivered)
            this._replaying = true;
            try {
                const delivered = await this.outbox.readDeliveredSet();
                const pend = (await this.outbox.readPending()).filter((r) => !delivered.has(r.idemKey));
                for (const rec of pend) {
                    const msg = this._hydrateMessage(rec.snapshot);
                    // enqueue but avoid re-append while replaying
                    this.send(msg, { providerHints: rec.providerHints || [] }).catch((e) => {
                        this.logger.warn("Outbox replay failed", { error: e.message, idemKey: rec.idemKey });
                    });
                }
            } finally {
                this._replaying = false;
            }
        }
    }

    _hydrateMessage(snap) {
        const m = new (require("./MailMessage").MailMessage)();
        if (snap.from) m.from(snap.from);
        if (snap.sender) m.sender(snap.sender);
        if (snap.replyTo) m.replyTo(snap.replyTo);
        if (Array.isArray(snap.to)) for (const a of snap.to) m.to(a);
        if (Array.isArray(snap.cc)) for (const a of snap.cc) m.cc(a);
        if (Array.isArray(snap.bcc)) for (const a of snap.bcc) m.bcc(a);
        if (snap.subject) m.subject(snap.subject);
        if (snap.text) m.text(snap.text);
        if (snap.html) m.html(snap.html);

        m.headers = snap.headers || {};
        m.attachments = snap.attachments || [];
        m.inlines = snap.inlines || [];
        m.tags = snap.tags || [];
        m.metadata = snap.metadata || {};
        m.dkim = snap.dkim || null;
        return m;
    }

    async _snapshotToOutbox(msg, providerHints) {
        if (this.outbox === null) return null;
        // Ensure idempotency header exists
        const idemKey = msg.headers["X-Idempotency-Key"];

        const snapshot = JSON.parse(
            JSON.stringify({
                from: msg._from,
                sender: msg._sender,
                replyTo: msg._replyTo,
                to: msg._to,
                cc: msg._cc,
                bcc: msg._bcc,
                subject: msg._subject,
                text: msg._text,
                html: msg._html,
                headers: msg.headers,
                attachments: [],
                inlines: [],
                tags: msg.tags,
                metadata: msg.metadata,
                dkim: this.config.dkim ? Object.assign({}, this.config.dkim) : null,
            })
        );

        const spoolIfStream = async (a) => {
            if (a.contentStream && !a.path) {
                const id = `${Date.now()}-${Math.random().toString(36).slice(2)}-${a.filename || "blob"}`;
                const p = this.outbox.attachmentPath(id);
                await new Promise((res, rej) => {
                    a.contentStream.pipe(fs.createWriteStream(p)).on("finish", res).on("error", rej);
                });
                return { path: p, filename: a.filename, contentType: a.contentType, cid: a.cid, inline: a.inline === true };
            }
            if (a.path) return { path: a.path, filename: a.filename, contentType: a.contentType, cid: a.cid, inline: a.inline === true };
            if (a.content) {
                // persist buffer
                const id = `${Date.now()}-${Math.random().toString(36).slice(2)}-${a.filename || "buf"}`;
                const p = this.outbox.attachmentPath(id);
                await this.outbox.writeAttachment(id, Buffer.isBuffer(a.content) ? a.content : Buffer.from(a.content));
                return { path: p, filename: a.filename, contentType: a.contentType, cid: a.cid, inline: a.inline === true };
            }
            return a;
        };

        for (const a of msg.attachments) snapshot.attachments.push(await spoolIfStream(a));
        for (const a of msg.inlines) snapshot.inlines.push(await spoolIfStream(a));

        await this.outbox.appendPending({ idemKey, ts: Date.now(), snapshot, providerHints });
        return snapshot;
    }

    registerWebhookHandler(fn) {
        if (typeof fn === "function") this._webhookHandlers.push(fn);
        return this;
    }

    dispatchWebhookEvent(evt) {
        try {
            // Always emit the specific event type and a generic 'webhook' event
            if (evt && typeof evt.type === "string") this.emit(evt.type, evt);
            this.emit("webhook", evt);
        } catch (_) {
            /* no-op */
        }

        for (const h of this._webhookHandlers) {
            try {
                h(evt);
            } catch (_) {
                /* swallow handler errors */
            }
        }
    }

    async send(msg, opts = {}) {
        if (!(msg instanceof MailMessage)) throw new Error("send requires a MailMessage");
        const driverOrder = [];
        const providerHints = Array.isArray(opts.providerHints) ? opts.providerHints : [];
        // Primary order from hints, then router sequence fallback
        for (const n of providerHints) if (this.drivers.has(n)) driverOrder.push(n);

        // Always ensure we try at least one router pick
        const picked = this.router.next();
        if (picked && !driverOrder.includes(picked.name)) driverOrder.push(picked.name);

        // add rest
        for (const key of this.drivers.keys()) if (!driverOrder.includes(key)) driverOrder.push(key);

        // idempotency header if missing
        if (!msg.headers["X-Idempotency-Key"]) msg.header("X-Idempotency-Key", idempotency());

        // queue & execute
        //const meta = { to: msg.buildEnvelope().to, subject: msg.subject };
        const meta = { to: msg.buildEnvelope().to, subject: msg._subject };

        this.emit("queued", meta);
        let snapshot = null;
        if (this._replaying === false) {
            snapshot = await this._snapshotToOutbox(msg, providerHints);
        }

        return this.queue.enqueue(async () => {
            for (const name of driverOrder) {
                const drv = this.drivers.get(name);
                const br = this.breakers.get(name);
                if (br.isAllowingRequests() === false) continue;
                try {
                    const t0 = Date.now();
                    //const res = await drv.send(msg, { dkim: this.config.dkim });
                    const res = await drv.send(msg, { dkim: this.config.dkim });

                    //this.emit("sent", { driver: name, ms: Date.now() - t0, id: res.id });
                    this.emit("sent", {
  driver: name,
  ms: Date.now() - t0,
  id: res.id,
  to: msg.buildEnvelope().to,
  subject: msg._subject
});

                    // Mark idempotency key as delivered if outbox is enabled
                    if (this.outbox && msg.headers["X-Idempotency-Key"]) {
                        try {
                            await this.outbox.appendDelivered(msg.headers["X-Idempotency-Key"]);
                        } catch (_) {}
                    }

                    br.recordSuccess();
                    return res;
                } catch (err) {
                    // Log the concrete reason so we can see why this driver failed
                    this.logger.error("driver-failed", { driver: name, error: err.message, stack: err.stack });
                    this.emit("failed", { driver: name, error: err.message });
                    br.recordFailure();
                    // try next provider
                }
            }
            throw new Error("All providers failed");
        }, meta);
    }

    async sendBulk(messages, opts = {}) {
        const conc = opts.concurrency || 4;
        const results = [];
        let i = 0;
        const worker = async () => {
            for (;;) {
                const idx = i;
                i += 1;
                if (idx >= messages.length) return;
                results[idx] = await this.send(messages[idx], opts).catch((e) => ({ error: e.message }));
            }
        };
        await Promise.all(Array.from({ length: conc }, worker));
        return results;
    }

    getMessageStatus(messageId) {
        return this.status.get(messageId);
    }

    getAllMessageStatuses() {
        return this.status.getAll();
    }

     clearStatuses() {
    this.status.clear();
    return true;
  }



      getRecipientStatus(messageId, email) {
    return this.status.getRecipient(messageId, email);
  }

  getAllRecipientStatuses(messageId) {
    return this.status.getAllRecipients(messageId);
  }


    async close() {
        if (this.closed === true) return;
        this.closed = true;
        for (const drv of this.drivers.values()) {
            await drv.close();
        }
        await this.queue.close();
        if (this.outbox && typeof this.outbox.close === "function") await this.outbox.close();
    }
}

module.exports = Mailer;


