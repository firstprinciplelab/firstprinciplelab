'use strict';

const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { ValidationDefinitionRegistry } = require('./registry/ValidationDefinitionRegistry');
const { ValidatorStudioGenerator } = require('./generation/ValidatorStudioGenerator');
const { ValidatorStudioServer } = require('./ValidatorStudioServer');
const {
  ValidationDependencyAnalyzer,
  ValidationCapabilityAnalyzer,
  ValidationSecurityAnalyzer,
  ValidationPerformanceAnalyzer,
} = require('./analysis');
const { cloneSafe, safeError } = require('../platform/support');

function resultJson(result) {
  if (!result) return result;
  if (typeof result.toJSON === 'function') return result.toJSON();
  return cloneSafe(result);
}

class ValidatorStudioManager {
  constructor(options = {}) {
    if (!options.manager) throw new TypeError('ValidatorStudioManager requires ValidatorManager.');
    if (!options.universal) throw new TypeError('ValidatorStudioManager requires UniversalRuntimeLoader.');
    if (!options.manifest) throw new TypeError('ValidatorStudioManager requires ValidatorManifestManager.');
    if (!options.compatibility) throw new TypeError('ValidatorStudioManager requires ValidatorCompatibilityLab.');
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.rootPath || this.app?.basePath || process.cwd());
    this.manager = options.manager;
    this.universal = options.universal;
    this.manifest = options.manifest;
    this.compatibility = options.compatibility;
    this.logger = options.logger || null;
    this.events = options.events || null;
    this.config = normalizeConfig(options.config || {});
    this.registry = options.registry || new ValidationDefinitionRegistry({ root: this.root, ...this.config.discovery });
    this.generator = options.generator || new ValidatorStudioGenerator({ root: this.root, ...this.config.generation });
    this.analyzers = {
      dependencies: new ValidationDependencyAnalyzer(),
      capabilities: new ValidationCapabilityAnalyzer(),
      security: new ValidationSecurityAnalyzer(this.config.security),
      performance: new ValidationPerformanceAnalyzer(this.config.performance),
      ...(options.analyzers || {}),
    };
    this.server = null;
    this.initialized = false;
    this._initializing = null;
    this.closed = false;
    this.history = [];
    this.stats = { validations: 0, analyses: 0, traces: 0, parity: 0, failures: 0, discoveryRuns: 0 };
  }

  async initialize(options = {}) {
    if (this.initialized && options.refresh !== true) return this;
    if (this._initializing) return this._initializing;
    this._initializing = (async () => {
      if (this.config.enabled === false) return this;
      if (this.config.discovery.enabled !== false && (options.discover === true || this.config.discovery.discoverOnInitialize === true)) {
        this.stats.discoveryRuns++;
        await this.registry.discover({ refresh: options.refresh === true, failFast: this.config.discovery.failFast === true });
      }
      this._synchronize({ refresh: options.refresh === true });
      this.initialized = true; this.closed = false;
      return this;
    })().finally(() => { this._initializing = null; });
    return this._initializing;
  }

  _synchronize(options = {}) {
    for (const definition of this.registry.schemas()) {
      const existing = this.manifest.get(definition.id);
      const changed = !existing
        || existing.schema !== definition.schema
        || String(existing.options?.version || '') !== String(definition.version || '');
      if (changed) this.manifest.register(definition.id, definition.schema, {
        version: definition.version,
        description: definition.description,
        metadata: definition.metadata,
        browser: definition.browser,
        replace: Boolean(existing),
      });
    }
    for (const definition of this.registry.rules()) {
      const existing = this.manager.registry.get(definition.id);
      const replace = Boolean(existing && existing.owner === 'application' && (
        options.refresh === true
        || String(existing.version || '') !== String(definition.version || '')
      ));
      if (!existing || replace) {
        const contract = definition.contract || {};
        const raw = typeof definition.rule === 'function' ? { validate: definition.rule } : definition.rule;
        this.manager.registerRule(definition.id, {
          ...raw,
          ...contract,
          version: definition.version,
          owner: 'application',
        }, { duplicate: replace ? 'replace' : undefined });
      }
    }
  }

  registerSchema(id, schema, options = {}) {
    const value = this.registry.registerSchema(id, schema, options);
    this.manifest.register(value.id, value.schema, { ...options, replace: options.replace === true });
    return value;
  }
  registerStory(id, schema, data, options = {}) { return this.registry.registerStory(id, schema, data, options); }
  registerRule(id, definition, options = {}) {
    const value = this.registry.register({ kind: 'validation-rule', id: String(id), version: String(options.version || '1.0.0'), description: String(options.description || ''), rule: definition, contract: cloneSafe(options.contract || {}), tags: Object.freeze([...(options.tags || [])]), source: options.source || null }, options);
    this.manager.registerRule(value.id, { ...(typeof definition === 'function' ? { validate: definition } : definition), ...value.contract, version: value.version, owner: options.owner || 'application' }, options);
    return value;
  }

  schemas() { return this.registry.schemas().map(publicDefinition); }
  stories(schema = null) { return this.registry.stories().filter((story) => !schema || story.schema === schema).map(publicDefinition); }
  rules() { return this.registry.rules().map(publicDefinition); }
  schema(id) { const value = this.registry.schema(id); if (!value) throw Object.assign(new Error(`Validation schema [${id}] is not registered.`), { code: 'VALIDATOR_SCHEMA_NOT_REGISTERED', status: 404 }); return value; }

  async describe(id) {
    await this.initialize();
    const definition = this.schema(id);
    const compiled = this.manager.compile(definition.schema, { schema: { id: definition.id, version: definition.version, description: definition.description } });
    return { ok: true, definition: publicDefinition(definition), compiled: compiled.describe(), analysis: await this.analyze(id) };
  }

  async validate(id, data = {}, context = {}, options = {}) {
    await this.initialize();
    const definition = this.schema(id);
    this.stats.validations++;
    const startedAt = performance.now();
    try {
      let result;
      if (options.runtime === 'universal') result = await this.universal.validateAsync(definition.schema, data, context, { ...options, schema: { id: definition.id, version: definition.version } });
      else result = await this.manager.validateAsync(definition.schema, data, context, { ...options, schema: { id: definition.id, version: definition.version } });
      const output = resultJson(result);
      this._record({ kind: 'validation', schema: id, ok: Boolean(output?.isValid ?? output?.valid), durationMs: performance.now() - startedAt, result: summarizeResult(output) });
      return output;
    } catch (error) {
      this.stats.failures++; this._record({ kind: 'validation', schema: id, ok: false, durationMs: performance.now() - startedAt, error: safeError(error) }); throw error;
    }
  }

  async validateStory(id, options = {}) {
    await this.initialize();
    const story = this.registry.story(id);
    if (!story) throw Object.assign(new Error(`Validation story [${id}] is not registered.`), { code: 'VALIDATOR_STORY_NOT_REGISTERED', status: 404 });
    const result = await this.validate(story.schema, story.data, story.context, options);
    const expectedValid = story.expected?.valid ?? story.expected?.isValid;
    const actualValid = result?.isValid ?? result?.valid;
    return { ok: expectedValid == null || Boolean(expectedValid) === Boolean(actualValid), story: publicDefinition(story), result };
  }

  async analyze(id, options = {}) {
    await this.initialize(); this.stats.analyses++;
    const definition = this.schema(id);
    const compiled = this.manager.compile(definition.schema, { schema: { id: definition.id, version: definition.version, description: definition.description } });
    const manifest = this.manifest.compiler.compileSchema(definition.id, definition.schema, { target: options.target || 'browser', metadata: definition.metadata, version: definition.version, description: definition.description });
    const reports = {
      dependencies: this.analyzers.dependencies.analyze(compiled),
      capabilities: this.analyzers.capabilities.analyze(compiled),
      security: { compiled: this.analyzers.security.analyzeCompiled(compiled), manifest: this.analyzers.security.analyzeManifest(manifest) },
      performance: this.analyzers.performance.analyze(compiled, this.manager),
    };
    const issues = [
      ...(reports.dependencies.issues || []),
      ...(reports.security.compiled.issues || []),
      ...(reports.security.manifest.issues || []),
      ...(reports.performance.issues || []),
    ];
    return { ok: !issues.some((issue) => issue.severity === 'error'), schema: definition.id, buildId: manifest.buildId, reports, issues };
  }

  async parity(id, data = {}, context = {}, options = {}) {
    await this.initialize(); this.stats.parity++;
    const definition = this.schema(id);
    const current = await this.manager.validateAsync(definition.schema, cloneSafe(data), context, options);
    const universal = await this.universal.validateAsync(definition.schema, cloneSafe(data), context, { ...options, target: 'node', authority: 'authoritative' });
    const left = normalizeParity(current); const right = normalizeParity(universal);
    const differences = diffParity(left, right);
    return { ok: differences.length === 0, schema: id, current: left, universal: right, differences };
  }

  async trace(id, data = {}, context = {}, options = {}) {
    this.stats.traces++;
    const startedAt = performance.now();
    const analysis = await this.analyze(id, options);
    const result = await this.validate(id, data, { ...context, meta: { ...(context.meta || {}), trace: true } }, options);
    const trace = { ok: true, id: `trace-${Date.now()}-${this.stats.traces}`, schema: id, startedAt: new Date().toISOString(), durationMs: performance.now() - startedAt, analysis, result };
    this._record({ kind: 'trace', schema: id, ok: Boolean(result?.isValid ?? result?.valid), durationMs: trace.durationMs, traceId: trace.id });
    return trace;
  }

  buildManifest(options = {}) { this._synchronize(); return this.manifest.build(options); }
  async writeManifest(options = {}) { this._synchronize(); return await this.manifest.write(null, options); }
  verifyManifest(options = {}) { this._synchronize(); return this.manifest.verify(options); }
  diffManifest(options = {}) { this._synchronize(); return this.manifest.diff(options); }

  async doctor(options = {}) {
    await this.initialize(options);
    this._synchronize();
    const checks = [];
    const push = (code, ok, details = null, severity = 'error') => checks.push({ code, ok: ok === true, severity, details });
    const health = this.manager.healthSnapshot?.() || { ok: true };
    push('VALIDATOR_RUNTIME_HEALTH', health.ok !== false, health);
    const surface = this.compatibility.surface(options);
    push('VALIDATOR_PUBLIC_SURFACE', surface.ok === true, surface);
    const behavior = await this.compatibility.compareBehavior({ required: options.requireBehavior === true }).catch((error) => ({ ok: false, error: safeError(error) }));
    push('VALIDATOR_BEHAVIOR_BASELINE', behavior.ok === true, { missing: behavior.missing, comparison: behavior.comparison, error: behavior.error }, behavior.missing ? 'warning' : 'error');
    let manifest = { ok: true, skipped: true };
    if (this.registry.schemas().length) manifest = await this.manifest.verify({ required: options.requireManifest === true, compareCurrent: options.compareManifest === true });
    push('VALIDATOR_MANIFEST', manifest.ok === true, manifest, manifest.missing ? 'warning' : 'error');
    const discovery = { ok: !this.registry.issues.some((issue) => issue.severity === 'error'), issues: this.registry.issues };
    push('VALIDATOR_STUDIO_DISCOVERY', discovery.ok, discovery);
    const errors = checks.filter((check) => !check.ok && check.severity === 'error');
    const warnings = checks.filter((check) => !check.ok && check.severity !== 'error');
    return { ok: errors.length === 0, checkedAt: new Date().toISOString(), summary: { total: checks.length, passed: checks.length - errors.length - warnings.length, failed: errors.length, warnings: warnings.length }, checks, snapshot: options.includeSnapshot === true ? this.snapshot() : undefined };
  }

  async startServer(options = {}) {
    await this.initialize({ discover: options.discover !== false });
    if (!this.server) this.server = new ValidatorStudioServer({ studio: this, ...this.config.server, ...options });
    return await this.server.start(options);
  }

  _record(entry) {
    if (this.config.historyLimit <= 0) return;
    this.history.push({ at: new Date().toISOString(), ...cloneSafe(entry) });
    if (this.history.length > this.config.historyLimit) this.history.splice(0, this.history.length - this.config.historyLimit);
    try { this.events?.emit?.('validator:studio:recorded', this.history.at(-1)); } catch {}
  }

  snapshot() {
    return {
      initialized: this.initialized, closed: this.closed, root: this.root,
      registry: this.registry.snapshot(), manifest: this.manifest.snapshot(),
      compatibility: this.compatibility.snapshot(), runtime: this.manager.healthSnapshot?.() || null,
      universal: this.universal.snapshot?.() || null, server: this.server?.snapshot?.() || null,
      history: cloneSafe(this.history), stats: { ...this.stats }, config: publicConfig(this.config),
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.server?.close?.(); this.server = null;
  }
}

