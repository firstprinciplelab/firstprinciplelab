'use strict';

// src/redis/utils/scripts.js

import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
  assertSameSlot,
  calculateSlot,
  RedisSlotError,
} from './crc16.js';

const DEFAULT_OPTIONS = Object.freeze({
  maxScripts: 10_000,
  maxScriptBytes: 512 * 1024,
  maxKeys: 100_000,
  maxArgs: 100_000,
  maxInFlightLoads: 4096,

  strict: false,
  preload: false,

  // load-then-evalsha:
  //   EVALSHA -> NOSCRIPT -> SCRIPT LOAD -> EVALSHA
  //
  // eval-fallback:
  //   EVALSHA -> NOSCRIPT -> EVAL
  noscriptStrategy: 'load-then-evalsha',

  // Preserves the current optimistic EVALSHA-first hot path by default.
  // If true, first run loads before EVALSHA.
  loadBeforeRun: false,

  // If SCRIPT LOAD fails under load-then-evalsha, optionally fall back to EVAL.
  fallbackEvalOnLoadFailure: true,

  // Readonly Redis script commands are version-dependent. Disabled by default.
  useReadonlyCommands: false,

  validateClusterKeys: true,
  metrics: false,
});

const VALID_NOSCRIPT_STRATEGIES = new Set(['load-then-evalsha', 'eval-fallback']);

const SCRIPT_NAME_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

export class ScriptManagerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'ScriptManagerError';
    this.code = options.code || 'SCRIPT_MANAGER_ERROR';
    this.script = options.script;
    this.sha = options.sha;
    this.command = options.command;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}

function now() {
  return Date.now();
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};

  const noscriptStrategy = VALID_NOSCRIPT_STRATEGIES.has(opts.noscriptStrategy)
    ? opts.noscriptStrategy
    : DEFAULT_OPTIONS.noscriptStrategy;

  return {
    maxScripts: toLimit(opts.maxScripts, DEFAULT_OPTIONS.maxScripts, 1),
    maxScriptBytes: toLimit(opts.maxScriptBytes, DEFAULT_OPTIONS.maxScriptBytes, 1),
    maxKeys: toLimit(opts.maxKeys, DEFAULT_OPTIONS.maxKeys, 0),
    maxArgs: toLimit(opts.maxArgs, DEFAULT_OPTIONS.maxArgs, 0),
    maxInFlightLoads: toLimit(opts.maxInFlightLoads, DEFAULT_OPTIONS.maxInFlightLoads, 1),

    strict: opts.strict === true,
    preload: opts.preload === true,

    noscriptStrategy,
    loadBeforeRun: opts.loadBeforeRun === true,
    fallbackEvalOnLoadFailure: opts.fallbackEvalOnLoadFailure !== false,
    useReadonlyCommands: opts.useReadonlyCommands === true,

    validateClusterKeys: opts.validateClusterKeys !== false,
    metrics: opts.metrics === true,
  };
}

