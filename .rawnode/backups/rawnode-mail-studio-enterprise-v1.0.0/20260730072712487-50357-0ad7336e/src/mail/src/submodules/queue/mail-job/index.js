// CommonJS, zero-dep (Node core only)
"use strict";

// src/submodules/queue/mail-job/index.js

const EventEmitter = require("events");
const crypto = require("crypto");
const { setTimeout: sleep } = require("timers/promises");
const MemoryStore = require("./memory_store");
const FSJournalStore = require("./fs_journal_store");

/**
 * MailJobQueue — event-driven orchestrator for rawnode-mail Providers.
 * States: queued → scheduled → inflight → ack/nack → done | retry | dead
 *
 * NOTE: This queue *consumes* Provider capabilities (rate, retry, idempotency, hooks).
 * It does not rebuild transports or MIME; it schedules *calls* to provider.send().
 *
 * Events: 'enqueued','scheduled','dispatch','ack','nack','retry','dead-letter',
 *         'provider-limit','error','drain','idle'
 */
class MailJobQueue extends EventEmitter {
    constructor(opts = {}) {
        super();

        // ---- Options (with safe defaults) --------------------------------------
        const def = (v, d) => (v === undefined || v === null ? d : v);

        // Storage
        const storeOpt = opts.store || { type: "memory" };
        this._store =
            storeOpt.type === "fs"
                ? new FSJournalStore({
                      dir: storeOpt.dir || ".mailqueue",
                      encrypt: storeOpt.encrypt || null,
                  })
                : new MemoryStore({});

        // Providers (instances of Provider)
        this._providers = Object.assign({}, opts.providers || {}); // { name: ProviderInstance, ... }

        // Flow control
        const conc = opts.concurrency || {};
        this._concurrencyGlobal = def(conc.global, 8) | 0;
        this._concurrencyPerProv = Object.assign({}, conc.perProvider || {}); // name -> number
        this._maxQueue = def(opts.maxQueue, 50000) | 0;
        this._maxInflight = def(opts.maxInflight, 1024) | 0;

        // Retry/backoff classification & policy (queue-level)
        const r = opts.retry || {};
        this._retry = {
            max: def(r.max, 6) | 0,
            baseMs: def(r.baseMs, 250) | 0,
            maxMs: def(r.maxMs, 60000) | 0,
            jitter: String(def(r.jitter, "full")),
        };
        this._classifyError =
            typeof opts.classifyError === "function"
                ? opts.classifyError
                : (err /*, ctx */) => {
                      const code = err && err.code;
                      if (err && err.transient === true) return "transient";
                      if (typeof code === "number" && (code === 429 || code >= 500)) return "transient";
                      if (code === "SECURITY") return "security";
                      if (code === "POLICY") return "policy";
                      if (typeof code === "number" && code >= 400 && code < 500) return "permanent";
                      return "permanent";
                  };

        // Routing / failover
        this._selectProvider =
            typeof opts.selectProvider === "function"
                ? opts.selectProvider
                : (job /*, providers */) => {
                      // default: first named provider
                      const names = Object.keys(this._providers);
                      return names.length ? names[0] : null;
                  };
        this._failover = Array.isArray(opts.failover) ? opts.failover.slice(0) : [];

        // Scheduling
        this._clockSkewMs = def(opts.clockSkewMs, 1000) | 0;

        // Multi-tenant fairness (optional)
        this._tenantCfg = Object.assign({ key: (job) => (job.meta && job.meta.tenant) || "default", limits: { connectionsMax: 500, inflightMax: 200 } }, opts.tenant || {});

        // Observability
        this._logger = opts.logger || { debug() {}, info() {}, warn() {}, error() {} };

        this._metrics = opts.metrics || {
            counters: Object.create(null),
            histograms: Object.create(null),
            gauges: Object.create(null),
        };
        // bind MetricsTracker labels({ comp:'mailer' }) when available
        this._mx = this._metrics && typeof this._metrics.labels === "function" ? this._metrics.labels({ comp: "mailer" }) : null;

        // this._metrics = opts.metrics || {
        //     counters: Object.create(null),
        //     histograms: Object.create(null),
        // };

        // Hooks/plugins
        this._hooks = Object.create(null);
        this._plugins = [];

        // ---- Internal state -----------------------------------------------------
        this._paused = false;
        this._closing = false;

        // High/low-water thresholds (dynamic backpressure)
    this._highWater = (opts && typeof opts.highWaterMark === "number") ? (opts.highWaterMark | 0) : Math.floor((this._maxQueue | 0) * 0.8);
    this._lowWater  = (opts && typeof opts.lowWaterMark === "number")  ? (opts.lowWaterMark  | 0) : Math.floor((this._maxQueue | 0) * 0.6);
    this._saturatedNotified = false;

        // Ready queue (per-tenant round-robin)
        this._readyByTenant = new Map(); // tenant -> array of jobIds
        this._tenantOrder = []; // round-robin order of tenants
        this._tenantIx = 0;

        // Scheduling heap (min-heap by runAt)
        this._heap = new _MinHeap((a, b) => a.runAt - b.runAt);

        // Inflight accounting
        this._inflightGlobal = 0;
        this._inflightByProv = new Map(); // name -> count
        this._inflightByTenant = new Map(); // tenant -> count

        // Dynamic throttles per provider (from provider-limit signals)
        this._provThrottle = new Map(); // name -> { until }
        this._provCeiling = new Map(); // name -> dynamic ceiling (adapts down on throttles)
        for (const name of Object.keys(this._providers)) {
            this._inflightByProv.set(name, 0);
            this._provCeiling.set(name, this._concurrencyPerProv[name] | 0 || this._concurrencyGlobal | 0 || 8);
        }

        // Idempotency map (queue-layer dedupe, TTL)
        this._seen = new Map(); // key -> expiresAt
        this._seenTtlMs = 60 * 60 * 1000; // default TTL (align with Provider default)
        this._dedupeHits = 0;

        // Latency samples
        this._latencyMs = []; // rolling window for p50/p95
        this._latencyCap = 2048;

        // Tickers
        this._schedTicking = false;
        this._dispTicking = false;

        // Initialize, hydrate journal
        this._initWip = (async () => {
            const init = await this._store.init();
            // hydrate idempotency
            if (init && Array.isArray(init.seen)) {
                const now = Date.now();
                for (const it of init.seen) {
                    if (it.expiresAt > now) this._seen.set(it.key, it.expiresAt);
                }
            }
            // hydrate pending jobs
            if (init && Array.isArray(init.pending)) {
                for (const job of init.pending) this._acceptIntoScheduler(job);
            }
            // provider limit listeners
            for (const [name, prov] of Object.entries(this._providers)) {
                prov.on("limit", (info) => {
                    const waitMs = Number(info && info.waitMs) | 0;
                    if (waitMs > 0) {
                        this._provThrottle.set(name, { until: Date.now() + waitMs });
                        // dynamic ceiling nudge down (min 1)
                        const cur = this._provCeiling.get(name) | 0 || 1;
                        const next = Math.max(1, Math.floor(cur * 0.75));
                        this._provCeiling.set(name, next);
                        this.emit("provider-limit", name, { waitMs });
                    }
                });
            }
            this._kick();
        })();

        // === BEGIN MODIFIED @ file: src/submodules/queue/mail-job/index.js, line ~40 (inside constructor) ===
        this._maxInflight = def(opts.maxInflight, 1024) | 0;

        // NEW: backpressure policy (optional; never blocks, only slows workers)
        const bp = opts.backpressure || {};
        this._backpressure = {
            highWaterMark: def(bp.highWaterMark, Math.floor((this._maxQueue | 0) * 0.8)) | 0,
            lowWaterMark: def(bp.lowWaterMark, Math.floor((this._maxQueue | 0) * 0.6)) | 0,
            sleepMs: def(bp.sleepMs, 5) | 0,
        };
        this._bpActive = false;
        // === END MODIFIED @ file: src/submodules/queue/mail-job/index.js ===
    }

