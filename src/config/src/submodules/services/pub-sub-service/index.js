"use strict";
import EventEmitter from "events";
import crypto from "crypto";
import Router from "./router/index.js";
import Mailbox from "./mailbox/index.js";
import ReplayCache from "./replay/index.js";
import HookManager from "./hooks/index.js";
import InMemoryAdapter from "./adapters/in-memory/index.js";
import { OverflowError, TimeoutError, AbortedError } from "./errors/index.js";


// src/submodules/services/pub-sub-service/index.js
// moved import for EventEmitter// moved import for crypto// moved import for Router// moved import for Mailbox// moved import for ReplayCache// moved import for HookManager// moved import for { OverflowError, TimeoutError, AbortedError }
// moved import for InMemoryAdapter

function monotonicNow() {
    const t = process.hrtime.bigint();
    return Number(t / 1000000n); // ms
}

function clamp(n, lo, hi) {
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
}

function toSha256Hex(data) {
    const h = crypto.createHash("sha256");
    h.update(data);
    return h.digest("hex");
}

function nonceHex() {
    return crypto.randomBytes(16).toString("hex"); // 128-bit
}

function isRegExp(x) {
    return Object.prototype.toString.call(x) === "[object RegExp]";
}

class PubSubService extends EventEmitter {
    constructor(opts) {
        super();

        const o = opts || {};
        this._closed = false;

        // core caps & policies
        this.mailboxSize = typeof o.mailboxSize === "number" && o.mailboxSize > 0 ? o.mailboxSize | 0 : 256;
        this.overflowPolicy = typeof o.overflowPolicy === "string" ? o.overflowPolicy : "drop-new";
        this.batchMax = typeof o.batchMax === "number" && o.batchMax > 0 ? o.batchMax | 0 : 32;

        this.maxMessageBytes = typeof o.maxMessageBytes === "number" && o.maxMessageBytes > 0 ? o.maxMessageBytes | 0 : 0; // 0 => disabled
        this.maxSubscribers = typeof o.maxSubscribers === "number" && o.maxSubscribers > 0 ? o.maxSubscribers | 0 : 0;

        // security gate
        this._allow = Array.isArray(o.allow) ? o.allow.slice(0) : null;
        this._deny = Array.isArray(o.deny) ? o.deny.slice(0) : null;
        this._redact =
            typeof o.redact === "function"
                ? o.redact
                : function passthrough(x) {
                      return x;
                  };

        // replay cache
        const replayOpts = o.replay || {};
        const replaySize = typeof replayOpts.perTopic === "number" ? replayOpts.perTopic : replayOpts.size;
        const replayTtl = typeof replayOpts.ttlMs === "number" ? replayOpts.ttlMs : replayOpts.time;
        this._replay = new ReplayCache({ size: replaySize || 0, ttlMs: replayTtl || 0 });

        // router and state
        this._router = new Router();
        this._subs = new Map(); // id -> { ...sub }
        this._subSeq = 0;

        // per-subscriber mailboxes
        // created per subscription

        // adapters
        this._adapters = [];
        const incoming = Array.isArray(o.adapters) ? o.adapters : [];
        // Always include in-memory adapter first
        this.use(InMemoryAdapter);

        for (let i = 0; i < incoming.length; i += 1) {
            this.use(incoming[i]);
        }

        // hooks/plugins
        this._hooks = new HookManager();
        if (o.hooks && typeof o.hooks === "object") {
            const keys = Object.keys(o.hooks);
            for (let i = 0; i < keys.length; i += 1) {
                this.hooks({ [keys[i]]: o.hooks[keys[i]] });
            }
        }

        // metrics
        this._metrics = {
            ps_publish_total: new Map(), // topic -> count
            ps_deliver_total: new Map(), // topic -> count
            ps_drop_total: new Map(), // reason -> count
            ps_mailbox_size: new Map(), // sid -> size
            ps_retries_total: 0,
            ps_subscriptions_total: 0,
            ps_errors_total: new Map(), // code -> count
            latencies: new Uint32Array(256),
            latIdx: 0,
        };

        // dedupe window for cross-boundary adapters
        this._seenIds = new Set();
        this._seenOrder = [];
        this._dedupeMax = typeof o.dedupeMax === "number" && o.dedupeMax > 0 ? o.dedupeMax | 0 : 8192;
    }

