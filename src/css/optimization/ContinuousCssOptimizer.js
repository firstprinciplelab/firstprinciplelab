'use strict';
import { CssTelemetryIngestor } from './CssTelemetryIngestor.js';
import { CssBundleTopologyPlanner } from './CssBundleTopologyPlanner.js';
import { CssOptimizationCandidate } from './CssOptimizationCandidate.js';
import { CssOptimizationValidator } from './CssOptimizationValidator.js';
import { CssCanaryRelease } from './CssCanaryRelease.js';
import { CssRollbackController } from './CssRollbackController.js';
import { deepFreeze } from '../intelligence/support.js';
export class ContinuousCssOptimizer { constructor(options = {}) { this.manager = options.manager; this.telemetry = options.telemetry || new CssTelemetryIngestor(options.telemetryOptions); this.topology = options.topology || new CssBundleTopologyPlanner(options.topologyOptions); this.validator = options.validator || new CssOptimizationValidator({ visualContracts: options.visualContracts, ...options.validatorOptions }); this.rollbackController = options.rollback || new CssRollbackController(options.rollbackOptions); this.candidates = new Map(); this.canaries = new Map(); }
  ingest(sample) { return this.telemetry.ingest(sample); }
  candidate(options = {}) { const topology = this.topology.plan(this.telemetry, this.manager?.sheets?.() || [], options); const candidate = new CssOptimizationCandidate({ baseBuildId: options.baseBuildId || this.manager?.manifest?.().buildId, topology, metrics: this.telemetry.snapshot(), expected: options.expected }); this.candidates.set(candidate.id, candidate); return candidate; }
  async validate(id, context = {}) { const candidate = this._candidate(id); return this.validator.validate(candidate, context); }
  async canary(id, options = {}) { const candidate = this._candidate(id); const validation = await this.validator.validate(candidate, options); if (!validation.ok) throw Object.assign(new Error('CSS optimization candidate validation failed.'), { code: 'CSS_OPTIMIZATION_VALIDATION_FAILED', validation }); const canary = new CssCanaryRelease({ candidateId: candidate.id, percentage: options.percentage, baseline: options.baseline }); this.canaries.set(canary.id, canary); return deepFreeze({ candidate, canary: canary.snapshot(), validation }); }
  observe(canaryId, sample) { const canary = this.canaries.get(String(canaryId)); if (!canary) return false; return canary.observe(sample); }
  evaluate(canaryId, options = {}) { const canary = this.canaries.get(String(canaryId)); if (!canary) throw Object.assign(new Error('CSS canary release not found.'), { code: 'CSS_CANARY_MISSING' }); return canary.evaluate(options); }
  promote(canaryId, options = {}) { const canary = this.canaries.get(String(canaryId)); if (!canary) throw Object.assign(new Error('CSS canary release not found.'), { code: 'CSS_CANARY_MISSING' }); const evaluation = canary.evaluate(options); if (!evaluation.ok) throw Object.assign(new Error('CSS canary did not meet promotion policy.'), { code: 'CSS_CANARY_PROMOTION_DENIED', evaluation }); return deepFreeze({ canary: canary.promote(), evaluation }); }
  async rollback(canaryId, options = {}) { const canary = this.canaries.get(String(canaryId)); if (!canary) return null; const candidate = this._candidate(canary.candidateId); canary.rollback(); return deepFreeze({ canary: canary.snapshot(), rollback: await this.rollbackController.rollback(candidate, options) }); }
  snapshot() { return deepFreeze({ telemetry: this.telemetry.snapshot(), candidates: [...this.candidates.values()], canaries: [...this.canaries.values()].map((canary) => canary.snapshot()), rollback: this.rollbackController.snapshot() }); }
  _candidate(id) { const candidate = this.candidates.get(String(id)); if (!candidate) throw Object.assign(new Error('CSS optimization candidate not found.'), { code: 'CSS_OPTIMIZATION_CANDIDATE_MISSING' }); return candidate; }
}
export default ContinuousCssOptimizer;
