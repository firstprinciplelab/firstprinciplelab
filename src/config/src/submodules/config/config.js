'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import EventEmitter from "node:events";
import path from "node:path";
import { readAllLayers, watchDirs } from "./storage/files/index.js";
import { readEnv } from "./storage/env/index.js";
import { parseArgv } from "./storage/argv/index.js";
import { computeDiff } from "./diff/index.js";
import { Hooks } from "./hooks/index.js";
import { SchemaManager } from "./schema/index.js";
import { evaluateFlag, pickVariant } from "./flags/index.js";
import { expandRefs } from "./refs/index.js";
import { createPullRemote } from "./remotes/pull/index.js";
import { createSSE } from "./remotes/sse/index.js";
import { MissingKeyError } from "./errors/index.js";
import { createMetrics } from "./metrics/index.js";
import { substituteEnvVariables, validateConfig } from "../utils/index.js";
import { deepClone, deepSet, deepMerge, deepDelete, compileResolver } from "./pipeline/index.js";
import { installEnterpriseControlPlane } from "../core/enterprise-control-plane.js";
import { installEnterpriseRuntime } from "../../enterprise/install.js";
import { resolveCompatibilityProfile } from "../../enterprise/compatibility/CompatibilityProfile.js";
import { BoundedLRU } from "../../enterprise/runtime/BoundedLRU.js";
import { ConfigError } from "../../enterprise/errors/ConfigError.js";


// src/submodules/config/config.js
// moved import for EventEmitter// moved import for path
// moved import for { readAllLayers, watchDirs }// moved import for { readEnv }// moved import for { parseArgv }
// const { deepClone, deepSet, deepMerge, compileResolver } = require('./pipeline');// moved import for { deepClone, deepSet, deepMerge, deepDelete, compileResolver }
// moved import for { computeDiff }// moved import for { Hooks }// moved import for { SchemaManager }// moved import for { evaluateFlag, pickVariant }// moved import for { expandRefs }// moved import for { createPullRemote }// moved import for { createSSE }// moved import for { MissingKeyError }// moved import for { createMetrics }// moved import for { substituteEnvVariables, validateConfig }


function deepFreezeAdvanced(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreezeAdvanced(child, seen);
  return Object.freeze(value);
}

class Config extends EventEmitter {
  constructor(opts) {
    super();
    const defaults = {
      root: process.cwd(),
      env: process.env.NODE_ENV || 'development',
      immutableEnv: true,
      allowJS: false,
      watch: false,
      sources: { files: true, env: true, argv: true, remote: [] },
      logger: {},
      redact: function (key) { return /password|secret|token|api[-_]?key/i.test(String(key)); },
      maxBytes: 2 * 1024 * 1024,
      profile: 'compat'
    };
    this.opts = Object.assign({}, defaults, opts || {});
    this.compatibility = resolveCompatibilityProfile(this.opts.profile || this.opts.compatibility, this.opts.compatibilityOverrides || {});
    if (opts?.allowJS === undefined) this.opts.allowJS = this.compatibility.executableConfig;
    this.ready = false;
    this._baseTree = Object.freeze({});
    this._remoteTree = Object.freeze({});
    this._tree = Object.freeze({});
    this._runtime = {};
    this._session = {};
    this._resolverCache = new BoundedLRU(this.compatibility.pathCacheMax || 2048);
    this._hooks = new Hooks();
    this._schema = new SchemaManager();
    this._enableRefs = false;
    this._watchClose = null;
    this._remotes = new Map();
    this._explain = [];
    this._explainLimit = 200;
    this._closing = false;

    this.logger = {
      info: typeof this.opts.logger.info === 'function' ? this.opts.logger.info : function () {},
      warn: typeof this.opts.logger.warn === 'function' ? this.opts.logger.warn : function () {},
      error: typeof this.opts.logger.error === 'function' ? this.opts.logger.error : function () {}
    };

    this.metrics = createMetrics(this.opts.metrics);

    installEnterpriseControlPlane(this, this.opts.enterprise || {});
    installEnterpriseRuntime(this, {
      ...(this.opts.enterprise || {}),
      profile: this.compatibility,
      env: this.opts.env,
      tenantResolver: this.opts.tenantResolver,
      lastKnownGood: false,
    });
  }