    // =============== Helpers ===============

    _inc(map, key, inc) {
        const cur = map.get(key) || 0;
        map.set(key, cur + (inc || 1));
    }

    _recordLatency(ms) {
        const v = clamp(ms | 0, 0, 0xffffffff);
        this._metrics.latencies[this._metrics.latIdx] = v;
        this._metrics.latIdx = (this._metrics.latIdx + 1) & (this._metrics.latencies.length - 1);
    }

    _compileAllowDeny(list) {
        if (!list) return null;
        const compiled = [];
        for (let i = 0; i < list.length; i += 1) {
            const v = list[i];
            if (typeof v === "string") {
                // treat as simple prefix or glob (reuse router compiler)
                compiled.push({ type: "string", value: v });
            } else if (isRegExp(v) === true) {
                compiled.push({ type: "regexp", value: v });
            }
        }
        return compiled.length > 0 ? compiled : null;
    }

    _allowList() {
        if (!this.__allowCompiled) {
            this.__allowCompiled = this._compileAllowDeny(this._allow);
        }
        return this.__allowCompiled;
    }

    _denyList() {
        if (!this.__denyCompiled) {
            this.__denyCompiled = this._compileAllowDeny(this._deny);
        }
        return this.__denyCompiled;
    }

    _topicAllowed(topic) {
        const allow = this._allowList();
        const deny = this._denyList();

        if (deny) {
            for (let i = 0; i < deny.length; i += 1) {
                const d = deny[i];
                if (d.type === "regexp" && d.value.test(topic) === true) return false;
                if (d.type === "string" && topic.indexOf(d.value) === 0) return false;
            }
        }
        if (allow) {
            for (let i = 0; i < allow.length; i += 1) {
                const a = allow[i];
                if (a.type === "regexp" && a.value.test(topic) === true) return true;
                if (a.type === "string" && topic.indexOf(a.value) === 0) return true;
            }
            return false; // allowed list present but none matched
        }
        return true;
    }

    _dedupe(id) {
        if (this._seenIds.has(id) === true) {
            return false;
        }
        this._seenIds.add(id);
        this._seenOrder.push(id);
        if (this._seenOrder.length > this._dedupeMax) {
            const old = this._seenOrder.shift();
            this._seenIds.delete(old);
        }
        return true;
    }

    _envelope(topic, payload, opts) {
        const metaIn = opts && typeof opts.meta === "object" ? opts.meta : null;
        const nonce = opts && typeof opts.id === "string" ? "" : nonceHex();
        const ts = Date.now();
        let id = null;

        // Size cap (optional)
        if (this.maxMessageBytes > 0) {
            let size = 0;
            if (typeof payload === "string") {
                size = Buffer.byteLength(payload, "utf8");
            } else if (Buffer.isBuffer(payload) === true) {
                size = payload.length;
            } else {
                // JSON stringify is heavier; only do if cap enabled
                try {
                    size = Buffer.byteLength(JSON.stringify(payload), "utf8");
                } catch (e) {
                    size = 0;
                }
            }
            if (size > this.maxMessageBytes) {
                throw new PolicyViolationError("Message exceeds maxMessageBytes", { size: size, cap: this.maxMessageBytes });
            }
        }

        if (opts && typeof opts.id === "string") {
            id = opts.id;
        } else {
            // id = sha256(topic + json(payload) + json(meta) + nonce + ts)
            let pstr = "";
            try {
                pstr = typeof payload === "string" ? payload : JSON.stringify(payload);
            } catch (e) {
                pstr = "";
            }
            let mstr = "";
            try {
                mstr = metaIn ? JSON.stringify(metaIn) : "";
            } catch (e) {
                mstr = "";
            }
            id = toSha256Hex(topic + "|" + pstr + "|" + mstr + "|" + nonce + "|" + String(ts));
        }

        const qos = opts && typeof opts.qos === "string" ? opts.qos : "at-most-once";
        return {
            id: id,
            ts: ts,
            topic: topic,
            payload: payload,
            qos: qos,
            meta: metaIn || null,
            attempt: 0,
        };
    }

