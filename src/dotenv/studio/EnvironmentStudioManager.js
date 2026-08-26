'use strict';

import { EnvironmentDefinitionRegistry } from './registry/EnvironmentDefinitionRegistry.js';
import { EnvironmentSourceAnalyzer } from './analysis/EnvironmentSourceAnalyzer.js';
import { EnvironmentManifestManager } from './manifest/EnvironmentManifestManager.js';
import { EnvironmentGenerator } from './generation/EnvironmentGenerator.js';
import { EnvironmentStudioServer } from './preview/EnvironmentStudioServer.js';
import { bool, csv, integer, rootOf, stableValue } from './support/index.js';

function settingsFrom(options = {}) {
  const env = process.env;
  return Object.freeze({
    enabled: bool(options.enabled ?? env.ENVIRONMENT_STUDIO_ENABLED, true),
    profile: String(options.profile || env.ENVIRONMENT_STUDIO_PROFILE || 'enterprise'),
    strict: bool(options.strict ?? env.ENVIRONMENT_STUDIO_STRICT, false),
    definitionsPaths: Object.freeze(csv(options.definitionsPaths ?? env.ENVIRONMENT_STUDIO_DEFINITIONS_PATHS, ['app/Environment/Definitions'])),
    storiesPaths: Object.freeze(csv(options.storiesPaths ?? env.ENVIRONMENT_STUDIO_STORIES_PATHS, ['resources/environment/stories'])),
    manifestPath: String(options.manifestPath || env.ENVIRONMENT_STUDIO_MANIFEST_PATH || 'storage/framework/environment-studio/manifests/environment-studio.json'),
    manifestRequired: bool(options.manifestRequired ?? env.ENVIRONMENT_STUDIO_MANIFEST_REQUIRED, false),
    maxDefinitions: integer(options.maxDefinitions ?? env.ENVIRONMENT_STUDIO_MAX_DEFINITIONS, 4096, { min: 1, max: 100_000 }),
    maxFragments: integer(options.maxFragments ?? env.ENVIRONMENT_STUDIO_MAX_FRAGMENTS, 256, { min: 1, max: 10_000 }),
    failOnUnknownKey: bool(options.failOnUnknownKey ?? env.ENVIRONMENT_STUDIO_FAIL_ON_UNKNOWN_KEY, false),
    failOnPrefixCollision: bool(options.failOnPrefixCollision ?? env.ENVIRONMENT_STUDIO_FAIL_ON_PREFIX_COLLISION, true),
    failOnBootstrapContamination: bool(options.failOnBootstrapContamination ?? env.ENVIRONMENT_STUDIO_FAIL_ON_BOOTSTRAP_CONTAMINATION, false),
    failOnSecretMisplacement: bool(options.failOnSecretMisplacement ?? env.ENVIRONMENT_STUDIO_FAIL_ON_SECRET_MISPLACEMENT, true),
    host: String(options.host || env.ENVIRONMENT_STUDIO_HOST || '127.0.0.1'),
    port: integer(options.port ?? env.ENVIRONMENT_STUDIO_PORT, 0, { min: 0, max: 65_535 }),
    requireToken: bool(options.requireToken ?? env.ENVIRONMENT_STUDIO_REQUIRE_TOKEN, true),
    readOnly: bool(options.readOnly ?? env.ENVIRONMENT_STUDIO_READ_ONLY, true),
    allowRemote: bool(options.allowRemote ?? env.ENVIRONMENT_STUDIO_ALLOW_REMOTE, false),
  });
}