function toLimit(value, fallback, min) {
  if (value === undefined || value === null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function byteLength(value) {
  if (Buffer.isBuffer(value)) return value.length;
  return Buffer.byteLength(String(value), 'utf8');
}

function sha1(lua) {
  return createHash('sha1').update(lua).digest('hex');
}

function normalizeBulkString(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  }
  return String(value);
}

function isNoScriptError(err) {
  const msg = String(err?.message || err || '');
  const code = String(err?.code || '');
  return code === 'NOSCRIPT' || msg.includes('NOSCRIPT');
}

function isUnknownReadonlyCommand(err) {
  const msg = String(err?.message || '').toUpperCase();
  return msg.includes('UNKNOWN') && (msg.includes('EVALSHA_RO') || msg.includes('EVAL_RO'));
}

function createMetrics() {
  return {
    runs: 0,
    evalsha: 0,
    eval: 0,
    loads: 0,
    loadDedupes: 0,
    noscript: 0,
    failures: 0,
    readonlyRuns: 0,
    directEval: 0,
    directEvalSha: 0,
    lastError: null,
  };
}

function cloneMetrics(m, manager) {
  let loaded = 0;
  for (const def of manager.scripts.values()) {
    if (def.loadedEverywhere || def.loadedScopes.size > 0) loaded++;
  }

  return {
    defined: manager.scripts.size,
    loaded,
    runs: m.runs,
    evalsha: m.evalsha,
    eval: m.eval,
    loads: m.loads,
    loadDedupes: m.loadDedupes,
    noscript: m.noscript,
    failures: m.failures,
    readonlyRuns: m.readonlyRuns,
    directEval: m.directEval,
    directEvalSha: m.directEvalSha,
    inFlightLoads: manager._inFlightLoads,
    lastError: m.lastError,
  };
}

function normalizeName(name) {
  if (typeof name !== 'string') {
    throw new ScriptManagerError('Script name must be a string.', {
      code: 'SCRIPT_INVALID_NAME',
      script: String(name),
    });
  }

  const out = name.trim();
  if (!SCRIPT_NAME_RE.test(out)) {
    throw new ScriptManagerError(`Invalid script name '${name}'.`, {
      code: 'SCRIPT_INVALID_NAME',
      script: name,
    });
  }

  return out;
}

function normalizeLua(lua, options, scriptName) {
  if (Buffer.isBuffer(lua)) lua = lua.toString('utf8');

  if (typeof lua !== 'string') {
    throw new ScriptManagerError('Lua source must be a string or Buffer.', {
      code: 'SCRIPT_INVALID_SOURCE',
      script: scriptName,
    });
  }

  if (lua.length === 0 || lua.trim().length === 0) {
    throw new ScriptManagerError('Lua source must not be empty.', {
      code: 'SCRIPT_INVALID_SOURCE',
      script: scriptName,
    });
  }

  const bytes = byteLength(lua);
  if (bytes > options.maxScriptBytes) {
    throw new ScriptManagerError(`Lua source exceeds maxScriptBytes (${bytes} > ${options.maxScriptBytes}).`, {
      code: 'SCRIPT_INVALID_SOURCE',
      script: scriptName,
      detail: { bytes, limit: options.maxScriptBytes },
    });
  }

  return lua;
}

function normalizeTags(tags) {
  if (tags == null) return [];
  if (!Array.isArray(tags)) return [String(tags)];
  return tags.map((t) => String(t));
}

function normalizeExpectedKeys(value) {
  if (value === undefined || value === null) return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new ScriptManagerError('Script metadata "keys" must be a non-negative integer.', {
      code: 'SCRIPT_INVALID_KEYS',
      detail: { keys: value },
    });
  }
  return n;
}

function publicDefinition(def, includeLua = true) {
  const out = {
    name: def.name,
    sha: def.sha,
    keys: def.keys,
    readonly: def.readonly,
    version: def.version,
    namespace: def.namespace,
    tags: [...def.tags],
    description: def.description,
    createdAt: def.createdAt,
    updatedAt: def.updatedAt,
    loaded: def.loadedEverywhere || def.loadedScopes.size > 0,
    loadedEverywhere: def.loadedEverywhere,
    loadedScopes: [...def.loadedScopes],
    loadedAt: def.loadedAt,
    lastRunAt: def.lastRunAt,
    runCount: def.runCount,
    failureCount: def.failureCount,
    loadCount: def.loadCount,
  };

  if (includeLua) out.lua = def.lua;
  return out;
}

function normalizeArray(value, field, strict) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;

  if (strict) {
    throw new ScriptManagerError(`${field} must be an array.`, {
      code: field === 'keys' ? 'SCRIPT_INVALID_KEYS' : 'SCRIPT_INVALID_ARGS',
      detail: { value },
    });
  }

  return [value];
}

function validateValues(values, field, max, strict) {
  if (values.length > max) {
    throw new ScriptManagerError(`${field} exceeds limit (${values.length} > ${max}).`, {
      code: field === 'keys' ? 'SCRIPT_INVALID_KEYS' : 'SCRIPT_INVALID_ARGS',
      detail: { length: values.length, limit: max },
    });
  }

  for (let i = 0; i < values.length; i++) {
    const v = values[i];

    if (v === undefined) {
      throw new ScriptManagerError(`${field}[${i}] is undefined.`, {
        code: field === 'keys' ? 'SCRIPT_INVALID_KEYS' : 'SCRIPT_INVALID_ARGS',
        detail: { index: i },
      });
    }

    if (strict) {
      const ok =
        v === null ||
        typeof v === 'string' ||
        typeof v === 'number' ||
        typeof v === 'bigint' ||
        typeof v === 'boolean' ||
        Buffer.isBuffer(v) ||
        v instanceof Uint8Array ||
        v instanceof ArrayBuffer;

      if (!ok) {
        throw new ScriptManagerError(`${field}[${i}] has unsupported type '${typeof v}'.`, {
          code: field === 'keys' ? 'SCRIPT_INVALID_KEYS' : 'SCRIPT_INVALID_ARGS',
          detail: { index: i, type: typeof v },
        });
      }
    }
  }
}

