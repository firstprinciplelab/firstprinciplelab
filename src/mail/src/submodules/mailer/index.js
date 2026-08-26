"use strict";

// src/submodules/mailer/index.js

const EventEmitter = require("events");
const path = require("path");

// Lazy requires to tolerate different repo layouts
function _tryReq(p) {
    try {
        return require(p);
    } catch (_) {
        return null;
    }
}

// Contracts we integrate with (existing, zero-dep)
const MailJobQueue =
    _tryReq("../queue/mail-job") ||
    _tryReq("../../submodules/queue/mail-job") ||
    _tryReq("../../queue/mail-job") ||
    _tryReq("../queue/mail-job") ||
    _tryReq("../../../submodules/queue/mail-job") ||
    require(path.join(process.cwd(), "src", "submodules", "queue", "mail-job")); // may throw if not found
// Queue provides: enqueue/enqueueBatch/scheduleAt/scheduleIn, selectProvider hook, hedgedMs, provider-limit, etc. :contentReference[oaicite:5]{index=5}

const Router = require("./router");
const { DeliverabilityManager } = require("../enterprise/deliverability_manager");
const { TenantMailContext } = require("../enterprise/tenant_context");

// Optional helpers
const MetricsTracker = _tryReq("../metrics") || _tryReq("../../submodules/metrics") || _tryReq("../../metrics") || _tryReq("../metrics") || _tryReq("../../../submodules/metrics") || null; // Prometheus/JSONL sinks & labels(). :contentReference[oaicite:6]{index=6}

const Hash = _tryReq("../hash") || _tryReq("../../submodules/hash") || _tryReq("../../hash") || _tryReq("../hash") || _tryReq("../../../submodules/hash") || null; // stable idempotencyKey() over normalized envelope. :contentReference[oaicite:7]{index=7}

const View = _tryReq("../view") || _tryReq("../../submodules/view") || _tryReq("../../view") || _tryReq("../view") || _tryReq("../../../submodules/view") || null; // rawnode-view engine (render/renderStream). :contentReference[oaicite:8]{index=8}

/**
 * Mailer — Orchestration over Providers + Queue + Routing/Policy.
 * CommonJS, zero-dep, event-loop friendly.
 */
