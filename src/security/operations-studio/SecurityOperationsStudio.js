'use strict';

import path from 'node:path';
import {
  callFirst,
  parseBoolean,
  parseInteger,
  redact,
  resolveService,
  rootOf,
} from './support.js';
import {
  SecurityDefinitionRegistry,
  SecurityOperationRegistry,
  SecurityPlaybookRegistry,
  SecurityBaselineRegistry,
  SecurityExceptionRegistry,
  SecurityIntegrationRegistry,
} from './registry.js';
import {
  BUILT_IN_OPERATIONS,
  registerBuiltInOperations,
  SecurityApprovalManager,
  SecurityLegacyCommandGuard,
  SecurityOperationGuard,
  SecurityOperationJournal,
  SecurityOperationRunner,
} from './operations.js';
import { createAdapters, createAnalyzers } from './adapters.js';
import {
  SecurityBaselineComparator,
  SecurityManifestCompiler,
  SecurityManifestManager,
} from './manifest.js';
import { SecurityGenerator } from './generation.js';
import {
  SecurityPlaybookCompiler,
  SecurityPlaybookRunner,
} from './playbooks.js';
import {
  SecurityEvidenceBundle,
  SecurityReleaseGate,
  SecurityRemediationPlan,
  SecurityReportBuilder,
} from './reporting.js';
import { SecurityOperationsStudioServer } from './server.js';

function settings(input = {}) {
  const profile = String(input.profile || process.env.SECURITY_STUDIO_PROFILE || process.env.SECURITY_PROFILE || 'enterprise');
  const strict = ['production', 'strict', 'fips'].includes(profile.toLowerCase());
  return Object.freeze({
    enabled: input.enabled ?? parseBoolean(process.env.SECURITY_STUDIO_VNEXT_ENABLED, true),
    profile,
    strict: input.strict ?? parseBoolean(process.env.SECURITY_STUDIO_STRICT, true),
    manifestPath: String(input.manifestPath || process.env.SECURITY_STUDIO_MANIFEST_PATH || 'storage/framework/security-studio/manifests/security-operations-studio.json'),
    manifestRequired: input.manifestRequired ?? parseBoolean(process.env.SECURITY_STUDIO_MANIFEST_REQUIRED, false),
    maxDefinitions: parseInteger(input.maxDefinitions ?? process.env.SECURITY_STUDIO_MAX_DEFINITIONS, 10_000, { min: 1 }),
    maxManifestBytes: parseInteger(input.maxManifestBytes ?? process.env.SECURITY_STUDIO_MAX_MANIFEST_BYTES, 16 * 1024 * 1024, { min: 1 }),
    legacyGuard: input.legacyGuard ?? parseBoolean(process.env.SECURITY_STUDIO_GUARD_LEGACY_MUTATIONS, true),
    requireMfa: input.requireMfa ?? parseBoolean(process.env.SECURITY_STUDIO_REQUIRE_MFA, strict),
    requireRecentAuthentication: input.requireRecentAuthentication ?? parseBoolean(process.env.SECURITY_STUDIO_REQUIRE_RECENT_AUTH, strict),
    requireTwoPerson: input.requireTwoPerson ?? parseBoolean(process.env.SECURITY_STUDIO_REQUIRE_TWO_PERSON, strict),
    requirePlanInput: input.requirePlanInput ?? parseBoolean(process.env.SECURITY_STUDIO_REQUIRE_PLAN_INPUT, strict),
    enforceAuthorization: input.enforceAuthorization ?? parseBoolean(process.env.SECURITY_STUDIO_ENFORCE_AUTHORIZATION, strict),
    host: String(input.host || process.env.SECURITY_STUDIO_HOST || '127.0.0.1'),
    port: parseInteger(input.port ?? process.env.SECURITY_STUDIO_PORT, 0, { min: 0, max: 65_535 }),
  });
}

