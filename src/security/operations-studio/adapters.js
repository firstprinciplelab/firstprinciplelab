'use strict';

import { callFirst, redact, resolveService } from './support.js';

export const BUILT_IN_ADAPTERS = Object.freeze({
  auth: { bindings: ['auth', 'auth.manager'], controls: ['identity.authentication', 'identity.mfa', 'identity.credentials'] },
  access: { bindings: ['access', 'access.manager'], controls: ['authorization.rbac', 'authorization.policy', 'tenant.isolation'] },
  hash: { bindings: ['hash', 'hash.manager'], controls: ['crypto.password', 'crypto.pepper', 'crypto.rehash'] },
  jwt: { bindings: ['jwt', 'jwt.manager'], controls: ['token.signing', 'token.validation', 'token.revocation'] },
  session: { bindings: ['session', 'session.manager'], controls: ['session.cookie', 'session.rotation', 'session.revocation'] },
  http: { bindings: ['http', 'http.server', 'http.manager'], controls: ['http.headers', 'http.cors', 'http.csrf', 'http.limits'] },
  websocket: { bindings: ['ws', 'websocket'], controls: ['realtime.origin', 'realtime.authentication', 'realtime.limits'] },
  tcp: { bindings: ['tcp', 'tcp.server'], controls: ['transport.tcp.authentication', 'transport.tcp.limits'] },
  udp: { bindings: ['udp', 'udp.server'], controls: ['transport.udp.authentication', 'transport.udp.limits'] },
  unified: { bindings: ['unified', 'unified.server'], controls: ['transport.unified.admission', 'transport.unified.routing'] },
  routes: { bindings: ['router', 'routes', 'http.router'], controls: ['routes.middleware', 'routes.authorization', 'routes.surface'] },
  view: { bindings: ['view', 'view.manager'], controls: ['browser.csp', 'browser.escape', 'browser.markdown'] },
  live: { bindings: ['live', 'live.manager'], controls: ['live.snapshot', 'live.actions', 'live.rooms'] },
  sdspa: { bindings: ['sdspa', 'sdspa.manager'], controls: ['sdspa.same-origin', 'sdspa.assets', 'sdspa.scripts'] },
  editor: { bindings: ['editor', 'editor.manager'], controls: ['editor.authorization', 'editor.integrity', 'editor.collaboration'] },
  rawmongo: { bindings: ['mongo', 'rawmongo', 'mongo.manager'], controls: ['data.tls', 'data.credentials', 'data.tenancy', 'data.redaction'] },
  redis: { bindings: ['redis', 'redis.manager'], controls: ['redis.tls', 'redis.authentication', 'redis.acl'] },
  cache: { bindings: ['cache', 'cache.manager'], controls: ['cache.isolation', 'cache.encryption', 'cache.invalidation'] },
  fs: { bindings: ['fs', 'rnfs', 'storage'], controls: ['storage.root', 'storage.symlink', 'storage.permissions', 'storage.encryption'] },
  events: { bindings: ['events', 'event.dispatcher'], controls: ['events.redaction', 'events.queue', 'events.audit'] },
  logger: { bindings: ['logger', 'log'], controls: ['logging.redaction', 'logging.integrity', 'logging.retention'] },
  monitor: { bindings: ['monitor', 'monitor.manager'], controls: ['monitor.alerts', 'monitor.incidents', 'monitor.resources'] },
  pm: { bindings: ['pm', 'process.manager'], controls: ['process.identity', 'process.isolation', 'process.restart'] },
  config: { bindings: ['config', 'config.manager'], controls: ['config.signature', 'config.mutation', 'config.recovery'] },
  dotenv: { bindings: ['dotenv', 'environment'], controls: ['environment.secrets', 'environment.precedence', 'environment.permissions'] },
  validator: { bindings: ['validator', 'validation'], controls: ['input.validation', 'input.limits'] },
  mail: { bindings: ['mail', 'mailer'], controls: ['mail.credentials', 'mail.webhook', 'mail.content'] },
  payment: { bindings: ['payment', 'payment.manager'], controls: ['payment.webhook', 'payment.idempotency', 'payment.audit'] },
  phone: { bindings: ['phone', 'phone.manager'], controls: ['phone.webhook', 'phone.delivery', 'phone.credentials'] },
});

export class SecurityModuleAdapter {
  constructor(app, id, options = {}) {
    this.app = app;
    this.id = String(id);
    this.bindings = options.bindings || [];
    this.controls = options.controls || [];
  }

  resolve() {
    for (const binding of this.bindings) {
      const value = resolveService(this.app, binding);
      if (value) return { binding, value };
    }
    return null;
  }

