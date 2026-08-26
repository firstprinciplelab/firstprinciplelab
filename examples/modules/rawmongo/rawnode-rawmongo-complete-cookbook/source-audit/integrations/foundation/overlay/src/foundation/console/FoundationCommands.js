'use strict';

import path from 'node:path';

function print(value, options = {}) {
  const text = options.json === false && typeof value === 'string'
    ? value
    : JSON.stringify(value, null, 2);
  const output = options.output || process.stdout;
  output.write(`${text}\n`);
  return value;
}

function serviceArg(input) {
  if (typeof input === 'string') return input;
  if (Array.isArray(input)) return input[0];
  return input?.service || input?.args?.service || input?.args?.[0] || null;
}

export class ContainerListCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:list {--json}';
    this.description = 'List all IoC bindings, scopes, owners, and deferred services.';
  }

  async handle(options = {}) {
    return print(this.app.container.inspector.list(), options);
  }
}

export class ContainerShowCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:show {service} {--json}';
    this.description = 'Explain one service binding and its ownership.';
  }

  async handle(input = {}) {
    const service = serviceArg(input);
    if (!service) throw new Error('container:show requires a service argument.');
    return print(this.app.container.why(service), input);
  }
}

export class ContainerGraphCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:graph {--json}';
    this.description = 'Render the dependency graph as JSON-safe nodes and edges.';
  }

  async handle(options = {}) {
    if (options.dot === true || options.format === 'dot') {
      return print(this.app.container.graphDot(), { ...options, json: false });
    }
    return print(this.app.container.graph(), options);
  }
}

export class ContainerWhyCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:why {service} {--json}';
    this.description = 'Explain why a service exists and which bindings require it.';
  }

  async handle(input = {}) {
    const service = serviceArg(input);
    if (!service) throw new Error('container:why requires a service argument.');
    return print(this.app.container.why(service), input);
  }
}

export class ContainerManifestCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:manifest {--json}';
    this.description = 'Print the deterministic container manifest and graph fingerprint.';
  }

  async handle(options = {}) {
    return print(this.app.container.manifest(), options);
  }
}

export class ContainerMetricsCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:metrics {--prometheus} {--json}';
    this.description = 'Print bounded container resolution metrics.';
  }

  async handle(options = {}) {
    if (options.prometheus === true || options.format === 'prometheus') {
      return print(this.app.container.prometheusMetrics(), { ...options, json: false });
    }
    return print(this.app.container.metricsSnapshot(), options);
  }
}

export class ContainerValidateCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:validate {--strict} {--json}';
    this.description = 'Validate aliases, missing dependencies, and scope captivity.';
  }

  async handle(options = {}) {
    const result = this.app.container.validate({
      validateMissingDependencies: options.strict === true,
      validateCaptiveDependencies: options.strict === true,
    });
    print({
      ...result,
      errors: result.errors.map((error) => ({
        name: error.name,
        code: error.code,
        message: error.message,
        details: error.details,
      })),
    }, options);
    if (!result.ok) process.exitCode = 2;
    return result;
  }
}

export class ContainerCompileCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'container:compile {--freeze} {--json}';
    this.description = 'Validate, canonicalize, and optionally freeze the production graph.';
  }

  async handle(options = {}) {
    const result = this.app.container.compile({ freeze: options.freeze === true });
    return print({ ok: true, frozen: this.app.container.isFrozen(), validation: result }, options);
  }
}

export class ProviderListCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'provider:list {--json}';
    this.description = 'List providers in deterministic boot order with lifecycle state.';
  }

  async handle(options = {}) {
    return print(this.app.providerManager.list(), options);
  }
}

export class ProviderShowCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'provider:show {provider} {--json}';
    this.description = 'Explain provider dependencies, ownership, services, and readiness.';
  }

  async handle(input = {}) {
    const provider = serviceArg(input) || input?.provider || input?.args?.provider;
    if (!provider) throw new Error('provider:show requires a provider ID or name.');
    const result = this.app.providerManager.why(provider);
    if (!result) throw new Error(`Provider '${String(provider)}' was not found.`);
    return print(result, input);
  }
}