function publicDefinition(value) { return { kind: value.kind, id: value.id, version: value.version || null, description: value.description || '', schema: value.kind === 'validation-story' ? value.schema : undefined, tags: [...(value.tags || [])], targets: value.targets ? [...value.targets] : undefined, browser: value.browser ? cloneSafe(value.browser) : undefined, metadata: value.metadata ? cloneSafe(value.metadata) : undefined }; }
function summarizeResult(result) { return { isValid: result?.isValid ?? result?.valid ?? null, issueCount: result?.issues?.length ?? result?.errors?.count ?? null, pending: result?.pending ?? null, authority: result?.authority ?? null, schemaId: result?.schemaId ?? null }; }
function normalizeParity(result) { const value = resultJson(result); return { valid: Boolean(value?.isValid ?? value?.valid), issues: (value?.issues || []).map((issue) => ({ path: issue.pathString || issue.path || issue.field || '', rule: issue.rule || null, code: issue.code || null, severity: issue.severity || 'error' })).sort((a, b) => `${a.path}:${a.code}`.localeCompare(`${b.path}:${b.code}`)), data: cloneSafe(value?.validatedData ?? value?.data ?? {}) }; }
function diffParity(left, right) { const differences = []; if (left.valid !== right.valid) differences.push({ path: 'valid', current: left.valid, universal: right.valid }); if (JSON.stringify(left.issues) !== JSON.stringify(right.issues)) differences.push({ path: 'issues', current: left.issues, universal: right.issues }); if (left.valid && right.valid && JSON.stringify(left.data) !== JSON.stringify(right.data)) differences.push({ path: 'data', current: left.data, universal: right.data }); return differences; }
function normalizeConfig(input) { return { enabled: input.enabled !== false, historyLimit: Math.max(0, Number(input.historyLimit ?? 500)), discovery: { enabled: input.discovery?.enabled !== false, discoverOnInitialize: input.discovery?.discoverOnInitialize === true, failFast: input.discovery?.failFast === true, paths: input.discovery?.paths, recursive: input.discovery?.recursive !== false, maxDefinitions: input.discovery?.maxDefinitions || 10_000, maxFiles: input.discovery?.maxFiles || 30_000 }, generation: { ...(input.generation || {}) }, security: { ...(input.security || {}) }, performance: { ...(input.performance || {}) }, server: { host: input.server?.host || '127.0.0.1', port: Number(input.server?.port) || 0, maxBodyBytes: input.server?.maxBodyBytes || 2 * 1024 * 1024, requestTimeoutMs: input.server?.requestTimeoutMs || 15_000, maxConcurrent: input.server?.maxConcurrent || 32 } }; }
function publicConfig(config) { return { ...cloneSafe(config), server: { ...cloneSafe(config.server), token: undefined } }; }

module.exports = { ValidatorStudioManager, normalizeParity, diffParity };