    // -------------------- Public API ------------------------------------------
    async enqueue(message, cfg = {}) {
        if (this._closing === true) throw _errCode("ABORTED", "Queue is closing");
        if (this._sizeEstimate() >= this._maxQueue) {
            await this._runHook("onDrop", { reason: "queue_full", message, cfg });
            throw _errCode("QUEUE_FULL", "Queue capacity reached");
        }

        const now = Date.now();
        const idKey = cfg.idempotencyKey || message.idempotencyKey || _randId();
        const ttl = Number(cfg.idempotencyTtlMs || this._seenTtlMs) | 0;

        // Fast-path dedupe
        if (this._isSeen(idKey, now) === true) {
            this._inc("mail_dedupe_total");
            this._dedupeHits++;
            return { id: idKey, state: "duplicate" };
        }

        const runAt = _resolveRunAt(cfg, now);
        const tenant = this._tenantKeyOf(message, cfg);

        const job = {
            id: _traceId(),
            key: idKey,
            message,
            cfg: Object.assign({}, cfg),
            tenant,
            state: runAt > now ? "scheduled" : "queued",
            runAt,
            attempts: 0,
            createdAt: now,
            updatedAt: now,
            stats: { dispatchTs: 0 },
            route: {
                // primary selection on first dispatch
                primary: null,
                failover: Array.isArray(this._failover) ? this._failover.slice(0) : [],
                ix: -1,
            },
        };

        // === BEGIN MODIFIED @ file: src/submodules/queue/mail-job/index.js, inside enqueue()
        // anchor: before the line:
        // await this._store.put(job);

        // Apply queue-level hedging default only if job did not specify hedgedMs
        if ((job.cfg.hedgedMs === undefined || job.cfg.hedgedMs === null) && (this._hedgeDefaultMs | 0) > 0) {
            job.cfg.hedgedMs = this._hedgeDefaultMs | 0;
        }

        // === END MODIFIED @ file: src/submodules/queue/mail-job/index.js

        // Persist (append-only)
        await this._store.put(job);
        await this._store.markSeen(job.key, now + ttl);

        // local seen idempotency
        this._seen.set(job.key, now + ttl);

        // schedule in-memory
        this._acceptIntoScheduler(job);

        // Signal saturation (do not drop; allow enqueue; slow workers via dispatcher)
const depth = this._allReadySize() + this._heap.size();
if (depth >= (this._backpressure.highWaterMark | 0)) {
  this._bpActive = true;
  this.emit("saturated", { depth, highWater: this._backpressure.highWaterMark });
  await this._runHook("onQueueSaturated", { depth, highWater: this._backpressure.highWaterMark });
}

        this._updateGauges();

        this.emit("enqueued", job.id, { tenant, state: job.state });
        await this._runHook("afterEnqueue", { job });

        // === BEGIN MODIFIED @ file: src/submodules/queue/mail-job/index.js, line ~115 (inside enqueue()) ===
        //const now = Date.now();

        // NEW: signal saturation (do not drop; allow enqueue; slow workers)
        // const depth = this._allReadySize() + this._heap.size();
        // if (depth >= (this._backpressure.highWaterMark | 0)) {
        //     this._bpActive = true;
        //     await this._runHook("onQueueSaturated", { depth, high: this._backpressure.highWaterMark });
        // }
        // === END MODIFIED @ file: src/submodules/queue/mail-job/index.js ===

        return { id: job.id, state: job.state };
    }

