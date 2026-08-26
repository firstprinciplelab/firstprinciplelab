'use strict';

import { EnvironmentStudioPolicyError } from '../errors/EnvironmentStudioError.js';
import { stableJson } from '../support/index.js';

function manager(app) {
  for (const key of ['environment.studio', 'environment.studio.manager']) {
    try { const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key); if (value) return value; } catch {}
  }
  throw new Error('RawNode Environment Studio is not registered.');
}

function truthy(value) { return value === true || ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase()); }

class EnvironmentStudioCommand {
  constructor(app, definition) {
    this.app = app;
    Object.assign(this, definition);
    this.namespace = this.namespace || String(this.name).split(':')[0];
    this.owner = 'rawnode.environment-studio';
    this.registrationSource = 'provider';
    this.boot = definition.boot || 'application';
    this.processMode = definition.processMode || 'finite';
    this.allowTransportStart = definition.allowTransportStart === true;
    this.allowTransportAutoStart = false;
    this.allowBackgroundStart = definition.allowBackgroundStart === true;
    this.allowBackgroundAutoStart = false;
    this.remoteAllowed = definition.remoteAllowed !== false;
    this.destructive = definition.destructive === true;
    this.lock = definition.lock || null;
    this.input = { rejectUnknownOptions: false, validateRequiredArguments: false, rejectExtraArguments: false };
  }
  setContext(value) { this.context = value; return this; }
  setIO(value) { this.io = value; return this; }
  setInput(value) { this.inputValue = value; return this; }
  setVerbosity() { return this; }
  argument(name, fallback = undefined) { return this.inputValue?.argument?.(name, fallback) ?? fallback; }
  option(name, fallback = undefined) { return this.inputValue?.option?.(name, fallback) ?? fallback; }
  line(value = '') { this.io?.line?.(typeof value === 'string' ? value : stableJson(value, 2)); }
  section(value) { this.io?.section?.(value); }
  success(value) { this.io?.success?.(value); }
  warning(value) { this.io?.warning?.(value); }
  table(rows) { this.io?.table?.(rows); }
  async handle() { return this.run(this); }
}

function present(command, title, data) {
  if (command.io?.machine) return data;
  command.section(title);
  if (Array.isArray(data)) {
    if (!data.length) command.line('No records.');
    else command.line(stableJson(data, 2));
  } else command.line(stableJson(data, 2));
  return data;
}

function command(definition) { return (app) => new EnvironmentStudioCommand(app, definition); }

