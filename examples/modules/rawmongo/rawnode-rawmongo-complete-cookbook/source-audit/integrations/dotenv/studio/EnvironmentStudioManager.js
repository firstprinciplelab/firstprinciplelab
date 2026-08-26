'use strict';

import { EnvironmentDefinitionRegistry } from './registry/EnvironmentDefinitionRegistry.js';
import { EnvironmentSourceAnalyzer } from './analysis/EnvironmentSourceAnalyzer.js';
import { EnvironmentManifestManager } from './manifest/EnvironmentManifestManager.js';
import { EnvironmentGenerator } from './generation/EnvironmentGenerator.js';
import { EnvironmentStudioServer } from './preview/EnvironmentStudioServer.js';
import { EnvironmentVariableContract } from './contracts/EnvironmentVariableContract.js';
import {
  bool,
  csv,
  integer,
  rootOf,
  stableValue,
} from './support/index.js';

const PROFILES = new Set(['compat', 'enterprise', 'production', 'strict']);
const COVERAGE_MODES = new Set(['managed', 'complete']);
const SECRET_CLASSIFICATIONS = new Set(['secret', 'credential', 'regulated']);

function profile(value, environment) {
  const fallback = ['production', 'prod'].includes(
    String(environment || '').trim().toLowerCase(),
  ) ? 'production' : 'enterprise';
  const normalized = String(value || fallback).trim().toLowerCase();
  return PROFILES.has(normalized) ? normalized : fallback;
}

function coverageMode(value) {
  const normalized = String(value || 'managed').trim().toLowerCase();
  return COVERAGE_MODES.has(normalized) ? normalized : 'managed';
}

function settingsFrom(options = {}, environment = 'development') {
  const env = process.env;
  const resolvedProfile = profile(
    options.profile || env.ENVIRONMENT_STUDIO_PROFILE,
    environment,
  );

  return Object.freeze({
    enabled: bool(
      options.enabled ?? env.ENVIRONMENT_STUDIO_ENABLED,
      true,
    ),
    profile: resolvedProfile,
    strict: bool(
      options.strict ?? env.ENVIRONMENT_STUDIO_STRICT,
      resolvedProfile === 'strict',
    ),
    definitionsPaths: Object.freeze(csv(
      options.definitionsPaths
      ?? env.ENVIRONMENT_STUDIO_DEFINITIONS_PATHS,
      ['app/Environment/Definitions'],
    )),
    storiesPaths: Object.freeze(csv(
      options.storiesPaths
      ?? env.ENVIRONMENT_STUDIO_STORIES_PATHS,
      ['resources/environment/stories'],
    )),
    manifestPath: String(
      options.manifestPath
      || env.ENVIRONMENT_STUDIO_MANIFEST_PATH
      || 'storage/framework/environment-studio/manifests/environment-studio.json',
    ),
    manifestRequired: bool(
      options.manifestRequired
      ?? env.ENVIRONMENT_STUDIO_MANIFEST_REQUIRED,
      false,
    ),
    maxDefinitions: integer(
      options.maxDefinitions
      ?? env.ENVIRONMENT_STUDIO_MAX_DEFINITIONS,
      4096,
      { min: 1, max: 100_000 },
    ),
    maxFragments: integer(
      options.maxFragments
      ?? env.ENVIRONMENT_STUDIO_MAX_FRAGMENTS,
      256,
      { min: 1, max: 10_000 },
    ),
    maxIssues: integer(
      options.maxIssues
      ?? env.ENVIRONMENT_STUDIO_MAX_ISSUES,
      250,
      { min: 10, max: 100_000 },
    ),
    coverageMode: coverageMode(
      options.coverageMode
      ?? options.coverage
      ?? env.ENVIRONMENT_STUDIO_COVERAGE_MODE
      ?? env.ENVIRONMENT_STUDIO_COVERAGE,
    ),
    requireCompleteCoverage: bool(
      options.requireCompleteCoverage
      ?? env.ENVIRONMENT_STUDIO_REQUIRE_COMPLETE_COVERAGE,
      false,
    ),
    failOnUnknownKey: bool(
      options.failOnUnknownKey
      ?? env.ENVIRONMENT_STUDIO_FAIL_ON_UNKNOWN_KEY,
      false,
    ),
    failOnPrefixCollision: bool(
      options.failOnPrefixCollision
      ?? env.ENVIRONMENT_STUDIO_FAIL_ON_PREFIX_COLLISION,
      true,
    ),
    failOnBootstrapContamination: bool(
      options.failOnBootstrapContamination
      ?? env.ENVIRONMENT_STUDIO_FAIL_ON_BOOTSTRAP_CONTAMINATION,
      false,
    ),
    failOnSecretMisplacement: bool(
      options.failOnSecretMisplacement
      ?? env.ENVIRONMENT_STUDIO_FAIL_ON_SECRET_MISPLACEMENT,
      true,
    ),
    host: String(
      options.host
      || env.ENVIRONMENT_STUDIO_HOST
      || '127.0.0.1',
    ),
    port: integer(
      options.port ?? env.ENVIRONMENT_STUDIO_PORT,
      0,
      { min: 0, max: 65_535 },
    ),
    requireToken: bool(
      options.requireToken
      ?? env.ENVIRONMENT_STUDIO_REQUIRE_TOKEN,
      true,
    ),
    readOnly: bool(
      options.readOnly
      ?? env.ENVIRONMENT_STUDIO_READ_ONLY,
      true,
    ),
    allowRemote: bool(
      options.allowRemote
      ?? env.ENVIRONMENT_STUDIO_ALLOW_REMOTE,
      false,
    ),
  });
}