    _enqueueToSub(sub, envelope, params, isReplay) {
        const ctx = { subId: sub.id, topic: envelope.topic, isReplay: isReplay === true };
        if (this._hooks.isEmpty() === false) {
            this._hooks.run("beforeEnqueue", { subId: sub.id, topic: envelope.topic, envelope: envelope, params: params });
        }

        if (typeof sub.filter === "function") {
            try {
                const ok = sub.filter(envelope);
                if (ok === false) {
                    return { enqueued: false, reason: "filtered" };
                }
            } catch (e) {
                // filter threw; treat as not passed
                return { enqueued: false, reason: "filter-error" };
            }
        }

        const r = sub.mailbox.enqueue({ envelope: envelope, params: params });
        this._metrics.ps_mailbox_size.set(sub.id, sub.mailbox.getSize());

        if (r.ok === false) {
            this._inc(this._metrics.ps_drop_total, r.reason || "overflow", 1);
            if (this._hooks.isEmpty() === false) {
                this._hooks.run("onDrop", { subId: sub.id, topic: envelope.topic, reason: r.reason, envelope: envelope });
            }
            return { enqueued: false, reason: r.reason };
        }

        if (this._hooks.isEmpty() === false) {
            this._hooks.run("afterEnqueue", { subId: sub.id, topic: envelope.topic, envelope: envelope, params: params });
        }

        if (sub.scheduled === false) {
            sub.scheduled = true;
            const self = this;
            queueMicrotask(function scheduleDrain() {
                self._drain(sub);
            });
        }

        return { enqueued: true, reason: null };
    }

    _deliverOne(sub, msg) {
        const start = monotonicNow();
        const envelope = msg.envelope;
        const params = msg.params || [];
        const self = this;

        const ctx = {
            topic: envelope.topic,
            params: params,
            sid: sub.id,
            bus: this,
            meta: envelope.meta,
            attempt: envelope.attempt,
            reply: function reply(payload) {
                if (envelope.meta && typeof envelope.meta.replyTo === "string") {
                    try {
                        self.publish(envelope.meta.replyTo, payload, { qos: "at-most-once" });
                    } catch (e) {}
                }
            },
        };

        if (this._hooks.isEmpty() === false) {
            this._hooks.run("beforeDeliver", { subId: sub.id, topic: envelope.topic, envelope: envelope, params: params });
        }

        let result;
        try {
            // Handler can be sync or async; we do not await inline to keep loop responsive.
            result = sub.handler(envelope.payload, ctx);
        } catch (err) {
            // failure path (sync throw)
            this._handleDeliveryFailure(sub, envelope, err);
            this._recordLatency(monotonicNow() - start);
            return;
        }

        // If promise-like, attach then/catch for QoS handling
        if (result && typeof result.then === "function" && typeof result.catch === "function") {
            result
                .then(() => {
                    this._metrics.ps_deliver_total.set(envelope.topic, (this._metrics.ps_deliver_total.get(envelope.topic) || 0) + 1);
                    this._recordLatency(monotonicNow() - start);
                    if (this._hooks.isEmpty() === false) {
                        this._hooks.run("afterDeliver", { subId: sub.id, topic: envelope.topic, envelope: envelope, params: params });
                    }
                })
                .catch((err) => {
                    this._handleDeliveryFailure(sub, envelope, err);
                    this._recordLatency(monotonicNow() - start);
                });
            return;
        }

        // success (sync)
        this._metrics.ps_deliver_total.set(envelope.topic, (this._metrics.ps_deliver_total.get(envelope.topic) || 0) + 1);
        this._recordLatency(monotonicNow() - start);
        if (this._hooks.isEmpty() === false) {
            this._hooks.run("afterDeliver", { subId: sub.id, topic: envelope.topic, envelope: envelope, params: params });
        }
    }

