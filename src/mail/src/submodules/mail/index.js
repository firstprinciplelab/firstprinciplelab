"use strict";
// src/submodules/mail/index.js

const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");

class Mail extends EventEmitter {
    constructor({ providers = {}, defaultProvider = null, queue = null, hooks = {} } = {}) {
        super();
        this._providers = Object.assign({}, providers);
        this._defaultProvider = defaultProvider || Object.keys(this._providers)[0] || null;
        this._queue = queue || null;
        this._hooks = hooks || {};
        this._policy = "failover"; // failover|roundRobin|latencyWeighted|costWeighted|smart
        this._hedge = null; // { afterMs, to }
        this._sandbox = false;
        this._msg = {
            headers: Object.create(null),
            attachments: [],
            tags: [],
            metadata: {},
            priority: "normal",
        };

        this._hedge = null; // { afterMs, to }
        this._sandbox = false;
        this._msg = {
            headers: Object.create(null),
            attachments: [],
            tags: [],
            metadata: {},
            priority: "normal",
        };
        this._rr = { ix: 0 }; // round-robin cursor (for providerPolicy('roundRobin'))
    }

    // ---- static factories ----
    static create(o) {
        return new Mail(o);
    }

    static with({ providers, defaultProvider, queue }) {
        return new Mail({ providers, defaultProvider, queue });
    }

    // ---- fluent chainers (DX) ----
    provider(name) {
        this._defaultProvider = String(name);
        return this;
    }
    providers(map) {
        Object.assign(this._providers, map || {});
        return this;
    }

      using(name) {
        // alias for DX: Email.using('mailgun').from(...).send()
        return this.provider(name);
    }
    providerPolicy(p) {
        this._policy = String(p || "failover");
        return this;
    }
    hedge(o) {
        this._hedge = o && typeof o === "object" ? Object.assign({}, o) : null;
        return this;
    }
    sandbox(b) {
        this._sandbox = b === true;
        return this;
    }

    from(addr, name) {
        this._msg.from = name ? `${name} <${addr}>` : addr;
        return this;
    }
    sender(addr) {
        this._msg.sender = addr;
        return this;
    }
    replyTo(addr) {
        this._msg.replyTo = addr;
        return this;
    }

    to(v, info) {
        return this._pushAddr("to", v, info);
    }
    cc(v, info) {
        return this._pushAddr("cc", v, info);
    }
    bcc(v, info) {
        return this._pushAddr("bcc", v, info);
    }
    subject(v) {
        this._msg.subject = String(v || "");
        return this;
    }
    text(v) {
        this._msg.text = String(v || "");
        return this;
    }
    html(v) {
        this._msg.html = String(v || "");
        return this;
    }

    template(name, data) {
        this._msg.view = { name: String(name), data: Object.assign({}, data || {}) };
        return this;
    }
    view(name, data) {
        this._msg.view = { name: String(name), data: Object.assign({}, data || {}) };
        return this;
    }

    views(engine) {
        // Fan-out the same engine to all configured providers (Provider.views(...))
        for (const name of Object.keys(this._providers)) {
            const p = this._providers[name];
            if (p && typeof p.views === "function") {
                try {
                    p.views(engine);
                } catch {}
            }
        }
        return this;
    }
    viewEngine(engine) {
        return this.views(engine);
    } // alias
    subjectView(name, data) {
        this._msg.subject = { view: String(name), data: Object.assign({}, data || {}) };
        return this;
    }
    markdown(viewOrText, data) {
        if (typeof data === "object" || /^[A-Za-z0-9._\-\/]+$/.test(String(viewOrText))) {
            this._msg.markdownView = { name: String(viewOrText), data: Object.assign({}, data || {}) };
        } else {
            this._msg.markdown = String(viewOrText || "");
        }
        return this;
    }

    list(o) {
        // o: { unsubscribeMailto?, unsubscribeUrl?, post? }
        this._msg.list = Object.assign({}, this._msg.list || {}, o || {});
        return this;
    }
    listUnsubscribe(addrOrUrl, url, post) {
        // Convenience: listUnsubscribe('unsubscribe@acme.com') or ('mailto:unsubscribe@..') or (null,'https://...')
        const l = Object.assign({}, this._msg.list || {});
        if (addrOrUrl) {
            const s = String(addrOrUrl);
            if (/^mailto:/i.test(s)) l.unsubscribeMailto = s.replace(/^mailto:/i, "");
            else if (/@/.test(s)) l.unsubscribeMailto = s;
            else l.unsubscribeUrl = s;
        }
        if (url) l.unsubscribeUrl = String(url);
        if (post) l.post = String(post); // e.g. "List-Unsubscribe=One-Click"
        this._msg.list = l;
        return this;
    }

