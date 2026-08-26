"use strict";
import EventEmitter from "node:events";
import utils from "../../submodules/utils/index.js";
import { Transform } from "node:stream";


/**
 * ConfigManager — Transform-based orchestrator for rawnode-config
 * CommonJS only, zero deps (Node core).
 */
// moved import for { Transform }// moved import for EventEmitter

function isPlainObject(v) {
    return v !== null && typeof v === "object" && Array.isArray(v) === false;
}

// ---- safe dotpath helpers (local, zero-dep) ----
function setAt(obj, path, value) {
    const parts = String(path || "").split(".");
    let cur = obj;
    for (let i = 0; i < parts.length; i += 1) {
        const k = parts[i];
        if (k === "__proto__" || k === "constructor" || k === "prototype") {
            return;
        }
        if (i === parts.length - 1) {
            cur[k] = value;
            return;
        }
        if (cur[k] === undefined || cur[k] === null || typeof cur[k] !== "object") {
            cur[k] = {};
        }
        cur = cur[k];
    }
}
function delAt(obj, path) {
    const parts = String(path || "").split(".");
    if (parts.length === 0) {
        return;
    }
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i += 1) {
        const k = parts[i];
        if (k === "__proto__" || k === "constructor" || k === "prototype") {
            return;
        }
        const next = cur[k];
        if (next === undefined || next === null || typeof next !== "object") {
            return;
        }
        cur = next;
    }
    const last = parts[parts.length - 1];
    if (last === "__proto__" || last === "constructor" || last === "prototype") {
        return;
    }
    try {
        delete cur[last];
    } catch (_e) {
        /* ignore */
    }
}
function clone(v) {
    if (Array.isArray(v)) {
        return v.map(clone);
    }
    if (isPlainObject(v)) {
        const o = {};
        const ks = Object.keys(v);
        for (let i = 0; i < ks.length; i += 1) {
            const k = ks[i];
            if (k === "__proto__" || k === "constructor" || k === "prototype") {
                continue;
            }
            o[k] = clone(v[k]);
        }
        return o;
    }
    return v;
}
function mergePolicy(target, source, policy) {
    const arrays = (policy && policy.arrays) || "replace"; // 'replace'|'concat'|'unique'
    const objects = (policy && policy.objects) || "merge"; // 'merge'|'replace'
    function mergeInto(t, s) {
        if (Array.isArray(s)) {
            if (Array.isArray(t) === false) {
                t = [];
            }
            if (arrays === "replace") {
                return s.slice();
            }
            if (arrays === "concat") {
                return t.concat(s).slice();
            }
            if (arrays === "unique") {
                const seen = new Set();
                const out = [];
                const both = t.concat(s);
                for (let i = 0; i < both.length; i += 1) {
                    const key = JSON.stringify(both[i]);
                    if (seen.has(key) === false) {
                        seen.add(key);
                        out.push(both[i]);
                    }
                }
                return out;
            }
            return s.slice();
        }
        if (isPlainObject(s) === false) {
            return clone(s);
        }
        if (objects === "replace") {
            return clone(s);
        }
        if (isPlainObject(t) === false) {
            t = {};
        }
        const ks = Object.keys(s);
        for (let i = 0; i < ks.length; i += 1) {
            const k = ks[i];
            if (k === "__proto__" || k === "constructor" || k === "prototype") {
                continue;
            }
            t[k] = mergeInto(t[k], s[k]);
        }
        return t;
    }
    return mergeInto(target, source);
}

// Best-effort env substitution (prefix-filtered). If a util is available we'll prefer it.
function substituteEnvInTree(tree, opts) {
    const allow = opts && opts.prefix;
    function allowKey(name) {
        if (!allow) {
            return true;
        }
        if (allow instanceof RegExp) {
            return allow.test(name);
        }
        if (typeof allow === "string") {
            return String(name).startsWith(allow);
        }
        return true;
    }
    function walk(v) {
        if (typeof v === "string") {
            // ${env:NAME} or ${NAME}
            const rx = /\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)\}/g;
            let changed = false;
            const out = v.replace(rx, function (_m, name) {
                if (allowKey(name) === false) {
                    return _m;
                }
                const rep = process.env[name];
                if (typeof rep === "string") {
                    changed = true;
                    return rep;
                }
                return _m;
            });
            return changed ? out : v;
        }
        if (Array.isArray(v)) {
            return v.map(walk);
        }
        if (isPlainObject(v)) {
            const o = {};
            const ks = Object.keys(v);
            for (let i = 0; i < ks.length; i += 1) {
                o[ks[i]] = walk(v[ks[i]]);
            }
            return o;
        }
        return v;
    }
    return walk(tree);
}