function firstClusterSlot(keys) {
  if (!keys.length) return null;
  return calculateSlot(keys[0]);
}

export class ScriptManager {
  constructor(client, options = {}) {
    this.client = client;
    this.options = normalizeOptions(options);

    // Backward-compatible public registry.
    this.scripts = new Map();

    this._closed = false;
    this._inFlightLoads = 0;
    this._metrics = createMetrics();

    if (this.options.preload) {
      queueMicrotask(() => {
        this.preload().catch((err) => {
          this._recordFailure(null, err);
        });
      });
    }
  }

  define(name, lua, metadata = {}) {
    this._assertOpen();

    const scriptName = normalizeName(name);
    const source = normalizeLua(lua, this.options, scriptName);

    if (!this.scripts.has(scriptName) && this.scripts.size >= this.options.maxScripts) {
      throw new ScriptManagerError(`Script registry limit reached (${this.options.maxScripts}).`, {
        code: 'SCRIPT_INVALID_SOURCE',
        script: scriptName,
      });
    }

    const hash = sha1(source);
    const existing = this.scripts.get(scriptName);

    const def = {
      name: scriptName,
      lua: source,
      sha: hash,

      keys: normalizeExpectedKeys(metadata.keys),
      readonly: metadata.readonly === true,
      description: metadata.description ? String(metadata.description) : '',
      tags: normalizeTags(metadata.tags),
      namespace: metadata.namespace ? String(metadata.namespace) : '',
      version: metadata.version ? String(metadata.version) : '',

      validate: typeof metadata.validate === 'function' ? metadata.validate : null,

      createdAt: existing?.createdAt || now(),
      updatedAt: now(),

      loadedScopes: new Set(),
      loadedEverywhere: false,
      loadedAt: 0,
      loadPromises: new Map(),

      lastRunAt: 0,
      runCount: existing?.runCount || 0,
      failureCount: existing?.failureCount || 0,
      loadCount: existing?.loadCount || 0,
    };

    this.scripts.set(scriptName, def);
    return this;
  }

  has(name) {
    return this.scripts.has(String(name));
  }

  get(name) {
    const def = this.scripts.get(String(name));
    return def ? publicDefinition(def, true) : undefined;
  }

  describe(name) {
    const def = this._require(name);
    return publicDefinition(def, false);
  }

  list() {
    return Array.from(this.scripts.values()).map((def) => publicDefinition(def, false));
  }

  delete(name) {
    const key = String(name);
    return this.scripts.delete(key);
  }

  clear() {
    this.scripts.clear();
    return this;
  }

  async load(name, runOptions = undefined) {
    this._assertOpen();

    const def = this._require(name);
    const normalized = runOptions ? this._normalizeRun(def, runOptions) : null;

    return this._loadDefinition(def, normalized, true);
  }

  async reload(name, runOptions = undefined) {
    const def = this._require(name);
    this._markUnloaded(def, runOptions ? this._normalizeRun(def, runOptions) : null);
    return this.load(name, runOptions);
  }

  async exists(name, runOptions = undefined) {
    this._assertOpen();

    const def = this._require(name);
    const normalized = runOptions ? this._normalizeRun(def, runOptions) : null;
    const scope = this._scopeFor(normalized);

    const res = await this._send(
      ['SCRIPT', 'EXISTS', def.sha],
      normalized?.timeoutMs || 0,
      def,
      'SCRIPT EXISTS',
      normalized,
    );

    const exists = Array.isArray(res)
      ? Number(Buffer.isBuffer(res[0]) ? res[0].toString('utf8') : res[0]) === 1
      : Number(res) === 1;

    if (exists) {
      def.loadedScopes.add(scope);
      def.loadedAt = now();
    } else {
      def.loadedScopes.delete(scope);
      def.loadedEverywhere = false;
    }

    return exists;
  }

  async loadAll() {
    this._assertOpen();

    const defs = Array.from(this.scripts.values());

    if (typeof this.client?.forEachNode === 'function') {
      await Promise.all(defs.map((def) => this._loadEveryKnownNode(def)));
      return defs.map((def) => def.sha);
    }

    return Promise.all(defs.map((def) => this._loadDefinition(def, null, false)));
  }

