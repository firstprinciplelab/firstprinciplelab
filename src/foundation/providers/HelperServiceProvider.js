'use strict';

import defaultConfig from '../../../config/helpers.js';
import { createHelperRuntime } from '../../helpers/core/HelperRuntime.js';
import { registerFrameworkHelpers } from '../../helpers/framework/registerFrameworkHelpers.js';
import { ViewHelperBridge } from '../../helpers/bridges/ViewHelperBridge.js';
import { GlobalHelperBridge } from '../../helpers/bridges/GlobalHelperBridge.js';
import { UniversalHelperBridge } from '../../helpers/bridges/UniversalHelperBridge.js';
import { AppHelperDiscovery } from '../../helpers/discovery/AppHelperDiscovery.js';
import { createHelperCommandInstances } from '../../helpers/console/HelperCommands.js';
import { safeResolve, toErrorRecord } from '../../helpers/support/safe.js';
import { deepMerge } from '../../helpers/primitives/object.js';

const COMMAND_TAG = 'console.command';

export class HelperProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'HelperProviderError';
    this.code = options.code || 'HELPER_PROVIDER_ERROR';
    this.details = options.details || null;
  }
}

/**
 * Canonical RawNode Helper Fabric provider.
 *
 * Lifecycle:
 * - register(): pure synchronous bindings and hooks only
 * - init(): discover application/module contributors after all providers register
 * - boot(): compile/freeze, bridge View, verify manifest, and run health gates
 * - teardown(): restore bridges and unregister runtime/readiness state
 */
export class HelperServiceProvider {
  static providerId = 'rawnode.helpers.enterprise';
  static dependencies = ['app'];
  static priority = 2;
  static after = ['ConfigServiceProvider', 'rawnode.config.enterprise'];
  static deferred = false;
  static provides = Object.freeze([
    'helpers',
    'helper',
    'helper.runtime',
    'helper.registry',
    'helper.compiler',
    'helper.policy',
    'helper.metrics',
    'helper.flight-recorder',
    'helper.manifest',
    'helper.doctor',
    'helper.health',
    'helper.universal',
  ]);

  constructor(app) {
    this.app = app;
    this.settings = null;
    this.runtime = null;
    this.viewBridge = null;
    this.globalBridge = null;
    this.universalBridge = null;
    this.discoveryReport = null;
    this.bootReport = null;
    this._registered = false;
    this._initialized = false;
    this._initPromise = null;
    this._booted = false;
    this._viewHookOff = null;
    this._readinessRegistry = null;
    this._readinessNames = [];
    this._appHelperDescriptors = new Map();
  }

  register() {
    if (this._registered) return;
    this.settings = normalizeSettings(this.app);
    if (this.settings.enabled === false) {
      this._registered = true;
      return;
    }

    this.runtime = createHelperRuntime({
      app: this.app,
      root: this.app?.rootPath || process.cwd(),
      profile: this.settings.profile,
      maxHelpers: this.settings.registry.maxHelpers,
      maxAliases: this.settings.registry.maxAliases,
      maxMetadataBytes: this.settings.registry.maxMetadataBytes,
      manifest: this.settings.manifest,
      metrics: this.settings.metrics,
      flightRecorder: this.settings.flightRecorder,
      logger: safeResolve(this.app, 'logger', null),
    });
    registerFrameworkHelpers(this.runtime);

    this.viewBridge = new ViewHelperBridge(this.runtime, this.settings.view);
    this.globalBridge = new GlobalHelperBridge(this.runtime, this.settings.globals);
    this.universalBridge = new UniversalHelperBridge(this.runtime, this.settings.universal);

    this._registerBindings();
    this._registerCommands();
    this._installApplicationHelpers();
    this._installViewResolutionHook();
    this._registerReadiness();
    this._registered = true;

    emit(this.app, 'helpers:provider:registered', {
      profile: this.settings.profile,
      builtins: this.runtime.registry.definitions.size,
    });
  }

  async init() {
    if (this._initialized || this.settings?.enabled === false) return this.discoveryReport;
    if (this._initPromise) return await this._initPromise;
    this._initPromise = this._initialize().finally(() => { this._initPromise = null; });
    return await this._initPromise;
  }