class ConfigManager extends Transform {
    constructor(opts) {
        super({ objectMode: true, highWaterMark: opts && typeof opts.highWaterMark === "number" ? opts.highWaterMark : 64 });
        this._opts = Object.assign(
            {
                applyPolicy: { arrays: "replace", objects: "merge" },
                overflowPolicy: "block",
                batchSize: 32,
                yieldEvery: 32,
                envSubst: { enabled: true, prefix: undefined },
                validate: { strict: true },
            },
            opts || {}
        );
        if (!this._opts.config) {
            throw new Error("ConfigManager: opts.config is required");
        }
        this._cfg = this._opts.config;

        // hooks
        this._hooks = { beforeParse: [], afterParse: [], beforeMerge: [], afterMerge: [], beforeValidate: [], afterValidate: [], beforeApply: [], afterApply: [], onSourceEvent: [], onError: [] };

        // mailbox / batching
        this._queue = [];
        this._processing = false;
        this._opsSinceYield = 0;

        // stats / version
        this._version = 0;
        this._stats = {
            ingest_total: 0,
            apply_total: { applied: 0, invalid: 0, noop: 0 },
            bytes_in_total: 0,
            ops_total: { set: 0, merge: 0, delete: 0 },
            durations_ms: { parse: 0, merge: 0, validate: 0, apply: 0 },
        };

        // optional external utils (best-effort)
        try {
            // Prefer project utilities when path resolution matches the typical layout.
           // moved import for utils
            this._externalSubst = typeof utils.substituteEnvVariables === "function" ? utils.substituteEnvVariables : null;
            this._externalValidate = typeof utils.validateConfig === "function" ? utils.validateConfig : null;
        } catch (_e) {
            this._externalSubst = null;
            this._externalValidate = null;
        }

        // redaction predicate
        this._redact =
            typeof this._opts.redact === "function"
                ? this._opts.redact
                : function () {
                      return false;
                  };

        // re-emit Config change/reload as structured events when changes happen outside this stream (e.g., file watch)
        const self = this;
        this._onCfgChange = function (diff) {
            self._version = (self._version | 0) + 1;
            const evt = { type: "change", diff: Array.isArray(diff) ? diff : [], source: { kind: "config", name: "config", meta: {} }, timings: { parseMs: 0, validateMs: 0, mergeMs: 0, totalMs: 0 }, version: self._version };
            self.push(evt);
            self.emit("change", evt);
        };
        this._cfg.on("change", this._onCfgChange);
    }

    // ---- hooks/plugins ----
    hooks(h) {
        if (h && typeof h === "object") {
            const names = Object.keys(h);
            for (let i = 0; i < names.length; i += 1) {
                const k = names[i];
                if (Array.isArray(this._hooks[k]) === true && typeof h[k] === "function") {
                    this._hooks[k].push(h[k]);
                }
            }
        }
        return this;
    }
    use(plugin, opts) {
        if (typeof plugin === "function") {
            plugin(this, opts || {});
        }
        return this;
    }

    // ---- lifecycle ----
    async start() {
        this.emit("ready");
        return this;
    }
    async reload() {
        await this._cfg.reload();
        this.emit("reload");
        return this;
    }
    async stop() {
        if (typeof this._onCfgChange === "function") {
            try {
                this._cfg.removeListener("change", this._onCfgChange);
            } catch (_e) {}
        }
        this.emit("close");
        return this;
    }

    // ---- ingestion helpers (object-mode) ----
    set(path, value, opts) {
        this.write({ op: "set", path: path, value: value, scope: (opts && opts.scope) || "runtime" });
        return this;
    }
    merge(value, opts) {
        this.write({ op: "merge", value: value, scope: (opts && opts.scope) || "runtime" });
        return this;
    }
    del(path, opts) {
        this.write({ op: "delete", path: path, scope: (opts && opts.scope) || "runtime" });
        return this;
    }

    // stubs for sources (can be wired as needed)
    mountFileLayer(_spec) {
        return this;
    }
    linkRemote(spec) {
        if (spec) {
            try {
                this._cfg.linkRemote(spec);
            } catch (_e) {}
        }
        return this;
    }
    unmount(_name) {
        return this;
    }

    snapshot(opts) {
        return this._cfg.snapshot({ maskSecrets: (opts && opts.maskSecrets) !== false });
    }
    export(opts) {
        return this._cfg.export(opts || {});
    }
    stats() {
        return Object.assign({}, this._stats, { version: this._version });
    }