    async enqueueBatch(messages, cfg = {}) {
        const arr = Array.isArray(messages) ? messages : [];
        const out = new Array(arr.length);
        for (let i = 0; i < arr.length; i++) {
            // eslint-disable-next-line no-await-in-loop
            out[i] = await this.enqueue(arr[i], cfg);
            if ((i & 31) === 31) {
                // cooperative yield
                // eslint-disable-next-line no-await-in-loop
                await new Promise((r) => setImmediate(r));
            }
        }
        return out;
    }

    async scheduleAt(message, when, cfg = {}) {
        const ms = when instanceof Date ? when.getTime() : Number(when) | 0;
        return await this.enqueue(message, Object.assign({}, cfg, { scheduleAt: ms }));
    }

    async scheduleIn(message, ms, cfg = {}) {
        const t = Date.now() + (Number(ms) | 0);
        return await this.enqueue(message, Object.assign({}, cfg, { scheduleAt: t }));
    }

    pause(reason) {
        this._paused = true;
        this._logger.info && this._logger.info("MailJobQueue paused", reason || "");
    }
    resume() {
        this._paused = false;
        this._kick();
    }

    async drain() {
        // resolve when heap empty, ready queues empty, and inflight === 0
        for (;;) {
            const empty = this._heap.size() === 0 && this._allReadySize() === 0 && this._inflightGlobal === 0;
            if (empty === true) {
                this.emit("drain");
                return;
            }
            await sleep(10);
        }
    }

    async close() {
        this._closing = true;
        await this.drain();
        await this._store.close();
    }

    stats() {
        const { p50, p95 } = _quantiles(this._latencyMs);
        return {
            queueDepth: this._allReadySize() + this._heap.size(),
            scheduled: this._heap.size(),
            inflight: this._inflightGlobal,
            inflightPerProvider: Object.fromEntries(this._inflightByProv),
            dedupeHits: this._dedupeHits,
            latencyMs: { p50, p95, samples: this._latencyMs.length },
        };
    }

    cli() {
        const self = this;
        return {
            "queue:list": async function () {
                return self.stats();
            },
            "drivers:health": async function () {
                const out = {};
                for (const [name, prov] of Object.entries(self._providers)) {
                    try {
                        out[name] = typeof prov.stats === "function" ? prov.stats() : { provider: name, ready: prov && prov.ready === true };
                    } catch (e) {
                        out[name] = { provider: name, error: String(e && e.message ? e.message : e) };
                    }
                }
                return out;
            },
            "metrics:prometheus": async function () {
                if (self._mx && typeof self._mx.exposePrometheus === "function") return self._mx.exposePrometheus();
                if (self._metrics && typeof self._metrics.exposePrometheus === "function") return self._metrics.exposePrometheus();
                return "";
            },
            "metrics:jsonl:start": async function (filePath) {
                if (self._mx && typeof self._mx.startJSONL === "function") {
                    self._mx.startJSONL(filePath);
                    return { ok: true, file: filePath || null };
                }
                if (self._metrics && typeof self._metrics.startJSONL === "function") {
                    self._metrics.startJSONL(filePath);
                    return { ok: true, file: filePath || null };
                }
                return { ok: false, reason: "no-sink" };
            },
            "metrics:jsonl:stop": async function () {
                if (self._mx && typeof self._mx.stopJSONL === "function") {
                    self._mx.stopJSONL();
                    return { ok: true };
                }
                if (self._metrics && typeof self._metrics.stopJSONL === "function") {
                    self._metrics.stopJSONL();
                    return { ok: true };
                }
                return { ok: false, reason: "no-sink" };
            },
        };
    }