export class ProviderGraphCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'provider:graph {--json}';
    this.description = 'Print provider dependency nodes and ordering edges.';
  }

  async handle(options = {}) {
    return print(this.app.providerManager.graph(), options);
  }
}

export class ProviderManifestCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'provider:manifest {--path=bootstrap/cache/providers.json} {--include-core} {--json}';
    this.description = 'Write a fingerprinted provider manifest for deterministic production startup.';
  }

  async handle(options = {}) {
    const relative = options.path || 'bootstrap/cache/providers.json';
    const filePath = path.resolve(this.app.rootPath, relative);
    await this.app.providerManager.writeManifest(filePath, {
      rootPath: this.app.rootPath,
      includeCore: options['include-core'] === true || options.includeCore === true,
    });
    return print({ ok: true, path: filePath, manifest: this.app.providerManager.createManifest({
      rootPath: this.app.rootPath,
      includeCore: options['include-core'] === true || options.includeCore === true,
    }).toJSON() }, options);
  }
}

export class ProviderRetryCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'provider:retry {provider} {--json}';
    this.description = 'Clean and retry a failed deferred provider.';
  }

  async handle(input = {}) {
    const provider = serviceArg(input) || input?.provider || input?.args?.provider;
    if (!provider) throw new Error('provider:retry requires a provider ID, name, or provided service key.');
    const retried = await this.app.providerManager.retryDeferredAsync(provider);
    return print({ ok: retried !== false, provider, state: this.app.providerManager.deferredState(provider) }, input);
  }
}

export class ScopeListCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'scope:list {--json}';
    this.description = 'List currently active request, connection, job, message, and custom scopes.';
  }

  async handle(options = {}) {
    return print({ count: this.app.container.activeScopeCount(), scopes: this.app.container.activeScopes() }, options);
  }
}

export class ScopeLeaksCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'scope:leaks {--older-than=30000} {--json}';
    this.description = 'Report active scopes older than a configurable threshold.';
  }

  async handle(options = {}) {
    const thresholdMs = Math.max(0, Number(options['older-than'] ?? options.olderThan ?? 30_000) || 0);
    const scopes = this.app.container.activeScopes();
    const suspected = scopes.filter((scope) => scope.ageMs >= thresholdMs);
    return print({ ok: suspected.length === 0, thresholdMs, active: scopes.length, suspected }, options);
  }
}

export class AppReadinessCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'app:readiness {--live} {--json}';
    this.description = 'Run registered readiness or liveness checks.';
  }

  async handle(options = {}) {
    const registry = this.app.tryResolve('app.readiness', null);
    if (!registry) return print({ ok: false, error: 'Readiness registry is not bound.' }, options);
    const result = options.live === true
      ? await registry.live({ app: this.app })
      : await registry.ready({ app: this.app });
    return print(result, options);
  }
}

export class AppDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'app:doctor {--json}';
    this.description = 'Run application, provider, container, and readiness diagnostics.';
  }

  async handle(options = {}) {
    const readiness = this.app.tryResolve('app.readiness', null);
    const ready = readiness ? await readiness.ready({ app: this.app }) : null;
    return print({
      application: this.app.health(),
      readiness: ready,
      container: this.app.container.inspect(),
    }, options);
  }
}

export const FOUNDATION_COMMANDS = Object.freeze([
  ContainerListCommand,
  ContainerShowCommand,
  ContainerWhyCommand,
  ContainerGraphCommand,
  ContainerManifestCommand,
  ContainerMetricsCommand,
  ContainerValidateCommand,
  ContainerCompileCommand,
  ProviderListCommand,
  ProviderShowCommand,
  ProviderGraphCommand,
  ProviderManifestCommand,
  ProviderRetryCommand,
  ScopeListCommand,
  ScopeLeaksCommand,
  AppReadinessCommand,
  AppDoctorCommand,
]);