  preload() {
    return this.loadAll();
  }

  markUnloaded(name = undefined) {
    if (name === undefined || name === null) {
      for (const def of this.scripts.values()) this._markUnloaded(def, null);
      return this;
    }

    this._markUnloaded(this._require(name), null);
    return this;
  }

  async run(name, numKeysOrOptions, args = undefined) {
    this._assertOpen();

    const def = this._require(name);
    const normalized = this._normalizeRun(def, numKeysOrOptions, args);

    return this._execute(def, normalized);
  }

  call(name, keys = [], args = [], options = {}) {
    return this.run(name, { ...options, keys, args });
  }

  runReadonly(name, keys = [], args = [], options = {}) {
    return this.run(name, { ...options, keys, args, readonly: true });
  }

  async eval(lua, keys = [], args = [], options = {}) {
    this._assertOpen();

    const source = normalizeLua(lua, this.options, '<direct>');
    const normalized = this._normalizeDirectRun(keys, args, options);
    const command = normalized.readonly && this.options.useReadonlyCommands ? 'EVAL_RO' : 'EVAL';

    this._metrics.directEval++;
    this._metrics.eval++;

    return this._send(
      [command, source, normalized.numKeys, ...normalized.allArgs],
      normalized.timeoutMs,
      null,
      command,
      normalized,
    );
  }

  async evalSha(sha, keys = [], args = [], options = {}) {
    this._assertOpen();

    const hash = String(sha);
    const normalized = this._normalizeDirectRun(keys, args, options);
    const command = normalized.readonly && this.options.useReadonlyCommands ? 'EVALSHA_RO' : 'EVALSHA';

    this._metrics.directEvalSha++;
    this._metrics.evalsha++;

    return this._send(
      [command, hash, normalized.numKeys, ...normalized.allArgs],
      normalized.timeoutMs,
      null,
      command,
      normalized,
    );
  }

  command(name, numKeysOrOptions, args = undefined) {
    const def = this._require(name);
    const normalized = this._normalizeRun(def, numKeysOrOptions, args);
    const command = normalized.readonly && this.options.useReadonlyCommands ? 'EVALSHA_RO' : 'EVALSHA';

    return [command, def.sha, normalized.numKeys, ...normalized.allArgs];
  }

  evalCommand(lua, keys = [], args = [], options = {}) {
    const source = normalizeLua(lua, this.options, '<direct>');
    const normalized = this._normalizeDirectRun(keys, args, options);
    const command = normalized.readonly && this.options.useReadonlyCommands ? 'EVAL_RO' : 'EVAL';

    return [command, source, normalized.numKeys, ...normalized.allArgs];
  }

  evalShaCommand(sha, keys = [], args = [], options = {}) {
    const normalized = this._normalizeDirectRun(keys, args, options);
    const command = normalized.readonly && this.options.useReadonlyCommands ? 'EVALSHA_RO' : 'EVALSHA';

    return [command, String(sha), normalized.numKeys, ...normalized.allArgs];
  }

  metrics() {
    return cloneMetrics(this._metrics, this);
  }

  resetMetrics() {
    this._metrics = createMetrics();
    return this;
  }

  snapshot() {
    return {
      closed: this._closed,
      options: {
        maxScripts: this.options.maxScripts,
        maxScriptBytes: this.options.maxScriptBytes,
        maxKeys: this.options.maxKeys,
        maxArgs: this.options.maxArgs,
        maxInFlightLoads: this.options.maxInFlightLoads,
        strict: this.options.strict,
        noscriptStrategy: this.options.noscriptStrategy,
        loadBeforeRun: this.options.loadBeforeRun,
        useReadonlyCommands: this.options.useReadonlyCommands,
        validateClusterKeys: this.options.validateClusterKeys,
      },
      scripts: this.list(),
      metrics: this.metrics(),
    };
  }

  health() {
    const metrics = this.metrics();

    let status = 'ok';
    if (this._closed) status = 'closed';
    else if (metrics.failures > 0 && metrics.failures >= metrics.runs) status = 'degraded';
    else if (this._inFlightLoads >= this.options.maxInFlightLoads) status = 'pressure';

    return {
      status,
      closed: this._closed,
      defined: metrics.defined,
      loaded: metrics.loaded,
      inFlightLoads: this._inFlightLoads,
      failures: metrics.failures,
      noscript: metrics.noscript,
      lastError: metrics.lastError,
    };
  }

