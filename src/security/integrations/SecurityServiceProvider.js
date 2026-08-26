'use strict';

import defaultSecurityConfig from '../../../config/security.js';
import { createSecurity } from '../createSecurity.js';
import { SecurityConfiguration } from '../configuration/SecurityConfiguration.js';
import { SecurityContextMiddleware } from '../middleware/SecurityContextMiddleware.js';
import { EnforceSecurityPolicy } from '../middleware/EnforceSecurityPolicy.js';
import { RequireMfa } from '../middleware/RequireMfa.js';
import { RequireRecentAuthentication } from '../middleware/RequireRecentAuthentication.js';
import { SecurityStudioGuard } from '../middleware/SecurityStudioGuard.js';
import { SecurityStudioController } from '../studio/SecurityStudioController.js';
import { SECURITY_COMMANDS } from '../console/SecurityCommands.js';
import { installSecurityOperationsStudio } from '../operations-studio/index.js';
import { deepMerge, redact, safeResolve } from '../support/safe.js';

const SECURITY_BINDINGS = Object.freeze([
  'security',
  'security.manager',
  'security.configuration',
  'security.context',
  'security.capabilities',
  'security.policies',
  'security.compiler',
  'security.posture',
  'security.surface',
  'security.doctor',
  'security.audit',
  'security.audit.verifier',
  'security.event-bridge',
  'security.controls',
  'security.attestor',
  'security.admission',
  'security.concurrency',
  'security.risk',
  'security.threat',
  'security.quarantine',
  'security.incidents',
  'security.keys',
  'security.cluster',
  'security.metrics',
  'security.health',
  'security.flight-recorder',
  'security.studio',
  'security.studio.controller',
]);

export class SecurityServiceProvider {
  static dependencies = ['app'];
  static optionalDependsOn = [
    'ConfigServiceProvider',
    'LoggerServiceProvider',
    'EventServiceProvider',
    'RedisServiceProvider',
    'MongoServiceProvider',
    'AuthServiceProvider',
    'AccessServiceProvider',
    'HashServiceProvider',
    'JwtServiceProvider',
    'SessionServiceProvider',
    'HttpServiceProvider',
    'WebSocketServiceProvider',
    'TcpServiceProvider',
    'UdpServiceProvider',
    'UnifiedServerServiceProvider',
    'ValidatorServiceProvider',
  ];
  static after = ['AuthServiceProvider', 'AccessServiceProvider', 'JwtServiceProvider', 'SessionServiceProvider', 'HttpServiceProvider'];
  static priority = 110;

  constructor(app) {
    this.app = app;
    this.manager = null;
    this.started = false;
    this.routeNames = [];
  }

  register() {
    const app = this.app;

    singleton(app, 'security.configuration', () => {
      const config = safeResolve(app, 'config', app?.config || null);
      const application = configValue(config, 'security', {});
      return new SecurityConfiguration(deepMerge(defaultSecurityConfig, application));
    });

    singleton(app, 'security.manager', () => {
      const manager = createSecurity({
        app,
        root: app?.rootPath || app?.basePath || process.cwd(),
        configuration: resolve(app, 'security.configuration'),
        logger: first(app, ['logger', 'log']),
        events: first(app, ['events', 'event.dispatcher', 'event.bus']),
        redis: first(app, ['redis', 'redis.client', 'cache.redis']),
        database: first(app, ['database', 'db', 'rawmongo', 'mongo']),
      });
      this.manager = manager;
      return manager;
    });

    singleton(app, 'security', () => resolve(app, 'security.manager'));
    for (const [binding, property] of Object.entries({
      'security.context': 'contextFactory',
      'security.capabilities': 'capabilities',
      'security.policies': 'policies',
      'security.compiler': 'compiler',
      'security.posture': 'postureEngine',
      'security.surface': 'surfaceScanner',
      'security.doctor': 'doctorService',
      'security.audit': 'audit',
      'security.audit.verifier': 'auditVerifier',
      'security.event-bridge': 'eventBridge',
      'security.controls': 'controlCatalog',
      'security.attestor': 'attestor',
      'security.admission': 'admission',
      'security.concurrency': 'concurrency',
      'security.risk': 'risk',
      'security.threat': 'threat',
      'security.quarantine': 'quarantine',
      'security.incidents': 'incidents',
      'security.keys': 'keys',
      'security.cluster': 'cluster',
      'security.metrics': 'metrics',
      'security.health': 'healthService',
      'security.flight-recorder': 'recorder',
      'security.studio': 'studio',
    })) singleton(app, binding, () => resolve(app, 'security.manager')[property]);

    singleton(app, 'security.studio.controller', () => new SecurityStudioController(resolve(app, 'security.studio')));
    singleton(app, 'middleware.security.context', () => new SecurityContextMiddleware(resolve(app, 'security.manager')));
    singleton(app, 'middleware.security.mfa', () => new RequireMfa(resolve(app, 'security.manager')));
    singleton(app, 'middleware.security.recent', () => new RequireRecentAuthentication(resolve(app, 'security.manager')));
    singleton(app, 'middleware.security.studio', () => new SecurityStudioGuard(resolve(app, 'security.manager')));
    singleton(app, 'security.middleware.factory', () => (policies = [], options = {}) => new EnforceSecurityPolicy(resolve(app, 'security.manager'), policies, options));

this.securityOperationsStudio = installSecurityOperationsStudio(app, {
  provider: this,
  securityResolver: () => safeResolve(app, 'security.manager', null),
});

    for (const Command of SECURITY_COMMANDS) {
      const name = Command.command?.name || firstToken(Command.command?.signature) || Command.name;
      const binding = `command.${name.replaceAll(':', '.')}`;
      singleton(app, binding, () => this.securityOperationsStudio.guardLegacyCommand(new Command(app)));
      tag(app, binding, 'console.command', 'security.command');
    }

    for (const key of SECURITY_BINDINGS) tag(app, key, 'security');
    tag(app, 'security.manager', 'security.capability-provider');
    tag(app, 'security.middleware.factory', 'middleware.factory');
  }