  async load() {
    this.configureEnterpriseRuntime?.({ profile: this.compatibility, env: this.opts.env, tenantResolver: this.opts.tenantResolver });
    const tDone = this.metrics.timer('config_parse_duration_seconds');
    await this._hooks.run('beforeRead', { opts: this.opts });
    const layers = this.opts.sources && this.opts.sources.files !== false
      ? await readAllLayers(this.opts.root, this.opts.env, { allowJS: this.opts.allowJS, maxBytes: this.opts.maxBytes })
      : [];

    await this._hooks.run('afterRead', { layers });

    const base = {};
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      await this._hooks.run('beforeMerge', { name: layer.name, data: layer.data, target: base });
      deepMerge(base, layer.data, { maxDepth: 128 });
      await this._hooks.run('afterMerge', { name: layer.name, target: base });
    }

    // Remote (pulled) layer
    const remote = deepClone(this._remoteTree);

    // Environment variables layer (immutable by default)
    let envObj = {};
    if (this.opts.sources && this.opts.sources.env !== false) {
      envObj = readEnv(process.env, { prefix: this.opts.envPrefix });
    }

    // Argv layer
    let argvObj = {};
    if (this.opts.sources && this.opts.sources.argv !== false) {
      argvObj = parseArgv(process.argv.slice(2));
    }

    // Compose precedence (low -> high):
    // defaults -> base -> envDir -> remote -> env_overrides -> local -> env vars -> argv -> runtime -> session
    // Our readAllLayers returned [defaults, base, env, env_overrides, local] in order.
    const composed = {};
    if (layers[0]) { deepMerge(composed, layers[0].data); }
    if (layers[1]) { deepMerge(composed, layers[1].data); }
    if (layers[2]) { deepMerge(composed, layers[2].data); }
    deepMerge(composed, remote);
    if (layers[3]) { deepMerge(composed, layers[3].data); }
    if (layers[4]) { deepMerge(composed, layers[4].data); }
    deepMerge(composed, envObj);
    deepMerge(composed, argvObj);


    // --- Env substitution (pre-validate) ---
try {
  if (this.opts && this.opts.envSubst && this.opts.envSubst.enabled !== false && typeof substituteEnvVariables === 'function') {
    const prefix = (this.opts.envSubst && this.opts.envSubst.prefix) || undefined;
    // mutate-in-place or accept returned tree (both supported)
    const maybe = substituteEnvVariables(composed, { prefix: prefix });
    if (maybe && typeof maybe === 'object') { /* accept returned substituted tree */ for (const k in composed) { delete composed[k]; } deepMerge(composed, maybe); }
  }
} catch (_e) { /* ignore env substitution errors to remain backward compatible */ }


    await this._hooks.run('beforeValidate', { tree: composed, schema: this._schema });
    //const { ok, errors } = this._schema.validate(composed);
    const schemaValidation = this._schema.validate(composed);
    let { ok, errors } = schemaValidation;
    let normalizedComposed = schemaValidation.normalized || composed;
if (typeof validateConfig === 'function') {
  try {
    const v = validateConfig(composed, { strict: !!(this.opts && this.opts.validate && this.opts.validate.strict === true) });
    if (v && typeof v.ok === 'boolean') {
      ok = v.ok;
      errors = Array.isArray(v.errors) ? v.errors : (errors || []);
    }
  } catch (_e) { /* ignore to preserve backward-compat */ }
}

    await this._hooks.run('afterValidate', { ok, errors });
    if (ok === false) {
      this.metrics.inc('config_errors_total', 1);
      this.emit('error', new Error('config validation failed'));
    }

