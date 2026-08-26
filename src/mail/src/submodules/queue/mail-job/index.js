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
        const backpressure = opts.backpressure || {};
        this._backpressure = {
            highWaterMark: def(backpressure.highWaterMark, Math.floor(this._maxQueue * 0.8)) | 0,
            lowWaterMark: def(backpressure.lowWaterMark, Math.floor(this._maxQueue * 0.6)) | 0,
            sleepMs: def(backpressure.sleepMs, 5) | 0,
        };
        this._bpActive = false;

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
        this._paused = opts.autoStart === false || opts.paused === true;
        this._closing = false;
        this._closingRequested = false;
        this._closeWip = null;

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
        this._scheduleTimer = null;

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
            if (!this._paused) this._kick();
        })();

    }

    // -------------------- Public API ------------------------------------------
    async enqueue(message, cfg = {}) {
        if (this._closing === true || this._closingRequested === true) throw _errCode("ABORTED", "Queue is closing");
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

        // Apply the queue-level hedging default only when the job does not
        // declare its own delay.
        if ((job.cfg.hedgedMs === undefined || job.cfg.hedgedMs === null) && (this._hedgeDefaultMs | 0) > 0) {
            job.cfg.hedgedMs = this._hedgeDefaultMs | 0;
        }

        // Persist (append-only)
        await this._store.put(job);
        await this._store.markSeen(job.key, now + ttl);

        // local seen idempotency
        this._seen.set(job.key, now + ttl);

        // schedule in-memory
        this._acceptIntoScheduler(job);

        // Signal saturation without dropping accepted work. The dispatcher
        // responds cooperatively instead of blocking the event loop.
        const depth = this._allReadySize() + this._heap.size();
        if (depth >= this._backpressure.highWaterMark) {
            this._bpActive = true;
            this.emit("saturated", { depth, highWater: this._backpressure.highWaterMark });
            await this._runHook("onQueueSaturated", { depth, highWater: this._backpressure.highWaterMark });
        }

        this._updateGauges();

        this.emit("enqueued", job.id, { tenant, state: job.state });
        await this._runHook("afterEnqueue", { job });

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
        if (this._scheduleTimer) clearTimeout(this._scheduleTimer);
        this._scheduleTimer = null;
        this._logger.info && this._logger.info("MailJobQueue paused", reason || "");
    }
    resume() {
        if (this._closing || this._closingRequested) return false;
        this._paused = false;
        if (this._scheduleTimer) clearTimeout(this._scheduleTimer);
        this._scheduleTimer = null;
        this._kick();
        return true;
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

    async close(options = {}) {
        if (this._closeWip) return this._closeWip;
        this._closingRequested = true;
        this._closeWip = (async () => {
            const shouldDrain = options.drain !== false && this._paused !== true;
            if (shouldDrain) {
                this._paused = false;
                this._kick();
                await _withTimeout(this.drain(), options.timeoutMs || 30_000, 'Mail queue drain');
            } else {
                this.pause(options.reason || 'mail queue closing without dispatch');
                await _withTimeout(this._waitForInflight(), options.timeoutMs || 30_000, 'Mail queue inflight shutdown');
            }
            this._closing = true;
            if (this._scheduleTimer) clearTimeout(this._scheduleTimer);
            this._scheduleTimer = null;
            await this._store.close();
        })().finally(() => { this._closeWip = null; });
        return this._closeWip;
    }

    async _waitForInflight() {
        while (this._inflightGlobal > 0) await sleep(10);
    }

    stats() {
        const { p50, p95 } = _quantiles(this._latencyMs);
        return {
            queueDepth: this._allReadySize() + this._heap.size(),
            scheduled: this._heap.size(),
            inflight: this._inflightGlobal,
            inflightPerProvider: Object.fromEntries(this._inflightByProv),
            dedupeHits: this._dedupeHits,
            paused: this._paused === true,
            closing: this._closing === true || this._closingRequested === true,
            latencyMs: { p50, p95, samples: this._latencyMs.length },
        };
    }

    async ready() {
        await this._initWip;
        return this;
    }

    async getJob(id, options = {}) {
        await this.ready();
        const job = typeof this._store.get === 'function'
            ? await this._store.get(String(id))
            : this._store._jobs && this._store._jobs.get(String(id));
        return job ? this._publicJob(job, options) : null;
    }

    async listJobs(options = {}) {
        await this.ready();
        const result = typeof this._store.list === 'function'
            ? await this._store.list(options)
            : fallbackStoreList(this._store, options);
        return {
            total: Number(result && result.total) || 0,
            offset: Number(result && result.offset) || 0,
            limit: Number(result && result.limit) || 0,
            jobs: (result && result.jobs || []).map((job) => this._publicJob(job, options)),
        };
    }

    async failedJobs(options = {}) {
        return this.listJobs({ ...options, state: 'dead' });
    }

    async retryJob(id, options = {}) {
        await this.ready();
        const key = String(id);
        const job = typeof this._store.get === 'function'
            ? await this._store.get(key)
            : this._store._jobs && this._store._jobs.get(key);
        if (!job) throw _errCode('JOB_NOT_FOUND', `Mail queue job not found: ${key}`);
        if (!['dead', 'done'].includes(String(job.state)) && options.force !== true) {
            throw _errCode('JOB_NOT_TERMINAL', `Mail queue job ${key} is ${job.state}; only terminal jobs may be retried.`);
        }
        const now = Date.now();
        const requested = options.runAt instanceof Date
            ? options.runAt.getTime()
            : Number.isFinite(Number(options.runAt))
                ? Number(options.runAt)
                : Date.parse(options.runAt || '');
        job.runAt = Number.isFinite(requested) ? Math.max(now, requested) : now;
        job.state = job.runAt > now ? 'scheduled' : 'queued';
        job.attempts = options.resetAttempts === false ? Number(job.attempts) || 0 : 0;
        job.reason = null;
        job.updatedAt = now;
        job.stats = { ...(job.stats || {}), dispatchTs: 0 };
        if (typeof this._store.update === 'function') await this._store.update(job);
        this._removeScheduledJob(key);
        this._acceptIntoScheduler(job);
        this.emit('retry', key, { manual: true, runAt: job.runAt });
        return { ok: true, job: this._publicJob(job, options) };
    }

    async retryAll(options = {}) {
        const failed = await this.failedJobs({ ...options, limit: options.limit || 1000 });
        const results = [];
        for (let index = 0; index < failed.jobs.length; index++) {
            const job = failed.jobs[index];
            try { results.push(await this.retryJob(job.id, options)); }
            catch (error) { results.push({ ok: false, id: job.id, error: { code: error.code, message: error.message } }); }
            if ((index & 31) === 31) await new Promise((resolve) => setImmediate(resolve));
        }
        return { ok: results.every((result) => result.ok !== false), count: results.length, results };
    }

    async forgetJob(id, options = {}) {
        await this.ready();
        const key = String(id);
        const raw = typeof this._store.get === 'function'
            ? await this._store.get(key)
            : this._store._jobs && this._store._jobs.get(key);
        if (!raw) return { ok: true, id: key, removed: false };
        if (String(raw.state) === 'inflight') throw _errCode('JOB_INFLIGHT', `Inflight mail queue job cannot be forgotten: ${key}`);
        if (!['done', 'dead'].includes(String(raw.state)) && options.force !== true) {
            throw _errCode('JOB_NOT_TERMINAL', `Mail queue job ${key} is ${raw.state}; use force only after reviewing delivery risk.`);
        }
        this._removeScheduledJob(key);
        const result = typeof this._store.remove === 'function'
            ? await this._store.remove(key)
            : { id: key, removed: !!this._store._jobs && this._store._jobs.delete(key) };
        this._updateGauges();
        return { ok: true, ...result };
    }

    async pruneJobs(options = {}) {
        await this.ready();
        const olderThanMs = Math.max(0, Number(options.olderThanMs) || 30 * 24 * 60 * 60 * 1000);
        const before = Number(options.before) || Date.now() - olderThanMs;
        const states = options.states || options.state || ['done', 'dead'];
        if (typeof this._store.prune !== 'function') return { ok: false, reason: 'store_prune_unsupported', count: 0, removed: [] };
        return this._store.prune({ before, states, limit: options.limit });
    }

    async runOnce(options = {}) {
        await this.ready();
        this.resume();
        try { await this.drain(); }
        finally { this.pause(options.reason || 'mail:queue:once complete'); }
        return this.stats();
    }

    async work(options = {}) {
        await this.ready();
        this.resume();
        const signal = options.signal || null;
        if (signal && !signal.aborted) {
            await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
        }
        this.pause(options.reason || 'mail:queue:work stopped');
        return this.stats();
    }

    _publicJob(job, options = {}) {
        const output = {
            id: job.id,
            key: options.includeIdempotencyKey === true ? job.key : undefined,
            state: job.state,
            tenant: job.tenant,
            runAt: job.runAt,
            attempts: job.attempts,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
            reason: job.reason || null,
            provider: job.route && (job.route.failover && job.route.failover[job.route.ix] || job.route.primary) || null,
        };
        if (options.includeMessage === true) output.message = redactQueueMessage(job.message);
        return output;
    }

    _removeScheduledJob(id) {
        const key = String(id);
        for (const [tenant, jobs] of this._readyByTenant) {
            const filtered = jobs.filter((job) => String(job.id) !== key);
            if (filtered.length) this._readyByTenant.set(tenant, filtered);
            else this._readyByTenant.delete(tenant);
        }
        this._tenantOrder = this._tenantOrder.filter((tenant) => this._readyByTenant.has(tenant));
        this._tenantIx = this._tenantOrder.length ? this._tenantIx % this._tenantOrder.length : 0;
        if (Array.isArray(this._heap._a)) {
            const values = this._heap._a.filter((entry) => String(entry && entry.job && entry.job.id) !== key);
            this._heap._a.length = 0;
            for (const value of values) this._heap.push(value);
        }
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
        if (this._closing === true || this._paused === true) return;
        if (this._scheduleTimer) {
            clearTimeout(this._scheduleTimer);
            this._scheduleTimer = null;
        }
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
            if (this._closing === true || this._paused === true) return;
            const next = this._heap.peek();
            if (next) {
                const delay = Math.max(1, Math.min(2_147_483_647, Number(next.runAt) - Date.now() - this._clockSkewMs));
                this._scheduleTimer = setTimeout(() => {
                    this._scheduleTimer = null;
                    this._kick();
                }, delay);
            }
            if (this._allReadySize() > 0) this._kick();
        }
    }

    async _dispatchLoop() {
        try {
            for (;;) {
                // When saturated, slow cooperative dispatch until the queue
                // falls below the low-water mark.
                if (this._bpActive === true) {
                    await sleep(this._backpressure.sleepMs | 0);
                    const depthNow = this._allReadySize() + this._heap.size();
                    if (depthNow <= (this._backpressure.lowWaterMark | 0)) {
                        this._bpActive = false;
                    }
                }

                if (this._closing === true) break;
                if (this._paused === true) break;

                // global inflight caps
                if ((this._inflightGlobal | 0) >= (this._maxInflight | 0)) break;
                if ((this._inflightGlobal | 0) >= (this._concurrencyGlobal | 0)) break;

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
            // If still have ready capacity, schedule another pass. Future
            // scheduled work is handled by the scheduler timer, not a busy loop.
            if (!this._paused && !this._closing && this._allReadySize() > 0) this._kick();
            else if (this._allReadySize() === 0 && this._inflightGlobal === 0) this.emit("idle");
        }
    }

    /**
     * Small indirection that keeps the dispatch call site stable while hedging
     * remains part of the send/finalization path.
     */
    async _dispatchWithHedge(job, providerName) {
        return await this._doSend(job, providerName);
    }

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
            // Clear backpressure when the queue drains below low water.
            if (this._bpActive === true) {
                const depthNow = this._allReadySize() + this._heap.size();
                if (depthNow <= this._backpressure.lowWaterMark) {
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
            // Optional hedged dispatch. When hedging is disabled, await only
            // the primary promise; a permanently pending placeholder would
            // otherwise prevent Promise.any() from rejecting on primary failure.
            const primaryAC = new AbortController();
            const hedgedAC = new AbortController();
            let hedgeTimer = null;
            let hedgedStarted = false;
            let hedgedProvName = null;

            const primaryPromise = Promise.resolve()
                .then(() => prov.send(job.message, Object.assign({}, job.cfg, { signal: primaryAC.signal })))
                .then((res) => ({ ok: true, res, provider: providerName }));

            const hedgedMs = Math.max(0, Number(job.cfg && job.cfg.hedgedMs) || 0);
            const chain = Array.isArray(job.route && job.route.failover) ? job.route.failover : [];
            const nextIndex = (job.route && job.route.ix | 0) + 1;
            const nextProviderName = hedgedMs > 0 && nextIndex < chain.length ? chain[nextIndex] : null;
            const nextProvider = nextProviderName ? this._providers[nextProviderName] : null;

            const hedgePromise = nextProvider
                ? new Promise((resolve, reject) => {
                    hedgeTimer = setTimeout(() => {
                        hedgeTimer = null;
                        const now = Date.now();
                        const ceiling = this._provCeiling.get(nextProviderName) | 0 || this._concurrencyGlobal | 0;
                        const inProvider = this._inflightByProv.get(nextProviderName) | 0;
                        if (this._closing || this._paused) {
                            reject(_errCode('HEDGE_SKIPPED', 'Mail queue hedge was skipped because the queue is not dispatching.'));
                            return;
                        }
                        if (this._isProviderThrottled(nextProviderName, now) === true || inProvider >= ceiling || this._inflightGlobal >= this._maxInflight) {
                            reject(_errCode('HEDGE_SKIPPED', `Mail queue hedge was skipped for provider ${nextProviderName}.`));
                            return;
                        }

                        hedgedProvName = nextProviderName;
                        hedgedStarted = true;
                        this._inflightGlobal++;
                        this._incrMap(this._inflightByProv, hedgedProvName, +1);
                        this._incrMap(this._inflightByTenant, job.tenant, +1);
                        this._updateGauges();

                        Promise.resolve()
                            .then(() => nextProvider.send(job.message, Object.assign({}, job.cfg, { signal: hedgedAC.signal })))
                            .then((res) => resolve({ ok: true, res, provider: hedgedProvName }), reject);
                    }, hedgedMs);
                })
                : null;

            let winner;
            try {
                winner = hedgePromise
                    ? await Promise.any([primaryPromise, hedgePromise])
                    : await primaryPromise;
            } catch (aggregate) {
                if (hedgeTimer) clearTimeout(hedgeTimer);
                hedgeTimer = null;
                if (hedgedStarted === true && hedgedProvName) {
                    try { hedgedAC.abort(); } catch {}
                    this._inflightGlobal--;
                    this._incrMap(this._inflightByProv, hedgedProvName, -1);
                    this._incrMap(this._inflightByTenant, job.tenant, -1);
                    this._updateGauges();
                }
                throw aggregate && aggregate.errors && aggregate.errors[0]
                    ? aggregate.errors[0]
                    : aggregate;
            }

            if (hedgeTimer) clearTimeout(hedgeTimer);
            hedgeTimer = null;
            if (winner.provider === providerName) {
                if (hedgedStarted === true && hedgedProvName) {
                    try { hedgedAC.abort(); } catch {}
                    this._inflightGlobal--;
                    this._incrMap(this._inflightByProv, hedgedProvName, -1);
                    this._incrMap(this._inflightByTenant, job.tenant, -1);
                    this._updateGauges();
                }
            } else {
                try { primaryAC.abort(); } catch {}
                this._inflightGlobal--;
                this._incrMap(this._inflightByProv, providerName, -1);
                this._incrMap(this._inflightByTenant, job.tenant, -1);
                this._updateGauges();
            }

            this._inc('mail_jobs_ack_total');
            await finalize(null, winner.res, 'ack', winner.provider);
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
                // Release the failed provider's inflight accounting before the
                // job is admitted to the next provider. The legacy path
                // requeued without finalizing, permanently consuming global,
                // provider, and tenant capacity after each failover.
                this._inflightGlobal = Math.max(0, this._inflightGlobal - 1);
                this._incrMap(this._inflightByProv, providerName, -1);
                this._incrMap(this._inflightByTenant, job.tenant, -1);
                job.state = "queued";
                job.updatedAt = Date.now();
                job.stats = Object.assign({}, job.stats, { dispatchTs: 0 });
                await this._store.update(job);
                this._enqueueFront(job);
                this._updateGauges();
                this.emit("nack", job.id, { provider: providerName, code: e && e.code, failover: true });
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


function fallbackStoreList(store, options = {}) {
    let jobs = Array.from(store && store._jobs && store._jobs.values ? store._jobs.values() : []);
    const states = new Set([].concat(options.state || options.states || []).flatMap((value) => String(value).split(',')).map((value) => value.trim()).filter(Boolean));
    if (states.size) jobs = jobs.filter((job) => states.has(String(job.state)));
    if (options.tenant != null) jobs = jobs.filter((job) => String(job.tenant) === String(options.tenant));
    jobs.sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
    const offset = Math.max(0, Number(options.offset) || 0);
    const limit = Math.max(1, Math.min(10000, Number(options.limit) || 100));
    return { total: jobs.length, offset, limit, jobs: jobs.slice(offset, offset + limit) };
}

function redactQueueMessage(message) {
    if (!message || typeof message !== 'object') return message;
    const output = {};
    for (const key of ['subject', 'provider', 'priority', 'scheduleAt', 'expiresAt', 'tags', 'metadata']) {
        if (message[key] !== undefined) output[key] = message[key];
    }
    const count = (value) => Array.isArray(value) ? value.length : value ? 1 : 0;
    output.recipients = { to: count(message.to || message._to), cc: count(message.cc || message._cc), bcc: count(message.bcc || message._bcc) };
    output.attachments = count(message.attachments || message._attachments);
    return output;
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


function _withTimeout(promise, timeoutMs, label) {
    const ms = Math.max(0, Number(timeoutMs) || 0);
    if (!ms) return Promise.resolve(promise);
    let timer;
    return Promise.race([
        Promise.resolve(promise).finally(() => clearTimeout(timer)),
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(_errCode('QUEUE_CLOSE_TIMEOUT', `${label} timed out after ${ms}ms`)), ms);
        }),
    ]);
}

module.exports = MailJobQueue;