function byCode(issues) {
  const counts = Object.create(null);
  for (const issue of issues) {
    counts[issue.code] = (counts[issue.code] || 0) + 1;
  }
  return Object.freeze(
    Object.fromEntries(
      Object.entries(counts).sort(([left], [right]) => left.localeCompare(right)),
    ),
  );
}

function issueList(items, max) {
  return Object.freeze(items.slice(0, max).map((item) => Object.freeze(item)));
}

function presentValue(value) {
  return value !== undefined && value !== null && String(value) !== '';
}

function reconstructRule(variable) {
  const rule = {
    type: variable.type,
    lifecycle: variable.lifecycle,
    classification: variable.classification,
    required: variable.required,
    requiredIn: variable.requiredIn,
    allowedSources: variable.allowedSources,
    enum: variable.enum,
    aliases: variable.aliases,
    conflicts: variable.conflicts,
    deprecated: variable.deprecated,
    replacement: variable.replacement,
    maxBytes: variable.maxBytes,
    description: variable.description,
    example: variable.example,
  };

  if (variable.hasDefault === true) rule.default = variable.default;
  return rule;
}

export class EnvironmentStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.dotenv = options.dotenv || options.manager || null;
    this.loader = options.loader || null;
    this.root = rootOf(this.app, options.root);
    this.environment = String(
      options.environment
      || this.dotenv?.settings?.env
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'development',
    );
    this.settings = settingsFrom(
      options.settings || options.configuration || {},
      this.environment,
    );
    this.registry = options.registry || new EnvironmentDefinitionRegistry({
      app: this.app,
      root: this.root,
      paths: this.settings.definitionsPaths,
      maxDefinitions: this.settings.maxDefinitions,
    });
    this.sources = options.sources || new EnvironmentSourceAnalyzer({
      app: this.app,
      root: this.root,
      environment: this.environment,
      maxFragments: this.settings.maxFragments,
      coverageMode: this.settings.coverageMode,
    });
    this.manifest = options.manifest || new EnvironmentManifestManager({
      root: this.root,
      path: this.settings.manifestPath,
      required: this.settings.manifestRequired,
    });
    this.generator = options.generator || new EnvironmentGenerator({
      app: this.app,
      root: this.root,
    });
    this._analysis = null;
    this._compiled = null;
    this._server = null;
  }

  async discover(options = {}) {
    await this.registry.discover(options);
    return this.registry.list();
  }

  async analyze(options = {}) {
    await this.discover(options);
    this._analysis = await this.sources.analyze(
      this.registry,
      this.dotenv,
      {
        coverageMode: options.coverageMode || this.settings.coverageMode,
      },
    );
    return this._analysis;
  }

  async compile(options = {}) {
    const analysis = options.analysis || await this.analyze(options);
    this._compiled = this.manifest.compile({
      registry: this.registry,
      analysis,
      environment: this.environment,
    });
    return this._compiled;
  }

  async buildManifest(options = {}) {
    const manifest = await this.compile(options);
    const written = options.write === true
      ? await this.manifest.write(manifest)
      : null;
    return Object.freeze({ manifest, written });
  }

  async verifyManifest(options = {}) {
    const expected = options.expected || await this.compile(options);
    return this.manifest.verify(expected, {
      required: options.required ?? this.settings.manifestRequired,
    });
  }

  async validate(options = {}) {
    const strict = options.strict === true || this.settings.strict;
    const failOnUnknownKey = strict || this.settings.failOnUnknownKey;
    const requireCompleteCoverage = options.requireCompleteCoverage === true
      || this.settings.requireCompleteCoverage;
    const analysis = await this.analyze(options);
    const issues = [];

    const add = (severity, code, details = {}) => {
      issues.push({ severity, code, ...details });
    };

    for (const conflict of analysis.conflicts) {
      const prefixConflict = Boolean(conflict.prefix);
      const severity = prefixConflict
        ? (strict || this.settings.failOnPrefixCollision ? 'error' : 'warning')
        : 'error';
      add(
        severity,
        conflict.key ? 'VARIABLE_OWNER_CONFLICT' : 'PREFIX_CONFLICT',
        conflict,
      );
    }

    for (const duplicate of analysis.duplicates) {
      add('error', 'SOURCE_DUPLICATE', duplicate);
    }

    for (const misplaced of analysis.misplaced) {
      const secret = SECRET_CLASSIFICATIONS.has(misplaced.classification);
      const severity = strict
        || (secret && this.settings.failOnSecretMisplacement)
        ? 'error'
        : 'warning';
      add(severity, 'SOURCE_ROLE_VIOLATION', misplaced);
    }

    for (const unknown of analysis.unknown) {
      add(
        failOnUnknownKey ? 'error' : 'warning',
        'UNKNOWN_VARIABLE',
        unknown,
      );
    }

    if (this.settings.failOnBootstrapContamination || strict) {
      for (const item of analysis.ownership.filter((row) => (
        row.role === 'bootstrap'
        && !['APP_ENV', 'NODE_ENV', 'DOTENV_ENV'].includes(row.key)
      ))) {
        add('error', 'BOOTSTRAP_CONTAMINATION', item);
      }
    }

    if (requireCompleteCoverage) {
      if (analysis.coverage.partialModules.length) {
        add('error', 'COVERAGE_PARTIAL_MODULES', {
          modules: analysis.coverage.partialModules,
          count: analysis.coverage.partialModules.length,
          message: 'Complete coverage is required, but partial module definitions remain.',
        });
      }

      if (analysis.unmodeled.length) {
        add('error', 'COVERAGE_UNMODELED_KEYS', {
          count: analysis.unmodeled.length,
          sample: Object.freeze(
            analysis.unmodeled.slice(0, 25).map((item) => item.key),
          ),
          message: 'Complete coverage is required, but declared prefixes contain unmodeled keys.',
        });
      }

      if (analysis.unmanaged.length) {
        add('error', 'COVERAGE_UNMANAGED_KEYS', {
          count: analysis.unmanaged.length,
          sample: Object.freeze(
            analysis.unmanaged.slice(0, 25).map((item) => item.key),
          ),
          message: 'Complete coverage is required, but environment keys remain outside every declared module.',
        });
      }
    }

    const normalizedEnvironment = this.environment.toLowerCase();
    if (
      ['production', 'strict'].includes(this.settings.profile)
      && !['production', 'prod'].includes(normalizedEnvironment)
    ) {
      add('warning', 'PROFILE_ENVIRONMENT_MISMATCH', {
        environment: this.environment,
        profile: this.settings.profile,
        message: 'A production-strength Studio profile is active in a non-production application environment.',
      });
    }

    const rows = this.registry.variables();

    for (const variable of rows) {
      const raw = process.env[variable.key];
      const present = analysis.ownership.some((item) => item.key === variable.key)
        || Object.hasOwn(process.env, variable.key);

      if (
        (variable.required || variable.requiredIn?.includes(this.environment))
        && !present
        && variable.default === undefined
      ) {
        add('error', 'REQUIRED_VARIABLE_MISSING', {
          key: variable.key,
          module: variable.module,
          environment: this.environment,
        });
        continue;
      }

      if (presentValue(raw)) {
        try {
          new EnvironmentVariableContract(
            variable.key,
            reconstructRule(variable),
          ).parse(raw);
        } catch (error) {
          add('error', 'VARIABLE_VALUE_INVALID', {
            key: variable.key,
            module: variable.module,
            type: variable.type,
            message: error?.message || String(error),
          });
        }
      }

      for (const conflictKey of variable.conflicts || []) {
        if (presentValue(raw) && presentValue(process.env[conflictKey])) {
          add('error', 'VARIABLE_RUNTIME_CONFLICT', {
            key: variable.key,
            conflict: conflictKey,
            module: variable.module,
          });
        }
      }
    }

    const errors = issues.filter((issue) => issue.severity === 'error');
    const warnings = issues.filter((issue) => issue.severity !== 'error');
    const max = options.maxIssues || this.settings.maxIssues;
    const summary = Object.freeze({
      total: issues.length,
      errors: errors.length,
      warnings: warnings.length,
      byCode: byCode(issues),
    });

    return Object.freeze({
      ok: errors.length === 0,
      environment: this.environment,
      profile: this.settings.profile,
      strict,
      modules: this.registry.list().length,
      variables: rows.length,
      coverage: analysis.coverage,
      summary,
      errors: issueList(errors, max),
      warnings: issueList(warnings, max),
      truncated: Object.freeze({
        errors: Math.max(0, errors.length - Math.min(errors.length, max)),
        warnings: Math.max(0, warnings.length - Math.min(warnings.length, max)),
      }),
      analysis,
    });
  }

  async sourcePlan() {
    return this.sources.sourcePlan(this.dotenv);
  }

  modules() {
    return this.registry.list();
  }

  variables() {
    return this.registry.variables();
  }

  owners() {
    return this.registry.owners();
  }

  conflicts() {
    return this.registry.conflicts();
  }

  async restartPlan() {
    await this.discover();
    const rows = this.registry.variables();
    const groups = {
      bootstrap: [],
      restart: [],
      reloadable: [],
      rotatable: [],
      diagnostic: [],
    };

    for (const variable of rows) {
      (groups[variable.lifecycle] ||= []).push(variable.key);
    }

    for (const key of Object.keys(groups)) groups[key].sort();

    return Object.freeze({
      environment: this.environment,
      ...Object.fromEntries(
        Object.entries(groups).map(([key, value]) => [key, Object.freeze(value)]),
      ),
    });
  }

  async secretReport() {
    await this.discover();
    const secretVariables = this.registry.variables().filter((item) => (
      SECRET_CLASSIFICATIONS.has(item.classification)
    ));
    const missing = secretVariables
      .filter((item) => (
        (item.required || item.requiredIn?.includes(this.environment))
        && !process.env[item.key]
      ))
      .map((item) => ({
        key: item.key,
        module: item.module,
        classification: item.classification,
      }));

    return Object.freeze({
      ok: missing.length === 0,
      environment: this.environment,
      declared: secretVariables.length,
      missing: Object.freeze(missing),
      variables: Object.freeze(secretVariables.map((item) => ({
        key: item.key,
        module: item.module,
        classification: item.classification,
        lifecycle: item.lifecycle,
      }))),
    });
  }

  async drift() {
    const expected = await this.compile();
    return this.manifest.diff(expected);
  }

  async health(options = {}) {
    const validation = await this.validate(options);
    const requireManifest = options.requireManifest === true
      || this.settings.manifestRequired;
    const expected = await this.compile({ analysis: validation.analysis });
    const manifest = await this.manifest.verify(expected, {
      required: requireManifest,
    });
    const actions = [];

    if (manifest.missing) {
      actions.push({
        code: 'BUILD_ENVIRONMENT_MANIFEST',
        command: 'node raw env:manifest:build --write',
      });
    }

    if (
      ['production', 'strict'].includes(this.settings.profile)
      && !['production', 'prod'].includes(this.environment.toLowerCase())
    ) {
      actions.push({
        code: 'ALIGN_STUDIO_PROFILE',
        message: 'Use ENVIRONMENT_STUDIO_PROFILE=enterprise for development, or run the application with APP_ENV=production when production enforcement is intended.',
      });
    }

    if (validation.coverage.partialModules.length) {
      actions.push({
        code: 'COMPLETE_MODULE_CONTRACTS',
        message: 'Partial definitions are accepted in managed coverage mode. Mark a module coverage=complete only after every key owned by its prefix is declared.',
      });
    }

    const validationErrors = validation.summary?.errors
      ?? validation.errors.length;
    const ok = validationErrors === 0
      && (!requireManifest || manifest.ok);

    return Object.freeze({
      ok,
      enabled: this.settings.enabled,
      profile: this.settings.profile,
      environment: this.environment,
      root: this.root,
      definitions: this.registry.list().length,
      variables: this.registry.variables().length,
      policy: Object.freeze({
        strict: this.settings.strict,
        coverageMode: this.settings.coverageMode,
        requireCompleteCoverage: this.settings.requireCompleteCoverage,
        failOnUnknownKey: this.settings.failOnUnknownKey,
        manifestRequired: requireManifest,
      }),
      coverage: validation.coverage,
      manifest,
      validation: Object.freeze({
        ok: validation.ok,
        errors: validationErrors,
        warnings: validation.summary?.warnings ?? validation.warnings.length,
        byCode: validation.summary?.byCode || Object.freeze({}),
        truncated: validation.truncated,
      }),
      actions: Object.freeze(actions),
    });
  }

  async snapshot() {
    const [validation, restart, secrets, plan] = await Promise.all([
      this.validate(),
      this.restartPlan(),
      this.secretReport(),
      this.sourcePlan(),
    ]);

    return Object.freeze({
      health: await this.health(),
      modules: Object.freeze(this.modules()),
      variables: Object.freeze(
        this.variables().map((item) => stableValue(item)),
      ),
      plan,
      restart,
      secrets,
      validation: Object.freeze({
        ok: validation.ok,
        summary: validation.summary,
        errors: validation.errors,
        warnings: validation.warnings,
      }),
    });
  }

  server(options = {}) {
    if (!this._server) {
      this._server = new EnvironmentStudioServer({
        app: this.app,
        manager: this,
        host: options.host || this.settings.host,
        port: options.port ?? this.settings.port,
        requireToken: options.requireToken ?? this.settings.requireToken,
        readOnly: options.readOnly ?? this.settings.readOnly,
        allowRemote: options.allowRemote ?? this.settings.allowRemote,
      });
    }
    return this._server;
  }

  async close() {
    await this._server?.stop?.();
    this._server = null;
  }
}

export default EnvironmentStudioManager;