    _handleDeliveryFailure(sub, envelope, err) {
        if (envelope.qos === "at-least-once") {
            const maxRetries = sub.retry && typeof sub.retry.max === "number" && sub.retry.max >= 0 ? sub.retry.max | 0 : 5;
            const base = sub.retry && typeof sub.retry.baseMs === "number" && sub.retry.baseMs >= 0 ? sub.retry.baseMs | 0 : 10;
            if (envelope.attempt < maxRetries) {
                envelope.attempt += 1;
                const delay = base * (1 << (envelope.attempt - 1));
                const self = this;
                if (this._hooks.isEmpty() === false) {
                    this._hooks.run("onRetry", { subId: sub.id, topic: envelope.topic, attempt: envelope.attempt, delayMs: delay, envelope: envelope, error: err });
                }
                this._metrics.ps_retries_total += 1;
                setTimeout(function requeue() {
                    // Re-enqueue only to this subscriber to preserve local ordering semantics best-effort
                    self._enqueueToSub(sub, envelope, [], false);
                }, delay);
                return;
            }
        }
        // At-most-once or retries exhausted; emit error
        this._inc(this._metrics.ps_errors_total, err && err.code ? err.code : "deliver", 1);
        try {
            this.emit("error", err);
        } catch (e) {}
    }

    _drain(sub) {
        // Drain in batches, then yield
        const batch = sub.mailbox.takeBatch(this.batchMax);
        if (batch.length > 0) {
            for (let i = 0; i < batch.length; i += 1) {
                this._deliverOne(sub, batch[i]);
            }
        }
        if (sub.mailbox.getSize() > 0) {
            const self = this;
            queueMicrotask(function again() {
                self._drain(sub);
            });
        } else {
            sub.scheduled = false;
        }
    }

    _routeLocal(envelope) {
        // replay cache
        this._replay.push(envelope.topic, envelope);

        // route to matching subs
        const matches = this._router.find(envelope.topic);
        for (let i = 0; i < matches.length; i += 1) {
            this._enqueueToSub(matches[i].sub, envelope, matches[i].params, false);
        }
    }

    _routeExternal(envelope, adapterName) {
        // dedupe id
        if (this._dedupe(envelope.id) === false) {
            return;
        }
        this._routeLocal(envelope);
    }

    // =============== Public API ===============

    publish(topic, payload, opts) {
        if (this._closed === true) {
            throw new Error("PubSubService is closed");
        }
        if (this._router.isValidTopic(topic) === false) {
            throw new PolicyViolationError("Invalid topic", { topic: topic });
        }
        if (this._topicAllowed(topic) === false) {
            throw new PolicyViolationError("Topic not allowed", { topic: topic });
        }

        const envelope = this._envelope(topic, payload, opts || null);
        if (this._hooks.isEmpty() === false) {
            this._hooks.run("beforePublish", { topic: topic, envelope: envelope, redacted: this._redact(envelope.payload) });
        }

        // local route first
        this._routeLocal(envelope);

        // fan out to adapters (cross-boundary)
        for (let i = 0; i < this._adapters.length; i += 1) {
            try {
                this._adapters[i].publish(envelope);
            } catch (e) {}
        }

        if (this._hooks.isEmpty() === false) {
            this._hooks.run("afterPublish", { topic: topic, envelope: envelope });
        }
        this._inc(this._metrics.ps_publish_total, topic, 1);

        return envelope.id;
    }