    // ---- Transform contract ----
    _transform(chunk, _enc, cb) {
        try {
            const t0 = Date.now();
            const records = this._parseChunk(chunk);
            this._stats.durations_ms.parse += Date.now() - t0;
            for (let i = 0; i < records.length; i += 1) {
                this._queue.push(records[i]);
            }
            this._maybeProcess();
            cb();
        } catch (err) {
            this._emitHook("onError", { error: err });
            this.emit("source:error", { error: err, ctx: { where: "transform" } });
            cb(); // swallow to keep stream alive
        }
    }

    _flush(cb) {
        if (this._processing === false && this._queue.length === 0) {
            cb();
            return;
        }
        const self = this;
        (function drain() {
            if (self._processing === false && self._queue.length === 0) {
                cb();
                return;
            }
            setImmediate(drain);
        })();
    }

    _maybeProcess() {
        if (this._processing === true) {
            return;
        }
        this._processing = true;
        const self = this;
        (function loop() {
            if (self._queue.length === 0) {
                self._processing = false;
                return;
            }
            const batch = self._queue.splice(0, self._opts.batchSize | 0);
            self._applyBatch(batch)
                .then(function () {
                    self._opsSinceYield += batch.length;
                    if ((self._opsSinceYield | 0) >= (self._opts.yieldEvery | 0)) {
                        self._opsSinceYield = 0;
                        setImmediate(loop);
                    } else {
                        queueMicrotask(loop);
                    }
                })
                .catch(function () {
                    setImmediate(loop);
                });
        })();
    }

    async _applyBatch(batch) {
        if (!Array.isArray(batch) || batch.length === 0) {
            return;
        }

        const tMerge0 = Date.now();

        // Stage: start from current snapshot (unmasked)
        const staged = this._cfg.snapshot({ maskSecrets: false });
        const nextTree = clone(staged);

        // Merge ops into staged (respect policy)
        for (let i = 0; i < batch.length; i += 1) {
            const r = batch[i];
            if (r.op === "set") {
                setAt(nextTree, r.path, r.value);
            } else if (r.op === "merge") {
                mergePolicy(nextTree, r.value || {}, this._opts.applyPolicy);
            } else if (r.op === "delete") {
                delAt(nextTree, r.path);
            }
        }
        const mergeMs = Date.now() - tMerge0;
        this._stats.durations_ms.merge += mergeMs;

        // Env substitution (pre-validate)
        const tVal0 = Date.now();
        let prepared = nextTree;
        try {
            if (this._opts.envSubst && this._opts.envSubst.enabled !== false) {
                if (this._externalSubst) {
                    const maybe = this._externalSubst(prepared, { prefix: this._opts.envSubst.prefix });
                    if (maybe && typeof maybe === "object") {
                        prepared = maybe;
                    }
                } else {
                    prepared = substituteEnvInTree(prepared, { prefix: this._opts.envSubst.prefix });
                }
            }
        } catch (_e) {
            /* ignore */
        }

        // Validate (fail-closed when possible)
        let ok = true;
        let errors = [];
        try {
            if (this._externalValidate) {
                const res = this._externalValidate(prepared, { strict: !!(this._opts.validate && this._opts.validate.strict === true) });
                if (res && typeof res.ok === "boolean") {
                    ok = res.ok;
                    errors = Array.isArray(res.errors) ? res.errors : [];
                }
            }
        } catch (_e) {
            ok = false;
            errors = [{ message: "validate threw", error: String((_e && _e.message) || _e) }];
        }
        const validateMs = Date.now() - tVal0;
        this._stats.durations_ms.validate += validateMs;

        if (ok === false) {
            this._stats.apply_total.invalid += 1;
            const evtInv = {
                type: "invalid",
                errors: errors,
                source: { kind: "runtime", name: "writable", meta: {} },
                timings: { parseMs: 0, validateMs: validateMs, mergeMs: mergeMs, totalMs: mergeMs + validateMs },
                version: this._version,
            };
            this.push(evtInv);
            this.emit("invalid", evtInv);
            return;
        }

        // Apply atomically via transaction (collect diff from Config's 'change')
        const tApply0 = Date.now();
        const diff = await new Promise((resolve) => {
            const onChange = (d) => {
                try {
                    this._cfg.removeListener("change", onChange);
                } catch (_e) {}
                resolve(Array.isArray(d) ? d : []);
            };
            this._cfg.on("change", onChange);
            this._cfg
                .transaction((tx) => {
                    for (let i = 0; i < batch.length; i += 1) {
                        const r = batch[i];
                        if (r.op === "set") {
                            tx.set(r.path, r.value, { scope: r.scope });
                        } else if (r.op === "merge") {
                            tx.merge(r.value || {}, { scope: r.scope });
                        } else if (r.op === "delete") {
                            if (typeof tx.del === "function") {
                                tx.del(r.path, { scope: r.scope });
                            }
                        }
                    }
                })
                .catch(function () {
                    /* swallow to keep stream consistent */
                });
        });
        const applyMs = Date.now() - tApply0;
        this._stats.durations_ms.apply += applyMs;

        const totalMs = mergeMs + validateMs + applyMs;
        this._version = (this._version | 0) + 1;

        const evt =
            diff && diff.length > 0
                ? { type: "change", diff: diff, source: { kind: "runtime", name: "writable", meta: {} }, timings: { parseMs: 0, validateMs: validateMs, mergeMs: mergeMs, totalMs: totalMs }, version: this._version }
                : { type: "noop", timings: { parseMs: 0, validateMs: validateMs, mergeMs: mergeMs, totalMs: totalMs }, version: this._version };

        if (evt.type === "change") {
            this._stats.apply_total.applied += 1;
        } else {
            this._stats.apply_total.noop += 1;
        }
        this.push(evt);
        this.emit(evt.type, evt);
    }