  async _initialize() {
    const issues = [];
    let contributed = 0;

    if (this.settings.discovery.tagged) {
      const tagged = await taggedContributors(this.app, this.settings.discovery.tag);
      for (const contributor of sortContributors(tagged)) {
        try {
          const registered = await this.runtime.contribute(contributor, { app: this.app, source: 'container-tag' });
          contributed += Array.isArray(registered) ? registered.length : 0;
        } catch (error) {
          issues.push({ code: 'HELPER_TAGGED_CONTRIBUTOR_FAILED', level: 'error', contributor: contributorName(contributor), error: toErrorRecord(error) });
        }
      }
    }

    let files = [];
    if (this.settings.discovery.enabled) {
      const discovery = new AppHelperDiscovery({
        root: this.app?.rootPath || process.cwd(),
        paths: this.settings.discovery.paths,
        recursive: this.settings.discovery.recursive,
        maxFiles: this.settings.discovery.maxFiles,
        production: isProduction(this.app),
      });
      const report = await discovery.discover();
      files = report.files;
      issues.push(...report.issues);
      for (const record of sortContributors(report.contributors)) {
        try {
          const registered = await this.runtime.contribute(record.value ?? record, {
            app: this.app,
            source: record.file || 'application-discovery',
          });
          contributed += Array.isArray(registered) ? registered.length : 0;
        } catch (error) {
          issues.push({ code: 'HELPER_APPLICATION_CONTRIBUTOR_FAILED', level: 'error', file: record.file || null, error: toErrorRecord(error) });
        }
      }
    }

    this.discoveryReport = Object.freeze({
      ok: !issues.some((issue) => issue.level === 'error'),
      files: Object.freeze([...files]),
      contributed,
      issues: Object.freeze(issues),
    });

    if (!this.discoveryReport.ok && this.settings.discovery.failOnError) {
      throw new HelperProviderError('RawNode Helper contributor discovery failed.', {
        code: 'HELPER_DISCOVERY_FAILED',
        details: this.discoveryReport,
      });
    }
    this._initialized = true;
    return this.discoveryReport;
  }

  async boot() {
    if (this._booted || this.settings?.enabled === false) return;
    try {
      if (!this._initialized) await this.init();
      if (this.settings.compileOnBoot !== false) this.runtime.compile();

      if (this.settings.view.enabled) {
        const view = safeResolve(this.app, 'view', null);
        if (view) this.viewBridge.install(view);
      }
      if (this.settings.globals.enabled) this.globalBridge.install({ force: this.runtime.profile.globalInjection === true });

      let manifest = null;
      if (this.settings.manifest.enabled) {
        if (this.settings.manifest.writeOnBoot) manifest = await this.runtime.manifestManager.write();
        if (this.settings.manifest.verifyOnBoot || this.settings.manifest.required) {
          manifest = await this.runtime.manifestManager.verify({
            required: this.settings.manifest.required,
            compareCurrent: this.settings.manifest.compareCurrent,
          });
          if (!manifest.ok && this.settings.failFast) {
            throw new HelperProviderError('RawNode Helper manifest validation failed.', {
              code: 'HELPER_MANIFEST_BOOT_FAILED',
              details: manifest,
            });
          }
        }
      }

      const doctor = this.settings.doctor.runOnBoot
        ? this.runtime.inspect({ requireCapabilities: false })
        : null;
      if (doctor?.ok === false && this.settings.doctor.failOnError) {
        throw new HelperProviderError('RawNode Helper doctor reported production errors.', {
          code: 'HELPER_DOCTOR_BOOT_FAILED',
          details: doctor,
        });
      }

      this.bootReport = Object.freeze({
        ok: true,
        state: this.runtime.state,
        profile: this.runtime.profile.name,
        helpers: this.runtime.registry.definitions.size,
        aliases: this.runtime.registry.aliases.size,
        buildId: this.runtime.manifest?.buildId || null,
        discovery: this.discoveryReport,
        manifest,
        doctor,
        view: this.viewBridge.snapshot(),
      });
      this._booted = true;
      emit(this.app, 'helpers:provider:ready', this.bootReport);
      return this.runtime;
    } catch (cause) {
      const error = cause instanceof HelperProviderError
        ? cause
        : new HelperProviderError('RawNode Helper provider failed during boot.', {
          code: cause?.code || 'HELPER_PROVIDER_BOOT_FAILED',
          cause,
        });
      this.viewBridge?.uninstall();
      this.globalBridge?.uninstall();
      this.bootReport = Object.freeze({ ok: false, error: toErrorRecord(error), discovery: this.discoveryReport });
      emit(this.app, 'helpers:provider:failed', this.bootReport);
      if (this.settings.failFast || this.settings.required) throw error;
      log(this.app, 'error', '[HelperServiceProvider] entered degraded mode', error);
      return this.runtime;
    }
  }