    subscribe(pattern, handler, opts) {
        if (this._closed === true) {
            throw new Error("PubSubService is closed");
        }
        const o = opts || {};
        const id = "s" + ++this._subSeq;
        const matcher = this._router.compile(pattern);
        const policy = typeof o.overflowPolicy === "string" ? o.overflowPolicy : this.overflowPolicy;
        const mailbox = new Mailbox(typeof o.mailboxSize === "number" ? o.mailboxSize | 0 : this.mailboxSize, policy);
        const sub = {
            id: id,
            pattern: pattern,
            matcher: matcher,
            handler: handler,
            filter: typeof o.filter === "function" ? o.filter : null,
            mailbox: mailbox,
            scheduled: false,
            retry: typeof o.retry === "object" ? o.retry : null,
        };
        this._subs.set(id, sub);
        this._router.add(sub);
        this._metrics.ps_subscriptions_total += 1;

        // optional replay flush first
        if (o && o.replay === true) {
            const self = this;
            this._replay.flushToSubscriber(
                function m(topic) {
                    return matcher.match(topic);
                },
                function enqueue(topic, envelope, params) {
                    self._enqueueToSub(sub, envelope, params, true);
                }
            );
        }

        return id;
    }

    once(pattern, handler, opts) {
        const self = this;
        const idHolder = { id: null };
        const wrapped = function wrapped(payload, ctx) {
            let res;
            try {
                res = handler(payload, ctx);
            } catch (e) {
                res = false;
            }
            // If handler returns a truthy value (or resolves to truthy), auto-unsubscribe
            if (res && typeof res.then === "function") {
                res.then(function onOk(v) {
                    if (v !== false) {
                        self.unsubscribe(idHolder.id);
                    }
                }).catch(function onErr() {
                    self.unsubscribe(idHolder.id);
                });
                return res;
            }
            if (res !== false) {
                self.unsubscribe(idHolder.id);
            }
            return res;
        };
        const id = this.subscribe(pattern, wrapped, opts);
        idHolder.id = id;
        return id;
    }

    unsubscribe(subId) {
        const sub = this._subs.get(subId);
        if (!sub) {
            return false;
        }
        this._router.remove(subId);
        this._subs.delete(subId);
        this._metrics.ps_mailbox_size.delete(subId);
        return true;
    }

    async request(topic, data, opts) {
        if (this._closed === true) {
            throw new Error("PubSubService is closed");
        }
        const o = opts || {};
        const timeoutMs = typeof o.timeoutMs === "number" && o.timeoutMs > 0 ? o.timeoutMs | 0 : 1000;
        const signal = o.signal || null;

        const corr = nonceHex();
        const replyTopic = topic + ".reply." + corr;

        let done = false;
        let timer = null;

        const p = new Promise((resolve, reject) => {
            const sid = this.once(replyTopic, function onReply(payload) {
                if (done === true) {
                    return true;
                }
                done = true;
                if (timer !== null) {
                    clearTimeout(timer);
                }
                resolve(payload);
                return true;
            });
            if (signal) {
                const onAbort = () => {
                    if (done === false) {
                        done = true;
                        this.unsubscribe(sid);
                        reject(new AbortedError("Request aborted", { topic: topic }));
                    }
                };
                if (typeof signal.addEventListener === "function") {
                    signal.addEventListener("abort", onAbort, { once: true });
                }
            }
            timer = setTimeout(() => {
                if (done === false) {
                    done = true;
                    this.unsubscribe(sid);
                    reject(new TimeoutError("Request timed out", { topic: topic, timeoutMs: timeoutMs }));
                }
            }, timeoutMs);
        });

        // publish request with replyTo meta
        this.publish(topic, data, { qos: "at-most-once", meta: { corr: corr, replyTo: replyTopic } });

        return p;
    }

    respond(pattern, handler, opts) {
        // handler: (data, ctx) -> response (sync or promise)
        const self = this;
        const wrapped = function wrapped(payload, ctx) {
            let out;
            try {
                out = handler(payload, ctx);
            } catch (e) {
                // best-effort: do not throw into router; let requester time out
                return;
            }
            if (ctx && typeof ctx.reply === "function") {
                if (out && typeof out.then === "function" && typeof out.catch === "function") {
                    out.then(function onOk(res) {
                        ctx.reply(res);
                    }).catch(function onErr() {
                        /* ignore */
                    });
                } else {
                    ctx.reply(out);
                }
            }
            return out;
        };
        return this.subscribe(pattern, wrapped, opts);
    }