  close() {
    this._closed = true;
    return this;
  }

  destroy() {
    this.close();
    this.scripts.clear();
    return this;
  }

  _assertOpen() {
    if (this._closed) {
      throw new ScriptManagerError('ScriptManager is closed.', {
        code: 'SCRIPT_MANAGER_CLOSED',
      });
    }
  }

  _require(name) {
    const scriptName = String(name);
    const def = this.scripts.get(scriptName);

    if (!def) {
      throw new ScriptManagerError(`Script '${scriptName}' is not defined.`, {
        code: 'SCRIPT_NOT_DEFINED',
        script: scriptName,
      });
    }

    return def;
  }

  _normalizeRun(def, numKeysOrOptions, args = undefined) {
    let keys;
    let argv;
    let readonly = def?.readonly === true;
    let timeoutMs = 0;
    let validateClusterKeys = this.options.validateClusterKeys;

    if (
      numKeysOrOptions &&
      typeof numKeysOrOptions === 'object' &&
      !Array.isArray(numKeysOrOptions) &&
      !Buffer.isBuffer(numKeysOrOptions)
    ) {
      const spec = numKeysOrOptions;

      keys = normalizeArray(spec.keys, 'keys', this.options.strict);
      argv = normalizeArray(spec.args, 'args', this.options.strict);

      if (spec.readonly !== undefined) readonly = spec.readonly === true;
      if (spec.timeoutMs !== undefined) timeoutMs = toLimit(spec.timeoutMs, 0, 0);
      if (spec.validateClusterKeys !== undefined) validateClusterKeys = spec.validateClusterKeys === true;
    } else {
      const numKeys = Number(numKeysOrOptions);

      if (!Number.isSafeInteger(numKeys) || numKeys < 0) {
        throw new ScriptManagerError('numKeys must be a non-negative integer.', {
          code: 'SCRIPT_INVALID_KEYS',
          script: def?.name,
          detail: { numKeys: numKeysOrOptions },
        });
      }

      if (!Array.isArray(args)) {
        throw new ScriptManagerError('args must be an array for run(name, numKeys, args).', {
          code: 'SCRIPT_INVALID_ARGS',
          script: def?.name,
          detail: { args },
        });
      }

      keys = args.slice(0, numKeys);
      argv = args.slice(numKeys);
    }

    return this._finalizeRun(def, keys, argv, {
      readonly,
      timeoutMs,
      validateClusterKeys,
    });
  }

  _normalizeDirectRun(keys, args, options = {}) {
    const k = normalizeArray(keys, 'keys', this.options.strict);
    const a = normalizeArray(args, 'args', this.options.strict);

    return this._finalizeRun(null, k, a, {
      readonly: options.readonly === true,
      timeoutMs: toLimit(options.timeoutMs, 0, 0),
      validateClusterKeys: options.validateClusterKeys ?? this.options.validateClusterKeys,
    });
  }

  _finalizeRun(def, keys, argv, options) {
    validateValues(keys, 'keys', this.options.maxKeys, this.options.strict);
    validateValues(argv, 'args', this.options.maxArgs, this.options.strict);

    if (def?.keys !== null && def?.keys !== undefined && def.keys !== keys.length) {
      throw new ScriptManagerError(`Script '${def.name}' expects ${def.keys} key(s), got ${keys.length}.`, {
        code: 'SCRIPT_INVALID_KEYS',
        script: def.name,
        sha: def.sha,
        detail: { expected: def.keys, actual: keys.length },
      });
    }

    if (def?.validate) {
      const result = def.validate({ keys, args: argv, script: publicDefinition(def, false) });
      if (result === false) {
        throw new ScriptManagerError(`Script '${def.name}' validation failed.`, {
          code: 'SCRIPT_INVALID_ARGS',
          script: def.name,
          sha: def.sha,
        });
      }
    }

    if (options.validateClusterKeys && keys.length > 1) {
      this._validateSameSlot(keys, def);
    }

    return {
      keys,
      args: argv,
      allArgs: [...keys, ...argv],
      numKeys: keys.length,
      routeKey: keys.length > 0 ? keys[0] : undefined,
      slot: keys.length > 0 ? firstClusterSlot(keys) : null,
      readonly: options.readonly === true,
      timeoutMs: options.timeoutMs || 0,
    };
  }