  health() { return this.runtime?.health() || { ok: this.settings?.enabled === false, state: this.settings?.enabled === false ? 'disabled' : 'unregistered' }; }
  diagnostics() {
    return Object.freeze({
      settings: publicSettings(this.settings),
      runtime: this.runtime?.snapshot() || null,
      discovery: this.discoveryReport,
      boot: this.bootReport,
      view: this.viewBridge?.snapshot() || null,
      universal: this.universalBridge?.manifest?.() || null,
    });
  }

  async teardown() {
    this._viewHookOff?.();
    this._viewHookOff = null;
    this.viewBridge?.uninstall();
    this.globalBridge?.uninstall();
    this._unregisterReadiness();
    this._restoreApplicationHelpers();
    await this.runtime?.close?.();
    this._booted = false;
    emit(this.app, 'helpers:provider:closed', { closedAt: Date.now() });
  }

  async close() { return await this.teardown(); }

  _registerBindings() {
    const values = {
      helpers: this.runtime,
      helper: this.runtime,
      'helper.runtime': this.runtime,
      'helper.registry': this.runtime.registry,
      'helper.compiler': this.runtime.compiler,
      'helper.policy': this.runtime.policy,
      'helper.metrics': this.runtime.metrics,
      'helper.flight-recorder': this.runtime.recorder,
      'helper.manifest': this.runtime.manifestManager,
      'helper.doctor': this.runtime.doctor,
      'helper.health': this.runtime.healthService,
      'helper.universal': this.universalBridge,
      'helper.provider': this,
    };
    for (const [key, value] of Object.entries(values)) bindInstance(this.app, key, value);
    alias(this.app, 'helpers.runtime', 'helper.runtime');
    alias(this.app, 'helpers.registry', 'helper.registry');
    alias(this.app, 'helpers.metrics', 'helper.metrics');
  }

  _registerCommands() {
    const commands = createHelperCommandInstances(this.app, this.runtime);
    commands.forEach((command, index) => {
      const name = String(command.signature || `helper.command.${index}`).split(/\s+/, 1)[0].replaceAll(':', '.');
      const key = `command.helpers.${index}.${name}`;
      bindInstance(this.app, key, command);
      try { this.app?.tag?.(key, COMMAND_TAG); } catch { this.app?.container?.tag?.(key, COMMAND_TAG); }
    });
  }

  _installApplicationHelpers() {
    const methods = {
      helpers: () => this.runtime,
      helper: (name, ...args) => {
        const definition = this.runtime.definition(name);
        return definition.async
          ? this.runtime.invokeAsync(name, ...args)
          : this.runtime.invoke(name, ...args);
      },
      usingHelpers: (context) => this.runtime.bind(context),
      helperHealth: () => this.runtime.health(),
      helperManifest: () => this.runtime.manifestManager,
    };
    for (const [name, callback] of Object.entries(methods)) {
      const existing = Object.getOwnPropertyDescriptor(this.app, name);
      if (existing && existing.configurable === false) continue;
      if (!existing && typeof this.app?.[name] === 'function') continue;
      this._appHelperDescriptors.set(name, existing);
      Object.defineProperty(this.app, name, {
        configurable: true,
        enumerable: false,
        writable: false,
        value: callback,
      });
    }
  }

  _restoreApplicationHelpers() {
    for (const [name, descriptor] of this._appHelperDescriptors) {
      try {
        if (descriptor) Object.defineProperty(this.app, name, descriptor);
        else delete this.app[name];
      } catch {}
    }
    this._appHelperDescriptors.clear();
  }

  _installViewResolutionHook() {
    const container = this.app?.container || this.app;
    if (typeof container?.onResolved !== 'function') return;
    this._viewHookOff = container.onResolved('view', (_key, view) => {
      if (!this.settings.view.enabled || !this.runtime?.registry.compiled) return;
      try { this.viewBridge.install(view); }
      catch (error) { log(this.app, 'warn', '[HelperServiceProvider] View helper bridge failed', error); }
    });
  }

