'use strict';

import { randomId, sleep, withTimeout, errorRecord } from '../support/safe.js';
import { SagaDefinition } from './SagaDefinition.js';

export class WorkflowEngine {
  constructor(options = {}) { this.store = options.store; this.clientFactory = options.clientFactory || null; this.events = options.events || null; this.metrics = options.metrics || null; this.definitions = new Map(); this.running = new Map(); this.maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 128); this.retentionMs = Math.max(1, Number(options.retentionMs) || 2_592_000_000); this.stats = { started: 0, completed: 0, failed: 0, compensated: 0, compensationFailed: 0, resumed: 0 }; }
  register(input, options = {}) { const definition = input instanceof SagaDefinition ? input : new SagaDefinition(input.name, input); if (this.definitions.has(definition.name) && options.replace !== true) throw new Error(`Saga '${definition.name}' is already registered.`); this.definitions.set(definition.name, definition); return definition; }
  async start(name, input = {}, options = {}) { if (this.running.size >= this.maxConcurrent) throw Object.assign(new Error('Workflow concurrency limit exceeded.'), { code: 'MICROSERVICE_WORKFLOW_CONCURRENCY', retryable: true }); const definition = this.definitions.get(String(name)); if (!definition) throw Object.assign(new Error(`Saga '${name}' is not registered.`), { code: 'MICROSERVICE_SAGA_MISSING' }); const id = String(options.id || randomId('workflow')); const record = { id, name: definition.name, version: definition.version, state: 'running', input, context: options.context || {}, currentStep: 0, steps: [], result: null, error: null, revision: 0, createdAt: Date.now(), updatedAt: Date.now(), expiresAt: Date.now() + this.retentionMs, correlationId: options.correlationId || null }; await this.store.create(record); this.stats.started++; return await this.execute(definition, record, options); }
  async resume(id, options = {}) { const record = await this.store.get(id); if (!record) throw Object.assign(new Error(`Workflow '${id}' was not found.`), { code: 'MICROSERVICE_WORKFLOW_MISSING' }); const definition = this.definitions.get(record.name); if (!definition) throw Object.assign(new Error(`Saga '${record.name}' is not registered.`), { code: 'MICROSERVICE_SAGA_MISSING' }); if (record.state === 'completed') return record.result; record.state = 'running'; this.stats.resumed++; return await this.execute(definition, record, options); }
  async execute(definition, record, options = {}) {
    if (this.running.has(record.id)) return await this.running.get(record.id);
    const operation = (async () => {
      const completed = record.steps.filter((step) => step.state === 'completed').length; record.currentStep = Math.max(record.currentStep || 0, completed);
      try {
        for (let index = record.currentStep; index < definition.steps.length; index++) {
          const step = definition.steps[index];
          record.steps[index] = { name: step.name, index, state: 'running', attempts: 0, startedAt: Date.now(), completedAt: null, result: null, error: null };
          record.currentStep = index;
          await this.persist(record);
          let result; let lastError;
          for (let attempt = 1; attempt <= step.retries + 1; attempt++) {
            record.steps[index].attempts = attempt;
            try {
              result = await withTimeout((timeoutSignal) => step.execute(
                record.input,
                this.context(record, definition, step, { ...options, signal: timeoutSignal }),
              ), step.timeoutMs, {
                label: `Workflow step ${step.name}`,
                code: 'MICROSERVICE_WORKFLOW_STEP_TIMEOUT',
                signal: options.signal,
              });
              lastError = null;
              break;
            } catch (error) {
              lastError = error;
              record.steps[index].error = errorRecord(error);
              if (attempt <= step.retries) {
                await sleep(step.retryDelayMs * attempt, {
                  signal: options.signal,
                  ref: options.ref !== false,
                });
              }
            }
          }
          if (lastError) throw Object.assign(lastError, { workflowStep: step.name, workflowId: record.id });
          record.steps[index].state = 'completed';
          record.steps[index].result = result;
          record.steps[index].completedAt = Date.now();
          record.currentStep = index + 1;
          await this.persist(record);
        }
        record.state = 'completed'; record.result = record.steps.at(-1)?.result ?? null; record.completedAt = Date.now(); await this.persist(record); this.stats.completed++; emit(this.events, 'microservice:workflow:completed', { id: record.id, name: record.name, correlationId: record.correlationId }); return record.result;
      } catch (error) {
        record.state = 'compensating'; record.error = errorRecord(error); await this.persist(record); const compensation = await this.compensate(definition, record, options);
        record.state = compensation.ok ? 'failed' : 'compensation-failed'; record.failedAt = Date.now(); record.compensation = compensation; await this.persist(record); this.stats.failed++; emit(this.events, 'microservice:workflow:failed', { id: record.id, name: record.name, error: record.error, compensation }); throw error;
      }
    })().finally(() => this.running.delete(record.id));
    this.running.set(record.id, operation); return await operation;
  }
  async compensate(definition, record, options = {}) {
    const failures = [];
    for (let index = Math.min(record.currentStep - 1, definition.steps.length - 1); index >= 0; index--) {
      const step = definition.steps[index];
      if (record.steps[index]?.state !== 'completed' || !step.compensate) continue;
      record.steps[index].compensationState = 'running';
      await this.persist(record);
      try {
        await withTimeout((timeoutSignal) => step.compensate(
          record.steps[index].result,
          record.input,
          this.context(record, definition, step, { ...options, signal: timeoutSignal }),
        ), step.timeoutMs, {
          label: `Workflow compensation ${step.name}`,
          code: 'MICROSERVICE_WORKFLOW_COMPENSATION_TIMEOUT',
          signal: options.signal,
        });
        record.steps[index].compensationState = 'completed';
        record.steps[index].compensatedAt = Date.now();
        this.stats.compensated++;
      } catch (error) {
        record.steps[index].compensationState = 'failed';
        record.steps[index].compensationError = errorRecord(error);
        failures.push({ step: step.name, error: record.steps[index].compensationError });
        this.stats.compensationFailed++;
      }
      await this.persist(record);
    }
    return { ok: failures.length === 0, failures };
  }
  context(record, definition, step, options) { return { workflow: record, definition, step, client: (service) => this.clientFactory?.client?.(service), signal: options.signal, events: this.events, metadata: options.metadata || {} }; }
  async persist(record) { const current = await this.store.update(record.id, record, { expectedRevision: record.revision }); Object.assign(record, current || {}, { revision: current?.revision ?? record.revision + 1, updatedAt: Date.now() }); return record; }
  get(id) { return this.store.get(id); }
  list(options) { return this.store.list(options); }
  snapshot() { return { definitions: [...this.definitions.keys()], running: this.running.size, maxConcurrent: this.maxConcurrent, stats: { ...this.stats }, store: this.store.snapshot?.() || null }; }
  async close() { await Promise.allSettled([...this.running.values()]); this.running.clear(); await this.store.close?.(); }
}
function emit(events, name, payload) { try { if (typeof events?.dispatch === 'function') events.dispatch(name, payload); else events?.emit?.(name, payload); } catch {} }
export default WorkflowEngine;
