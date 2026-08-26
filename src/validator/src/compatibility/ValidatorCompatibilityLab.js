'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { CompatibilityProbe } = require('../enterprise/compatibility/CompatibilityProbe');
const { BehavioralContractManifest } = require('./BehavioralContractManifest');
const { DifferentialValidationRunner } = require('./DifferentialValidationRunner');
const { safeError } = require('../platform/support');

class ValidatorCompatibilityLab {
  constructor(options = {}) {
    if (!options.api) throw new TypeError('ValidatorCompatibilityLab requires validator API.');
    if (!options.manager) throw new TypeError('ValidatorCompatibilityLab requires ValidatorManager.');
    if (!options.universal) throw new TypeError('ValidatorCompatibilityLab requires UniversalRuntimeLoader.');
    this.api = options.api; this.manager = options.manager; this.universal = options.universal;
    this.root = path.resolve(options.root || process.cwd());
    this.baselineFile = path.resolve(options.baselineFile || path.join(__dirname, 'v2-behavior-manifest.json'));
    this.behavior = options.behavior || new BehavioralContractManifest({ api: this.api, corpus: options.corpus });
    this.differential = options.differential || new DifferentialValidationRunner({ manager: this.manager, universal: this.universal, corpus: options.corpus });
    this.stats = { surfaceRuns: 0, behaviorRuns: 0, parityRuns: 0, failures: 0 };
  }
  surface(options = {}) { this.stats.surfaceRuns++; try { return new CompatibilityProbe(this.api, options.expected).compare(); } catch (error) { this.stats.failures++; return { ok: false, error: safeError(error) }; } }
  async captureBehavior(options = {}) { this.stats.behaviorRuns++; try { return await this.behavior.capture(options); } catch (error) { this.stats.failures++; throw error; } }
  async loadBaseline(file = this.baselineFile) { try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error?.code === 'ENOENT') return null; throw error; } }
  async compareBehavior(options = {}) { const expected = options.expected || await this.loadBaseline(options.file); const current = options.current || await this.captureBehavior(options); if (!expected) return { ok: options.required !== true, missing: true, current, expected: null, comparison: null }; return { ok: this.behavior.compare(current, expected).ok, missing: false, current: options.includeManifests ? current : undefined, expected: options.includeManifests ? expected : undefined, comparison: this.behavior.compare(current, expected) }; }
  async writeBaseline(file = this.baselineFile, options = {}) { const manifest = options.manifest || await this.captureBehavior(options); return await this.behavior.write(file, manifest); }
  async parity(options = {}) { this.stats.parityRuns++; try { return await this.differential.run(options); } catch (error) { this.stats.failures++; throw error; } }
  async doctor(options = {}) {
    const surface = this.surface(options);
    const behavior = await this.compareBehavior({ ...options, required: options.requireBehavior === true }).catch((error) => ({ ok: false, error: safeError(error) }));
    const parity = options.parity === false ? { ok: true, skipped: true } : await this.parity(options).catch((error) => ({ ok: false, error: safeError(error) }));
    return { ok: surface.ok && behavior.ok && parity.ok, surface, behavior: { ...behavior, current: undefined, expected: undefined }, parity, stats: { ...this.stats } };
  }
  snapshot() { return { baselineFile: this.baselineFile, stats: { ...this.stats }, universal: this.universal.snapshot?.() || null }; }
}
module.exports = { ValidatorCompatibilityLab };