    use(plugin, opts) {
        if (typeof plugin === "function") {
            try {
                plugin(this, opts || {});
                this._plugins.push(plugin);
            } catch (e) {
                this._logger.warn && this._logger.warn("queue plugin error", e && e.message);
            }
        }
        return this;
    }

    hooks(h) {
        if (h && typeof h === "object") {
            for (const k of Object.keys(h)) {
                this._hooks[k] = typeof h[k] === "function" ? h[k] : this._hooks[k];
            }
        }
        return this;
    }

    // -------------------- Internals -------------------------------------------
    _tenantKeyOf(message, cfg) {
        try {
            return String((this._tenantCfg.key && this._tenantCfg.key({ message, cfg })) || "default");
        } catch {
            return "default";
        }
    }

    _acceptIntoScheduler(job) {
        const now = Date.now();
        if ((job.runAt | 0) > now + (this._clockSkewMs | 0)) {
            this._heap.push({ runAt: job.runAt, job });
            this.emit("scheduled", job.id, job.runAt);
        } else {
            // ready path (fair queue per tenant)
            const q = this._readyByTenant.get(job.tenant) || [];
            q.push(job);
            this._readyByTenant.set(job.tenant, q);
            if (this._tenantOrder.indexOf(job.tenant) === -1) this._tenantOrder.push(job.tenant);
        }
        this._kick();
    }

    _kick() {
        if (this._schedTicking === false) {
            this._schedTicking = true;
            setImmediate(() => this._scheduleLoop());
        }
        if (this._dispTicking === false) {
            this._dispTicking = true;
            setImmediate(() => this._dispatchLoop());
        }
    }

    async _scheduleLoop() {
        try {
            for (;;) {
                if (this._closing === true) break;
                const now = Date.now();
                const top = this._heap.peek();
                if (!top || (top.runAt | 0) > now + (this._clockSkewMs | 0)) break;
                const { job } = this._heap.pop();
                job.state = "queued";
                job.updatedAt = now;
                const q = this._readyByTenant.get(job.tenant) || [];
                q.push(job);
                this._readyByTenant.set(job.tenant, q);
                if (this._tenantOrder.indexOf(job.tenant) === -1) this._tenantOrder.push(job.tenant);
                // cooperative
                if ((this._readyByTenant.size | 0) % 8 === 0) await new Promise((r) => setImmediate(r));
            }
        } catch (e) {
            this.emit("error", e, { phase: "schedule" });
        } finally {
            this._schedTicking = false;
            // if new entries arrived while we were running, schedule again
            if (this._heap.peek()) this._kick();
        }
    }

    async _dispatchLoop() {
        try {
            for (;;) {
                // === BEGIN MODIFIED @ file: src/submodules/queue/mail-job/index.js, line ~210 (top of _dispatchLoop for (;;) ) ===
                // backpressure: if saturated, slow down cooperative dispatch
                if (this._bpActive === true) {
                    await sleep(this._backpressure.sleepMs | 0);
                    const depthNow = this._allReadySize() + this._heap.size();
                    if (depthNow <= (this._backpressure.lowWaterMark | 0)) {
                        this._bpActive = false;
                    }
                }
                // === END MODIFIED @ file: src/submodules/queue/mail-job/index.js ===

                if (this._closing === true) break;
                if (this._paused === true) break;

                // global inflight caps
                if ((this._inflightGlobal | 0) >= (this._maxInflight | 0)) break;
                if ((this._inflightGlobal | 0) >= (this._concurrencyGlobal | 0)) break;
                // Cooperative throttle when saturated (non-blocking sleep)
if (this._bpActive === true) {
  await sleep(this._backpressure.sleepMs | 0);
}


                // pick next ready job (tenant fair RR)
                const pick = this._pickNextReady();
                if (!pick) break;

                const job = pick;
                const now = Date.now();

                // choose provider (primary on first attempt)
                const providerName = this._chooseProvider(job);
                if (!providerName) {
                    // no provider available → DLQ
                    await this._deadLetter(job, "policy:no_provider");
                    continue;
                }

                // respect provider throttles / dynamic ceilings
                if (this._isProviderThrottled(providerName, now) === true) {
                    // requeue slightly later
                    job.runAt = now + 50;
                    job.state = "scheduled";
                    this._heap.push({ runAt: job.runAt, job });
                    continue;
                }
                const ceiling = this._provCeiling.get(providerName) | 0 || this._concurrencyGlobal | 0;
                const inProv = this._inflightByProv.get(providerName) | 0;
                if (inProv >= ceiling) {
                    // put back and try other tenants
                    this._requeueFront(job);
                    // try next tenant on this tick
                    if (await this._dispatchFromAnotherTenant(providerName)) continue;
                    break;
                }

                // Dispatch now
                job.state = "inflight";
                job.updatedAt = now;
                job.stats.dispatchTs = now;
                this._inflightGlobal++;
                this._incrMap(this._inflightByProv, providerName, +1);
                this._incrMap(this._inflightByTenant, job.tenant, +1);
                this.emit("dispatch", job.id, providerName);
                this._updateGauges();

                // Fire-and-track (no long sync loop)
                //    -        this._doSend(job, providerName).catch((e) => {
                this._dispatchWithHedge(job, providerName).catch((e) => {
                    // logged in _doSend
                });

                // allow loop to continue for other jobs
                if (this._inflightGlobal % 8 === 0) await new Promise((r) => setImmediate(r));
            }
        } catch (e) {
            this.emit("error", e, { phase: "dispatch" });
        } finally {
            this._dispTicking = false;
            // If still have capacity and work, schedule another pass
            if (this._allReadySize() > 0 || this._heap.size() > 0) this._kick();
            else this.emit("idle");
        }
    }