    scheduleAt(ts) {
        const n = ts instanceof Date ? ts.getTime() : Math.floor(Number(ts));
        this._msg.scheduleAt = Number.isFinite(n) ? n : 0;
        return this;
    }

    header(k, v) {
        this._msg.headers[k] = String(v);
        return this;
    }
    tag(v) {
        if (Array.isArray(v)) this._msg.tags = this._msg.tags.concat(v);
        else this._msg.tags.push(v);
        return this;
    }
    metadata(obj) {
        Object.assign(this._msg.metadata, obj || {});
        return this;
    }

    attachStream(filename, stream, contentType, opts) {
        this._msg.attachments.push({ filename: String(filename), stream, contentType: contentType || "application/octet-stream", cid: opts && opts.cid ? String(opts.cid) : null, inline: !!(opts && opts.cid) });
        return this;
    }
    attachFile(filePath, contentType, opts) {
        const stream = fs.createReadStream(String(filePath));
        const filename = path.basename(String(filePath));
        return this.attachStream(filename, stream, contentType, opts);
    }

    priority(p) {
        this._msg.priority = p === "high" || p === "low" ? p : "normal";
        return this;
    }
    scheduleAt(ts) {
        this._msg.scheduleAt = ts instanceof Date ? ts.getTime() : Number(ts) | 0;
        return this;
    }
    idempotencyKey(k) {
        this._msg.idempotencyKey = String(k);
        return this;
    }

    hooks(h) {
        Object.assign(this._hooks, h || {});
        return this;
    }
    use(plugin, opts) {
        if (typeof plugin === "function")
            try {
                plugin(this, opts || {});
            } catch {}
        return this;
    }

    // ---- high-level ops ----
    async send(cfg = {}) {
        const message = this._materialize();
        if (typeof this._hooks.beforeValidate === "function") await this._hooks.beforeValidate({ message });
        // choose provider according to policy

        const provider = this._pickProvider(cfg);
        if (!provider) throw new Error("ProviderNotConfigured");

        // honor sandbox if a 'debug' provider is present
        const primary = this._sandbox && this._providers.debug ? this._providers.debug : provider;

        // queue shortcut
        if (cfg.queue === true && this._queue) return await this.queue(cfg);

        // Hedging (optional): start secondary after afterMs if primary hasn’t resolved.
        const hedgeCfg = this._hedge && typeof this._hedge === "object" ? this._hedge : null;
        if (!hedgeCfg || (hedgeCfg.afterMs | 0) <= 0) {
            const res = await primary.send(message, { meta: cfg.meta, signal: cfg.signal });
            if (typeof this._hooks.afterSend === "function") await this._hooks.afterSend({ message, result: res });
            return res;
        }

        // pick secondary (by name or via next provider)
        const secondary = typeof hedgeCfg.to === "string" ? this._providers[hedgeCfg.to] || null : this._nextProviderAfter(primary) || null;

        if (!secondary || secondary === primary) {
            const res = await primary.send(message, { meta: cfg.meta, signal: cfg.signal });
            if (typeof this._hooks.afterSend === "function") await this._hooks.afterSend({ message, result: res });
            return res;
        }

        const AC = globalThis.AbortController;
        if (typeof AC !== "function") throw new Error("AbortControllerUnavailable");
        const ac1 = new AC();
        const ac2 = new AC();

        const p1 = primary.send(message, { meta: cfg.meta, signal: ac1.signal });
        let timer = null;
        let p2 = null;

        const startHedge = () => {
            if (p2) return;
            p2 = secondary.send(message, { meta: cfg.meta, signal: ac2.signal });
        };

        // fire the hedge after the configured delay (if still pending)
        timer = setTimeout(startHedge, hedgeCfg.afterMs | 0);

        const first = await Promise.race([
            p1.then((r) => ({ r, who: "primary" })),
            (async () => {
                await new Promise((r) => setTimeout(r, (hedgeCfg.afterMs | 0) + 1));
                if (!p2) startHedge();
                return p2.then((r) => ({ r, who: "secondary" }));
            })(),
        ]).finally(() => {
            if (timer) clearTimeout(timer);
        });

        // cancel the loser if still in flight
        if (first.who === "primary") ac2.abort();
        else ac1.abort();

        if (typeof this._hooks.afterSend === "function") await this._hooks.afterSend({ message, result: first.r });
        return first.r;

       
    }