  async probe(options = {}) {
    const resolved = this.resolve();
    if (!resolved) {
      return {
        ok: false,
        available: false,
        module: this.id,
        bindings: this.bindings,
        controls: this.controls,
      };
    }
    try {
      const evidence = await callFirst(
        [resolved.value],
        ['securitySnapshot', 'security', 'health', 'status', 'snapshot', 'diagnostics'],
        { security: true, deep: options.deep === true, signal: options.signal },
      );
      return {
        ok: true,
        available: true,
        module: this.id,
        binding: resolved.binding,
        controls: this.controls,
        evidence: redact(evidence ?? { available: true }),
      };
    } catch (error) {
      return {
        ok: false,
        available: true,
        module: this.id,
        binding: resolved.binding,
        controls: this.controls,
        error: {
          name: error?.name || 'Error',
          code: error?.code || null,
          message: error?.message || String(error),
        },
      };
    }
  }
}

export function createAdapters(app) {
  return Object.fromEntries(
    Object.entries(BUILT_IN_ADAPTERS)
      .map(([id, options]) => [id, new SecurityModuleAdapter(app, id, options)]),
  );
}

export const ANALYZER_SPECS = Object.freeze({
  identity: { modules: ['auth', 'hash', 'jwt', 'session'], required: ['identity.authentication'] },
  access: { modules: ['access', 'auth'], required: ['authorization.rbac'] },
  session: { modules: ['session', 'jwt', 'auth'], required: ['session.cookie'] },
  transport: { modules: ['http', 'websocket', 'tcp', 'udp', 'unified'], required: ['http.headers'] },
  browser: { modules: ['view', 'sdspa', 'live', 'editor'], required: ['browser.csp'] },
  data: { modules: ['rawmongo', 'redis', 'cache'], required: ['data.tenancy'] },
  filesystem: { modules: ['fs'], required: ['storage.root'] },
  process: { modules: ['pm', 'monitor'], required: ['process.identity'] },
  events: { modules: ['events', 'logger', 'monitor'], required: ['events.redaction'] },
  secrets: { modules: ['dotenv', 'config', 'logger'], required: ['environment.secrets'] },
  crypto: { modules: ['hash', 'jwt', 'session', 'config'], required: ['crypto.password'] },
  tenant: { modules: ['access', 'rawmongo', 'cache', 'session'], required: ['tenant.isolation'] },
  application: { modules: ['routes', 'http', 'auth', 'access', 'rawmongo', 'events'], required: [] },
  'policy-coverage': { modules: ['access', 'routes', 'auth'], required: [] },
  'policy-conflicts': { modules: ['access', 'auth', 'config'], required: [] },
  'audit-coverage': { modules: ['events', 'logger', 'rawmongo', 'fs'], required: [] },
  surface: { modules: ['routes', 'http', 'websocket', 'tcp', 'udp', 'unified', 'view', 'sdspa'], required: [] },
});

export class SecurityAnalyzer {
  constructor(id, adapters, spec = {}) {
    this.id = id;
    this.adapters = adapters;
    this.modules = spec.modules || [];
    this.required = spec.required || [];
  }

  async analyze(options = {}) {
    const probes = [];
    for (const module of this.modules) {
      const adapter = this.adapters[module];
      probes.push(adapter
        ? await adapter.probe(options)
        : { ok: false, available: false, module, controls: [] });
    }
    const controls = new Set(probes.flatMap((probe) => probe.controls || []));
    const missing = this.required.filter((control) => !controls.has(control));
    const issues = [
      ...probes.filter((probe) => !probe.ok).map((probe) => ({
        code: 'SECURITY_MODULE_PROBE_FAILED',
        severity: probe.available ? 'error' : 'warning',
        module: probe.module,
        message: `Security probe for [${probe.module}] ${probe.available ? 'failed' : 'is unavailable'}.`,
      })),
      ...missing.map((control) => ({
        code: 'SECURITY_CONTROL_MISSING',
        severity: 'error',
        control,
        message: `Required Security control [${control}] has no evidence.`,
      })),
    ];
    return {
      id: this.id,
      ok: !issues.some((issue) => issue.severity === 'error'),
      probes: redact(probes),
      controls: [...controls].sort(),
      missing,
      issues,
    };
  }
}

export function createAnalyzers(adapters) {
  return Object.fromEntries(
    Object.entries(ANALYZER_SPECS)
      .map(([id, spec]) => [id, new SecurityAnalyzer(id, adapters, spec)]),
  );
}
