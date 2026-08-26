'use strict';

import { deepFreeze, normalizeIdentifier } from '../support/safe.js';
import { ContractViolationError } from '../errors/MicroserviceError.js';

export class SagaDefinition {
  constructor(name, input = {}) {
    this.name = normalizeIdentifier(name, 'Saga name'); this.version = String(input.version || '1.0.0'); this.description = input.description ? String(input.description) : null; this.timeoutMs = Math.max(1, Number(input.timeoutMs) || 300_000); this.maxSteps = Math.max(1, Number(input.maxSteps) || 1_000); this.steps = Object.freeze((input.steps || []).map((step, index) => normalizeStep(step, index))); if (!this.steps.length) throw new ContractViolationError(`Saga '${this.name}' requires at least one step.`, { code: 'MICROSERVICE_SAGA_EMPTY' }); if (this.steps.length > this.maxSteps) throw new ContractViolationError(`Saga '${this.name}' exceeds ${this.maxSteps} steps.`, { code: 'MICROSERVICE_SAGA_STEP_LIMIT' }); this.metadata = deepFreeze({ ...(input.metadata || {}) }); Object.freeze(this);
  }
  toJSON() { return { name: this.name, version: this.version, description: this.description, timeoutMs: this.timeoutMs, maxSteps: this.maxSteps, steps: this.steps.map((step) => ({ ...step, execute: undefined, compensate: undefined })), metadata: this.metadata }; }
}
function normalizeStep(step, index) { if (!step || typeof step.execute !== 'function') throw new ContractViolationError(`Saga step ${index + 1} requires execute().`, { code: 'MICROSERVICE_SAGA_STEP_INVALID' }); return deepFreeze({ name: normalizeIdentifier(step.name || `step-${index + 1}`, 'Saga step'), execute: step.execute, compensate: typeof step.compensate === 'function' ? step.compensate : null, retries: Math.max(0, Number(step.retries) || 0), timeoutMs: Math.max(1, Number(step.timeoutMs) || 30_000), retryDelayMs: Math.max(0, Number(step.retryDelayMs ?? 100)), critical: step.critical !== false, metadata: deepFreeze({ ...(step.metadata || {}) }) }); }
export function defineSaga(name, input = {}) { return new SagaDefinition(name, input); }
export default SagaDefinition;
