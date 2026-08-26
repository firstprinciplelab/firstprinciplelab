"use strict";

// -------------------------------------------------------------
// RawNode ConfigManager (Unified Production Build)
// -------------------------------------------------------------
// Zero-dependency, plugin-extensible, multi-source configuration
// orchestrator with hierarchical merging, batching, diff emission,
// immutable snapshots, file watching, remote sources, and hooks.
// -------------------------------------------------------------

// --- Core Node imports ---
import { createRequire as __createRequire } from "node:module";
const require = __createRequire(import.meta.url);

import fs from "node:fs";
import * as fsPromisesNamespace from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";

// --- Local imports (RawNode core modules) ---
import Config from "../config/config.js";
import { Hooks } from "../config/hooks/index.js";
import attach from "./adapters/pubsub/index.js";

// --- fs.promises normalized alias ---
const fsPromises = fsPromisesNamespace;

// --- Utilities ---
import {
  log,
  deepMerge,
  deepFreeze,
  substituteEnvVariables,
  validateConfig,
  set as dotSet
} from "../utils/index.js";


// -------------------------------------------------------------
// CLASS: ConfigManager
// -------------------------------------------------------------
class ConfigManager extends Transform {

  constructor(configDir, options = {}) {
    super({
      writableObjectMode: true,
      objectMode: true,
      autoDestroy: true
    });

    // ---------------------------
    // Core Paths & State
    // ---------------------------
    this.configDir = path.resolve(
      typeof configDir === "string" ? configDir : (options.root || process.cwd())
    );

    this.configs = {};         // { app: ConfigInstance, db: ConfigInstance, ... }
    this.schemas = {};         // { app: schemaObj }
    this.plugins = [];         // Installed plugins
    this.sourceProviderRegistry = new Map(); // providerType => class/function
    this.customWatcherStrategy = null;

    this._isInitialized = false;
    this._lastLoadErrors = [];
    this.activeWatcherInstance = null;
    this.reloadTimeout = null;

    // ---------------------------
    // Minimal Plugin API Exposure
    // ---------------------------
    this.Config = Config;          // RawNode Config ctor
    this.utils = { deepFreeze };   // safe small surface

    // ---------------------------
    // Bus & HTTP Remotes
    // ---------------------------
    this._bus = typeof options.pubsub === "object" ? options.pubsub : null;
    this._http = typeof options.http === "object" ? options.http : null;

    this._remotes = new Map();  // remoteName -> handlerInstance

    // ---------------------------
    // Orchestrator Batching Engine
    // ---------------------------
    this._batchSize = Number.isFinite(options.batchSize) ? options.batchSize : 32;
    this._yieldEvery = Number.isFinite(options.yieldEvery) ? options.yieldEvery : 32;
    this._mailboxMax = Number.isFinite(options.highWaterMark) ? options.highWaterMark : 64;
    this._overflowPolicy =
      ["drop-new", "drop-old", "block"].includes(options.overflowPolicy)
        ? options.overflowPolicy
        : "block";

    this._mailbox = [];
    this._version = 0;
    this._flushing = false;
    this._flushScheduled = false;
    this._drainWaiters = [];

    this._applyPolicy = options.applyPolicy || { arrays: "replace", objects: "merge" };

    // ---------------------------
    // Manager Hooks
    // ---------------------------
    this._managerHooks = new Hooks();

    // ---------------------------
    // Redaction Predicate
    // ---------------------------
    this._redact =
      typeof options.redact === "function"
        ? options.redact
        : () => false;

    // ---------------------------
    // Metrics (no-op default)
    // ---------------------------
    this._metrics = options.metrics || {
      inc: () => {},
      timer: () => () => {}
    };

    // ---------------------------
    // Manager Options
    // ---------------------------
    this.managerOptions = {
      immutableConfigs: !!options.immutableConfigs,
      sourcesToLoad: Array.isArray(options.sourcesToLoad)
        ? options.sourcesToLoad
        : []
    };

    // ---------------------------
    // Built-in Parsers
    // ---------------------------
    this.parsers = {
      ".json": async (content) => JSON.parse(content),
      ".js": async (filepath) => {
        const absolute = path.isAbsolute(filepath)
          ? filepath
          : path.resolve(filepath);
        delete require.cache[require.resolve(absolute)];
        return require(absolute); // synchronous require (Node core)
      }
    };
  }