function withoutClass(value) {
  const output = { ...value };
  delete output.class;
  if (output.input) {
    output.input = Object.fromEntries(Object.entries(output.input).map(([name, contract]) => [name, contract.toJSON?.() || contract]));
  }
  return output;
}

export class SecurityOperationsStudio {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.resolveSecurity = options.securityResolver || (() => options.security || resolveService(this.app, 'security') || resolveService(this.app, 'security.manager'));
    this.settings = settings(options.settings || {});
    this.registry = new SecurityDefinitionRegistry({
      app: this.app,
      root: this.root,
      paths: options.paths || ['app/Security', 'resources/security/stories'],
      maxDefinitions: this.settings.maxDefinitions,
    });
    this.operations = new SecurityOperationRegistry(this.registry);
    this.playbooks = new SecurityPlaybookRegistry(this.registry);
    this.baselines = new SecurityBaselineRegistry(this.registry);
    this.exceptions = new SecurityExceptionRegistry(this.registry);
    this.integrations = new SecurityIntegrationRegistry(this.registry);
    registerBuiltInOperations(this.operations);
    this.adapters = createAdapters(this.app);
    this.analyzers = createAnalyzers(this.adapters);
    this.guard = new SecurityOperationGuard({
      security: this.resolveSecurity,
      profile: this.settings.profile,
      requireMfa: this.settings.requireMfa,
      requireRecentAuthentication: this.settings.requireRecentAuthentication,
      requireTwoPerson: this.settings.requireTwoPerson,
      requirePlanInput: this.settings.requirePlanInput,
      enforceAuthorization: this.settings.enforceAuthorization,
    });
    this.approvals = new SecurityApprovalManager({ app: this.app, root: this.root });
    this.journal = new SecurityOperationJournal({ app: this.app, root: this.root });
    this.runner = new SecurityOperationRunner({
      guard: this.guard,
      approvals: this.approvals,
      journal: this.journal,
      security: this.resolveSecurity,
    });
    this.legacyGuard = new SecurityLegacyCommandGuard({
      guard: this.guard,
      runner: this.runner,
      enabled: this.settings.legacyGuard,
    });
    this.manifest = new SecurityManifestManager({
      root: this.root,
      path: this.settings.manifestPath,
      maxBytes: this.settings.maxManifestBytes,
      compiler: new SecurityManifestCompiler({
        registry: this.registry,
        adapters: this.adapters,
        analyzers: this.analyzers,
        security: this.resolveSecurity,
        maxBytes: this.settings.maxManifestBytes,
      }),
    });
    this.baselineComparator = new SecurityBaselineComparator();
    this.playbookCompiler = new SecurityPlaybookCompiler({ operations: this.operations });
    this.playbookRunner = new SecurityPlaybookRunner({
      compiler: this.playbookCompiler,
      operations: this.operations,
      guard: this.guard,
      runner: this.runner,
    });
    this.generator = new SecurityGenerator({ app: this.app, root: this.root });
    this.reportBuilder = new SecurityReportBuilder();
    this.remediation = new SecurityRemediationPlan();
    this.releaseGate = new SecurityReleaseGate();
    this.evidence = new SecurityEvidenceBundle();
    this.discovered = false;
    this.server = null;
  }

  security() { return this.resolveSecurity?.() || null; }

  guardLegacyCommand(command) { return this.legacyGuard.wrap(command); }

  async ensureDefinitions() {
    if (this.discovered) return;
    await this.registry.discover();
    registerBuiltInOperations(this.operations);
    this.discovered = true;
  }

  async runtimeSnapshot(options = {}) {
    const security = this.security();
    const snapshot = await callFirst(
      [security?.studio, security?.studioManager, security],
      ['snapshot', 'securitySnapshot', 'status'],
      { deep: options.deep === true, signal: options.signal },
    );
    return redact(snapshot || {
      enabled: Boolean(security),
      profile: security?.profile?.name || security?.profile || null,
    });
  }

  async snapshot(options = {}) {
    await this.ensureDefinitions();
    const modules = [];
    for (const adapter of Object.values(this.adapters)) modules.push(await adapter.probe(options));
    return {
      ok: Boolean(this.security()) && modules.every((entry) => entry.available ? entry.ok : true),
      runtime: await this.runtimeSnapshot(options),
      modules,
      definitions: {
        total: this.registry.all().length,
        operations: this.operations.all().length,
        playbooks: this.playbooks.all().length,
        baselines: this.baselines.all().length,
        exceptions: this.exceptions.all().length,
      },
      operationLocks: this.runner.status(),
      legacyGuard: { enabled: this.settings.legacyGuard },
    };
  }

  async doctor(options = {}) {
    const snapshot = await this.snapshot({ deep: false });
    const manifest = await this.manifest.verify({
      required: options.requireManifest ?? this.settings.manifestRequired,
      expected: options.compareCurrent ? await this.manifest.build() : null,
    });
    const journal = await this.journal.verify();
    const issues = [];
    if (!this.security()) issues.push({ code: 'SECURITY_MANAGER_UNAVAILABLE', severity: 'error' });
    if (!process.env.SECURITY_STUDIO_OPERATION_HMAC_KEY && ['production', 'strict', 'fips'].includes(this.settings.profile.toLowerCase())) {
      issues.push({ code: 'SECURITY_STUDIO_OPERATION_KEY_MISSING', severity: 'error' });
    }
    if (!process.env.SECURITY_STUDIO_JOURNAL_HMAC_KEY && ['production', 'strict', 'fips'].includes(this.settings.profile.toLowerCase())) {
      issues.push({ code: 'SECURITY_STUDIO_JOURNAL_KEY_MISSING', severity: 'error' });
    }
    for (const exception of this.exceptions.all()) {
      if (exception.expired) issues.push({ code: 'SECURITY_EXCEPTION_EXPIRED', severity: 'error', exception: exception.id });
    }
    return {
      ok: this.settings.enabled && snapshot.ok && manifest.ok && journal.ok && !issues.some((entry) => entry.severity === 'error'),
      enabled: this.settings.enabled,
      profile: this.settings.profile,
      root: this.root,
      snapshot,
      manifest,
      operationJournal: journal,
      issues,
    };
  }

  async query(domain, action, options = {}) {
    await this.ensureDefinitions();
    if (domain === 'module') {
      const adapter = this.adapters[action];
      return adapter ? adapter.probe(options) : { ok: false, available: false, module: action };
    }
    if (domain === 'analysis') {
      const analyzer = this.analyzers[action];
      if (!analyzer) throw new Error(`Security analyzer [${action}] was not found.`);
      return analyzer.analyze(options);
    }
    const security = this.security();
    const targets = {
      policy: [security?.policies, security?.policyRegistry, security],
      capability: [security?.capabilities, security?.capabilityRegistry, security],
      control: [security?.postureEngine, security?.controlCatalog, security],
      posture: [security?.postureEngine, security?.posture, security],
      surface: [security?.surfaceScanner, security?.surface, security],
      audit: [security?.audit, security],
      admission: [security?.admission, security],
      concurrency: [security?.concurrency, security],
      risk: [security?.risk, security],
      threat: [security?.threat, security],
      incident: [security?.incidents, security?.studio, security],
      quarantine: [security?.quarantine, security?.studio, security],
      key: [security?.keys, security?.studio, security],
      cluster: [security?.cluster, security],
      metrics: [security?.metrics, security],
      health: [security?.healthService, security?.health, security],
      flight: [security?.recorder, security],
      attestation: [security?.attestor, security?.studio, security],
    }[domain] || [security];
    const methods = {
      list: ['list', 'all', 'snapshot', 'status'],
      show: ['show', 'get', 'find', 'inspect'],
      status: ['status', 'snapshot', 'health'],
      history: ['history', 'listHistory', 'timeline'],
      graph: ['graph', 'snapshot', 'all'],
      coverage: ['coverage', 'snapshot', 'all'],
      conflicts: ['conflicts', 'validate', 'snapshot'],
      explain: ['explain', 'inspect', 'evaluate'],
      evaluate: ['evaluate', 'decide', 'authorize'],
      trace: ['trace', 'explain'],
      probe: ['probe', 'health', 'snapshot'],
      drift: ['drift', 'compare', 'snapshot'],
      rules: ['rules', 'all', 'snapshot'],
      signals: ['signals', 'snapshot', 'status'],
      timeline: ['timeline', 'history', 'show'],
      evidence: ['evidence', 'snapshot', 'show'],
      verify: ['verify', 'validate', 'status'],
      sinks: ['sinks', 'snapshot', 'status'],
      tail: ['tail', 'recent', 'history'],
      expiry: ['expiry', 'expiring', 'snapshot'],
      strength: ['strength', 'inspect', 'snapshot'],
      duplicates: ['duplicates', 'inspect', 'snapshot'],
      purposes: ['purposes', 'inventory', 'snapshot'],
      reconcile: ['reconcile', 'status'],
      test: ['test', 'evaluate', 'probe'],
    }[action] || [action, 'snapshot', 'status'];
    return redact(await callFirst(targets, methods, options) ?? { ok: false, available: false, domain, action });
  }

  async baseline(id, options = {}) {
    await this.ensureDefinitions();
    return this.baselineComparator.compare(
      this.baselines.require(id),
      options.snapshot || await this.snapshot({ deep: false }),
    );
  }

  async operationsList() {
    await this.ensureDefinitions();
    return this.operations.all().map(withoutClass);
  }
  async operationPlan(id, input = {}, options = {}) {
    await this.ensureDefinitions();
    return this.guard.createPlan(this.operations.require(id), input, options);
  }
  async operationApply(id, plan, options = {}) {
    await this.ensureDefinitions();
    return this.runner.run(this.operations.require(id), plan, options);
  }

  async playbooksList() {
    await this.ensureDefinitions();
    return this.playbooks.all().map(withoutClass);
  }
  async playbookPlan(id, input = {}, options = {}) {
    await this.ensureDefinitions();
    return this.playbookRunner.plan(this.playbooks.require(id), input, options);
  }
  async playbookApply(id, input = {}, options = {}) {
    await this.ensureDefinitions();
    return this.playbookRunner.apply(this.playbooks.require(id), input, options);
  }

  async manifestStatus(options = {}) {
    return this.manifest.verify({
      required: options.required ?? this.settings.manifestRequired,
      expected: options.compareCurrent ? await this.manifest.build() : null,
    });
  }

  async release(options = {}) {
    await this.ensureDefinitions();
    const manifest = await this.manifestStatus({ required: options.requireManifest ?? true, compareCurrent: true });
    const baseline = options.baseline ? await this.baseline(options.baseline) : null;
    const posture = await this.query('posture', 'status');
    const snapshot = await this.snapshot();
    const evidence = this.evidence.build({
      manifest: manifest.manifest,
      baseline,
      posture,
      modules: snapshot.modules,
      incidents: await this.query('incident', 'list'),
    });
    return this.releaseGate.evaluate({
      manifest,
      baseline,
      posture,
      exceptions: this.exceptions.all(),
      evidence,
    });
  }

  async report() {
    const snapshot = await this.snapshot();
    const issues = snapshot.modules.flatMap((entry) => entry.issues || []);
    return this.reportBuilder.build({
      title: 'RawNode Security Operations Studio',
      issues,
      sections: { snapshot },
    });
  }

  async startServer(options = {}) {
    if (!this.server) {
      this.server = new SecurityOperationsStudioServer({
        manager: this,
        host: options.host || this.settings.host,
        port: options.port ?? this.settings.port,
        token: options.token,
      });
    }
    return this.server.start(options);
  }

  async close() {
    await this.server?.close?.();
    this.server = null;
  }
}

export default SecurityOperationsStudio;