class Mailer extends EventEmitter {
    constructor(opts) {
        super();
        const o = opts || {};

        // ---- Observability ----
        this.logger = o.logger || { debug() {}, info() {}, warn() {}, error() {} };
        this.metrics =
            o.metrics && typeof o.metrics.labels === "function"
                ? o.metrics
                : MetricsTracker
                ? new MetricsTracker({ labels: { comp: "mailer" } })
                : {
                      inc() {},
                      set() {},
                      observe() {},
                      labels() {
                          return this;
                      },
                  };

        // ---- Provider registry & router ----
        this._providers = Object.create(null); // name -> instance (Provider contract) :contentReference[oaicite:9]{index=9}
        this._router = new Router({ weights: (o.routing && o.routing.weights) || {} });

        // ---- Limits / policy (lightweight caps; queue remains source of truth) ----
        this._limits = Object.assign(
            {
                perTenant: { sendPerSec: 100, inflightMax: 1000 },
                perDomain: Object.create(null), // e.g., { "gmail.com": { sendPerSec: 20 } }
            },
            o.limits || {}
        );
        this._tokens = { tenant: new Map(), domain: new Map() }; // token buckets
        this._lastRefill = 0;

        // ---- Defaults & redact ----
        this._defaults = Object.assign({}, o.defaults || {});
        this._redact = Object.assign({ headers: [/authorization/i] }, o.redact || {});

        // ---- Enterprise policy hooks ----
        this._suppression = o.suppression || null;
        this._deliverability =
            o.deliverability && typeof o.deliverability.prepare === "function"
                ? o.deliverability
                : o.deliverabilityOptions
                ? new DeliverabilityManager(Object.assign({}, o.deliverabilityOptions, {
                      suppression: o.suppression || null,
                      metrics: this.metrics,
                      logger: this.logger,
                  }))
                : null;

        // ---- View pipeline (leverages Provider’s engine) ----
        this._viewEngine = o.views && typeof o.views.render === "function" ? o.views : View ? new View({ viewsPath: path.join(process.cwd(), "views"), config: { cache: process.env.NODE_ENV === "production", autoEscape: true } }) : null; // :contentReference[oaicite:10]{index=10}

        // ---- Queue ----
        const queueOpts = Object.assign({}, o.queue || {}, {
            providers: this._providers,
            // dynamic selectProvider (primary) — queue will also use job.cfg.failover (patched below)
            selectProvider: (job /*, providers*/) => {
                const ctx = job && job.message ? this._routeCtxOf(job.message, job.cfg) : {};
                const chain = this._router.resolveChain(ctx);
                job.cfg = job.cfg || {};
                if (!job.cfg.failover || !Array.isArray(job.cfg.failover)) {
                    // per-job failover chain (primary first); respected by patched queue
                    job.cfg.failover = chain.slice(0);
                }
                return chain.length ? chain[0] : null;
            },
        });
        this._queue = new MailJobQueue(queueOpts); // :contentReference[oaicite:11]{index=11}

        // ---- Bridge queue events → Mailer events & router health ----
        this._jobProvider = new Map(); // jobId -> providerName (from 'dispatch')
        this._queue.on("dispatch", (jobId, provider) => {
            this._jobProvider.set(jobId, provider);
            this.metrics.inc("mailer_send_total", { provider });
            this.emit("dispatch", { id: jobId, provider });
        });
        this._queue.on("ack", (jobId, res) => {
            const p = this._jobProvider.get(jobId);
            if (p) this._router.reportSuccess(p);
            if (p) this.metrics.inc("mailer_sent_total", { provider: p });
            this.emit("sent", { id: jobId, provider: p, response: res || {} });
            this._jobProvider.delete(jobId);
        });
        this._queue.on("retry", (jobId, attempts, delay) => {
            this.emit("retry", { id: jobId, attempts, delay });
            this.metrics.inc("mailer_retry_total");
        });
        this._queue.on("nack", (jobId, info) => {
            const p = info && info.provider ? info.provider : this._jobProvider.get(jobId);
            if (p) this._router.reportFailure(p);
            this.emit("nack", { id: jobId, provider: p, code: info && info.code });
            this.metrics.inc("mailer_errors_total", { code: String((info && info.code) || "unknown") });
            this._jobProvider.delete(jobId);
        });
        this._queue.on("dead-letter", (jobId, reason) => {
            this.emit("dropped", { id: jobId, reason: String(reason || "dead") });
            this.metrics.inc("mailer_dropped_total", { reason: String(reason || "dead") });
            this._jobProvider.delete(jobId);
        });
        this._queue.on("provider-limit", (name, info) => {
            this.emit("limit", { provider: name, waitMs: Number(info && info.waitMs) | 0 });
        });

        // expose a simple plugin & hooks surface
        this._hooks = Object.create(null);
    }

    // ----------------- Public API -----------------
    use(name, providerInstance) {
        if (!name || typeof name !== "string") return this;
        this._providers[name] = providerInstance;
        // attach provider view engine if available
        if (this._viewEngine && typeof providerInstance.views === "function") {
            try {
                providerInstance.views(this._viewEngine);
            } catch (_) {}
        }
        // forward normalized status events
        if (providerInstance && typeof providerInstance.on === "function") {
            providerInstance.on("status", (evt) => {
                this.metrics.inc("mailer_status_total", { type: String((evt && evt.type) || "unknown") });
                this.emit("status", evt);
            });
        }
        this._router.use(name, providerInstance);
        return this;
    }

    route(fn) {
        this._router.route(fn);
        return this;
    }
    limits(map) {
        this._limits = Object.assign(this._limits, map || {});
        return this;
    }
    weights(map) {
        this._router.weights(map || {});
        return this;
    }

    pause(name) {
        this._router.pause(name);
        return this;
    }
    resume(name) {
        this._router.resume(name);
        return this;
    }

    health() {
        const q = this._queue.stats();
        const r = this._router.snapshot();
        return {
            queue: q,
            router: r,
            deliverability: { enabled: !!this._deliverability },
            suppression: { enabled: !!this._suppression },
        };
    }

    message() {
        return new MailMessage(this._defaults);
    }

    suppression(store) {
        this._suppression = store || null;
        if (this._deliverability) this._deliverability.suppression = this._suppression;
        return this;
    }

    deliverability(managerOrOptions) {
        if (managerOrOptions && typeof managerOrOptions.prepare === "function") {
            this._deliverability = managerOrOptions;
        } else {
            this._deliverability = new DeliverabilityManager(Object.assign({}, managerOrOptions || {}, {
                suppression: this._suppression,
                metrics: this.metrics,
                logger: this.logger,
            }));
        }
        return this;
    }

    tenant(name, defaults = {}) {
        return new TenantMailContext(this, name, { defaults });
    }