    let compiled = normalizedComposed;
    if (this._enableRefs === true) {
      compiled = expandRefs(normalizedComposed, (key) => this._getInternal(key, undefined), { maxRefs: 1000 });
    }

    const frozenBase = Object.freeze(deepClone(compiled));
    this._baseTree = frozenBase;

    // Now overlay runtime and session
    const withRuntime = deepClone(frozenBase);
    if (this._runtime && typeof this._runtime === 'object') { deepMerge(withRuntime, this._runtime); }
    if (this._session && typeof this._session === 'object') { deepMerge(withRuntime, this._session); }

    const nextTree = Object.freeze(withRuntime);
    const prevTree = this._tree;

    this._publish(nextTree, { source: 'load', actor: 'system' });
    this.ready = true;

    const diff = computeDiff(prevTree, nextTree);

    await this._hooks.run('beforeApply', { prevTree, nextTree, diff });
    tDone();
    this.metrics.inc('config_reload_total', 1);
    this.emit('change', diff);
    await this._hooks.run('afterApply', { diff });

    // Watchers
    if (this.opts.watch) {
      if (this._watchClose !== null) { try { this._watchClose(); } catch (_e) {} }
      const debounceMs = (this.opts.watch && typeof this.opts.watch.debounceMs === 'number') ? this.opts.watch.debounceMs : 120;
      this._watchClose = watchDirs(this.opts.root, this.opts.env, debounceMs, () => {
        if (this._closing === false) {
          this.reload().catch(() => {});
        }
      });
    }

    // Start remotes that were pre-linked via opts.sources.remote
    if (Array.isArray(this.opts.sources && this.opts.sources.remote)) {
      for (let i = 0; i < this.opts.sources.remote.length; i += 1) {
        const spec = this.opts.sources.remote[i];
        if (this._remotes.has(spec.name)) { continue; }
        this.linkRemote(spec);
      }
    }

    return this;
  }

  /**
 * Load a precompiled snapshot tree, overlay env (optional), validate, and publish atomically.
 * Compatible with: config.loadSnapshot(obj, { cwd, env, envOverlayPrefix, envOverlayDelim, watch, strict, redactDiffOnReload })
 */
