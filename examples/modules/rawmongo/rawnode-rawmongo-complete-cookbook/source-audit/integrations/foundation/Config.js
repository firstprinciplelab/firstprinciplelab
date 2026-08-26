'use strict';
// src/foundation/Config.js

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createConfig } from '#config';

/**
 * Legacy Config compatibility wrapper around the canonical rawnode-config engine.
 * All existing methods remain direct hot aliases; lifecycle/readiness APIs are additive.
 */
export class Config {
  constructor(rootPath, options = {}) {
    this.rootPath = rootPath;
    this._engine = createConfig();
    this._bootPromise = null;
    this._closePromise = null;
    this._state = 'created';
    this._bootError = null;
    this._bootedAt = null;
    this._closedAt = null;
    this.logger = options.logger || console;

    const env = options.env ?? process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development';
    this._defaults = {
      cwd: options.cwd ?? rootPath,
      env,
      watch: options.watch ?? env !== 'production',
      envOverlay: options.envOverlay ?? true,
      strict: options.strict ?? false,
    };

    this._dirCandidates = Array.isArray(options.dirCandidates) && options.dirCandidates.length
      ? options.dirCandidates
      : ['config', 'app/config'];
    this._explicitDirs = Array.isArray(options.dirs) ? options.dirs : null;

    this._passthru = { ...options };
    for (const key of ['cwd', 'dirs', 'dirCandidates', 'env', 'watch', 'envOverlay', 'strict', 'logger']) {
      delete this._passthru[key];
    }

    // Direct aliases retain the canonical engine's optimized call path.
    this.get = this._engine.get;
    this.set = this._engine.set;
    this.has = this._engine.has;
    this.getNumber = this._engine.getNumber;
    this.getBoolean = this._engine.getBoolean;
    this.getArray = this._engine.getArray;
    this.getEnum = this._engine.getEnum;
    this.keys = this._engine.keys;
    this.entries = this._engine.entries;
    this.snapshot = this._engine.snapshot;
    this.toJSON = this._engine.toJSON;
    this.explain = this._engine.explain;
    this.errors = this._engine.errors;
    this.reload = this._engine.reload;
    this.freeze = this._engine.freeze;
    this.unfreeze = this._engine.unfreeze;
    this.persist = this._engine.persist;
    this.namespace = this._engine.namespace;
    this.on = this._engine.on;
    this.use = this._engine.use;
    this.usePlugin = this._engine.usePlugin ?? this._engine.use;
    this.unuse = this._engine.unuse;
    this.listPlugins = this._engine.listPlugins;
  }

  get items() {
    return this._engine?._service?.snapshotRef ?? this._engine.snapshot();
  }

  get state() { return this._state; }
  get isBooted() { return this._state === 'ready'; }
  get bootError() { return this._bootError; }

  async load(options = {}) {
    await this.boot(options);
    return this;
  }

  async boot(options = {}) {
    if (this._state === 'ready') return this;
    if (this._bootPromise) return this._bootPromise;

    this._state = 'booting';
    this._bootError = null;

    this._bootPromise = (async () => {
      const cwd = options.cwd ?? this._defaults.cwd ?? this.rootPath;
      const env = options.env ?? this._defaults.env;
      const watch = options.watch ?? this._defaults.watch;
      const envOverlay = options.envOverlay ?? this._defaults.envOverlay;
      const strict = options.strict ?? this._defaults.strict;

      const dirs = Array.isArray(options.dirs)
        ? options.dirs
        : this._explicitDirs ?? await this._detectConfigDirs(
          cwd,
          options.dirCandidates ?? this._dirCandidates,
        );

      const finalDirs = dirs && dirs.length ? dirs : ['config'];
      if ((!dirs || dirs.length === 0) && strict !== true) {
        const tried = (options.dirCandidates ?? this._dirCandidates).join(', ');
        this.logger?.warn?.(`[Config] Warning: config directory not found (tried: ${tried}).`);
      }

      const bootOptions = {
        ...this._passthru,
        ...options,
        cwd,
        dirs: finalDirs,
        env,
        watch,
        envOverlay,
        strict,
      };

      await this._engine.boot(bootOptions);
      this._state = 'ready';
      this._bootedAt = Date.now();
      return this;
    })().catch((error) => {
      this._state = 'failed';
      this._bootError = error;
      this._bootPromise = null;
      throw error;
    });

    return this._bootPromise;
  }

  async ready(options = {}) {
    return await this.boot(options);
  }

  async close() {
    if (this._state === 'closed') return;
    if (this._closePromise) return await this._closePromise;

    this._state = 'closing';
    this._closePromise = (async () => {
      const engine = this._engine;
      if (typeof engine.close === 'function') await engine.close();
      else if (typeof engine.dispose === 'function') await engine.dispose();
      else if (typeof engine.unwatch === 'function') await engine.unwatch();
      this._state = 'closed';
      this._closedAt = Date.now();
    })().catch((error) => {
      this._state = 'failed';
      this._bootError = error;
      this._closePromise = null;
      throw error;
    });

    return await this._closePromise;
  }

  async dispose() { return await this.close(); }

  health() {
    return {
      ok: this._state === 'ready',
      state: this._state,
      rootPath: this.rootPath,
      environment: this._defaults.env,
      bootedAt: this._bootedAt,
      closedAt: this._closedAt,
      error: this._bootError?.message || null,
      engine: typeof this._engine.health === 'function' ? this._engine.health() : null,
    };
  }

  async _detectConfigDirs(cwd, candidates) {
    const output = [];
    const list = Array.isArray(candidates) ? candidates : [];

    for (const relativePath of list) {
      if (!relativePath) continue;
      const absolutePath = path.join(cwd, relativePath);
      try {
        const stat = await fs.stat(absolutePath);
        if (stat.isDirectory()) output.push(relativePath);
      } catch (error) {
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') continue;
        throw error;
      }
    }

    return output;
  }
}

export default Config;
