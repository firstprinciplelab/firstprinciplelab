'use strict';

import defaultConfig from '../../../config/microservice.js';
import { MicroserviceManager } from '../runtime/MicroserviceManager.js';
import { MicroserviceConfiguration } from '../configuration/MicroserviceConfiguration.js';
import { MICROSERVICE_COMMANDS } from '../console/MicroserviceCommands.js';
import { deepMerge, safeResolve } from '../support/safe.js';

const COMMAND_TAG = 'console.command';
const READINESS_NAMES = Object.freeze(['microservice', 'microservice-registry']);

export class MicroserviceServiceProvider {
  static providerId = 'rawnode.microservice.fabric';
  static version = '1.0.1';
  static dependencies = ['app'];

  /*
   * SecurityServiceProvider is intentionally not a provider-order dependency.
   * RawNode Security may itself follow UnifiedServerServiceProvider, while the
   * Microservice Fabric must prepare and attach service routes before HTTP and
   * Unified freeze/start their server-phase runtimes. Ordering Microservice
   * after Security would therefore create this cycle:
   *
   *   HttpServer -> Unified -> Security -> Microservice -> HttpServer
   *
   * Security remains a fully supported optional runtime integration. All
   * providers complete register() before boot(), so the fabric resolves the
   * registered `security` / `security.manager` binding lazily without adding a
   * lifecycle edge.
   */
  static optionalDependsOn = Object.freeze([
    'ConfigServiceProvider', 'EventServiceProvider',
    'RouteServiceProvider', 'RedisServiceProvider', 'MongoServiceProvider',
    'TcpServiceProvider', 'UdpServiceProvider', 'WebSocketServiceProvider',
  ]);
  static after = MicroserviceServiceProvider.optionalDependsOn;
  static optionalIntegrations = Object.freeze([
    'SecurityServiceProvider',
  ]);
  static before = Object.freeze([
    'HttpServerServiceProvider', 'UnifiedServerServiceProvider',
    'rawnode.http.server.enterprise', 'rawnode.unified.server',
    'rawnode.unified.enterprise',
  ]);
  static priority = 12;
  static provides = Object.freeze([
    'microservice', 'microservices', 'microservice.manager', 'microservice.config',
    'microservice.contracts', 'microservice.registry', 'microservice.discovery',
    'microservice.transports', 'microservice.dispatcher', 'microservice.clients',
    'microservice.workflows', 'microservice.metrics', 'microservice.studio',
    'microservice.health', 'microservice.topology', 'microservice.doctor',
  ]);
  static capabilities = Object.freeze([
    'microservices', 'service-contracts', 'service-discovery', 'resilience',
    'idempotency', 'distributed-workflows', 'multi-protocol-rpc',
    'progressive-distribution', 'graceful-drain', 'service-observability',
  ]);

  constructor(app) { this.app = app; this.manager = null; this.readiness = null; this.booted = false; }

  register() {
    const app = this.app;
    singleton(app, 'microservice.config', () => {
      const configured = configGet(safeResolve(app, 'config'), 'microservice', {}) || {};
      return new MicroserviceConfiguration(deepMerge(defaultConfig, configured));
    });
    singleton(app, 'microservice.manager', () => {
      this.manager = new MicroserviceManager({
        app,
        root: app?.rootPath || process.cwd(),
        configuration: app.resolve('microservice.config'),
        logger: safeResolve(app, 'logger'),
        events: safeResolve(app, 'events'),
        redis: resolveFirst(app, ['redis.microservice', 'redis', 'redis.client']),
        database: resolveFirst(app, ['database', 'rawmongo', 'mongo']),
        validator: resolveFirst(app, ['validator.manager', 'validator']),
        security: resolveFirst(app, ['security', 'security.manager']),
        gate: resolveFirst(app, ['gate', 'access']) || safeResolve(app, 'auth')?.gate?.(),
      });
      return this.manager;
    });
    for (const key of ['microservice', 'microservices']) singleton(app, key, () => app.resolve('microservice.manager'));
    const bindings = {
      'microservice.contracts': 'contracts', 'microservice.registry': 'registry', 'microservice.discovery': 'discovery',
      'microservice.transports': 'transports', 'microservice.dispatcher': 'dispatcher', 'microservice.clients': 'clientFactory',
      'microservice.workflows': 'workflows', 'microservice.metrics': 'metrics', 'microservice.studio': 'studio',
      'microservice.host': 'host', 'microservice.idempotency': 'idempotency', 'microservice.inbox': 'inbox',
      'microservice.dead-letters': 'deadLetters', 'microservice.manifests': 'manifests',
    };
    for (const [key, property] of Object.entries(bindings)) singleton(app, key, () => app.resolve('microservice.manager')[property]);
    singleton(app, 'microservice.health', () => () => app.resolve('microservice.manager').health());
    singleton(app, 'microservice.topology', () => (options = {}) => app.resolve('microservice.manager').topology(options));
    singleton(app, 'microservice.doctor', () => (options = {}) => app.resolve('microservice.manager').doctor(options));
    this.registerCommands();
    this.installHelpers();
    return this;
  }