    // === BEGIN MODIFIED @ file: src/submodules/queue/mail-job/index.js, before "async _doSend(job, providerName)" ===
    /**
     * _dispatchWithHedge — small indirection to keep the dispatch call-site stable.
     * The actual hedging logic lives inside _doSend to reuse its finalize path.
     */
    async _dispatchWithHedge(job, providerName) {
        return await this._doSend(job, providerName);
    }
    // === END MODIFIED @ file: src/submodules/queue/mail-job/index.js ===

    async _doSend(job, providerName) {
        const prov = this._providers[providerName];
        const started = Date.now();

        // const finalize = async (err, res, outcome) => {
        const finalize = async (err, res, outcome, providerForRecord) => {
            const provFinal = providerForRecord || providerName;
            const dt = Date.now() - started;
            this._latencyMs.push(dt);
            if (this._latencyMs.length > this._latencyCap) this._latencyMs.splice(0, this._latencyMs.length - this._latencyCap);

            this._inflightGlobal--;
            this._updateGauges();
            // Clear backpressure when queue drains under low-water
if (this._bpActive === true) {
  const depthNow = this._allReadySize() + this._heap.size();
  if (depthNow <= (this._backpressure.lowWaterMark | 0)) {
    this._bpActive = false;
    this.emit("unsaturated", { depth: depthNow, lowWater: this._backpressure.lowWaterMark });
    await this._runHook("onQueueUnsaturated", { depth: depthNow, lowWater: this._backpressure.lowWaterMark });
  }
}




            // this._incrMap(this._inflightByProv, providerName, -1);
            this._incrMap(this._inflightByProv, provFinal, -1);
            this._incrMap(this._inflightByTenant, job.tenant, -1);

            if (outcome === "ack") {
                job.state = "done";
                job.updatedAt = Date.now();
                // await this._store.markDone(job.id, { provider: providerName, dt });
                await this._store.markDone(job.id, { provider: provFinal, dt });
                this.emit("ack", job.id, res || {});
                return;
            }

            if (outcome === "retry") {
                job.state = "retry";
                job.attempts++;
                const delay = this._computeBackoff(job, err);
                job.runAt = Date.now() + delay;
                job.updatedAt = Date.now();
                await this._store.update(job);
                this.emit("retry", job.id, job.attempts, delay);
                // Push back to heap
                this._heap.push({ runAt: job.runAt, job });
                return;
            }

            if (outcome === "dead") {
                await this._deadLetter(job, err && err.code ? String(err.code) : "permanent");
                return;
            }
        };

        try {
            // Respect hedged dispatch: optional cfg.hedgedMs (single shadow to *next* provider)
            const primaryAC = new AbortController();
            const hedgedAC = new AbortController();
            let hedgeTimer = null;
            let hedgedStarted = false;
            let hedgedProvName = null;

            // primary attempt (always)
            const primaryPromise = prov.send(job.message, Object.assign({}, job.cfg, { signal: primaryAC.signal })).then((res) => ({ ok: true, res, provider: providerName }));

            // promise gate for a future hedge (attached only if it launches)
            let hedgedGateResolve = null,
                hedgedGateReject = null;
            const hedgedGate = new Promise((resolve, reject) => {
                hedgedGateResolve = resolve;
                hedgedGateReject = reject;
            });

            // capacity/throttle aware hedge launcher (fires once after hedgedMs, if allowed)
            const maybeStartHedge = () => {
                const ms = Number(job.cfg && job.cfg.hedgedMs) | 0;
                if (!(ms > 0)) return;

                hedgeTimer = setTimeout(() => {
                    // pick next provider in chain (NOT index 0 / primary)
                    const ixNext = (job.route.ix | 0) + 1;
                    const chain = Array.isArray(job.route.failover) ? job.route.failover : [];
                    const next = ixNext < chain.length ? chain[ixNext] : null;
                    const np = next ? this._providers[next] : null;
                    if (!np) return;

                    const now = Date.now();
                    // skip if throttled / at ceiling / hitting global cap
                    const ceiling = this._provCeiling.get(next) | 0 || this._concurrencyGlobal | 0;
                    const inProv = this._inflightByProv.get(next) | 0;
                    if (this._isProviderThrottled(next, now) === true) return;
                    if ((inProv | 0) >= (ceiling | 0)) return;
                    if ((this._inflightGlobal | 0) >= (this._maxInflight | 0)) return;

                    // start hedge
                    hedgedProvName = next;
                    hedgedStarted = true;
                    this._inflightGlobal++;
                    this._incrMap(this._inflightByProv, hedgedProvName, +1);
                    this._incrMap(this._inflightByTenant, job.tenant, +1);

                    const hp = np
                        .send(job.message, Object.assign({}, job.cfg, { signal: hedgedAC.signal }))
                        .then((res) => ({ ok: true, res, provider: hedgedProvName }))
                        .catch((e) => {
                            throw e;
                        });
                    hp.then(hedgedGateResolve, hedgedGateReject);
                }, ms);
            };
            maybeStartHedge();

            // First success wins; if both fail, Promise.any throws AggregateError
            let winner;
            try {
                winner = await Promise.any([primaryPromise, hedgedGate]);
            } catch (agg) {
                // all attempts failed → ensure hedge counters are released if we launched it
                if (hedgeTimer) clearTimeout(hedgeTimer);
                if (hedgedStarted === true && hedgedProvName) {
                    try {
                        hedgedAC.abort();
                    } catch {}
                    this._inflightGlobal--;
                    this._incrMap(this._inflightByProv, hedgedProvName, -1);
                    this._incrMap(this._inflightByTenant, job.tenant, -1);
                }
                // Re-throw a representative error; queue-level classifier handles it
                throw agg && agg.errors && agg.errors[0] ? agg.errors[0] : agg;
            }

            // success path → cancel loser (if any), release its counters, settle with the winner
            if (hedgeTimer) clearTimeout(hedgeTimer);
            if (winner && winner.provider === providerName) {
                // primary won → abort hedge if it exists & release its counters
                if (hedgedStarted === true && hedgedProvName) {
                    try {
                        hedgedAC.abort();
                    } catch {}
                    this._inflightGlobal--;
                    this._incrMap(this._inflightByProv, hedgedProvName, -1);
                    this._incrMap(this._inflightByTenant, job.tenant, -1);
                }
            } else {
                // hedge won → abort primary & release primary counters (they were bumped outside)
                try {
                    primaryAC.abort();
                } catch {}
                this._inflightGlobal--;
                this._incrMap(this._inflightByProv, providerName, -1);
                this._incrMap(this._inflightByTenant, job.tenant, -1);
            }

            this._inc("mail_jobs_ack_total");
            await finalize(null, winner.res, "ack", winner.provider);
            // === END MODIFIED @ file: src/submodules/queue/mail-job/index.js ===
        } catch (e) {
            // classify error (queue-level) then decide retry/failover/dead
            const cls = this._classifyError(e, { job, provider: providerName });
            if (cls === "transient" && job.attempts + 1 < this._retry.max) {
                this._inc("mail_jobs_retried_total");
                await finalize(e, null, "retry");
                return;
            }

            // failover (only after provider’s own retry loop already tried): try next provider if any
            if (cls === "transient" && this._tryFailover(job) === true) {
                // put back immediately
                job.state = "queued";
                this._enqueueFront(job);
                this.emit("nack", job.id, { provider: providerName, code: e && e.code });
                return;
            }

            // permanent or exhausted
            this._inc("mail_jobs_dead_letter_total");
            this.emit("nack", job.id, { provider: providerName, code: e && e.code });
            await finalize(e, null, "dead");
        } finally {
            // continue dispatcher
            this._kick();
        }
    }