    async send(msgOrBuilder, cfg) {
        cfg = cfg || {};
        const message = msgOrBuilder && typeof msgOrBuilder.toJSON === "function" ? msgOrBuilder.toJSON() : Object.assign({}, this._defaults, msgOrBuilder || {});

        if (this._deliverability && typeof this._deliverability.prepare === "function") {
            const prepared = await this._deliverability.prepare(message, cfg);
            if (prepared && prepared.classification) {
                cfg = Object.assign({}, cfg, {
                    kind: cfg.kind || prepared.classification.kind,
                    tenant: cfg.tenant || prepared.classification.tenant,
                    priority: cfg.priority || prepared.classification.priority,
                });
            }
            if (prepared && Array.isArray(prepared.warnings) && prepared.warnings.length) {
                this.emit("deliverability-warning", { warnings: prepared.warnings, message });
            }
        }

        const ctx = this._routeCtxOf(message, cfg);

        // Lightweight policy: refill token buckets (1 Hz)
        this._refillBuckets();

        // Tenant/domain caps → scheduleIn if needed (fairness without blocking)
        const scheduleIn = this._reserveTokens(ctx);
        const opts = Object.assign({}, cfg || {}, { scheduleIn });

        // idempotency (derive if absent; providers also compute inside) :contentReference[oaicite:12]{index=12}
        if (!message.idempotencyKey && Hash && typeof Hash === "function") {
            try {
                const h = new Hash();
                message.idempotencyKey = h.idempotencyKey({
                    from: { address: message.from },
                    to: Array.isArray(message.to) ? message.to.map((s) => ({ address: String(s) })) : [],
                    cc: Array.isArray(message.cc) ? message.cc.map((s) => ({ address: String(s) })) : [],
                    bcc: Array.isArray(message.bcc) ? message.bcc.map((s) => ({ address: String(s) })) : [],
                    subject: message.subject || "",
                    text: message.text || "",
                    html: message.html || "",
                    attachments: Array.isArray(message.attachments) ? message.attachments.map((a) => ({ filename: (a && a.filename) || "" })) : [],
                    view: message.view || null,
                    subjectView: message.subjectView || null,
                    markdown: message.markdown || null,
                    markdownView: message.markdownView || null,
                });
            } catch (_) {}
        }

        // Resolve chain now so queue (patched) can use per-job failover
        const chain = this._router.resolveChain(ctx);
        opts.failover = chain.slice(0);

        // Submit to queue
        return await this._queue.enqueue(message, opts);
    }

    async sendBatch(messages, cfg) {
        const arr = Array.isArray(messages) ? messages : [];
        const limit = (cfg && cfg.concurrency | 0) || 8;
        const out = new Array(arr.length);
        let i = 0,
            active = 0;

        return await new Promise((resolve) => {
            const next = () => {
                if (i >= arr.length && active === 0) return resolve(out);
                while (active < limit && i < arr.length) {
                    const ix = i++;
                    active++;
                    this.send(arr[ix], cfg)
                        .then((r) => {
                            out[ix] = r;
                            active--;
                            next();
                        })
                        .catch((e) => {
                            out[ix] = { error: e && e.message ? e.message : String(e) };
                            active--;
                            next();
                        });
                }
            };
            next();
        });
    }

    preview(message, providerKey) {
        // Optional utility: ask a specific provider to build MIME & bytes before queuing.
        const p = providerKey && this._providers[providerKey] ? this._providers[providerKey] : null;
        if (!p || typeof p.preview !== "function") throw new Error("NoPreviewProvider");
        return p.preview(message);
    }

    hooks(h) {
        if (h && typeof h === "object") for (const k of Object.keys(h)) this._hooks[k] = typeof h[k] === "function" ? h[k] : this._hooks[k];
        return this;
    }

    // --------------- internals ---------------
    _routeCtxOf(message, cfg) {
        const to = [].concat(message.to || [], message.cc || [], message.bcc || []);
        const first = String(Array.isArray(to) && to.length ? to[0] : "").trim();
        const domain = first && first.indexOf("@") !== -1 ? first.split("@")[1] : "";
        const kind = Array.isArray(message.tags) && message.tags.length ? String(message.tags[0]) : cfg && cfg.kind ? String(cfg.kind) : "default";
        const size = ((message.text && message.text.length) || 0) + ((message.html && message.html.length) || 0);
        const tenant = (cfg && cfg.tenant) || "default";
        return { tenant, domain, tags: message.tags || [], kind, size };
    }