    async preview() {
        const provider = this._providers[this._defaultProvider] || this._providers.debug || this._providers.smtp || null;
        if (!provider) throw new Error("ProviderNotConfigured");
        const message = this._materialize();
        return await provider.preview(message);
    }

    async queue(cfg = {}) {
        if (!this._queue) throw new Error("QueueNotConfigured");
        const message = this._materialize();
        if (typeof this._hooks.beforeQueue === "function") await this._hooks.beforeQueue({ normalized: message });
        const job = await this._queue.enqueue(
            message,
            Object.assign({}, cfg, {
                idempotencyKey: message.idempotencyKey,
                scheduleAt: message.scheduleAt,
                priority: message.priority,
            })
        );
        if (typeof this._hooks.afterQueue === "function") await this._hooks.afterQueue({ job });
        return job;
    }

    async bulk(items, cfg = {}) {
        const provider = this._providers[this._defaultProvider];
        if (!provider || typeof provider.sendBatch !== "function") {
            // fan-out through base send()
            const results = new Array(items.length);
            for (let i = 0; i < items.length; i++) {
                // eslint-disable-next-line no-await-in-loop
                results[i] = await Mail.create({ providers: this._providers, defaultProvider: this._defaultProvider, queue: this._queue })
                    .from(this._msg.from)
                    .subject(this._msg.subject)
                    .template(this._msg?.view?.name || "", Object.assign({}, this._msg?.view?.data, items[i].data || {}))
                    .to(items[i].to)
                    .headers(Object.assign({}, this._msg.headers, items[i].headers || {}))
                    .send(cfg);
                if ((i & 31) === 31) await new Promise((r) => setImmediate(r));
            }
            return results;
        }
        // provider-optimized batch path
        const base = this._materialize();
        const msgs = items.map((it) =>
            Object.assign({}, base, { to: it.to, headers: Object.assign({}, base.headers, it.headers || {}), view: base.view ? { name: base.view.name, data: Object.assign({}, base.view.data, it.data || {}) } : null })
        );
        return await provider.sendBatch(msgs, cfg);
    }

    // ---- helpers ----
    headers(obj) {
        for (const k of Object.keys(obj || {})) this.header(k, obj[k]);
        return this;
    }
    _pushAddr(field, val, info) {
        if (!this._msg[field]) this._msg[field] = [];
        if (Array.isArray(val)) this._msg[field] = this._msg[field].concat(val);
        else if (typeof val === "string") this._msg[field].push(info && info.name ? `${info.name} <${val}>` : val);
        else if (val && typeof val === "object" && val.address) this._msg[field].push(val.name ? `${val.name} <${val.address}>` : val.address);
        return this;
    }
    _materialize() {
        return Object.assign({}, this._msg);
    }
    // === BEGIN MODIFIED @ file: src/submodules/mail/index.js, replace the entire method: _pickProvider(_cfg) { ... } ===
    _pickProvider(cfg) {
        // explicit override
        if (cfg && cfg.provider && this._providers[cfg.provider]) return this._providers[cfg.provider];

        const names = Object.keys(this._providers);
        if (names.length === 0) return null;

        const def = this._providers[this._defaultProvider] || null;
        const policy = String(this._policy || "failover");

        if (policy === "roundRobin") {
            const n = names.length;
            const ix = (this._rr.ix | 0) % n;
            this._rr.ix = (ix + 1) % n;
            return this._providers[names[ix]];
        }

        if (policy === "smart") {
            // pick least busy (inflight, then queueDepth); fall back to default
            let best = def,
                bestScore = Number.POSITIVE_INFINITY;
            for (const nm of names) {
                const p = this._providers[nm];
                if (!p || typeof p.stats !== "function") continue;
                const s = p.stats(); // { inflight, queueDepth, ... }
                const score = (s.inflight | 0) * 1000 + (s.queueDepth | 0);
                if (score < bestScore) {
                    best = p;
                    bestScore = score;
                }
            }
            return best || def;
        }

        // default failover policy: prefer configured default
        return def || this._providers[names[0]];
    }
   

    _nextProviderAfter(p) {
        const names = Object.keys(this._providers);
        if (names.length <= 1) return null;
        const curName = names.find((n) => this._providers[n] === p);
        const i = curName ? names.indexOf(curName) : -1;
        const next = i >= 0 ? names[(i + 1) % names.length] : names[0];
        return this._providers[next] || null;
    }
}

module.exports = Mail;