    _tryFailover(job) {
        // Move to next provider in chain (first time: seed chain)
        if (job.route.ix < 0) {
            // seed: primary (selected) might be *outside* explicit failover list, so build a chain
            // const sel = this._selectProvider(job, this._providers);
            // const chain = [];
            // if (sel) chain.push(sel);
            // for (const name of this._failover) if (chain.indexOf(name) === -1) chain.push(name);
            // job.route.failover = chain;
            // job.route.ix = 0;
            // job.route.primary = sel || chain[0] || null;

            const sel = this._selectProvider(job, this._providers);
            const base = Array.isArray(job.cfg && job.cfg.failover) ? job.cfg.failover.slice(0) : this._failover.slice(0);
            const chain = [];
            if (sel) chain.push(sel);
            for (const name of base) if (chain.indexOf(name) === -1) chain.push(name);
            job.route.failover = chain;
            job.route.ix = 0;
            job.route.primary = sel || chain[0] || null;
        }
        if (job.route.ix + 1 < job.route.failover.length) {
            job.route.ix++;
            this.emit("onProviderSwitch", { id: job.id, next: job.route.failover[job.route.ix] });
            return true;
        }
        return false;
    }

    _chooseProvider(job) {
        // If already in a chain, use current ix; else select fresh
        if (job.route.ix >= 0 && Array.isArray(job.route.failover) && job.route.failover.length > 0) {
            return job.route.failover[job.route.ix];
        }
        const name = this._selectProvider(job, this._providers);
        if (!name) return null;
        job.route.primary = name;
        const _chainBase = Array.isArray(job.cfg && job.cfg.failover) ? job.cfg.failover.slice(0) : this._failover.slice(0);
        job.route.failover = [name].concat(_chainBase.filter((n) => n !== name));

        //job.route.failover = [name].concat(this._failover.filter((n) => n !== name));
        job.route.ix = 0;
        return name;
    }