async loadSnapshotAsyncLegacy(snapshot, opts) {
  const options = opts || {};
  const tDone = this.metrics.timer('config_parse_duration_seconds');
  await this._hooks.run('beforeRead', { snapshot, opts: options });

  // 1) Base from provided snapshot
  const baseTree = deepClone(snapshot || {});

  // 2) Optional env overlay (prefix-limited)
  let envObj = {};
  const prefix = (typeof options.envOverlayPrefix === 'string')
    ? options.envOverlayPrefix
    : this.opts.envPrefix;
  if (options.envOverlayPrefix !== false) {
    envObj = readEnv(process.env, { prefix }); // maps RAWNODE__A__B -> a.b
  }

  // 3) Keep existing remote layer
  const remote = deepClone(this._remoteTree);

  // Compose precedence: snapshot -> remote -> env overlay
  const composed = {};
  deepMerge(composed, baseTree);
  deepMerge(composed, remote);
  deepMerge(composed, envObj);

  // Validate
  await this._hooks.run('beforeValidate', { tree: composed, schema: this._schema });
  const { ok, errors } = this._schema.validate(composed);
  await this._hooks.run('afterValidate', { ok, errors });
  if (ok === false) {
    this.metrics.inc('config_errors_total', 1);
    this.emit('error', new Error('config validation failed'));
    if (options.strict === true) { tDone(); return this; } // fail-closed when strict
  }

  // Expand ${ref:...} if enabled
  let compiled = composed;
  if (this._enableRefs === true) {
    compiled = expandRefs(composed, (key) => this._getInternal(key, undefined), { maxRefs: 1000 });
  }

  // Freeze base
  const frozenBase = Object.freeze(deepClone(compiled));
  this._baseTree = frozenBase;

  // Overlay runtime & session (copy-on-write)
  const withRuntime = deepClone(frozenBase);
  if (this._runtime && typeof this._runtime === 'object') { deepMerge(withRuntime, this._runtime); }
  if (this._session && typeof this._session === 'object') { deepMerge(withRuntime, this._session); }

  const nextTree = Object.freeze(withRuntime);
  const prevTree = this._tree;

  // Publish atomically
  this._publish(nextTree, { source: 'snapshot-legacy-async', actor: 'system' });
  this.ready = true;

  // Diff (optional redaction)
  function maskDiff(list, redact, mask) {
    if (mask !== true) { return list; }
    const out = new Array(list.length);
    for (let i = 0; i < list.length; i += 1) {
      const d = list[i];
      const should = typeof redact === 'function' ? (redact(d.path) === true) : false;
      out[i] = should
        ? { path: d.path, old: (d.old === undefined ? undefined : '****'), value: (d.value === undefined ? undefined : '****'), type: d.type }
        : d;
    }
    return out;
  }
  const rawDiff = computeDiff(prevTree, nextTree);
  const diff = maskDiff(rawDiff, this.opts.redact, options.redactDiffOnReload === true);

  await this._hooks.run('beforeApply', { prevTree, nextTree, diff });
  tDone();
  this.metrics.inc('config_reload_total', 1);
  this.emit('change', diff);
  await this._hooks.run('afterApply', { diff });

  // Watch override
  if (options.watch === false && typeof this._watchClose === 'function') {
    try { this._watchClose(); } catch (_e) {}
    this._watchClose = null;
  }

  // Allow caller to adjust cwd/env for later ops
  if (typeof options.cwd === 'string') { this.opts.root = options.cwd; }
  if (typeof options.env === 'string') { this.opts.env = options.env; }

  return this;
}


  /**
   * Synchronous snapshot loader:
   * - No I/O, applies a plain-object snapshot immediately.
   * - Optionally overlays env vars (prefix allowlist).
   * - Validates via Schema; if {strict:true} and invalid → does not publish.
   * - Emits a single 'change' diff and runs hooks (fire-and-forget).
   */
  loadSnapshotSync(snapshot, opts) {
    const options = opts || {};
    if (options.profile || options.compatibility) {
      this.compatibility = resolveCompatibilityProfile(options.profile || options.compatibility, options.compatibilityOverrides || {});
    }
    this.configureEnterpriseRuntime?.({ profile: this.compatibility, env: options.env || this.opts.env, tenantResolver: options.tenantResolver ?? this.opts.tenantResolver });

    // Hooks (do not await; keep this sync)
    try { this._hooks.run('beforeRead', { snapshot, opts: options }); } catch (_e) {}

    // 1) Base from provided snapshot (no disk I/O)
    const baseTree = deepClone(snapshot || {});

    // 2) Remote layer (if any already linked)
    const remote = deepClone(this._remoteTree);

    // 3) Optional env overlay (prefix-limited)
    let envObj = {};
    const prefix = (typeof options.envOverlayPrefix === 'string')
      ? options.envOverlayPrefix
      : this.opts.envPrefix;
    if (options.envOverlayPrefix !== false) {
      envObj = readEnv(process.env, { prefix }); // RAWNODE__A__B → a.b
    }

    // Compose precedence: snapshot -> remote -> env overlay
    const composed = {};
    deepMerge(composed, baseTree);
    deepMerge(composed, remote);
    deepMerge(composed, envObj);

    // Schema validation (fail-closed when strict)
    try { this._hooks.run('beforeValidate', { tree: composed, schema: this._schema }); } catch (_e) {}
    const schemaValidation = this._schema.validate(composed);
    const { ok, errors } = schemaValidation;
    const normalizedComposed = schemaValidation.normalized || composed;
    try { this._hooks.run('afterValidate', { ok, errors }); } catch (_e) {}
    if (ok === false) {
      this.metrics.inc('config_errors_total', 1);
      this.emit('error', new Error('config validation failed'));
      if (options.strict === true) {
        // Do not publish invalid tree in strict mode
        return this;
      }
    }

    // Optional ${ref:} compile
    let compiled = normalizedComposed;
    if (this._enableRefs === true) {
      compiled = expandRefs(normalizedComposed, (key) => this._getInternal(key, undefined), { maxRefs: 1000 });
    }

    // Publish base, then overlay runtime/session, atomically swap
    const frozenBase = Object.freeze(deepClone(compiled));
    this._baseTree = frozenBase;

    const withMemory = deepClone(frozenBase);
    if (this._runtime && typeof this._runtime === 'object') { deepMerge(withMemory, this._runtime); }
    if (this._session && typeof this._session === 'object') { deepMerge(withMemory, this._session); }

    const nextTree = Object.freeze(withMemory);
    const prevTree = this._tree;

    this._publish(nextTree, { source: 'snapshot', actor: 'system' });
    this.ready = true;

    const diff = computeDiff(prevTree, nextTree);

    // Hooks + metrics + event (do not await; keep this sync)
    try { this._hooks.run('beforeApply', { prevTree, nextTree, diff }); } catch (_e) {}
    this.metrics.inc('config_reload_total', 1);
    this.emit('change', diff);
    try { this._hooks.run('afterApply', { diff }); } catch (_e) {}

    // Respect watch override
    if (options.watch === false && typeof this._watchClose === 'function') {
      try { this._watchClose(); } catch (_e) {}
      this._watchClose = null;
    }

    // Allow caller to tweak cwd/env for later ops
    if (typeof options.cwd === 'string') { this.opts.root = options.cwd; }
    if (typeof options.env === 'string') { this.opts.env = options.env; }

    return this;
  }

  /**
   * Async-friendly alias: still synchronous internally, but returns a Promise
   * so callers may `await config.loadSnapshot(...)` if they want.
   */
  loadSnapshot(snapshot, opts) {
    this.loadSnapshotSync(snapshot, opts);
    return Promise.resolve(this);
  }

  /**
   * Fully asynchronous snapshot path retained as an additive API. It runs the
   * legacy async hooks and validation pipeline rather than the sync wrapper.
   */
  loadSnapshotAsync(snapshot, opts) {
    return this.loadSnapshotAsyncLegacy(snapshot, opts);
  }


  async reload() {
    if (this.ready === false) { return this.load(); }
    return this.load();
  }

  async close() {
    this._closing = true;
    if (typeof this._watchClose === 'function') {
      try { this._watchClose(); } catch (_e) { /* ignore */ }
      this._watchClose = null;
    }
    const remotes = Array.from(this._remotes.values());
    for (let i = 0; i < remotes.length; i += 1) {
      if (remotes[i] && typeof remotes[i].stop === 'function') {
        try { remotes[i].stop(); } catch (_e) { /* ignore */ }
      }
    }
    this._remotes.clear();
    return this;
  }

  ns(namespace) {
    const ns = String(namespace || '').trim();
    const self = this;
    return {
      get: function (p, fallback) { return self.get(ns ? (ns + '.' + p) : p, fallback); },
      require: function (p) { return self.require(ns ? (ns + '.' + p) : p); },
      has: function (p) { return self.has(ns ? (ns + '.' + p) : p); },
      keys: function () {
        const v = self._getInternal(ns, undefined);
        return (v && typeof v === 'object') ? Object.keys(v) : [];
      },
      snapshot: function () {
        const v = self._getInternal(ns, undefined);
        return deepClone(v);
      }
    };
  }

  get(path, fallback) {
    const val = this._getInternal(path, fallback);
    return val;
  }

  require(path) {
    const val = this._getInternal(path, undefined);
    if (val === undefined) {
      throw new MissingKeyError(String(path));
    }
    return val;
  }

  has(path) {
    const val = this._getInternal(path, undefined);
    return (val !== undefined);
  }

  set(pathTo, value, opts) {
    const scope = (opts && opts.scope === 'session') ? 'session' : 'runtime';
    if (scope === 'runtime') { deepSet(this._runtime, pathTo, value); }
    else { deepSet(this._session, pathTo, value); }
    return this._applyMemoryLayers('set');
  }

  merge(obj, opts) {
    const scope = (opts && opts.scope === 'session') ? 'session' : 'runtime';
    if (scope === 'runtime') { deepMerge(this._runtime, obj); }
    else { deepMerge(this._session, obj); }
    return this._applyMemoryLayers('merge');
  }


    del(pathTo, opts) {
    const scope = (opts && opts.scope === 'session') ? 'session' : 'runtime';
    const target = (scope === 'session') ? this._session : this._runtime;
    if (typeof pathTo === 'string' && pathTo.length > 0) {
      try { deepDelete(target, pathTo); } catch (_e) { /* ignore */ }
    }
    return this._applyMemoryLayers('delete');
  }


  defineSchema(namespace, spec, opts) {
    this._schema.define(namespace, spec, opts);
    return this;
  }

  validate() {
    return this._schema.validate(this._tree);
  }

  flag(name, ctx) {
    const flags = this._getInternal('feature.flags', {});
    const def = flags ? flags[name] : undefined;
    this.metrics.inc('config_feature_eval_total', 1);
    return evaluateFlag(def, ctx || {});
  }

  variant(name, ctx) {
    const exps = this._getInternal('experiments', {});
    const def = exps ? exps[name] : undefined;
    this.metrics.inc('config_feature_eval_total', 1);
    return pickVariant(def, ctx || {});
  }

  enableRefs(enable) {
    this._enableRefs = (enable === true);
    return this;
  }

  computed(fn) {
    const f = function () { return fn(); };
    Object.defineProperty(f, '__computed__', { value: true, enumerable: false });
    return f;
  }

  async transaction(fn) {
    const backupRuntime = deepClone(this._runtime);
    const backupSession = deepClone(this._session);
    const self = this;

        const tx = {
      set: function (p, v, o) {
        const scope = (o && o.scope === 'session') ? 'session' : 'runtime';
        if (scope === 'runtime') { deepSet(self._runtime, p, v); }
        else { deepSet(self._session, p, v); }
        return tx;
      },
      merge: function (obj, o) {
        const scope = (o && o.scope === 'session') ? 'session' : 'runtime';
        if (scope === 'runtime') { deepMerge(self._runtime, obj); }
        else { deepMerge(self._session, obj); }
        return tx;
      },
      del: function (p, o) {
        const scope = (o && o.scope === 'session') ? 'session' : 'runtime';
        const target = (scope === 'session') ? self._session : self._runtime;
        try { deepDelete(target, p); } catch (_e) { /* ignore */ }
        return tx;
      }
    };

    // const tx = {
    //   set: function (p, v, o) {
    //     const scope = (o && o.scope === 'session') ? 'session' : 'runtime';
    //     if (scope === 'runtime') { deepSet(self._runtime, p, v); }
    //     else { deepSet(self._session, p, v); }
    //     return tx;
    //   },
    //   merge: function (obj, o) {
    //     const scope = (o && o.scope === 'session') ? 'session' : 'runtime';
    //     if (scope === 'runtime') { deepMerge(self._runtime, obj); }
    //     else { deepMerge(self._session, obj); }
    //     return tx;
    //   }
    // };
    try {
      const res = fn(tx);
      if (res && typeof res.then === 'function') { await res; }
      await this._applyMemoryLayers('transaction');
    } catch (e) {
      this._runtime = backupRuntime;
      this._session = backupSession;
      throw e;
    }
    return this;
  }

  async tryUpdate(pathTo, updater) {
    const cur = this._getInternal(pathTo, undefined);
    const next = updater(cur);
    if (next && typeof next.then === 'function') {
      const v = await next;
      this.set(pathTo, v);
      return v;
    }
    this.set(pathTo, next);
    return next;
  }

  linkRemote(spec) {
    const type = String(spec.type || 'pull');
    const name = String(spec.name || type);
    const self = this;
    function applyRemote(payload) {
      if (!payload || typeof payload.data !== 'object') { return Promise.resolve(); }
      const copy = deepClone(self._remoteTree);
      deepMerge(copy, payload.data);
      self._remoteTree = Object.freeze(copy);
      return self.reload();
    }
    let handle = null;
    if (type === 'pull') {
      handle = createPullRemote(spec, applyRemote);
    } else if (type === 'sse') {
      handle = createSSE(spec, function (evt) {
        if (evt && evt.data && typeof evt.data === 'object') {
          applyRemote({ name, data: evt.data }).catch(function () {});
        }
      });
    } else {
      // ndjson or webhook could be handled similarly (omitted minimal stub)
      handle = { start: function () {}, stop: function () {}, syncNow: async function () {} };
    }
    this._remotes.set(name, handle);
    if (handle && typeof handle.start === 'function') { handle.start(); }
    return this;
  }

  async syncNow(name) {
    if (this._remotes.has(name)) {
      const h = this._remotes.get(name);
      if (h && typeof h.syncNow === 'function') { await h.syncNow(); }
    }
    return this;
  }

  snapshot(opts) {
    if (opts && (opts.raw === true || opts.clone === false)) return this._tree;
    const mask = (opts && opts.maskSecrets === false) ? false : true;
    const redact = typeof this.opts.redact === 'function' ? this.opts.redact : function () { return false; };
    function clone(v, keyPath) {
      if (Array.isArray(v)) {
        return v.map(function (x, i) { return clone(x, keyPath + '.' + i); });
      }
      if (v !== null && typeof v === 'object') {
        const o = {};
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length; i += 1) {
          const k = keys[i];
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') { continue; }
          const kp = keyPath ? (keyPath + '.' + k) : k;
          if (mask === true && redact(kp) === true) { o[k] = '****'; }
          else { o[k] = clone(v[k], kp); }
        }
        return o;
      }
      return v;
    }
    return clone(this._tree, '');
  }

  export(opts) {
    const format = (opts && opts.format) || 'json';
    const snap = this.snapshot({ maskSecrets: (opts && opts.maskSecrets) !== false });
    if (format === 'jsonc') {
      return JSON.stringify(snap, null, 2); // comments intentionally omitted
    }
    return JSON.stringify(snap);
  }

  hooks(h) {
    if (h && typeof h === 'object') {
      const keys = Object.keys(h);
      for (let i = 0; i < keys.length; i += 1) {
        this._hooks.add(keys[i], h[keys[i]]);
      }
    }
    return this;
  }

  use(plugin, opts) {
    if (typeof plugin === 'function') {
      plugin(this, opts || {});
    }
    return this;
  }

  stats() {
    return this.metrics.snapshot();
  }

    usePlugin(/* ...items */) {
    for (let i = 0; i < arguments.length; i += 1) {
      let it = arguments[i];
      if (!it) continue;

      // Support pair forms: [plugin, opts] or { plugin, options }
      let plugin = it;
      let opts = {};
      if (Array.isArray(it)) {
        plugin = it[0];
        opts = it[1] || {};
      } else if (typeof it === 'object' && (it.plugin || it.instance)) {
        plugin = it.plugin || it.instance;
        opts = it.options || it.opts || {};
      }

      if (!plugin) continue;

      try {
        // Class instance or object with install()
        if (typeof plugin.install === 'function') {
          plugin.install(this, opts);
          continue;
        }
        // Class constructor with install on prototype
        if (typeof plugin === 'function' && plugin.prototype && typeof plugin.prototype.install === 'function') {
          const inst = new plugin(opts, this);
          if (inst && typeof inst.install === 'function') inst.install(this, opts);
          continue;
        }
        // Function-style plugin: (cfg, opts) => void
        if (typeof plugin === 'function') {
          this.use(plugin, opts);
          continue;
        }
        // Fallback to existing .use (no-op for unsupported shapes)
        this.use(plugin, opts);
      } catch (e) {
        try { this.emit('error', e); } catch (_) {}
      }
    }
    return this;
  }


  explain() {
    return this._explain.slice(-this._explainLimit);
  }

  // ---------- internal ----------

  _publish(snapshot, meta = {}) {
    if (!snapshot || typeof snapshot !== 'object') throw new ConfigError('Config publish requires an object snapshot', { code: 'CONFIG_SNAPSHOT_INVALID', stage: 'publish' });
    const value = this.compatibility.freezeSnapshots === true ? deepFreezeAdvanced(snapshot) : snapshot;
    this._tree = value;
    this.ready = true;
    this._lastPublishMeta = Object.freeze({ ...meta, at: new Date().toISOString() });
    return value;
  }

  _getInternal(pathTo, fallback) {
    const key = String(pathTo || '');
    let resolver = this._resolverCache.get(key);
    if (resolver === undefined) {
      resolver = compileResolver(key);
      this._resolverCache.set(key, resolver);
    }
    const v = resolver(this._tree);
    if (v && typeof v === 'function' && v.__computed__ === true) {
      try { return v(); } catch (_e) { return fallback; }
    }
    return (v === undefined) ? fallback : v;
  }

  async _applyMemoryLayers(reason) {
    const tDone = this.metrics.timer('config_merge_duration_seconds');
    const prev = this._tree;
    const base = this._baseTree;
    const composed = deepClone(base);
    deepMerge(composed, this._runtime);
    deepMerge(composed, this._session);
    const next = Object.freeze(composed);
    this._publish(next, { source: reason || 'memory', actor: 'runtime' });
    const diff = computeDiff(prev, next);
    this.emit('change', diff);
    await this._hooks.run('onChange', { reason, diff });
    tDone();
    return this;
  }
}