  _validateSameSlot(keys, def) {
    if (keys.length <= 1) return;

    try {
      assertSameSlot(keys);
    } catch (err) {
      if (err instanceof RedisSlotError) {
        throw new ScriptManagerError('Lua script keys must hash to the same Redis Cluster slot.', {
          code: 'SCRIPT_CLUSTER_CROSS_SLOT',
          script: def?.name,
          sha: def?.sha,
          detail: {
            firstSlot: err.expectedSlot,
            conflictingSlot: err.actualSlot,
            keyIndex: err.keyIndex,
            firstKey: err.detail?.firstKey,
            conflictingKey: err.detail?.conflictingKey,
          },
          cause: err,
        });
      }

      throw err;
    }
  }

  async _execute(def, normalized) {
    const readonly = normalized.readonly === true;
    const evalshaCommand = readonly && this.options.useReadonlyCommands ? 'EVALSHA_RO' : 'EVALSHA';
    const evalCommand = readonly && this.options.useReadonlyCommands ? 'EVAL_RO' : 'EVAL';

    def.runCount++;
    def.lastRunAt = now();

    this._metrics.runs++;
    if (readonly) this._metrics.readonlyRuns++;

    try {
      if (this.options.loadBeforeRun && !this._isLoaded(def, normalized)) {
        await this._loadDefinition(def, normalized, false);
      }

      this._metrics.evalsha++;
      return await this._send(
        [evalshaCommand, def.sha, normalized.numKeys, ...normalized.allArgs],
        normalized.timeoutMs,
        def,
        evalshaCommand,
        normalized,
      );
    } catch (err) {
      if (isUnknownReadonlyCommand(err) && readonly && this.options.useReadonlyCommands) {
        this._metrics.evalsha++;
        return this._send(
          ['EVALSHA', def.sha, normalized.numKeys, ...normalized.allArgs],
          normalized.timeoutMs,
          def,
          'EVALSHA',
          normalized,
        );
      }

      if (!isNoScriptError(err)) {
        this._recordFailure(def, err, evalshaCommand);
        throw err;
      }

      this._metrics.noscript++;
      this._markUnloaded(def, normalized);

      if (this.options.noscriptStrategy === 'eval-fallback') {
        return this._evalFallback(def, normalized, evalCommand);
      }

      try {
        await this._loadDefinition(def, normalized, false);

        this._metrics.evalsha++;
        return await this._send(
          [evalshaCommand, def.sha, normalized.numKeys, ...normalized.allArgs],
          normalized.timeoutMs,
          def,
          evalshaCommand,
          normalized,
        );
      } catch (loadOrRetryErr) {
        if (isNoScriptError(loadOrRetryErr)) {
          this._recordFailure(def, loadOrRetryErr, evalshaCommand);
          throw new ScriptManagerError(`Script '${def.name}' still missing after SCRIPT LOAD.`, {
            code: 'SCRIPT_NOSCRIPT',
            script: def.name,
            sha: def.sha,
            command: evalshaCommand,
            cause: loadOrRetryErr,
          });
        }

        if (this.options.fallbackEvalOnLoadFailure) {
          return this._evalFallback(def, normalized, evalCommand);
        }

        this._recordFailure(def, loadOrRetryErr, 'SCRIPT LOAD');
        throw loadOrRetryErr;
      }
    }
  }

  async _evalFallback(def, normalized, evalCommand) {
    this._metrics.eval++;

    try {
      return await this._send(
        [evalCommand, def.lua, normalized.numKeys, ...normalized.allArgs],
        normalized.timeoutMs,
        def,
        evalCommand,
        normalized,
      );
    } catch (err) {
      this._recordFailure(def, err, evalCommand);
      throw err;
    }
  }

