'use strict';

import { performance } from 'node:perf_hooks';
import './Facades/index.js';
import { Facade } from './Facade.js';
import { Hash } from './Hash.js';
import { Jwt } from './Jwt.js';
import { SupportConfiguration } from './configuration/SupportConfiguration.js';
import { FacadeRegistry, defaultFacadeRegistry } from './registries/FacadeRegistry.js';
import { SupportContextManager } from './context/SupportContext.js';
import { Pipeline } from './Pipeline.js';
import { PipelineExecutor } from './pipeline/PipelineExecutor.js';
import { PipelineRegistry } from './pipeline/PipelineRegistry.js';
import { PipelineResolver } from './pipeline/PipelineResolver.js';
import { SupportFlightRecorder } from './observability/SupportFlightRecorder.js';
import { SupportHealth } from './observability/SupportHealth.js';
import { SupportHookBus } from './observability/SupportHookBus.js';
import { SupportMetrics } from './observability/SupportMetrics.js';
import { safeError, safeResolve } from './safe.js';
import { SupportLifecycleError } from './errors/SupportError.js';

export class SupportManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.logger = options.logger || safeResolve(this.app, 'logger', null) || console;
    this.events = options.events || safeResolve(this.app, 'events', null);
    this.configuration = options.configuration instanceof SupportConfiguration
      ? options.configuration
      : new SupportConfiguration(options.configuration || options.config || {});
    const observability = this.configuration.get('observability');
    this.metrics = options.metrics || new SupportMetrics(observability);
    this.recorder = options.recorder || new SupportFlightRecorder({
      enabled: observability.enabled && this.configuration.profile.observability.flightRecorder !== false,
      maxItems: observability.recorderItems,
      maxBytes: observability.recorderBytes,
    });
    this.hooks = options.hooks || new SupportHookBus({ errorPolicy: this.configuration.profile.name === 'strict' ? 'propagate' : 'isolate' });
    this.context = options.context || new SupportContextManager({ metrics: this.metrics, recorder: this.recorder });
    this.facades = options.facades || cloneFacadeRegistry(defaultFacadeRegistry, this.configuration);
    this.pipelineResolver = options.pipelineResolver || new PipelineResolver({
      app: this.app,
      container: this.container,
      maxMiddleware: this.configuration.get('pipeline.maxDepth'),
    });
    this.pipelineExecutor = options.pipelineExecutor || new PipelineExecutor({
      resolver: this.pipelineResolver,
      metrics: this.metrics,
      hooks: this.hooks,
      recorder: this.recorder,
      maxDepth: this.configuration.get('pipeline.maxDepth'),
      timeoutMs: this.configuration.get('pipeline.timeoutMs'),
      unrefTimers: this.configuration.get('pipeline.unrefTimers'),
    });
    this.pipelines = options.pipelines || new PipelineRegistry({
      resolver: this.pipelineResolver,
      executor: this.pipelineExecutor,
      maxPipelines: this.configuration.get('pipeline.maxPipelines'),
    });
    this.healthService = new SupportHealth(this);
    this.legacy = { hash: Object.create(null), jwt: Object.create(null) };
    this.state = 'created';
    this.startedAt = 0;
    this.closedAt = 0;
    this.closed = false;
    this.lastError = null;
    this._startPromise = null;
    this._closePromise = null;
  }

  async start() {
    if (this.state === 'ready') return this;
    if (this._startPromise) return await this._startPromise;
    if (this.closed) throw new SupportLifecycleError('RawNode Support manager is closed.', { code: 'SUPPORT_MANAGER_CLOSED' });
    this.state = 'starting';
    this._startPromise = (async () => {
      if (this.app) {
        Facade.attachRuntime(this.app, this);
        Facade.setApplication(this.app);
      }
      Hash.configure(this.configuration.get('legacy.hash'), { app: this.app }).setRuntime(this, { app: this.app });
      Jwt.configure(this.configuration.get('legacy.jwt'), { app: this.app }).setSupportRuntime(this, { app: this.app });
      if (this.configuration.profile.facade.freezeRegistry) this.facades.freeze();
      if (this.configuration.profile.pipeline.freezePlans) {
        this.pipelineResolver.freeze();
        this.pipelines.freeze();
      }
      if (!this.configuration.profile.registry.lateRegistration) this.hooks.freeze();
      this.state = 'ready';
      this.startedAt = Date.now();
      this.metrics.increment('manager_starts_total', { profile: this.configuration.profile.name });
      this.recorder.record('support:started', { profile: this.configuration.profile.name, fingerprint: this.configuration.fingerprint });
      await this._dispatch('support:started', this.health());
      return this;
    })().catch((error) => {
      this.state = 'failed';
      this.lastError = safeError(error, { stack: true });
      this._startPromise = null;
      throw error;
    });
    return await this._startPromise;
  }

  ready() { return this.start(); }
  createPipeline(options = {}) { return new Pipeline(options.container || this.container, { app: this.app, ...options }); }
  registerFacade(name, descriptor, options = {}) { return this.facades.register(name, descriptor, options); }
  registerPipeline(name, pipes, destination, options = {}) { return this.pipelines.register(name, pipes, destination, options); }
  runInContext(context, callback) { return this.context.run({ app: this.app, container: this.container, ...context }, callback); }
  runWithApplication(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('SupportManager.runWithApplication(callback) requires a function.');
    return this.app ? Facade.runWithApplication(this.app, callback, options) : callback();
  }
  facade(name) { return this.facades.get(name); }
  pipeline(name) { return this.pipelines.get(name); }

  health() { return this.healthService.check(); }
  readiness() { return this.health(); }
  liveness() { const health = this.health(); return { ...health, ok: health.live }; }
  prometheus() { return this.metrics.prometheus(); }
  legacySnapshot() { return Object.freeze({ hash: Object.freeze({ ...this.legacy.hash }), jwt: Object.freeze({ ...this.legacy.jwt }) }); }

  async doctor(options = {}) {
    const checks = [];
    const add = (code, ok, message, details = {}) => checks.push(Object.freeze({ code, ok, message, details: Object.freeze(details) }));
    add('SUPPORT_MANAGER_READY', this.state === 'ready', `Support manager state is '${this.state}'.`);
    add('SUPPORT_APPLICATION_AVAILABLE', !!this.app, this.app ? 'Application context is attached.' : 'Application context is unavailable.');
    add('SUPPORT_FACADE_REGISTRY', this.facades.all().length > 0, `${this.facades.all().length} facade descriptors are registered.`, { frozen: this.facades.frozen });
    add('SUPPORT_PIPELINE_ENGINE', !!this.pipelineResolver && !!this.pipelineExecutor, 'Canonical pipeline resolver and executor are available.');
    const jwtStatus = Jwt.status({ app: this.app });
    const strictSecret = ['production', 'strict'].includes(this.configuration.profile.name);
    add(
      'SUPPORT_LEGACY_JWT_SECRET',
      jwtStatus.configured && (!jwtStatus.fallback || !strictSecret),
      !jwtStatus.configured
        ? 'Legacy JWT secret is not configured.'
        : jwtStatus.fallback
          ? 'Legacy JWT compatibility fallback secret is active.'
          : 'Legacy JWT secret is configured.',
      { fallback: jwtStatus.fallback, source: jwtStatus.source },
    );
    const contexts = this.context.snapshot();
    add('SUPPORT_CONTEXTS', contexts.active === 0 || options.allowActiveContexts === true, `${contexts.active} support contexts are active.`);
    if (options.resolveFacades === true) {
      for (const descriptor of this.facades.all()) {
        const value = descriptor.accessors.some((accessor) => safeResolve(this.app, accessor, null) != null);
        add(`SUPPORT_FACADE_${descriptor.name.toUpperCase()}`, value, value ? `Facade '${descriptor.name}' is resolvable.` : `Facade '${descriptor.name}' is not currently resolvable.`, { accessors: descriptor.accessors });
      }
    }
    const failed = checks.filter((check) => !check.ok);
    return Object.freeze({
      ok: failed.length === 0,
      checkedAt: new Date().toISOString(),
      profile: this.configuration.profile.name,
      summary: Object.freeze({ total: checks.length, passed: checks.length - failed.length, failed: failed.length }),
      checks: Object.freeze(checks),
      health: this.health(),
      configuration: this.configuration.snapshot(),
      metrics: options.metrics === true ? this.metrics.snapshot() : undefined,
    });
  }

  async benchmark(options = {}) {
    const iterations = Math.max(1, Math.min(1_000_000, Number(options.iterations) || 50_000));
    const depth = Math.max(0, Math.min(256, Number(options.depth) || 10));
    const pipes = Array.from({ length: depth }, () => async (_value, next) => await next());
    const pipeline = this.createPipeline({ name: 'support-benchmark' }).send({ ok: true }).through(pipes);
    for (let index = 0; index < Math.min(1_000, iterations); index++) await pipeline.thenReturn();
    const started = performance.now();
    for (let index = 0; index < iterations; index++) await pipeline.thenReturn();
    const durationMs = performance.now() - started;
    return Object.freeze({ iterations, depth, durationMs, operationsPerSecond: iterations / (durationMs / 1_000), averageMicroseconds: durationMs * 1_000 / iterations, node: process.versions.node });
  }

  snapshot(options = {}) {
    return Object.freeze({
      health: this.health(),
      configuration: this.configuration.snapshot(),
      facades: this.facades.snapshot(),
      pipelines: this.pipelines.snapshot(),
      contexts: this.context.snapshot(),
      hooks: this.hooks.snapshot(),
      legacy: this.legacySnapshot(),
      metrics: options.metrics === false ? undefined : this.metrics.snapshot(),
      recorder: options.recorder === false ? undefined : this.recorder.snapshot(),
    });
  }

  async close() {
    if (this.closed) return this.health();
    if (this._closePromise) return await this._closePromise;
    this.state = 'closing';
    this._closePromise = (async () => {
      await this._dispatch('support:stopping', this.health());
      const context = this.context.close();
      if (this.app) Facade.detachRuntime(this.app);
      Hash.setRuntime(null, { app: this.app });
      Jwt.setSupportRuntime(null, { app: this.app });
      Hash.clearApplication(this.app);
      Jwt.clearApplication(this.app);
      if (this.app) Facade.clearApplication(this.app);
      this.recorder.record('support:closed', { contexts: context });
      this.state = 'closed';
      this.closed = true;
      this.closedAt = Date.now();
      this.metrics.increment('manager_closes_total');
      return this.health();
    })().catch((error) => {
      this.state = 'failed';
      this.lastError = safeError(error, { stack: true });
      throw error;
    });
    return await this._closePromise;
  }
  async [Symbol.asyncDispose]() { await this.close(); }

  async _dispatch(event, payload) {
    try {
      if (typeof this.events?.dispatch === 'function') return await this.events.dispatch(event, payload);
      if (typeof this.events?.emit === 'function') return this.events.emit(event, payload);
    } catch (error) { this.logger?.warn?.(`[SupportManager] Event '${event}' failed.`, safeError(error)); }
    return false;
  }
}

function cloneFacadeRegistry(source, configuration) {
  const registry = new FacadeRegistry({
    maxFacades: configuration.get('facade.maxFacades'),
    duplicatePolicy: configuration.profile.registry.duplicatePolicy,
  });
  for (const descriptor of source.all()) registry.register(descriptor.name, descriptor, { replace: true });
  return registry;
}

export function createSupport(options = {}) { return new SupportManager(options); }
export default SupportManager;