    _refillBuckets() {
        const now = Date.now();
        if (now - this._lastRefill < 1000) return;
        this._lastRefill = now;

        // tenant
        const tCfg = this._limits.perTenant || {};
        const tRate = tCfg.sendPerSec | 0 || 0;
        if (tRate > 0) {
            for (const [k, v] of this._tokens.tenant) {
                v.tokens = Math.min(tRate, (v.tokens | 0) + tRate);
            }
        }
        // domain
        for (const [dom, lim] of Object.entries(this._limits.perDomain || {})) {
            const rate = (lim && lim.sendPerSec | 0) || 0;
            if (rate <= 0) continue;
            const cur = this._tokens.domain.get(dom) || { tokens: rate };
            cur.tokens = Math.min(rate, (cur.tokens | 0) + rate);
            this._tokens.domain.set(dom, cur);
        }
    }

    _reserveTokens(ctx) {
        let delay = 0;
        // tenant
        const tCfg = this._limits.perTenant || {};
        const tRate = tCfg.sendPerSec | 0 || 0;
        if (tRate > 0) {
            const ent = this._tokens.tenant.get(ctx.tenant) || { tokens: tRate };
            if ((ent.tokens | 0) <= 0) delay = Math.max(delay, 1000);
            else ent.tokens--;
            this._tokens.tenant.set(ctx.tenant, ent);
        }
        // domain
        const dCfg = (this._limits.perDomain || {})[ctx.domain];
        if (dCfg && (dCfg.sendPerSec | 0) > 0) {
            const rate = dCfg.sendPerSec | 0;
            const ent = this._tokens.domain.get(ctx.domain) || { tokens: rate };
            if ((ent.tokens | 0) <= 0) delay = Math.max(delay, 1000);
            else ent.tokens--;
            this._tokens.domain.set(ctx.domain, ent);
        }
        return delay;
    }
}

/**
 * Chainable message builder (fluent DX).
 */
class MailMessage {
    constructor(def) {
        this._ = Object.assign({ headers: {} }, def || {});
    }
    from(v) {
        this._.from = String(v);
        return this;
    }
    sender(v) {
        this._.sender = String(v);
        return this;
    }
    replyTo(v) {
        this._.replyTo = String(v);
        return this;
    }
    to() {
        this._.to = (this._.to || []).concat([].slice.call(arguments).flat().map(String));
        return this;
    }
    cc() {
        this._.cc = (this._.cc || []).concat([].slice.call(arguments).flat().map(String));
        return this;
    }
    bcc() {
        this._.bcc = (this._.bcc || []).concat([].slice.call(arguments).flat().map(String));
        return this;
    }
    subject(v) {
        this._.subject = String(v);
        return this;
    }
    text(v) {
        this._.text = String(v);
        return this;
    }
    html(v) {
        this._.html = String(v);
        return this;
    }
    view(name, data) {
        this._.view = typeof name === "string" ? { name, data: data || {} } : name;
        return this;
    }
    subjectView(name, data) {
        this._.subjectView = { name: String(name), data: data || {} };
        return this;
    }
    markdown(vOrName, data) {
        if (typeof vOrName === "string" && /^[A-Za-z0-9._\-\/]+$/.test(vOrName)) this._.markdownView = { name: vOrName, data: data || {} };
        else this._.markdown = String(vOrName || "");
        return this;
    }
    tags() {
        this._.tags = (this._.tags || []).concat([].slice.call(arguments).flat().map(String));
        return this;
    }
    metadata(obj) {
        this._.metadata = Object.assign(this._.metadata || {}, obj || {});
        return this;
    }
    attachFile(path, opt) {
        this._.attachments = (this._.attachments || []).concat([{ filename: (opt && opt.filename) || undefined, path, contentType: opt && opt.contentType }]);
        return this;
    }
    attach(name, content, contentType, extra) {
        this._.attachments = (this._.attachments || []).concat([{ filename: name, content, contentType, cid: extra && extra.cid }]);
        return this;
    }
    header(k, v) {
        this._.headers = Object.assign(this._.headers || {}, { [String(k)]: String(v) });
        return this;
    }
    priority(p) {
        this._.priority = p === "high" || p === "low" ? p : "normal";
        return this;
    }
    scheduleAt(ts) {
        this._.scheduleAt = ts instanceof Date ? ts.getTime() : ts | 0;
        return this;
    }
    idempotency(key) {
        this._.idempotencyKey = String(key);
        return this;
    }
    toJSON() {
        return Object.assign({}, this._);
    }
}

module.exports = Mailer;