    ns(prefix) {
        const self = this;
        const pfx = typeof prefix === "string" ? prefix : "";
        return {
            publish: function publish(topic, payload, opts) {
                return self.publish(pfx + topic, payload, opts);
            },
            subscribe: function subscribe(pattern, handler, opts) {
                return self.subscribe(pfx + pattern, handler, opts);
            },
            once: function once(pattern, handler, opts) {
                return self.once(pfx + pattern, handler, opts);
            },
            request: function request(topic, data, opts) {
                return self.request(pfx + topic, data, opts);
            },
            respond: function respond(pattern, handler, opts) {
                return self.respond(pfx + pattern, handler, opts);
            },
        };
    }

    replay(topic, opts) {
        // expose cached messages for a specific topic (utility)
        const m = this._router.compile(topic);
        const collected = [];
        this._replay.flushToSubscriber(
            function mm(t) {
                return m.match(t);
            },
            function push(_t, env) {
                collected.push(env);
            }
        );
        return collected;
    }

    close() {
        if (this._closed === true) {
            return;
        }
        this._closed = true;
        for (let i = 0; i < this._adapters.length; i += 1) {
            try {
                this._adapters[i].close();
            } catch (e) {}
        }
        this._adapters.length = 0;
        // drop all subs
        this._subs.clear();
        this._router._subs.clear();
    }

    hooks(h) {
        if (!h || typeof h !== "object") {
            return this;
        }
        const keys = Object.keys(h);
        for (let i = 0; i < keys.length; i += 1) {
            this._hooks.register(keys[i], h[keys[i]]);
        }
        return this;
    }

    use(adapterFactory /* or adapter instance */, opts) {
        let adapter = null;
        if (typeof adapterFactory === "function" && typeof adapterFactory.name === "string" && adapterFactory.name === "InMemoryAdapter") {
            // in-memory factory shape is (bus) -> adapter
            adapter = adapterFactory(this);
        } else if (typeof adapterFactory === "function") {
            // custom factory may need opts first (worker/udp)
            try {
                const maybe = adapterFactory.length === 1 ? adapterFactory(this) : adapterFactory;
                adapter = maybe && typeof maybe.publish === "function" ? maybe : adapterFactory(this, opts);
            } catch (e) {
                try {
                    adapter = adapterFactory(this);
                } catch (e2) {
                    adapter = null;
                }
            }
        } else if (adapterFactory && typeof adapterFactory.publish === "function") {
            adapter = adapterFactory;
        }
        if (adapter && typeof adapter.publish === "function") {
            this._adapters.push(adapter);
        }
        return this;
    }

    stats() {
        // compute latency percentiles over ring
        const arr = Array.from(this._metrics.latencies);
        const sorted = arr.slice().sort((a, b) => a - b);
        const p = function pct(x) {
            const i = clamp(((x / 100) * (sorted.length - 1)) | 0, 0, sorted.length - 1);
            return sorted[i];
        };
        return {
            ps_publish_total: mapToObj(this._metrics.ps_publish_total),
            ps_deliver_total: mapToObj(this._metrics.ps_deliver_total),
            ps_drop_total: mapToObj(this._metrics.ps_drop_total),
            ps_mailbox_size: mapToObj(this._metrics.ps_mailbox_size),
            ps_retries_total: this._metrics.ps_retries_total,
            ps_subscriptions_total: this._metrics.ps_subscriptions_total,
            ps_errors_total: mapToObj(this._metrics.ps_errors_total),
            ps_latency_seconds: {
                p50: p(50) / 1000,
                p95: p(95) / 1000,
            },
        };
    }
}

function mapToObj(m) {
    const o = {};
    m.forEach((v, k) => {
        o[k] = v;
    });
    return o;
}

export default PubSubService;
export { PubSubService };