  async boot() {
    const configuration = resolve(this.app, 'security.configuration');
    if (!configuration.get('enabled', true)) return;
    const manager = resolve(this.app, 'security.manager');
    const background = await backgroundAutoStartAllowed(this.app);
    const runPosture = configuration.get('posture.enabled', true)
      && configuration.get('posture.runOnBoot', false);
    await manager.start({
      events: background && configuration.get('eventBridge.enabled', false),
      cluster: background && configuration.get('cluster.enabled', false),
      posture: runPosture,
      postureDiagnostics: configuration.get('posture.diagnosticsOnBoot', false),
      postureLightweight: configuration.get('posture.lightweightOnBoot', true),
      keys: configuration.get('keys.discoverOnBoot', false),
      discovery: true,
    });
    this.started = true;
    this.installMiddlewareAliases(manager);
    if (configuration.get('studio.enabled') && configuration.get('studio.internalRoutes')) this.installStudioRoutes(manager);
    if (configuration.get('bootSummary', true)) this.logSummary(manager);
  }

  installMiddlewareAliases(manager) {
    const router = first(this.app, ['router', 'routes', 'http.router']);
    if (!router) return false;
    // The generic `security` alias belongs to rawnode-http's
    // SecurityHeadersMiddleware. RawNode Security uses namespaced aliases only
    // and never overwrites an alias registered by another module.
    const aliases = {
      'security.context': resolve(this.app, 'middleware.security.context'),
      'security.mfa': resolve(this.app, 'middleware.security.mfa'),
      'security.recent': resolve(this.app, 'middleware.security.recent'),
      'security.studio': resolve(this.app, 'middleware.security.studio'),
    };
    for (const [name, middleware] of Object.entries(aliases)) {
      registerMiddlewareAlias(router, name, middleware, { replace: false });
    }
    return true;
  }

  installStudioRoutes(manager) {
    const router = first(this.app, ['router', 'routes', 'http.router']);
    if (!router || typeof router.get !== 'function') return false;
    const prefix = manager.configuration.get('studio.prefix', '/_rawnode/security').replace(/\/$/, '');
    const controller = resolve(this.app, 'security.studio.controller');
    const context = resolve(this.app, 'middleware.security.context');
    const guard = resolve(this.app, 'middleware.security.studio');
    const middleware = [asFunction(context), asFunction(guard)].filter(Boolean);
    const route = (method, path, handler, name) => {
      if (typeof router[method] !== 'function') return;
      const destination = compose(middleware, handler.bind(controller));
      const registered = router[method](`${prefix}${path}`, destination);
      try { registered?.name?.(name); } catch {}
      try { registered?.middleware?.(['security.context', 'security.studio']); } catch {}
      this.routeNames.push(name);
    };
    route('get', '', controller.index, 'rawnode.security.studio');
    route('get', '/posture', controller.posture, 'rawnode.security.studio.posture');
    route('get', '/incidents/:id', controller.incident, 'rawnode.security.studio.incident');
    route('post', '/incidents/:id/acknowledge', controller.acknowledge, 'rawnode.security.studio.incident.acknowledge');
    route('post', '/incidents/:id/contain', controller.contain, 'rawnode.security.studio.incident.contain');
    route('post', '/incidents/:id/resolve', controller.resolve, 'rawnode.security.studio.incident.resolve');
    return true;
  }

