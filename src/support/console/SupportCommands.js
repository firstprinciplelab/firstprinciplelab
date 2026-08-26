'use strict';

function manager(app) {
  const value = app?.resolve?.('support.manager') || app?.container?.resolve?.('support.manager');
  if (!value) throw new Error('RawNode Support manager is unavailable.');
  return value;
}

export class SupportDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'support:doctor {--resolve-facades} {--metrics}'; this.description = 'Inspect the RawNode Support Kernel, compatibility profile, facades, pipelines, legacy bridges, and health.'; }
  handle(options = {}) { return manager(this.app).doctor({ resolveFacades: options.resolveFacades === true || options['resolve-facades'] === true, metrics: options.metrics === true }); }
}
export class SupportFacadesCommand {
  constructor(app) { this.app = app; this.signature = 'support:facades {name?}'; this.description = 'List or inspect registered RawNode facades and accessor fallbacks.'; }
  handle(input = null) { const name = commandValue(input, 'name'); const registry = manager(this.app).facades; return name ? registry.get(name) : registry.snapshot(); }
}
export class SupportPipelinesCommand {
  constructor(app) { this.app = app; this.signature = 'support:pipelines {name?}'; this.description = 'List or explain canonical Support pipeline plans.'; }
  handle(input = null) { const name = commandValue(input, 'name'); const registry = manager(this.app).pipelines; return name ? registry.explain(name) : registry.snapshot(); }
}
export class SupportCompatibilityCommand {
  constructor(app) { this.app = app; this.signature = 'support:compatibility'; this.description = 'Display active Support compatibility decisions and configuration fingerprint.'; }
  handle() { const value = manager(this.app); return { profile: value.configuration.profile, configuration: value.configuration.snapshot() }; }
}
export class SupportLegacyCommand {
  constructor(app) { this.app = app; this.signature = 'support:legacy'; this.description = 'Display legacy Hash/JWT adapter policy and usage counters.'; }
  handle() { const value = manager(this.app); return { policy: value.configuration.get('legacy'), usage: value.legacySnapshot() }; }
}
export class SupportMetricsCommand {
  constructor(app) { this.app = app; this.signature = 'support:metrics {--prometheus}'; this.description = 'Display Support metrics as JSON or Prometheus text.'; }
  handle(options = {}) { const value = manager(this.app); return options.prometheus === true ? value.prometheus() : value.metrics.snapshot(); }
}
export class SupportBenchCommand {
  constructor(app) { this.app = app; this.signature = 'support:bench {--iterations=50000} {--depth=10}'; this.description = 'Run the zero-dependency Support pipeline microbenchmark.'; }
  handle(options = {}) { return manager(this.app).benchmark({ iterations: options.iterations, depth: options.depth }); }
}

export const SUPPORT_COMMANDS = Object.freeze([
  SupportDoctorCommand,
  SupportFacadesCommand,
  SupportPipelinesCommand,
  SupportCompatibilityCommand,
  SupportLegacyCommand,
  SupportMetricsCommand,
  SupportBenchCommand,
]);

function commandValue(input, name) {
  if (input == null) return null;
  if (typeof input === 'string' || typeof input === 'number') return String(input);
  if (typeof input !== 'object') return null;
  const value = input[name] ?? input.arguments?.[name] ?? input.args?.[name] ?? input._?.[0] ?? input.positional?.[0];
  return value == null || value === '' ? null : String(value);
}
