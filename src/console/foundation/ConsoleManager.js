'use strict';

import { CommandManifest } from '../registry/CommandManifest.js';

/**
 * Fluent application-facing console manager. It owns registry readiness while
 * Kernel owns one invocation. All programmatic runs return CommandResult and do
 * not mutate the host process exit code unless explicitly requested.
 */
export class ConsoleManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.configuration = options.configuration;
    this.registry = options.registry;
    this.kernelFactory = options.kernelFactory;
    this.metrics = options.metrics || null;
    this.audit = options.audit || null;
    this.flightRecorder = options.flightRecorder || options.recorder || null;
    this.bootResolver = options.bootResolver || null;
    this.navigator = options.navigator || null;
    this._kernel = null;
    this._readyPromise = null;
    this._discovered = false;
    this._manifest = null;
    this._manifestLoaded = false;
    this._manifestAttempted = false;
    this._closed = false;
    this._middleware = [];
  }

  kernel() {
    if (!this._kernel) {
      this._kernel = this.kernelFactory();
      if (this._middleware.length) this._kernel.globalMiddleware.push(...this._middleware);
    }
    return this._kernel;
  }

  command(commandLike, options = {}) {
    this.registry.add(commandLike, {
      owner: 'application',
      registration: 'app.command',
      priority: 200,
      ...options,
    });
    return this;
  }

  commands(...commands) {
    this.registry.addMany(commands.flat(Infinity).filter(Boolean), {
      owner: 'application',
      registration: 'app.commands',
      priority: 200,
    });
    return this;
  }

  register(commandLike, options = {}) { return this.command(commandLike, options); }
  add(commandLike, options = {}) { return this.command(commandLike, options); }

  commandBinding(binding, options = {}) {
    this.registry.addBinding(binding, {
      owner: 'application',
      registration: 'app.binding',
      priority: 200,
      ...options,
    });
    return this;
  }

  use(...middleware) {
    const values = middleware.flat(Infinity).filter(Boolean);
    this._middleware.push(...values);
    if (this._kernel) this._kernel.globalMiddleware.push(...values);
    return this;
  }

  async refresh(options = {}) {
    if (this.registry.frozen && !options.force) return this;
    await this.registry.refresh(this.app, {
      force: options.force,
      resolveFallback: options.resolveFallback ?? false,
      includeProviderCommands: options.includeProviderCommands
        ?? this.configuration.get('commands.providerCommands', true),
      includeTagged: options.includeTagged
        ?? this.configuration.get('commands.tagCommands', true),
      includeConfigured: options.includeConfigured ?? true,
      bindings: options.bindings ?? this.configuration.get('commands.bindings', []),
      tag: options.tag ?? this.configuration.get('commands.tag', 'console.command'),
    });
    return this;
  }

  async discover(paths = this.configuration.get('discover.absolutePaths', []), options = {}) {
    if (!this.configuration.get('discover.enabled', true) && options.force !== true) return this;
    for (const directory of Array.isArray(paths) ? paths : [paths]) {
      if (!directory) continue;
      await this.registry.discover(directory, {
        recursive: this.configuration.get('discover.recursive', true),
        once: this.configuration.get('discover.once', true),
        cooperativeBudgetMs: this.configuration.get('discover.cooperativeBudgetMs', 6),
        maxPerSlice: this.configuration.get('discover.maxPerSlice', 64),
        failOnError: this.configuration.get('discover.failOnError', false),
        signal: options.signal,
        ...options,
      });
    }
    this._discovered = true;
    return this;
  }

  async _loadManifest(options = {}) {
    if (this._manifestAttempted || !this.configuration.get('manifest.load', false)) return this;
    this._manifestAttempted = true;
    try {
      const loaded = await CommandManifest.load({
        path: options.manifestPath || this.configuration.get('manifest.path'),
        integrityPath: options.integrityPath || this.configuration.get('manifest.integrityPath'),
        strictIntegrity: options.requireIntegrity
          ?? this.configuration.get('manifest.requireIntegrity', false),
        strictSources: options.strictSources
          ?? ['production', 'strict'].includes(this.configuration.get('profile')),
        root: this.configuration.get('root'),
      });
      this.registry.loadManifest(loaded.manifest, { allowFinalizedRefresh: true });
      this._manifest = loaded;
      this._manifestLoaded = true;
      this.flightRecorder?.record?.('console:manifest:loaded', {
        file: loaded.file,
        integrity: loaded.integrity,
        commandCount: loaded.manifest.commandCount,
      });
    } catch (error) {
      this.flightRecorder?.record?.('console:manifest:failed', {
        code: error?.code || null,
        message: error?.message || String(error),
      });
      if (options.allowMissingManifest !== true && (
        this.configuration.get('manifest.requireIntegrity', false)
        || options.requireManifest === true
        || this.configuration.get('failFast', false)
      )) throw error;
    }
    return this;
  }

  async finalize(options = {}) {
    if (this.registry.frozen) return this;
    if (this.registry.finalized && !options.force) return this;
    await this._loadManifest(options);
    await this.refresh(options);
    if (this.configuration.get('discover.enabled', true)
      && !this._discovered
      && !this._manifestLoaded) await this.discover(undefined, options);

    await this.registry.finalize({
      app: this.app,
      bindings: options.bindings ?? this.configuration.get('commands.bindings', []),
      tag: options.tag ?? this.configuration.get('commands.tag', 'console.command'),
      includeProviderCommands: options.includeProviderCommands
        ?? this.configuration.get('commands.providerCommands', true),
      includeTagged: options.includeTagged
        ?? this.configuration.get('commands.tagCommands', true),
      includeConfigured: options.includeConfigured ?? true,
      resolveFallback: options.resolveFallback ?? false,
      validateBindings: options.validateBindings
        ?? this.configuration.get('commands.validateBindings', true),
      failOnError: options.failOnError ?? this.configuration.get('failFast', false),
      freeze: options.freeze ?? this.configuration.profile.freezeAfterFinalize,
    });
    this.flightRecorder?.record?.('console:registry:finalized', {
      commandCount: this.registry.size,
      lifecycle: this.bootResolver?.snapshot?.() || null,
      revision: this.registry.revision,
      state: this.registry.state,
    });
    return this;
  }

  async ensureReady(options = {}) {
    if (this._closed) throw new Error('Console manager is closed.');
    if (this.registry.frozen) return this;
    if (this.registry.finalized && !this.configuration.get('commands.refreshOnDispatch', true)) return this;
    if (this._readyPromise) return await this._readyPromise;
    this._readyPromise = (async () => {
      if (this.registry.finalized) await this.refresh(options);
      else await this.finalize(options);
      return this;
    })().finally(() => { this._readyPromise = null; });
    return await this._readyPromise;
  }

  list(options = {}) { return this.registry.list(options); }
  groups(options = {}) { return this.registry.groups(options); }
  has(name) { return this.registry.has(name); }
  resolve(name, app = this.app) { return this.registry.resolve(name, app); }
  resolveAsync(name, app = this.app) { return this.registry.resolveAsync(name, app); }
  inspect(name) { return this.registry.inspect(name); }
  why(name) { return this.registry.why(name); }
  check(options = {}) {
    return this.registry.check({
      validateBindings: true,
      tag: this.configuration.get('commands.tag', 'console.command'),
      ...options,
    });
  }
  graph(name = null) { return this.registry.graph(name); }
  suggest(name, options = {}) { return this.registry.suggest(name, options); }
  commandTree(options = {}) { return this.navigator?.tree?.(options) || null; }
  commandCatalog(path = '', options = {}) { return this.navigator?.catalog?.(path, options) || null; }
  searchCommands(query, options = {}) { return this.navigator?.search?.(query, options) || []; }
  navigatorHealth(io = null) { return this.navigator?.doctor?.(io) || { ok: false, reason: 'navigator unavailable' }; }

  async run(argv = process.argv, options = {}) {
    const requested = requestedCommand(argv);
    const manifestBootstrap = ['console:cache', 'console:clear'].includes(requested);
    await this.ensureReady({
      ...options,
      allowMissingManifest: options.allowMissingManifest === true || manifestBootstrap,
    });
    return await this.kernel().handle(argv, options);
  }

  async runCommand(name, args = [], options = {}) {
    const positional = Array.isArray(args) ? args.map(String) : this._argumentTokens(name, args);
    const optionTokens = this._optionTokens(options.options ?? options.argv ?? options.tokens ?? []);
    return await this.run(
      [process.execPath, 'raw', name, ...positional, ...optionTokens],
      {
        ...options,
        embedded: true,
        setProcessExitCode: options.setProcessExitCode ?? false,
      },
    );
  }

  async cacheManifest(options = {}) {
    await this.ensureReady(options);
    const result = await CommandManifest.write(this.registry, {
      path: options.path || this.configuration.get('manifest.path'),
      integrityPath: options.integrityPath || this.configuration.get('manifest.integrityPath'),
      profile: this.configuration.get('profile'),
      strictLoadable: options.strictLoadable ?? ['production', 'strict'].includes(this.configuration.get('profile')),
      root: this.configuration.get('root'),
    });
    this._manifest = result;
    return result;
  }

  health() {
    const check = this.check();
    return {
      ok: this.configuration.get('enabled')
        && check.ok
        && (!this.configuration.get('health.requireCommands') || this.registry.size > 0),
      enabled: this.configuration.get('enabled'),
      closed: this._closed,
      profile: this.configuration.get('profile'),
      environment: this.configuration.get('env'),
      commandCount: this.registry.size,
      registry: {
        state: this.registry.state,
        revision: this.registry.revision,
        conflicts: check.conflicts,
        rejections: check.rejections,
        unresolved: check.unresolved.length,
        taggedBindings: check.taggedBindings,
      },
      discovery: {
        enabled: this.configuration.get('discover.enabled'),
        complete: this._discovered,
        paths: this.configuration.get('discover.paths'),
      },
      manifest: this._manifest
        ? {
            file: this._manifest.file,
            integrityPath: this._manifest.integrityPath,
            integrity: this._manifest.integrity,
            hash: this._manifest.hash,
          }
        : null,
      metrics: this.metrics?.snapshot?.() || null,
    };
  }

  _argumentTokens(name, values) {
    if (!values || typeof values !== 'object') return values == null ? [] : [String(values)];
    const signature = this.registry.get(name)?.meta?.signature || name;
    const blocks = String(signature).match(/\{(?!--)([^}]+)\}/g) || [];
    const output = [];
    for (const block of blocks) {
      const key = block.slice(1, -1).split(/\s+:\s+/)[0].replace(/[?*+]$/, '').split('=')[0];
      const value = values[key];
      if (value == null) continue;
      if (Array.isArray(value)) output.push(...value.map(String));
      else output.push(String(value));
    }
    return output;
  }

  _optionTokens(values) {
    if (Array.isArray(values)) return values.map(String);
    if (!values || typeof values !== 'object') return [];
    const output = [];
    for (const [key, value] of Object.entries(values)) {
      if (value === false || value == null) continue;
      const name = key.length === 1
        ? `-${key}`
        : `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
      if (value === true) output.push(name);
      else if (Array.isArray(value)) for (const item of value) output.push(`${name}=${item}`);
      else output.push(`${name}=${value}`);
    }
    return output;
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    await this._kernel?.close?.();
    await this.audit?.close?.();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}


function requestedCommand(argv) {
  const values = Array.from(argv || [], String);
  let start = 0;
  if (values.length >= 2 && (values[0] === process.execPath || /(?:^|[\/])node(?:\.exe)?$/i.test(values[0]))) start = 2;
  else if (values.length && /(?:^|[\/])(?:raw|raw\.(?:js|mjs)|artisan)$/i.test(values[0])) start = 1;
  const globalsWithValue = new Set(['--format', '--profile', '--timeout', '--tenant', '--correlation-id']);
  for (let index = start; index < values.length; index++) {
    const token = values[index];
    if (token === '--') return String(values[index + 1] || '').toLowerCase();
    if (!token.startsWith('-') || /^-\d/.test(token)) return String(token).toLowerCase();
    const option = token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
    if (globalsWithValue.has(option) && !token.includes('=')) index++;
  }
  return '';
}

export default ConsoleManager;