  async _loadDefinition(def, normalized, force) {
    const scope = this._scopeFor(normalized);

    if (!force && this._isLoadedInScope(def, scope)) {
      return def.sha;
    }

    const existing = def.loadPromises.get(scope);
    if (existing) {
      this._metrics.loadDedupes++;
      return existing;
    }

    if (this._inFlightLoads >= this.options.maxInFlightLoads) {
      throw new ScriptManagerError('Too many in-flight SCRIPT LOAD operations.', {
        code: 'SCRIPT_LOAD_FAILED',
        script: def.name,
        sha: def.sha,
      });
    }

    this._inFlightLoads++;

    const promise = (async () => {
      try {
        const response = await this._sendScriptLoad(def, normalized);
        const loadedSha = normalizeBulkString(response);

        if (loadedSha !== def.sha) {
          throw new ScriptManagerError('SCRIPT LOAD returned unexpected SHA.', {
            code: 'SCRIPT_SHA_MISMATCH',
            script: def.name,
            sha: def.sha,
            command: 'SCRIPT LOAD',
            detail: { expected: def.sha, actual: loadedSha },
          });
        }

        def.loadedScopes.add(scope);
        def.loadedAt = now();
        def.loadCount++;

        this._metrics.loads++;
        return def.sha;
      } catch (err) {
        this._recordFailure(def, err, 'SCRIPT LOAD');
        throw err instanceof ScriptManagerError
          ? err
          : new ScriptManagerError(`SCRIPT LOAD failed for '${def.name}'.`, {
              code: 'SCRIPT_LOAD_FAILED',
              script: def.name,
              sha: def.sha,
              command: 'SCRIPT LOAD',
              cause: err,
            });
      } finally {
        this._inFlightLoads--;
        def.loadPromises.delete(scope);
      }
    })();

    def.loadPromises.set(scope, promise);
    return promise;
  }

  async _loadEveryKnownNode(def) {
    if (typeof this.client?.forEachNode !== 'function') {
      return this._loadDefinition(def, null, false);
    }

    await this.client.forEachNode(async (node) => {
      const response = await node.sendCommand(['SCRIPT', 'LOAD', def.lua]);
      const loadedSha = normalizeBulkString(response);

      if (loadedSha !== def.sha) {
        throw new ScriptManagerError('SCRIPT LOAD returned unexpected SHA on cluster node.', {
          code: 'SCRIPT_SHA_MISMATCH',
          script: def.name,
          sha: def.sha,
          command: 'SCRIPT LOAD',
          detail: { expected: def.sha, actual: loadedSha },
        });
      }
    });

    def.loadedEverywhere = true;
    def.loadedAt = now();
    def.loadCount++;

    this._metrics.loads++;
    return def.sha;
  }

  _sendScriptLoad(def, normalized) {
    const command = ['SCRIPT', 'LOAD', def.lua];

    if (
      normalized?.routeKey !== undefined &&
      typeof this.client?.sendCommandToKey === 'function'
    ) {
      return this.client.sendCommandToKey(normalized.routeKey, command);
    }

    return this.client.sendCommand(command);
  }

  _send(command, timeoutMs, def, commandName, normalized) {
    let promise;

    if (
      normalized?.routeKey !== undefined &&
      typeof this.client?.sendCommandToKey === 'function'
    ) {
      promise = this.client.sendCommandToKey(normalized.routeKey, command);
    } else {
      promise = this.client.sendCommand(command);
    }

    if (!timeoutMs || timeoutMs <= 0) return promise;

    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new ScriptManagerError(`Script command timed out after ${timeoutMs}ms.`, {
          code: 'SCRIPT_TIMEOUT',
          script: def?.name,
          sha: def?.sha,
          command: commandName,
        }));
      }, timeoutMs);
    });

    return Promise.race([
      promise.finally(() => clearTimeout(timer)),
      timeout,
    ]);
  }

  _scopeFor(normalized) {
    if (
      normalized?.routeKey !== undefined &&
      typeof this.client?.sendCommandToKey === 'function'
    ) {
      return `slot:${calculateSlot(normalized.routeKey)}`;
    }

    return 'global';
  }

  _isLoaded(def, normalized) {
    return this._isLoadedInScope(def, this._scopeFor(normalized));
  }

  _isLoadedInScope(def, scope) {
    return def.loadedEverywhere === true || def.loadedScopes.has(scope);
  }

  _markUnloaded(def, normalized) {
    def.loadedEverywhere = false;

    if (normalized) {
      def.loadedScopes.delete(this._scopeFor(normalized));
    } else {
      def.loadedScopes.clear();
    }
  }

  _recordFailure(def, err, command = undefined) {
    if (def) def.failureCount++;

    this._metrics.failures++;
    this._metrics.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      script: def?.name,
      sha: def?.sha,
      command,
      at: now(),
    };
  }
}

export default ScriptManager;