export class EnvironmentStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.dotenv = options.dotenv || options.manager || null;
    this.loader = options.loader || null;
    this.root = rootOf(this.app, options.root);
    this.environment = String(options.environment || this.dotenv?.settings?.env || process.env.APP_ENV || process.env.NODE_ENV || 'development');
    this.settings = settingsFrom(options.settings || options.configuration || {});
    this.registry = options.registry || new EnvironmentDefinitionRegistry({ app: this.app, root: this.root, paths: this.settings.definitionsPaths, maxDefinitions: this.settings.maxDefinitions });
    this.sources = options.sources || new EnvironmentSourceAnalyzer({ app: this.app, root: this.root, environment: this.environment, maxFragments: this.settings.maxFragments });
    this.manifest = options.manifest || new EnvironmentManifestManager({ root: this.root, path: this.settings.manifestPath, required: this.settings.manifestRequired });
    this.generator = options.generator || new EnvironmentGenerator({ app: this.app, root: this.root });
    this._analysis = null;
    this._compiled = null;
    this._server = null;
  }

  async discover(options = {}) { await this.registry.discover(options); return this.registry.list(); }

  async analyze(options = {}) {
    await this.discover(options);
    this._analysis = await this.sources.analyze(this.registry, this.dotenv);
    return this._analysis;
  }

  async compile(options = {}) {
    const analysis = options.analysis || await this.analyze(options);
    this._compiled = this.manifest.compile({ registry: this.registry, analysis, environment: this.environment });
    return this._compiled;
  }

  async buildManifest(options = {}) {
    const manifest = await this.compile(options);
    const written = options.write === true ? await this.manifest.write(manifest) : null;
    return Object.freeze({ manifest, written });
  }

  async verifyManifest(options = {}) {
    const expected = options.expected || await this.compile(options);
    return this.manifest.verify(expected);
  }

  async validate(options = {}) {
    const analysis = await this.analyze(options);
    const issues = [];
    for (const conflict of analysis.conflicts) issues.push({ severity: 'error', code: conflict.key ? 'VARIABLE_OWNER_CONFLICT' : 'PREFIX_CONFLICT', ...conflict });
    for (const duplicate of analysis.duplicates) issues.push({ severity: 'error', code: 'SOURCE_DUPLICATE', ...duplicate });
    for (const misplaced of analysis.misplaced) issues.push({ severity: 'error', code: 'SOURCE_ROLE_VIOLATION', ...misplaced });
    for (const unknown of analysis.unknown) issues.push({ severity: this.settings.failOnUnknownKey ? 'error' : 'warning', code: 'UNKNOWN_VARIABLE', ...unknown });
    if (this.settings.failOnBootstrapContamination) {
      for (const item of analysis.ownership.filter((row) => row.role === 'bootstrap' && !['APP_ENV', 'NODE_ENV', 'DOTENV_ENV'].includes(row.key))) issues.push({ severity: 'error', code: 'BOOTSTRAP_CONTAMINATION', ...item });
    }
    for (const variable of this.registry.variables()) {
      const present = analysis.ownership.some((item) => item.key === variable.key) || Object.hasOwn(process.env, variable.key);
      if ((variable.required || variable.requiredIn?.includes(this.environment)) && !present && variable.default === undefined) issues.push({ severity: 'error', code: 'REQUIRED_VARIABLE_MISSING', key: variable.key, module: variable.module, environment: this.environment });
    }
    const errors = issues.filter((issue) => issue.severity === 'error');
    return Object.freeze({ ok: errors.length === 0, environment: this.environment, modules: this.registry.list().length, variables: this.registry.variables().length, errors: Object.freeze(errors), warnings: Object.freeze(issues.filter((issue) => issue.severity !== 'error')), issues: Object.freeze(issues), analysis });
  }

  async sourcePlan() { return this.sources.sourcePlan(this.dotenv); }
  modules() { return this.registry.list(); }
  variables() { return this.registry.variables(); }
  owners() { return this.registry.owners(); }
  conflicts() { return this.registry.conflicts(); }

  async restartPlan() {
    await this.discover();
    const rows = this.registry.variables();
    const groups = { bootstrap: [], restart: [], reloadable: [], rotatable: [], diagnostic: [] };
    for (const variable of rows) (groups[variable.lifecycle] ||= []).push(variable.key);
    for (const key of Object.keys(groups)) groups[key].sort();
    return Object.freeze({ environment: this.environment, ...Object.fromEntries(Object.entries(groups).map(([key, value]) => [key, Object.freeze(value)])) });
  }

  async secretReport() {
    await this.discover();
    const secretVariables = this.registry.variables().filter((item) => ['secret', 'credential', 'regulated'].includes(item.classification));
    const missing = secretVariables.filter((item) => (item.required || item.requiredIn?.includes(this.environment)) && !process.env[item.key]).map((item) => ({ key: item.key, module: item.module, classification: item.classification }));
    return Object.freeze({ ok: missing.length === 0, environment: this.environment, declared: secretVariables.length, missing: Object.freeze(missing), variables: Object.freeze(secretVariables.map((item) => ({ key: item.key, module: item.module, classification: item.classification, lifecycle: item.lifecycle }))) });
  }

  async drift() {
    const expected = await this.compile();
    return this.manifest.diff(expected);
  }

  async health() {
    const validation = await this.validate();
    const manifest = await this.manifest.verify(await this.compile()).catch((error) => ({ ok: false, error: error.message }));
    return Object.freeze({ ok: validation.ok && (!this.settings.manifestRequired || manifest.ok), enabled: this.settings.enabled, profile: this.settings.profile, environment: this.environment, root: this.root, definitions: this.registry.list().length, variables: this.registry.variables().length, manifest, validation: { ok: validation.ok, errors: validation.errors.length, warnings: validation.warnings.length } });
  }

  async snapshot() {
    const [validation, restart, secrets, plan] = await Promise.all([this.validate(), this.restartPlan(), this.secretReport(), this.sourcePlan()]);
    return Object.freeze({ health: await this.health(), modules: Object.freeze(this.modules()), variables: Object.freeze(this.variables().map((item) => stableValue(item))), plan, restart, secrets, validation: { ok: validation.ok, errors: validation.errors, warnings: validation.warnings } });
  }

  server(options = {}) {
    if (!this._server) this._server = new EnvironmentStudioServer({ app: this.app, manager: this, host: options.host || this.settings.host, port: options.port ?? this.settings.port, requireToken: options.requireToken ?? this.settings.requireToken, readOnly: options.readOnly ?? this.settings.readOnly, allowRemote: options.allowRemote ?? this.settings.allowRemote });
    return this._server;
  }

  async close() { await this._server?.stop?.(); this._server = null; }
}

export default EnvironmentStudioManager;