    _computeBackoff(job, err) {
        if (typeof err === "object" && typeof err.resetAt === "number" && err.resetAt > Date.now()) {
            const ms = Math.max(1, err.resetAt - Date.now());
            this._runHook("onBackoff", { job, delayMs: ms, reason: "resetAt" });
            return ms;
        }
        const a = job.attempts | 0;
        const base = this._retry.baseMs | 0 || 250;
        const cap = this._retry.maxMs | 0 || 60000;
        const raw = Math.min(cap, base * Math.pow(2, a));
        let delay = raw;
        if (this._retry.jitter === "full") delay = Math.floor(Math.random() * raw);
        this._runHook("onBackoff", { job, delayMs: delay, reason: "exponential" });
        return delay;
        // Note: Provider._retryLoop already does full‑jitter exponential; the queue only applies when *it* decides to requeue. :contentReference[oaicite:5]{index=5}
    }

    async _deadLetter(job, reason) {
        job.state = "dead";
        job.updatedAt = Date.now();
        await this._store.dead(job, reason || "dead");
        this.emit("dead-letter", job.id, reason || "dead");
    }

    _isProviderThrottled(name, now) {
        const t = this._provThrottle.get(name);
        return !!(t && (t.until | 0) > (now | 0));
    }

    // ready queues -------------------------------------------------------------
    _pickNextReady() {
        if (this._tenantOrder.length === 0) return null;
        const start = this._tenantIx;
        for (;;) {
            const tenant = this._tenantOrder[this._tenantIx];
            const q = this._readyByTenant.get(tenant) || [];
            // skip if tenant inflight cap reached
            const inflightT = this._inflightByTenant.get(tenant) | 0;
            const capT = (this._tenantCfg.limits && this._tenantCfg.limits.inflightMax) | 0 || Infinity;
            if (q.length && inflightT < capT) {
                const job = q.shift();
                if (q.length === 0) {
                    this._readyByTenant.delete(tenant);
                    const pos = this._tenantOrder.indexOf(tenant);
                    if (pos !== -1) this._tenantOrder.splice(pos, 1);
                    if (this._tenantIx >= this._tenantOrder.length) this._tenantIx = 0;
                } else {
                    this._readyByTenant.set(tenant, q);
                    this._tenantIx = (this._tenantIx + 1) % this._tenantOrder.length;
                }
                return job;
            }
            this._tenantIx = (this._tenantIx + 1) % (this._tenantOrder.length || 1);
            if (this._tenantIx === start) break;
        }
        return null;
    }

    _enqueueFront(job) {
        const q = this._readyByTenant.get(job.tenant) || [];
        q.unshift(job);
        this._readyByTenant.set(job.tenant, q);
        if (this._tenantOrder.indexOf(job.tenant) === -1) this._tenantOrder.push(job.tenant);
    }
    _requeueFront(job) {
        this._enqueueFront(job);
    }
    async _dispatchFromAnotherTenant(blockedProvName) {
        const size = this._tenantOrder.length;
        for (let i = 0; i < size; i++) {
            const job = this._pickNextReady();
            if (!job) return false;
            const provName = this._chooseProvider(job);
            if (!provName) {
                await this._deadLetter(job, "policy:no_provider");
                continue;
            }
            if (provName === blockedProvName) {
                // put back
                this._enqueueFront(job);
                continue;
            }
            // put back the original selection (we'll handle it next round)
            this._enqueueFront(job);
            return true;
        }
        return false;
    }