const DEFINITIONS = [
  {
    name: 'env:studio:doctor', signature: 'env:studio:doctor {--require-manifest} {--json}', description: 'Diagnose Environment Studio definitions, source ownership, manifest and secret readiness.',
    run: async (cmd) => {
      const studio = manager(cmd.app); const health = await studio.health();
      const required = truthy(cmd.option('require-manifest', false));
      const result = { ...health, ok: health.ok && (!required || health.manifest?.ok) };
      return present(cmd, 'RawNode Environment Studio Doctor', result);
    },
  },
  {
    name: 'env:validate', signature: 'env:validate {module?} {--all} {--strict} {--json}', description: 'Validate environment definitions and source-role policy.',
    run: async (cmd) => present(cmd, 'Environment Validation', await manager(cmd.app).validate({ strict: truthy(cmd.option('strict', false)) })),
  },
  {
    name: 'env:modules', signature: 'env:modules {--json}', description: 'List Environment Studio module definitions.',
    run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); return present(cmd, 'Environment Modules', studio.modules().map(({ Definition, ...item }) => item)); },
  },
  {
    name: 'env:module:show', signature: 'env:module:show {module} {--json}', description: 'Show one environment module contract.',
    run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); return present(cmd, 'Environment Module', studio.registry.require(cmd.argument('module'))); },
  },
  {
    name: 'env:variables', signature: 'env:variables {module?} {--json}', description: 'List typed environment variable contracts without values.',
    run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); const module = String(cmd.argument('module', '') || '').toLowerCase(); const rows = studio.variables().filter((item) => !module || item.module === module).map(({ default: _default, ...item }) => item); return present(cmd, 'Environment Variables', rows); },
  },
  {
    name: 'env:variable:show', signature: 'env:variable:show {key} {--json}', description: 'Show one value-free variable contract.',
    run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); const key = String(cmd.argument('key') || '').toUpperCase(); const value = studio.variables().find((item) => item.key === key); if (!value) throw new Error(`Environment variable [${key}] is not declared.`); const { default: _default, ...safe } = value; return present(cmd, 'Environment Variable', safe); },
  },
  { name: 'env:owners', signature: 'env:owners {--json}', description: 'List environment module ownership boundaries.', run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); return present(cmd, 'Environment Owners', studio.owners()); } },
  { name: 'env:conflicts', signature: 'env:conflicts {--json}', description: 'Detect duplicate variable owners and prefix collisions.', run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); return present(cmd, 'Environment Conflicts', studio.conflicts()); } },
  { name: 'env:source-plan', signature: 'env:source-plan {--json}', description: 'Show deterministic Dotenv source precedence without values.', run: async (cmd) => present(cmd, 'Environment Source Plan', await manager(cmd.app).sourcePlan()) },
  { name: 'env:precedence', signature: 'env:precedence {--json}', description: 'Explain the effective RawNode environment precedence model.', run: async (cmd) => present(cmd, 'Environment Precedence', await manager(cmd.app).sourcePlan()) },
  { name: 'env:drift', signature: 'env:drift {--json}', description: 'Compare the compiled environment contract with the installed manifest.', run: async (cmd) => present(cmd, 'Environment Drift', await manager(cmd.app).drift()) },
  { name: 'env:restart:plan', signature: 'env:restart:plan {--environment=} {--json}', description: 'Classify variables into bootstrap, restart, reloadable, rotatable and diagnostic groups.', run: async (cmd) => present(cmd, 'Environment Restart Plan', await manager(cmd.app).restartPlan()) },
  {
    name: 'env:manifest:build', signature: 'env:manifest:build {--write} {--json}', description: 'Compile a deterministic, secret-free Environment Studio manifest.',
    run: async (cmd) => present(cmd, 'Environment Manifest', await manager(cmd.app).buildManifest({ write: truthy(cmd.option('write', false)) })),
  },
  { name: 'env:manifest:verify', signature: 'env:manifest:verify {--required} {--json}', description: 'Verify the installed Environment Studio manifest.', run: async (cmd) => { const studio = manager(cmd.app); if (truthy(cmd.option('required', false))) studio.manifest.required = true; return present(cmd, 'Environment Manifest Verification', await studio.verifyManifest()); } },
  { name: 'env:manifest:diff', signature: 'env:manifest:diff {--json}', description: 'Compare the installed manifest fingerprint with current definitions.', run: async (cmd) => present(cmd, 'Environment Manifest Diff', await manager(cmd.app).drift()) },
  { name: 'env:manifest:fingerprint', signature: 'env:manifest:fingerprint {--json}', description: 'Print the current deterministic environment fingerprint.', run: async (cmd) => { const manifest = await manager(cmd.app).compile(); return present(cmd, 'Environment Fingerprint', { fingerprint: manifest.fingerprint }); } },
  { name: 'env:secrets:doctor', signature: 'env:secrets:doctor {--environment=} {--json}', description: 'Inspect secret contracts and readiness without revealing values.', run: async (cmd) => present(cmd, 'Environment Secret Readiness', await manager(cmd.app).secretReport()) },
  { name: 'env:secrets:list', signature: 'env:secrets:list {--json}', description: 'List declared secret keys and classifications without values.', run: async (cmd) => present(cmd, 'Environment Secrets', (await manager(cmd.app).secretReport()).variables) },
  { name: 'env:secrets:missing', signature: 'env:secrets:missing {--environment=} {--json}', description: 'List required but unavailable secret keys.', run: async (cmd) => present(cmd, 'Missing Environment Secrets', (await manager(cmd.app).secretReport()).missing) },
  { name: 'env:secrets:rotation-plan', signature: 'env:secrets:rotation-plan {--json}', description: 'Create a value-free rotation plan for rotatable credentials.', run: async (cmd) => { const studio = manager(cmd.app); await studio.discover(); return present(cmd, 'Secret Rotation Plan', { environment: studio.environment, variables: studio.variables().filter((item) => item.lifecycle === 'rotatable').map(({ key, module, classification }) => ({ key, module, classification })) }); } },
  { name: 'env:runtime:status', signature: 'env:runtime:status {--json}', description: 'Inspect the Dotenv provider snapshot and Environment Studio classification.', run: async (cmd) => present(cmd, 'Environment Runtime Status', { dotenv: manager(cmd.app).dotenv?.health?.() || null, restart: await manager(cmd.app).restartPlan() }) },
  { name: 'env:runtime:diff', signature: 'env:runtime:diff {--json}', description: 'Report runtime/manifest drift without showing values.', run: async (cmd) => present(cmd, 'Environment Runtime Diff', await manager(cmd.app).drift()) },
  {
    name: 'make:env-module', signature: 'make:env-module {name} {--prefix=} {--fragment=} {--owner=} {--story} {--test} {--all} {--dry-run} {--diff} {--force} {--json}', description: 'Generate a typed module definition and .env.d fragment transactionally.', namespace: 'make', boot: 'none',
    run: async (cmd) => {
      const studio = manager(cmd.app); const plan = studio.generator.modulePlan(cmd.argument('name'), { prefix: cmd.option('prefix'), fragment: cmd.option('fragment'), owner: cmd.option('owner'), story: truthy(cmd.option('story')), test: truthy(cmd.option('test')), all: truthy(cmd.option('all')) });
      const result = await studio.generator.execute(plan, { dryRun: truthy(cmd.option('dry-run', false)), force: truthy(cmd.option('force', false)) });
      return present(cmd, 'Environment Module Generation', result);
    },
  },
  {
    name: 'make:env-environment', signature: 'make:env-environment {name} {--dry-run} {--force} {--json}', description: 'Generate an environment-specific override file transactionally.', namespace: 'make', boot: 'none',
    run: async (cmd) => { const studio = manager(cmd.app); const plan = studio.generator.environmentPlan(cmd.argument('name')); return present(cmd, 'Environment File Generation', await studio.generator.execute(plan, { dryRun: truthy(cmd.option('dry-run', false)), force: truthy(cmd.option('force', false)) })); },
  },
  {
    name: 'env:studio', signature: 'env:studio {--host=} {--port=} {--no-token} {--json}', description: 'Start the read-only local RawNode Environment Studio control plane.', processMode: 'long-running', allowTransportStart: true, allowBackgroundStart: true, remoteAllowed: false,
    run: async (cmd) => {
      const studio = manager(cmd.app); const server = studio.server({ host: cmd.option('host'), port: cmd.option('port'), requireToken: !truthy(cmd.option('no-token', false)) });
      const address = await server.start();
      present(cmd, 'RawNode Environment Studio', address);
      if (cmd.context?.signal) await new Promise((resolve) => cmd.context.signal.addEventListener('abort', resolve, { once: true }));
      else await new Promise((resolve) => process.once('SIGINT', resolve));
      await server.stop();
      return { ...address, stopped: true };
    },
  },
];

export function createEnvironmentStudioCommands(app) {
  return DEFINITIONS.map((definition) => command(definition)(app));
}

export const ENVIRONMENT_STUDIO_COMMANDS = Object.freeze(DEFINITIONS.map((definition) => Object.freeze({
  name: definition.name,
  signature: definition.signature,
  description: definition.description,
  namespace: definition.namespace || definition.name.split(':')[0],
  boot: definition.boot || 'application',
  processMode: definition.processMode || 'finite',
  allowTransportStart: definition.allowTransportStart === true,
  allowTransportAutoStart: false,
  allowBackgroundStart: definition.allowBackgroundStart === true,
  allowBackgroundAutoStart: false,
  destructive: definition.destructive === true,
  remoteAllowed: definition.remoteAllowed !== false,
})));

export default createEnvironmentStudioCommands;