  logSummary(manager) {
    const logger = first(this.app, ['logger', 'log']) || console;
    const snapshot = manager.snapshot({ compact: true });
    const summary = {
      profile: snapshot.profile,
      capabilities: snapshot.capabilities?.count || 0,
      policies: snapshot.policies?.count || 0,
      audit: snapshot.audit?.sinks || [],
      admission: snapshot.admission?.store?.distributed ? 'distributed' : 'local',
      incidents: snapshot.incidents?.distributed ? 'distributed' : 'local',
      cluster: snapshot.cluster?.enabled ? snapshot.cluster.state : 'disabled',
      posture: snapshot.posture ? { ok: snapshot.posture.ok, score: snapshot.posture.score } : null,
      studio: manager.configuration.get('studio.enabled', false),
    };
    const method = logger.info || logger.log || console.log;
    method.call(logger, '[RawNode Security] booted', redact(summary));
  }

  async teardown() {
    await this.securityOperationsStudio?.close?.();
    const manager = this.manager || safeResolve(this.app, 'security.manager', null);
    await manager?.close?.();
    this.started = false;
  }

  async shutdown() { return await this.teardown(); }
  provides() { return [...SECURITY_BINDINGS]; }
}

export const SECURITY_PROVIDER_BINDINGS = SECURITY_BINDINGS;
export const SECURITY_PROVIDER_COMMANDS = SECURITY_COMMANDS;

function singleton(app, key, factory) {
  if (has(app, key)) return false;
  if (typeof app?.singleton === 'function') { app.singleton(key, factory); return true; }
  if (typeof app?.container?.singleton === 'function') { app.container.singleton(key, factory); return true; }
  if (typeof app?.bind === 'function') { app.bind(key, factory, 'singleton'); return true; }
  throw new TypeError(`RawNode application cannot bind '${key}'.`);
}
function has(app, key) { for (const target of [app, app?.container]) try { if (target?.has?.(key) || target?.bound?.(key)) return true; } catch {} return false; }
function resolve(app, key) { const value = safeResolve(app, key, undefined); if (value === undefined) throw new Error(`Security service '${key}' is not registered.`); return value; }
function first(app, keys) { for (const key of keys) { const value = safeResolve(app, key, null); if (value != null) return value; } return null; }
function tag(app, key, ...tags) { for (const target of [app, app?.container]) try { target?.tag?.(key, ...tags); } catch {} }
function configValue(config, key, fallback) { try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch {} return config?.[key] ?? fallback; }
function firstToken(signature) { return String(signature || '').trim().split(/\s+/)[0] || null; }
function asFunction(middleware) { if (typeof middleware === 'function') return middleware; if (typeof middleware?.handle === 'function') return middleware.handle.bind(middleware); return null; }
function compose(middleware, destination) { return async (req, res) => { let index = -1; const dispatch = async (position) => { if (position <= index) throw new Error('Security middleware next() called multiple times.'); index = position; const handler = position === middleware.length ? destination : middleware[position]; if (!handler) return; return await handler(req, res, () => dispatch(position + 1)); }; return await dispatch(0); }; }
async function backgroundAutoStartAllowed(app) {
  try {
    const module = await import('../../foundation/lifecycle/InvocationContext.js');
    if (typeof module.allowsBackgroundAutoStart === 'function') return module.allowsBackgroundAutoStart(app);
  } catch {}
  const context = first(app, ['invocation.context', 'console.boot.intent', 'runtime.intent']);
  if (context && typeof context === 'object') return context.allowBackgroundAutoStart !== false && context.allowBackgroundStart !== false;
  return true;
}

function registerMiddlewareAlias(router, name, middleware, options = {}) {
  if (options.replace !== true && hasMiddlewareAlias(router, name)) return false;
  for (const method of ['aliasMiddleware', 'middlewareAlias', 'registerMiddleware', 'alias']) {
    if (typeof router?.[method] !== 'function') continue;
    try { router[method](name, middleware); return true; } catch {}
  }
  try {
    router.middlewareMap ||= Object.create(null);
    if (options.replace !== true && Object.prototype.hasOwnProperty.call(router.middlewareMap, name)) return false;
    router.middlewareMap[name] = middleware;
    return true;
  } catch { return false; }
}

function hasMiddlewareAlias(router, name) {
  try {
    if (typeof router?.hasMiddlewareAlias === 'function' && router.hasMiddlewareAlias(name)) return true;
  } catch {}
  try {
    if (router?.middlewareMap && Object.prototype.hasOwnProperty.call(router.middlewareMap, name)) return true;
  } catch {}
  try {
    if (router?.middlewareResolver?.aliases instanceof Map && router.middlewareResolver.aliases.has(String(name))) return true;
  } catch {}
  return false;
}

export default SecurityServiceProvider;