    // ---- parsing/normalization ----
    _parseChunk(chunk) {
        this._emitHook("beforeParse", { chunk: chunk });
        const out = [];
        if (Buffer.isBuffer(chunk)) {
            this._stats.bytes_in_total += chunk.length;
            const s = chunk.toString("utf8");
            pushMaybeJSONRecords(s, out);
        } else if (typeof chunk === "string") {
            this._stats.bytes_in_total += Buffer.byteLength(chunk, "utf8");
            pushMaybeJSONRecords(chunk, out);
        } else if (isPlainObject(chunk)) {
            if (chunk.op) {
                out.push(normalizeRecord(chunk));
            } else {
                out.push(normalizeRecord({ op: "merge", value: chunk, scope: chunk.scope || "runtime" }));
            }
        } else {
            // ignore other types
        }
        for (let i = 0; i < out.length; i += 1) {
            this._stats.ingest_total += 1;
            this._stats.ops_total[out[i].op] = (this._stats.ops_total[out[i].op] | 0) + 1;
            this._emitHook("afterParse", { record: out[i] });
        }
        return out;

        function pushMaybeJSONRecords(s) {
            // NDJSON support
            if (s.indexOf("\n") > -1) {
                const lines = s.split(/\r?\n/);
                for (let i = 0; i < lines.length; i += 1) {
                    const line = lines[i].trim();
                    if (line === "") {
                        continue;
                    }
                    try {
                        out.push(normalizeRecord(JSON.parse(line)));
                    } catch (_e) {
                        /* ignore malformed lines */
                    }
                }
                return;
            }
            // single JSON
            try {
                const obj = JSON.parse(s);
                if (Array.isArray(obj)) {
                    for (let i = 0; i < obj.length; i += 1) {
                        out.push(normalizeRecord(obj[i]));
                    }
                } else if (isPlainObject(obj)) {
                    out.push(normalizeRecord(obj.op ? obj : { op: "merge", value: obj }));
                }
            } catch (_e) {
                /* ignore */
            }
        }

        function normalizeRecord(r) {
            const rec = { op: String(r.op || "merge"), path: r.path, value: r.value, scope: r.scope === "session" ? "session" : "runtime" };
            if (rec.op === "set" || rec.op === "delete") {
                if (typeof rec.path !== "string" || rec.path.length === 0) {
                    throw new Error("invalid patch: path required for " + rec.op);
                }
                if (/[^\w.\[\]-]/.test(rec.path) === true) {
                    throw new Error("invalid path: " + rec.path);
                }
            }
            if (rec.op === "merge") {
                if (rec.value === null || typeof rec.value !== "object") {
                    rec.value = {};
                }
            }
            return rec;
        }
    }

    _emitHook(name, ctx) {
        const arr = this._hooks[name];
        if (Array.isArray(arr) === false || arr.length === 0) {
            return;
        }
        for (let i = 0; i < arr.length; i += 1) {
            try {
                const res = arr[i](ctx);
                if (res && typeof res.then === "function") {
                    /* fire-and-forget */
                }
            } catch (_e) {
                /* ignore */
            }
        }
    }
}

export default ConfigManager;