  // -------------------------------------------------------------
  // Discover local config files
  // -------------------------------------------------------------
  async _discoverLocalConfigFiles() {
    let files;
    try {
      files = await fsPromises.readdir(this.configDir);
    } catch (err) {
      log(
        `Error reading config directory "${this.configDir}": ${err.message}`,
        "error",
        "ConfigManager"
      );
      return {};
    }

    const map = {};

    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (ext !== ".json" && ext !== ".js") continue;

      const base = path.basename(file, ext);
      const parts = base.split(".");
      const baseName = parts[0];

      if (!map[baseName]) {
        map[baseName] = { base: null, env: {}, user: null, envUser: {} };
      }

      if (parts.length === 1) {
        map[baseName].base = file;
      } else if (parts.length === 2) {
        const second = parts[1].toLowerCase();
        if (second === "user") {
          map[baseName].user = file;
        } else {
          map[baseName].env[second] = file;
        }
      } else if (parts.length === 3) {
        const envName = parts[1].toLowerCase();
        const third = parts[2].toLowerCase();
        if (third === "user") {
          map[baseName].envUser[envName] = file;
        }
      }
    }

    return map;
  }


  // -------------------------------------------------------------
  // Load a single file layer + preMerge hooks
  // -------------------------------------------------------------
  async _loadLayer(fileName, baseName, layerName) {
    if (!fileName) return null;

    const filePath = path.join(this.configDir, fileName);
    const ext = path.extname(fileName).toLowerCase();
    const parser = this.parsers[ext];

    if (!parser) {
      log(
        `No parser for extension "${ext}" in file "${fileName}". Skipping.`,
        "warn",
        "ConfigManager"
      );
      return {};
    }

    let raw;
    try {
      if (ext === ".js") {
        raw = await parser(filePath);
      } else {
        const content = await fsPromises.readFile(filePath, "utf8");
        raw = await parser(content);
      }
    } catch (err) {
      throw new Error(`Failed to load '${fileName}': ${err.message}`);
    }

    let layer = raw;
    for (const hook of this.hooks.preMerge) {
      try {
        const out =
          (await hook(layer, {
            configName: baseName,
            layer: layerName,
            filePath
          })) || layer;
        layer = out;
      } catch (hookError) {
        log(
          `Error in preMerge hook for "${baseName}" (${layerName}): ${hookError.message}`,
          "error",
          "ConfigManager"
        );
      }
    }

    return layer;
  }


  // -------------------------------------------------------------
  // Merge local layers for one baseName
  // -------------------------------------------------------------
  async _mergeLocalLayers(meta, baseName) {
    const env = process.env.NODE_ENV
      ? process.env.NODE_ENV.toLowerCase()
      : null;

    let output = {};

    if (meta.base) {
      const baseLayer = await this._loadLayer(meta.base, baseName, "base");
      if (baseLayer) output = deepMerge(output, baseLayer);
    }

    if (env && meta.env[env]) {
      const envLayer = await this._loadLayer(meta.env[env], baseName, `env:${env}`);
      if (envLayer) output = deepMerge(output, envLayer);
    }

    if (meta.user) {
      const userLayer = await this._loadLayer(meta.user, baseName, "user");
      if (userLayer) output = deepMerge(output, userLayer);
    }

    if (env && meta.envUser[env]) {
      const envUserLayer = await this._loadLayer(
        meta.envUser[env],
        baseName,
        `envUser:${env}`
      );
      if (envUserLayer) output = deepMerge(output, envUserLayer);
    }

    return output;
  }


  // -------------------------------------------------------------
  // Fetch providers
  // -------------------------------------------------------------
  async _fetchProviders() {
    const map = {};
    const errors = [];

    const sources = this.managerOptions.sourcesToLoad || [];
    if (sources.length === 0) {
      return { providerData: map, providerErrors: errors };
    }

    for (const def of sources) {
      const { targetKey, providerType, options = {} } = def;

      if (!providerType || !targetKey) {
        errors.push({
          sourceName: targetKey || "unknown",
          message: "Missing providerType or targetKey"
        });
        continue;
      }

      const ProviderClass = this.sourceProviderRegistry.get(providerType);
      if (!ProviderClass) {
        errors.push({
          sourceName: targetKey,
          message: `No provider registered for type '${providerType}'`
        });
        continue;
      }

      try {
        const provider = new ProviderClass(options, log, this);
        if (typeof provider.load !== "function") {
          throw new Error(`Provider '${providerType}' missing load() method`);
        }

        const data = await provider.load();
        if (data !== undefined) {
          if (
            map[targetKey] &&
            typeof map[targetKey] === "object" &&
            typeof data === "object" &&
            !Array.isArray(map[targetKey]) &&
            !Array.isArray(data)
          ) {
            map[targetKey] = deepMerge(map[targetKey], data);
          } else {
            map[targetKey] = data;
          }
        }

      } catch (err) {
        errors.push({
          sourceName: targetKey,
          message: err.message,
          error: err
        });
      }
    }

    return { providerData: map, providerErrors: errors };
  }


  // -------------------------------------------------------------
  // Authoritative loader
  // -------------------------------------------------------------
  async _loadAllConfigs() {
    const newConfigs = {};
    const allErrors = [];

    // 1. preLoad hooks
    for (const hook of this.hooks.preLoad) {
      try {
        await hook({ configDir: this.configDir });
      } catch (err) {
        allErrors.push({
          phase: "preLoad",
          source: hook.name || "anonymous",
          message: err.message,
          error: err
        });
      }
    }

    // 2. Providers
    const { providerData, providerErrors } = await this._fetchProviders();
    allErrors.push(...providerErrors);

    // 3. Local metadata
    const localMeta = await this._discoverLocalConfigFiles();
    const baseNames = new Set([
      ...Object.keys(providerData),
      ...Object.keys(localMeta)
    ]);

    // 4. Process each key
    for (const baseName of baseNames) {
      try {
        let merged = {};

        if (providerData[baseName] !== undefined) {
          const clone = JSON.parse(JSON.stringify(providerData[baseName]));
          merged = deepMerge(merged, clone);
        }

        if (localMeta[baseName]) {
          const locals = await this._mergeLocalLayers(localMeta[baseName], baseName);
          merged = deepMerge(merged, locals);
        }

        merged = substituteEnvVariables(merged);

        for (const hook of this.hooks.postLoad) {
          try {
            const out =
              (await hook(merged, { configName: baseName })) || merged;
            merged = out;
          } catch (err) {
            allErrors.push({
              phase: "postLoad",
              source: hook.name || "anonymous",
              configName: baseName,
              message: err.message,
              error: err
            });
          }
        }

        // validation
        let valErrors = [];

        if (this.hooks.validate.length > 0) {
          for (const hook of this.hooks.validate) {
            try {
              const out = await hook(merged, {
                configName: baseName,
                schema: this.schemas[baseName]
              });
              if (Array.isArray(out) && out.length > 0) {
                valErrors.push(...out);
              }
            } catch (err) {
              valErrors.push(
                `Validation hook '${hook.name || "anonymous"}' failed: ${
                  err.message
                }`
              );
            }
          }
        }

        if (this.hooks.validate.length === 0 && this.schemas[baseName]) {
          const errs = validateConfig(
            merged,
            this.schemas[baseName],
            baseName
          );
          if (errs.length > 0) valErrors.push(...errs);
        }

        if (valErrors.length > 0) {
          allErrors.push({
            phase: "validate",
            configName: baseName,
            message: valErrors.join("\n"),
            errors: valErrors
          });
          throw new Error(
            `Validation failed for '${baseName}' (${valErrors.length} errors)`
          );
        }

        let finalData = merged;

        if (this.managerOptions.immutableConfigs) {
          try {
            finalData = deepFreeze(
              JSON.parse(JSON.stringify(merged))
            );
          } catch (err) {
            log(
              `Failed to deepFreeze '${baseName}': ${err.message}`,
              "warn",
              "ConfigManager"
            );
          }
        }

        const cfg = new Config(finalData, {
          immutable: this.managerOptions.immutableConfigs
        });
        newConfigs[baseName] = cfg;

        this.emit("configKeyUpdated", {
          name: baseName,
          config: cfg
        });

      } catch (err) {
        allErrors.push({
          configName: baseName,
          message: err.message,
          error: err
        });
        this.emit("configLoadError", {
          configName: baseName,
          message: err.message
        });
      }
    }

    this.configs = newConfigs;
    this._lastLoadErrors = allErrors;
    this.emit("configLoaded", this.configs);

    return allErrors;
  }


  // -------------------------------------------------------------
  // Unified initialize()
  // -------------------------------------------------------------
  async initialize() {
    if (this._isInitialized) {
      return {
        status: "already_initialized",
        configs: this.configs,
        errors: this._lastLoadErrors
      };
    }

    try {
      await fsPromises.access(this.configDir, fs.constants.R_OK);
    } catch (_) {
      throw new Error(
        `Config directory "${this.configDir}" not accessible`
      );
    }

    this._lastLoadErrors = await this._loadAllConfigs();

    await this._startWatcher();

    this._isInitialized = true;

    if (this._lastLoadErrors.length > 0) {
      return {
        status: "completed_with_errors",
        configs: this.configs,
        errors: this._lastLoadErrors
      };
    }

    return {
      status: "success",
      configs: this.configs,
      errors: []
    };
  }

  // -------------------------------------------------------------
  // SECTION 3 — Remote Linking + Watcher System
  // -------------------------------------------------------------
  // Remote linking supports:
  //   - pull (HTTP polling)
  //   - sse (Server-Sent Events)
  //   - ndjson streaming endpoints
  //   - webhook receivers
  //
  // Each handler is an ESM module exporting:
  //    export default function handler(manager, httpService, spec) {
  //       return { close() { ... } }
  //    }
  // -------------------------------------------------------------


  // -------------------------------------------------------------
  // Remote Linking: pull / sse / ndjson / webhook
  // -------------------------------------------------------------
  async linkRemote(spec) {
    if (!this._http) {
      throw new Error(`HttpService not provided (opts.http required).`);
    }

    const type = String(spec?.type || "pull").toLowerCase();
    let modPath;

    switch (type) {
      case "pull":
        modPath = "./sources/http-pull/index.js";
        break;
      case "sse":
        modPath = "./sources/http-sse/index.js";
        break;
      case "ndjson":
        modPath = "./sources/http-ndjson/index.js";
        break;
      case "webhook":
        modPath = "./sources/webhook/index.js";
        break;
      default:
        throw new Error(`Unknown remote type '${type}'`);
    }

    // Load handler module
    let handlerFactory;
    try {
      handlerFactory = (await import(modPath)).default;
    } catch (err) {
      throw new Error(
        `Failed to import remote handler '${type}' from "${modPath}": ${err.message}`
      );
    }

    if (typeof handlerFactory !== "function") {
      throw new Error(
        `Remote handler '${type}' must export default function(manager, http, spec).`
      );
    }

    // Construct handler
    const handler = handlerFactory(this, this._http, spec);

    if (!handler || typeof handler.close !== "function") {
      throw new Error(
        `Remote handler '${type}' must return an object with a close() method.`
      );
    }

    const remoteName =
      spec?.name ||
      `${type}:${spec.url || spec.path || "remote"}`;

    this._remotes.set(remoteName, handler);

    return this;
  }


  // -------------------------------------------------------------
  // Unmount remote handler
  // -------------------------------------------------------------
  unmount(remoteName) {
    const h = this._remotes.get(remoteName);
    if (h && typeof h.close === "function") {
      try {
        h.close();
      } catch (_) {}
    }
    this._remotes.delete(remoteName);
    return this;
  }


  // -------------------------------------------------------------
  // Internal: Start watcher
  // -------------------------------------------------------------
  async _startWatcher() {
    try {
      await fsPromises.access(this.configDir, fs.constants.R_OK);
    } catch (err) {
      log(
        `Cannot start watcher: directory not accessible (${this.configDir}).`,
        "warn",
        "ConfigManager"
      );
      return;
    }

    // Close any previous watcher
    if (this.activeWatcherInstance) {
      try {
        this.activeWatcherInstance.close();
      } catch (_) {}
      this.activeWatcherInstance = null;
    }

    const handleChange = (eventType, filename) => {
      if (!filename) return;

      if (eventType === "change" || eventType === "rename") {
        clearTimeout(this.reloadTimeout);
        this.reloadTimeout = setTimeout(async () => {
          try {
            await this.reload();
          } catch (err) {
            this.emit("configReloadError", { error: err });
          }
        }, 100); // debounce
      }
    };

    const handleError = (err) => {
      log(
        `Watcher error: ${err.message}`,
        "error",
        "ConfigManager"
      );

      if (this.activeWatcherInstance) {
        try {
          this.activeWatcherInstance.close();
        } catch (_) {}
        this.activeWatcherInstance = null;
      }

      this.emit("watcherError", err);
    };

    // 1. Custom strategy
    if (this.customWatcherStrategy) {
      try {
        const instance = this.customWatcherStrategy.start(
          this.configDir,
          {},
          handleChange,
          handleError
        );
        if (!instance || typeof instance.close !== "function") {
          throw new Error("Custom watcher did not return valid instance");
        }
        this.activeWatcherInstance = instance;
        return;
      } catch (err) {
        log(
          `Custom watcher failed: ${err.message}. Falling back to fs.watch.`,
          "warn",
          "ConfigManager"
        );
      }
    }

    // 2. Fallback to fs.watch
    const inst = fs.watch(this.configDir, {}, handleChange);
    inst.on("error", handleError);
    this.activeWatcherInstance = inst;
  }


  // -------------------------------------------------------------
  // Hot reload
  // -------------------------------------------------------------
  async reload() {
    if (!this._isInitialized) {
      log(
        "reload() called but ConfigManager not initialized.",
        "warn",
        "ConfigManager"
      );
      return;
    }

    // Clear require cache for JS config files
    for (const p of Object.keys(require.cache)) {
      if (p.startsWith(this.configDir)) {
        delete require.cache[p];
      }
    }

    // Reload everything
    this._lastLoadErrors = await this._loadAllConfigs();

    // Emit events
    this.emit("configReloaded", this.configs);

    // Publish on bus (if exists)
    if (this._bus && typeof this._bus.publish === "function") {
      try {
        this._bus.publish("config.reload", { ts: Date.now() });
      } catch (_) {}
    }
  }


  // -------------------------------------------------------------
  // Shutdown: watcher + remotes
  // -------------------------------------------------------------
  async shutdown() {
    if (this.activeWatcherInstance) {
      try {
        this.activeWatcherInstance.close();
      } catch (_) {}
      this.activeWatcherInstance = null;
    }

    for (const [name, h] of this._remotes.entries()) {
      try {
        if (typeof h.close === "function") h.close();
      } catch (_) {}
    }
    this._remotes.clear();

    clearTimeout(this.reloadTimeout);
  }


    // -------------------------------------------------------------
  // SECTION 4 — Orchestrator Engine
  // -------------------------------------------------------------

  _normalizeToRecords(chunk) {
    const records = [];

    const pushRecord = (rec) => {
      if (!rec || typeof rec !== "object") return;

      const op = rec.op || (rec.value !== undefined ? "merge" : null);

      if (op === "set" && typeof rec.path === "string") {
        records.push({
          op: "set",
          path: rec.path,
          value: rec.value,
          scope: rec.scope === "session" ? "session" : "runtime",
          source: rec.source || "runtime"
        });
        return;
      }

      if (op === "delete" && typeof rec.path === "string") {
        records.push({
          op: "delete",
          path: rec.path,
          scope: rec.scope === "session" ? "session" : "runtime",
          source: rec.source || "runtime"
        });
        return;
      }

      if (op === "merge") {
        if (rec.value && typeof rec.value === "object") {
          records.push({
            op: "merge",
            value: rec.value,
            scope: rec.scope === "session" ? "session" : "runtime",
            source: rec.source || "runtime"
          });
        }
      }
    };

    // Buffer → NDJSON
    if (Buffer.isBuffer(chunk)) {
      const txt = chunk.toString("utf8");
      const lines = txt.split(/\r?\n/);
      for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        try { pushRecord(JSON.parse(t)); } catch (_) {}
      }
      return records;
    }

    // String → JSON or NDJSON
    if (typeof chunk === "string") {
      if (chunk.includes("\n")) {
        const lines = chunk.split(/\r?\n/);
        for (const line of lines) {
          const t = line.trim();
          if (!t) continue;
          try { pushRecord(JSON.parse(t)); } catch (_) {}
        }
        return records;
      }

      try { pushRecord(JSON.parse(chunk)); } catch (_) {}
      return records;
    }

    // Object
    if (chunk && typeof chunk === "object") {
      pushRecord(chunk);
      return records;
    }

    return records;
  }


  _ingestRecords(records, done) {
    for (const rec of records) {
      if (this._mailbox.length >= this._mailboxMax) {
        if (this._overflowPolicy === "drop-new") {
          continue;
        }
        if (this._overflowPolicy === "drop-old") {
          this._mailbox.shift();
        } else {
          this._drainWaiters.push(done);
          this._scheduleFlush();
          return;
        }
      }
      this._mailbox.push(rec);
    }
    this._scheduleFlush();
    done();
  }


  _scheduleFlush() {
    if (this._flushScheduled) return;
    this._flushScheduled = true;
    queueMicrotask(() => {
      this._flushPending().catch(() => {});
    });
  }


  async _flushPending() {
    if (this._flushing) {
      this._flushScheduled = false;
      return;
    }

    this._flushing = true;
    this._flushScheduled = false;

    let opsSinceYield = 0;

    try {
      while (this._mailbox.length > 0) {
        const batch = this._mailbox.splice(0, this._batchSize);

        await this._managerHooks.run("beforeMerge", { batch });

        const preview =
          (this._config && typeof this._config.snapshot === "function")
            ? this._config.snapshot({ maskSecrets: false })
            : {};

        // Apply operations to preview
        for (const rec of batch) {
          if (rec.op === "set") {
            dotSet(preview, rec.path, rec.value);
          } else if (rec.op === "merge") {
            deepMerge(preview, rec.value);
          } else if (rec.op === "delete") {
            dotSet(preview, rec.path, undefined);
          }
        }

        // Env substitution
        try {
          const subst = this._opts?.envSubst;
          if (!subst || subst.enabled !== false) {
            substituteEnvVariables(preview, subst);
          }
        } catch (_) {}

        // Validate preview
        let valid = true;
        let valErrors = [];

        try {
          if (this._config && this._config._schema) {
            const res = this._config._schema.validate(preview);
            valid = res?.ok === true;
            valErrors = Array.isArray(res?.errors) ? res.errors : [];
          }
        } catch (_) {
          valid = false;
        }

        if (!valid) {
          this.push({
            type: "invalid",
            errors: valErrors,
            version: this._version
          });
          this.emit("invalid", valErrors);
          await this._managerHooks.run("afterValidate", {
            ok: false,
            errors: valErrors
          });
          continue;
        }

        await this._managerHooks.run("beforeApply", { batch });

        let diff = [];
        if (this._config && typeof this._config.transaction === "function") {
          diff = await new Promise((resolve) => {
            const onChange = (d) => resolve(Array.isArray(d) ? d : []);
            this._config.once("change", onChange);

            this._config.transaction((tx) => {
              for (const rec of batch) {
                if (rec.op === "set") {
                  tx.set(rec.path, rec.value, { scope: rec.scope });
                } else if (rec.op === "merge") {
                  tx.merge(rec.value, { scope: rec.scope });
                } else if (rec.op === "delete") {
                  tx.set(rec.path, undefined, { scope: rec.scope });
                }
              }
            }).catch(() => resolve([]));
          });
        }

        const event = diff.length > 0
          ? {
              type: "change",
              diff,
              source: {
                kind: batch[0]?.source || "runtime",
                name: batch[0]?.sourceName || "runtime",
                meta: {}
              },
              version: (this._version = this._version + 1),
              timings: {}
            }
          : {
              type: "noop",
              version: (this._version = this._version + 1),
              timings: {}
            };

        this.push(event);
        this.emit(event.type, event);

        await this._managerHooks.run("afterApply", { summary: event });

        opsSinceYield += batch.length;
        if (opsSinceYield >= this._yieldEvery) {
          opsSinceYield = 0;
          await new Promise((r) => setImmediate(r));
        }
      }
    } finally {
      this._flushing = false;

      const waiters = this._drainWaiters.splice(0);
      for (const fn of waiters) {
        try { fn(); } catch (_) {}
      }
      this.emit("drain");
    }
  }


  // -------------------------------------------------------------
  // STREAM TRANSFORM API
  // -------------------------------------------------------------
  async _transform(chunk, enc, callback) {
    // Read-mode: string or {key} -> return config
    if (
      typeof chunk === "string" ||
      (chunk && typeof chunk === "object" &&
       typeof chunk.key === "string" &&
       !chunk.op)
    ) {
      if (!this._isInitialized) {
        return callback(
          new Error("ConfigManager not initialized. Call initialize() first.")
        );
      }

      const key = typeof chunk === "string" ? chunk : chunk.key;
      const cfg = this.configs[key];

      if (cfg) {
        this.push(cfg.data);
      } else {
        this.push({ error: "CONFIG_NOT_FOUND", requestedKey: key });
      }

      return callback();
    }

    // Orchestrator/write mode
    try {
      await this._managerHooks.run("beforeParse", { chunk });

      const records = this._normalizeToRecords(chunk);

      await this._managerHooks.run("afterParse", { records });

      if (records.length === 0) {
        this.push({ type: "noop", version: this._version });
        return callback();
      }

      this._ingestRecords(records, callback);
    } catch (err) {
      this.emit("source:error", { error: err.message });
      this.push({ type: "invalid", errors: [err.message] });
      return callback();
    }
  }


  _flush(done) {
    if (this._mailbox.length === 0) return done();
    this._flushPending().then(() => done()).catch(() => done());
  }

  _final(done) {
    if (this._mailbox.length === 0) {
      this.emit("close");
      return done();
    }

    this._flushPending()
      .then(() => {
        try { this.emit("close"); } catch (_) {}
        done();
      })
      .catch(() => done());
  }


  // -------------------------------------------------------------
  // SECTION 5 — PUBLIC API
  // -------------------------------------------------------------

  get(key) {
    return this.configs[key] || new Config();
  }

  set(path, value, opts = {}) {
    const scope = opts.scope === "session" ? "session" : "runtime";
    return this.write({
      op: "set",
      path: String(path),
      value,
      scope,
      source: "runtime"
    });
  }

  merge(value, opts = {}) {
    const scope = opts.scope === "session" ? "session" : "runtime";
    return this.write({
      op: "merge",
      value,
      scope,
      source: "runtime"
    });
  }

  del(path, opts = {}) {
    const scope = opts.scope === "session" ? "session" : "runtime";
    return this.write({
      op: "delete",
      path: String(path),
      scope,
      source: "runtime"
    });
  }


  snapshot(opts = {}) {
    if (this._config && typeof this._config.snapshot === "function") {
      return this._config.snapshot(opts);
    }
    return {};
  }

  export(opts = {}) {
    if (this._config && typeof this._config.export === "function") {
      return this._config.export(opts);
    }
    return "{}";
  }


  registerParser(exts, parserFn) {
    if (typeof parserFn !== "function") {
      log("registerParser() requires a function", "error", "ConfigManager");
      return;
    }

    const arr = Array.isArray(exts) ? exts : [exts];

    for (const extRaw of arr) {
      const ext = extRaw.startsWith(".")
        ? extRaw.toLowerCase()
        : `.${extRaw.toLowerCase()}`;

      this.parsers[ext] = parserFn;

      log(`Parser registered for extension: ${ext}`, "info", "ConfigManager");
    }

    return this;
  }


  registerSchema(key, schema) {
    this.schemas[key] = schema;
    log(`Schema registered for '${key}'`, "info", "ConfigManager");
    return this;
  }


  hooks(hooksObj) {
    if (!hooksObj || typeof hooksObj !== "object") return this;

    for (const [name, fn] of Object.entries(hooksObj)) {
      this._managerHooks.add(name, fn);
    }

    return this;
  }


  // -------------------------------------------------------------
  // PLUGINS
  // -------------------------------------------------------------
  use(pluginInput, pluginOptions = {}) {
    if (this._isInitialized) {
      log(
        "Plugins ideally should be registered before initialization",
        "warn",
        "ConfigManager"
      );
    }

    let plugin = pluginInput;
    let name = pluginInput?.name || "anonymousPlugin";
    let instantiated = false;

    // If class
    if (typeof pluginInput === "function") {
      const isClass =
        pluginInput.prototype &&
        pluginInput.prototype.constructor === pluginInput;

      if (isClass) {
        try {
          plugin = new pluginInput(pluginOptions, this);
          instantiated = true;
          name = plugin.constructor.name || name;
        } catch (err) {
          log(
            `Failed to instantiate plugin '${name}': ${err.message}`,
            "error",
            "ConfigManager"
          );
          return this;
        }
      }
    }

    // If has install()
    if (plugin && typeof plugin.install === "function") {
      try {
        plugin.install(this, pluginOptions);
        this.plugins.push({ name, instance: plugin });
        return this;
      } catch (err) {
        log(
          `Plugin '${name}' install() failed: ${err.message}`,
          "error",
          "ConfigManager"
        );
        return this;
      }
    }

    // If function setup
    if (typeof pluginInput === "function" && !instantiated) {
      try {
        pluginInput(this, pluginOptions);
        this.plugins.push({ name, func: pluginInput });
      } catch (err) {
        log(
          `Plugin setup function '${name}' failed: ${err.message}`,
          "error",
          "ConfigManager"
        );
      }
      return this;
    }

    log(
      `Invalid plugin '${name}': must provide install() or be a function`,
      "warn",
      "ConfigManager"
    );
    return this;
  }


  usePlugins(...items) {
    for (const it of items) {
      if (!it) continue;

      if (Array.isArray(it)) {
        const [plugin, opts] = it;
        try { this.use(plugin, opts || {}); } catch (_) {}
        continue;
      }

      if (typeof it === "object" && (it.plugin || it.instance)) {
        try {
          this.use(it.plugin || it.instance, it.options || it.opts || {});
        } catch (_) {}
        continue;
      }

      try { this.use(it); } catch (_) {}
    }

    return this;
  }


  // -------------------------------------------------------------
  // BUS INTEGRATION
  // -------------------------------------------------------------
  useBus(bus, opts = {}) {
    this._bus = bus;
    try {
      this._busBinding = attach(this, bus, opts);
    } catch (_) {}
    return this;
  }

} // END of class ConfigManager


// -------------------------------------------------------------
// FINAL EXPORT
// -------------------------------------------------------------
export default ConfigManager;