// ----- callable facade sugar (developer ergonomics) -----
// Allows: const config = new Config(opts); await config.load(); const db = config('db'); db.get('driver')
// Facade forwards to ns() for apply, and exposes all instance methods as properties. :contentReference[oaicite:0]{index=0}
function createConfigFacade(cfg) {
  function callable(ns) { return cfg.ns(String(ns || '')); } // ns('db') view. :contentReference[oaicite:1]{index=1}
  return new Proxy(callable, {
    apply(_t, _this, args) {
      const ns = String(args && args[0] !== undefined ? args[0] : '');
      return cfg.ns(ns); // namespaced view with .get/.require/.has/.keys/.snapshot. :contentReference[oaicite:2]{index=2}
    },
    get(_t, prop) {
      if (prop === 'core') { return cfg; }          // escape hatch to underlying instance
      const v = cfg[prop];
      return (typeof v === 'function') ? v.bind(cfg) : v; // bind methods like load(), get(), merge(), hooks(), etc.
    },
    set(_t, prop, value) { cfg[prop] = value; return true; },
    has(_t, prop) { return (prop in cfg); },
    ownKeys() { return Reflect.ownKeys(cfg); },
    getOwnPropertyDescriptor(_t, prop) { return Object.getOwnPropertyDescriptor(cfg, prop); }
  });
}

// Instance helper: wrap any Config instance as a callable facade.
Config.prototype.asCallable = function () { return createConfigFacade(this); };

// Static factory: Config.create(opts) -> callable facade (no extra helper required by users).
Config.create = function (opts) { return (new Config(opts)).asCallable(); };


export default Config;


