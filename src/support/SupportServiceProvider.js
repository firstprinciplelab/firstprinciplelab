'use strict';

import defaultSupportConfig from '../../config/support.js';
import { Facade } from './Facade.js';
import { Hash } from './Hash.js';
import { Jwt } from './Jwt.js';
import { MiddlewareCompiler } from './MiddlewareCompiler.js';
import { Pipeline } from './Pipeline.js';
import { SupportConfiguration } from './configuration/SupportConfiguration.js';
import { SUPPORT_COMMANDS } from './console/SupportCommands.js';
import { SupportManager } from './SupportManager.js';
import { deepMerge, safeError, safeResolve } from './safe.js';

function bind(app, kind, key, factory) {
  if (typeof app?.[kind] === 'function') return app[kind](key, factory);
  if (kind === 'singleton' && typeof app?.bind === 'function') return app.bind(key, factory, 'singleton');
  if (typeof app?.bind === 'function') return app.bind(key, factory);
  throw new TypeError(`Application container cannot bind '${key}'.`);
}
function alias(app, aliasKey, target) { try { return app?.alias?.(aliasKey, target) ?? app?.container?.alias?.(aliasKey, target); } catch { return false; } }
function tag(app, key, ...tags) { try { return app?.tag?.(key, ...tags) ?? app?.container?.tag?.(key, ...tags); } catch { return false; } }
function configGet(config, path, fallback) { try { const value = config?.get?.(path); return value === undefined ? fallback : value; } catch { return fallback; } }

export class SupportServiceProvider {
  static dependencies = ['app'];
  static providerId = 'rawnode.support.kernel';
  static priority = 1;
  static after = Object.freeze([
    'rawnode.config.enterprise',
    'ConfigServiceProvider',
    'rawnode.logger.enterprise',
    'LoggerServiceProvider',
  ]);
  static before = Object.freeze([
    'RouteServiceProvider',
    'HttpServiceProvider',
    'HttpServerServiceProvider',
    'AuthServiceProvider',
    'SessionServiceProvider',
  ]);
  static provides = Object.freeze([
    'support', 'support.provider', 'support.manager', 'support.config',
    'support.configuration', 'support.context', 'support.facades',
    'support.facade.registry', 'support.pipeline', 'support.pipeline.legacy',
    'support.pipeline.resolver', 'support.pipeline.executor',
    'support.pipelines', 'support.metrics', 'support.recorder',
    'support.hooks', 'support.health', 'support.middleware.compiler',
  ]);

  constructor(app) {
    this.app = app;
    this.manager = null;
    this.readinessName = 'support.kernel';
  }

  register() {
    const app = this.app;
    if (typeof app?.instance === 'function') app.instance('support.provider', this);
    else bind(app, 'singleton', 'support.provider', () => this);
    bind(app, 'singleton', 'support.config', () => {
      const config = safeResolve(app, 'config', null);
      const configured = configGet(config, 'support', defaultSupportConfig) || defaultSupportConfig;
      return new SupportConfiguration(deepMerge(defaultSupportConfig, configured, { environment: app?.environment }));
    });
    bind(app, 'singleton', 'support.manager', () => {
      this.manager = new SupportManager({
        app,
        container: app?.container || app,
        configuration: app.resolve('support.config'),
        logger: safeResolve(app, 'logger', null),
        events: safeResolve(app, 'events', null),
      });
      return this.manager;
    });
    alias(app, 'support', 'support.manager');
    alias(app, 'support.configuration', 'support.config');
    bind(app, 'singleton', 'support.context', () => app.resolve('support.manager').context);
    bind(app, 'singleton', 'support.facades', () => app.resolve('support.manager').facades);
    alias(app, 'support.facade.registry', 'support.facades');
    bind(app, 'singleton', 'support.pipeline.resolver', () => app.resolve('support.manager').pipelineResolver);
    bind(app, 'singleton', 'support.pipeline.executor', () => app.resolve('support.manager').pipelineExecutor);
    bind(app, 'singleton', 'support.pipelines', () => app.resolve('support.manager').pipelines);
    bind(app, 'singleton', 'support.metrics', () => app.resolve('support.manager').metrics);
    bind(app, 'singleton', 'support.recorder', () => app.resolve('support.manager').recorder);
    bind(app, 'singleton', 'support.hooks', () => app.resolve('support.manager').hooks);
    bind(app, 'singleton', 'support.health', () => app.resolve('support.manager').healthService);
    bind(app, 'bind', 'support.pipeline', () => (options = {}) => app.resolve('support.manager').createPipeline(options));
    bind(app, 'bind', 'support.middleware.compiler', () => (options = {}) => new MiddlewareCompiler(app?.container || app, { app, ...options }));
    bind(app, 'bind', 'support.pipeline.legacy', () => (options = {}) => new Pipeline(app?.container || app, { app, ...options }));

    for (const Command of SUPPORT_COMMANDS) {
      const name = commandBinding(Command);
      bind(app, 'singleton', name, () => new Command(app));
      tag(app, name, 'console.command');
    }
    for (const key of SupportServiceProvider.provides) tag(app, key, 'support');

    this._installApplicationHelpers();
    Facade.setApplication(app);
    Hash.setApplication(app);
    Jwt.setApplication(app);
  }

  async boot() {
    const manager = this.manager || this.app.resolve('support.manager');
    await manager.start();
    const readiness = safeResolve(this.app, 'app.readiness', null);
    readiness?.register?.(this.readinessName, () => manager.readiness(), {
      critical: true,
      timeoutMs: 2_000,
      tags: ['liveness', 'support'],
    });
    if (manager.configuration.get('bootSummary')) {
      manager.logger?.info?.('[SupportServiceProvider] ready', {
        profile: manager.configuration.profile.name,
        facades: manager.facades.all().length,
        fingerprint: manager.configuration.fingerprint,
      });
    }
  }

  async teardown() {
    const readiness = safeResolve(this.app, 'app.readiness', null);
    readiness?.unregister?.(this.readinessName);
    try { await (this.manager || safeResolve(this.app, 'support.manager', null))?.close?.(); }
    catch (error) {
      const logger = safeResolve(this.app, 'logger', console) || console;
      logger?.warn?.('[SupportServiceProvider] shutdown failed', safeError(error));
      throw error;
    } finally { Facade.clearApplication?.(this.app); }
  }

  _installApplicationHelpers() {
    const app = this.app;
    const methods = {
      support: () => app.resolve('support.manager'),
      pipeline: (...args) => {
        const pipeline = app.resolve('support.manager').createPipeline();
        return args.length ? pipeline.send(args[0]) : pipeline;
      },
      supportHealth: () => app.resolve('support.manager').health(),
      supportMetrics: () => app.resolve('support.manager').metrics.snapshot(),
      supportPrometheus: () => app.resolve('support.manager').prometheus(),
    };
    for (const [name, method] of Object.entries(methods)) {
      if (typeof app?.[name] === 'function') continue;
      Object.defineProperty(app, name, { configurable: true, enumerable: false, writable: true, value: method });
    }
  }
}

function commandBinding(Command) {
  const name = Command.name.replace(/Command$/, '').replace(/([a-z0-9])([A-Z])/g, '$1.$2').toLowerCase();
  return `command.${name}`;
}

export default SupportServiceProvider;