  _registerReadiness() {
    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry?.register) return;
    this._readinessRegistry = registry;
    registry.register('helpers', () => this.runtime.healthService.readiness(), {
      critical: this.settings.required,
      timeoutMs: 5_000,
      tags: ['readiness', 'helpers'],
    });
    registry.register('helpers.liveness', () => this.runtime.healthService.liveness(), {
      critical: true,
      timeoutMs: 5_000,
      tags: ['liveness', 'helpers'],
    });
    this._readinessNames = ['helpers', 'helpers.liveness'];
  }

  _unregisterReadiness() {
    for (const name of this._readinessNames) {
      try { this._readinessRegistry?.unregister?.(name); } catch {}
    }
    this._readinessNames = [];
    this._readinessRegistry = null;
  }
}

function normalizeSettings(app) {
  const config = safeResolve(app, 'config', null);
  let supplied = null;
  try { supplied = config?.get?.('helpers'); } catch {}
  const values = deepMerge(defaultConfig, supplied || {});
  return Object.freeze({
    ...values,
    discovery: Object.freeze({ ...values.discovery }),
    registry: Object.freeze({ ...values.registry }),
    view: Object.freeze({ ...values.view, deny: [...(values.view?.deny || [])] }),
    universal: Object.freeze({ ...values.universal }),
    globals: Object.freeze({ ...values.globals, names: [...(values.globals?.names || [])] }),
    manifest: Object.freeze({ ...values.manifest }),
    metrics: Object.freeze({ ...values.metrics }),
    flightRecorder: Object.freeze({ ...values.flightRecorder }),
    doctor: Object.freeze({ ...values.doctor }),
  });
}
function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  throw new TypeError(`RawNode application cannot bind helper service '${key}'.`);
}
function alias(app, aliasName, original) {
  try {
    if (typeof app?.alias === 'function') app.alias(aliasName, original);
    else app?.container?.alias?.(aliasName, original);
  } catch {}
}
async function taggedContributors(app, tag) {
  try {
    if (typeof app?.container?.taggedAsync === 'function') return await app.container.taggedAsync(tag);
    if (typeof app?.tagged === 'function') return app.tagged(tag);
    return app?.container?.tagged?.(tag) || [];
  } catch { return []; }
}
function sortContributors(values) {
  return [...(values || [])].sort((left, right) => {
    const a = left?.value ?? left;
    const b = right?.value ?? right;
    const ap = Number(a?.priority ?? a?.constructor?.priority ?? 0) || 0;
    const bp = Number(b?.priority ?? b?.constructor?.priority ?? 0) || 0;
    return bp - ap || contributorName(a).localeCompare(contributorName(b));
  });
}
function contributorName(value) { const target = value?.value ?? value; return target?.owner || target?.constructor?.owner || target?.name || target?.constructor?.name || 'anonymous'; }
function isProduction(app) { const value = String(app?.environment || process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase(); return value === 'production' || value === 'prod'; }
function emit(app, name, payload) {
  const events = safeResolve(app, 'events', null);
  try {
    if (typeof events?.dispatch === 'function') {
      Promise.resolve(events.dispatch(name, payload)).catch(() => {});
    } else {
      events?.emit?.(name, payload);
    }
  } catch {}
}
function log(app, level, ...args) {
  const logger = safeResolve(app, 'logger', null) || console;
  const callback = logger?.[level] || logger?.log || console.log;
  try { callback.call(logger, ...args); } catch { console.log(...args); }
}
function publicSettings(settings) {
  if (!settings) return null;
  return Object.freeze({
    enabled: settings.enabled,
    profile: settings.profile,
    required: settings.required,
    compileOnBoot: settings.compileOnBoot,
    discovery: settings.discovery,
    registry: settings.registry,
    view: settings.view,
    universal: settings.universal,
    globals: { ...settings.globals, names: [...settings.globals.names] },
    manifest: settings.manifest,
    metrics: settings.metrics,
    flightRecorder: settings.flightRecorder,
    doctor: settings.doctor,
  });
}

export default HelperServiceProvider;