    // utils --------------------------------------------------------------------
    _sizeEstimate() {
        let n = this._heap.size();
        for (const q of this._readyByTenant.values()) n += q.length;
        return n;
    }
    _allReadySize() {
        let n = 0;
        for (const q of this._readyByTenant.values()) n += q.length;
        return n;
    }

    _isSeen(key, now) {
        const exp = this._seen.get(String(key)) | 0;
        if (!exp) return false;
        if (now > exp) {
            this._seen.delete(String(key));
            return false;
        }
        return true;
    }

    _incrMap(map, key, d) {
        map.set(key, (map.get(key) | 0) + (d | 0));
    }

    // _inc(name) {
    //     const c = this._metrics.counters;
    //     c[name] = (c[name] | 0) + 1;
    // }

    _inc(name, labels) {
        const c = this._metrics.counters;
        c[name] = (c[name] | 0) + 1;
        if (this._mx && typeof this._mx.inc === "function") {
            this._mx.inc(name, labels || {}, 1);
        }
    }
    _gauge(name, value, labels) {
        if (!this._metrics.gauges) this._metrics.gauges = Object.create(null);
        this._metrics.gauges[name] = Number(value) || 0;
        if (this._mx && typeof this._mx.set === "function") {
            this._mx.set(name, labels || {}, Number(value) || 0);
        }
    }
    _updateGauges() {
        this._gauge("mailer_queue_depth", (this._allReadySize() + this._heap.size()) | 0, {});
        this._gauge("mailer_inflight", this._inflightGlobal | 0, {});
    }

    async _runHook(name, payload) {
        try {
            const fn = this._hooks[name];
            if (typeof fn === "function") {
                const r = fn(payload);
                if (r && typeof r.then === "function") await r;
            }
        } catch (e) {
            this._logger.warn && this._logger.warn("hook error", name, e && e.message);
        }
    }
}

// ----------------------- Local helpers --------------------------------------
function _errCode(code, msg) {
    const e = new Error(msg || String(code || "ERR"));
    e.code = code;
    return e;
}
function _randId() {
    return crypto.randomBytes(16).toString("hex");
}
function _traceId() {
    return "q." + crypto.randomBytes(8).toString("hex");
}
function _resolveRunAt(cfg, now) {
    if (!cfg) return now;
    const sAt = cfg.scheduleAt != null ? Number(cfg.scheduleAt) : 0;
    if (sAt > 0) return sAt;
    const inMs = cfg.scheduleIn != null ? Number(cfg.scheduleIn) : 0;
    if (inMs > 0) return now + inMs;
    // cron-like minimal parser (*/n for minutes)
    const cron = cfg.cron || null;
    if (typeof cron === "string" && cron.trim().length) {
        const m = String(cron).trim();
        // minimal: "*/n * * * *" → every n minutes
        const mm = m.match(/^\*\s*\/\s*(\d+)\s+\*\s+\*\s+\*\s+\*$/);
        if (mm) {
            const step = Math.max(1, Number(mm[1]) | 0);
            const next = Math.ceil(now / (step * 60_000)) * (step * 60_000);
            return next;
        }
    }
    return now;
}
function _quantiles(list) {
    const a = list.slice(0).sort((x, y) => x - y);
    if (a.length === 0) return { p50: 0, p95: 0 };
    const q = (p) => a[Math.min(a.length - 1, Math.max(0, Math.floor((a.length - 1) * p)))];
    return { p50: q(0.5), p95: q(0.95) };
}

// tiny binary min-heap
class _MinHeap {
    constructor(cmp) {
        this._a = [];
        this._cmp = typeof cmp === "function" ? cmp : (x, y) => x - y;
    }
    size() {
        return this._a.length;
    }
    peek() {
        return this._a[0] || null;
    }
    push(v) {
        const a = this._a;
        a.push(v);
        let i = a.length - 1;
        while (i > 0) {
            const p = ((i - 1) / 2) | 0;
            if (this._cmp(a[i], a[p]) >= 0) break;
            [a[i], a[p]] = [a[p], a[i]];
            i = p;
        }
    }
    pop() {
        const a = this._a;
        if (a.length === 0) return null;
        const top = a[0];
        const last = a.pop();
        if (a.length) {
            a[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1;
                const r = 2 * i + 2;
                let m = i;
                if (l < a.length && this._cmp(a[l], a[m]) < 0) m = l;
                if (r < a.length && this._cmp(a[r], a[m]) < 0) m = r;
                if (m === i) break;
                [a[i], a[m]] = [a[m], a[i]];
                i = m;
            }
        }
        return top;
    }
}

module.exports = MailJobQueue;