  registerCommands() {
    MICROSERVICE_COMMANDS.forEach((CommandClass, index) => {
      const probe = new CommandClass(this.app);
      const name = String(probe.signature || `command-${index}`).split(/\s+/)[0];
      const key = `command.microservice.${name.replace(/^microservice:/, '').replace(/^make:/, 'make.').replace(/:/g, '.')}`;
      singleton(this.app, key, () => new CommandClass(this.app));
      tag(this.app, key, COMMAND_TAG, 'microservice.command');
    });
  }

  installHelpers() {
    const app = this.app;
    if (typeof app.microservice !== 'function') app.microservice = () => app.resolve('microservice.manager');
    if (typeof app.microservices !== 'function') app.microservices = () => app.resolve('microservice.manager');
    if (typeof app.serviceClient !== 'function') app.serviceClient = (name, options = {}) => app.resolve('microservice.manager').client(name, options);
    if (typeof app.callService !== 'function') app.callService = (service, operation, payload, options = {}) => app.resolve('microservice.manager').call(service, operation, payload, options);
    if (typeof app.workflow !== 'function') app.workflow = (name, input = {}, options = {}) => app.resolve('microservice.manager').workflow(name, input, options);
  }

  async boot() {
    if (this.booted) return this;
    const manager = safeResolve(this.app, 'microservice.manager');
    if (!manager) return this;
    this.manager = manager;
    await manager.prepare();
    this.registerReadiness(manager);
    if (manager.configuration.get('enabled') && manager.configuration.get('autoStart') && await backgroundAutoStartAllowed(this.app)) await manager.start();
    this.booted = true;
    log(this.app, 'info', '[RawNode Microservice] Fabric ready.', {
      state: manager.state,
      profile: manager.configuration.get('profile'),
      services: manager.contracts.snapshot().serviceCount,
      registry: manager.configuration.get('discovery.driver'),
      autoStarted: manager.started,
    });
    return this;
  }

  registerReadiness(manager) {
    const registry = safeResolve(this.app, 'app.readiness');
    if (!registry?.register || this.readiness) return;
    registry.register('microservice', () => manager.readiness(), { critical: manager.configuration.get('discovery.required'), timeoutMs: manager.configuration.get('operations.timeoutMs'), tags: ['microservice', 'readiness'] });
    registry.register('microservice-registry', () => manager.registry.health?.() || { ok: true }, { critical: manager.configuration.get('discovery.required'), timeoutMs: manager.configuration.get('operations.timeoutMs'), tags: ['microservice', 'discovery'] });
    this.readiness = registry;
  }

  async teardown() {
    for (const name of READINESS_NAMES) try { this.readiness?.unregister?.(name); } catch {}
    await this.manager?.close?.();
    this.booted = false;
  }
  async close() { await this.teardown(); }
}


async function backgroundAutoStartAllowed(app) {
  try {
    const foundation = await import('../../foundation/lifecycle/InvocationContext.js');
    if (typeof foundation.allowsBackgroundAutoStart === 'function') return foundation.allowsBackgroundAutoStart(app);
  } catch {}
  const context = app?.[Symbol.for('rawnode.foundation.invocation.context')] || null;
  return !context || context.kind !== 'console' || context.allowBackgroundAutoStart === true;
}

function singleton(app, key, factory) { if (bound(app, key)) return; if (typeof app?.singleton === 'function') return app.singleton(key, factory); if (typeof app?.bind === 'function') return app.bind(key, factory, 'singleton'); throw new TypeError(`Application cannot bind [${key}].`); }
function bound(app, key) { try { return !!(app?.bound?.(key) || app?.container?.bound?.(key) || app?.container?.has?.(key)); } catch { return false; } }
function tag(app, key, ...tags) { const container = app?.container || app; for (const value of tags) try { container?.tag?.(key, value); } catch {} }
function configGet(config, key, fallback) { try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch { return fallback; } }
function resolveFirst(app, keys) { for (const key of keys) { const value = safeResolve(app, key); if (value) return value; } return null; }
function log(app, level, message, context) { const logger = safeResolve(app, 'logger') || app?.logger || console; try { (logger?.[level] || logger?.log || console.log).call(logger, message, context); } catch {} }
export default MicroserviceServiceProvider;
