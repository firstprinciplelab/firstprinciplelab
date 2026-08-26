'use strict';

import {
  errorRecord,
  randomId,
  sleep,
  versionsCompatible,
  withTimeout,
} from '../support/safe.js';
import { SagaDefinition } from './SagaDefinition.js';

const TERMINAL_STATES = new Set(['completed', 'failed', 'compensation-failed', 'cancelled']);

export class WorkflowEngine {
  constructor(options = {}) {
    this.store = options.store;
    this.clientFactory = options.clientFactory || null;
    this.events = options.events || null;
    this.metrics = options.metrics || null;
    this.definitions = new Map();
    this.running = new Map();
    this.controllers = new Map();
    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 128);
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 2_592_000_000);
    this.owner = String(options.owner || `workflow-${process.pid}-${randomId('worker')}`);
    this.leaseTtlMs = Math.max(1_000, Number(options.leaseTtlMs) || 30_000);
    this.renewEveryMs = Math.max(250, Number(options.renewEveryMs) || 10_000);
    this.closeTimeoutMs = Math.max(0, Number(options.closeTimeoutMs) || 10_000);
    this.recovery = {
      enabled: options.recovery?.enabled === true,
      scanEveryMs: Math.max(250, Number(options.recovery?.scanEveryMs) || 5_000),
      batchSize: Math.max(1, Number(options.recovery?.batchSize) || 50),
    };
    this.recoveryTimer = null;
    this.recovering = false;
    this.closed = false;
    this.stats = {
      started: 0,
      completed: 0,
      failed: 0,
      compensated: 0,
      compensationFailed: 0,
      resumed: 0,
      claims: 0,
      claimRejected: 0,
      leaseRenewals: 0,
      leaseLosses: 0,
      recovered: 0,
      recoveryFailures: 0,
      workflowTimeouts: 0,
    };
  }

  register(input, options = {}) {
    const definition = input instanceof SagaDefinition
      ? input
      : new SagaDefinition(input.name, input);
    if (this.definitions.has(definition.name) && options.replace !== true) {
      throw new Error(`Saga '${definition.name}' is already registered.`);
    }
    this.definitions.set(definition.name, definition);
    return definition;
  }

  activate() {
    if (this.closed || !this.recovery.enabled || this.recoveryTimer) return this;
    this.scheduleRecovery(0);
    return this;
  }

  scheduleRecovery(delay = this.recovery.scanEveryMs) {
    if (this.closed || !this.recovery.enabled) return;
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = setTimeout(async () => {
      this.recoveryTimer = null;
      try { await this.recoverNow(); }
      finally { this.scheduleRecovery(); }
    }, Math.max(0, delay));
    this.recoveryTimer.unref?.();
  }

  async start(name, input = {}, options = {}) {
    this.assertOpen();
    this.assertCapacity();
    const definition = this.definition(name);
    const id = String(options.id || randomId('workflow'));
    const now = Date.now();
    const deadlineAt = Number(
      options.deadlineAt
      || now + Number(options.timeoutMs || definition.timeoutMs),
    );
    const record = {
      id,
      name: definition.name,
      version: definition.version,
      state: 'running',
      input,
      context: options.context || {},
      currentStep: 0,
      steps: [],
      result: null,
      error: null,
      revision: 0,
      fencingToken: 0,
      leaseOwner: null,
      leaseUntil: null,
      deadlineAt,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + this.retentionMs,
      correlationId: options.correlationId || null,
    };
    const created = await this.store.create(record);
    this.stats.started++;
    return await this.execute(definition, created, options);
  }

  async resume(id, options = {}) {
    this.assertOpen();
    const record = await this.store.get(id);
    if (!record) throw workflowMissing(id);
    const definition = this.definition(record.name);
    this.assertDefinitionVersion(record, definition, options);
    if (record.state === 'completed') return record.result;
    if (TERMINAL_STATES.has(record.state) && options.force !== true) {
      throw Object.assign(new Error(`Workflow '${record.id}' is already terminal (${record.state}).`), {
        code: 'MICROSERVICE_WORKFLOW_TERMINAL',
        details: { id: record.id, state: record.state },
      });
    }
    this.stats.resumed++;
    return await this.execute(definition, record, options);
  }

  async execute(definition, inputRecord, options = {}) {
    if (this.running.has(inputRecord.id)) return await this.running.get(inputRecord.id);
    this.assertCapacity();

    const operation = this.executeWithClaim(definition, inputRecord, options)
      .finally(() => {
        this.running.delete(inputRecord.id);
        this.controllers.delete(inputRecord.id);
      });
    this.running.set(inputRecord.id, operation);
    return await operation;
  }

  async executeWithClaim(definition, inputRecord, options = {}) {
    let record = inputRecord;
    if (typeof this.store.claim === 'function') {
      record = await this.store.claim(record.id, this.owner, {
        ttlMs: this.leaseTtlMs,
      });
      if (!record) {
        this.stats.claimRejected++;
        throw Object.assign(new Error(`Workflow '${inputRecord.id}' is owned by another worker.`), {
          code: 'MICROSERVICE_WORKFLOW_ALREADY_CLAIMED',
          retryable: true,
          details: { id: inputRecord.id },
        });
      }
      this.stats.claims++;
    }

    const lease = this.startLease(record, options.signal);
    this.controllers.set(record.id, lease.controller);
    const remainingMs = Math.max(
      0,
      Number(record.deadlineAt || Date.now() + definition.timeoutMs) - Date.now(),
    );
    const workflowController = new AbortController();
    const propagateLeaseAbort = () => workflowController.abort(lease.signal.reason);
    let workflowTimer = null;
    let workflowTimedOut = false;
    if (lease.signal.aborted) workflowController.abort(lease.signal.reason);
    else lease.signal.addEventListener('abort', propagateLeaseAbort, { once: true });

    try {
      if (remainingMs <= 0) throw workflowTimeout(record, definition);
      workflowTimer = setTimeout(() => {
        workflowTimedOut = true;
        workflowController.abort(workflowTimeout(record, definition));
      }, remainingMs);
      // The timer is foreground work: a caller awaiting this workflow must keep
      // the process alive until the workflow reaches a persisted terminal state.
      const result = await this.runClaimed(definition, record, {
        ...options,
        signal: workflowController.signal,
        lease,
      });
      if (workflowTimedOut) throw workflowController.signal.reason;
      return result;
    } catch (error) {
      const reason = workflowController.signal.reason;
      const timeout = error?.code === 'MICROSERVICE_WORKFLOW_TIMEOUT'
        ? error
        : reason?.code === 'MICROSERVICE_WORKFLOW_TIMEOUT'
          ? reason
          : null;
      if (timeout) {
        this.stats.workflowTimeouts++;
        throw timeout;
      }
      throw error;
    } finally {
      if (workflowTimer) clearTimeout(workflowTimer);
      lease.signal.removeEventListener?.('abort', propagateLeaseAbort);
      lease.close();
      if (typeof this.store.releaseClaim === 'function') {
        try {
          await this.store.releaseClaim(
            record.id,
            this.owner,
            record.fencingToken,
          );
        } catch {}
      }
    }
  }

  startLease(record, parentSignal = null) {
    const controller = new AbortController();
    let timer = null;
    let lost = null;
    const onAbort = () => controller.abort(parentSignal.reason);
    if (parentSignal?.aborted) controller.abort(parentSignal.reason);
    else parentSignal?.addEventListener?.('abort', onAbort, { once: true });

    const lease = {
      controller,
      signal: controller.signal,
      assertOwned: () => {
        if (lost) throw lost;
        if (controller.signal.aborted) {
          throw controller.signal.reason || workflowLeaseLost(record.id);
        }
      },
      close: () => {
        if (timer) clearTimeout(timer);
        timer = null;
        parentSignal?.removeEventListener?.('abort', onAbort);
      },
    };

    if (typeof this.store.renewClaim !== 'function' || !record.leaseOwner) return lease;

    const renew = async () => {
      timer = null;
      if (this.closed || controller.signal.aborted) return;
      try {
        const ok = await this.store.renewClaim(
          record.id,
          this.owner,
          record.fencingToken,
          { ttlMs: this.leaseTtlMs },
        );
        if (!ok) throw workflowLeaseLost(record.id);
        this.stats.leaseRenewals++;
      } catch (error) {
        lost = error?.code === 'MICROSERVICE_WORKFLOW_LEASE_LOST'
          ? error
          : workflowLeaseLost(record.id, error);
        this.stats.leaseLosses++;
        controller.abort(lost);
        emit(this.events, 'microservice:workflow:lease-lost', {
          id: record.id,
          name: record.name,
          owner: this.owner,
          fencingToken: record.fencingToken,
          error: errorRecord(lost),
        });
        return;
      }
      timer = setTimeout(renew, this.renewEveryMs);
      timer.unref?.();
    };
    timer = setTimeout(renew, this.renewEveryMs);
    timer.unref?.();
    return lease;
  }

  async runClaimed(definition, record, options = {}) {
    const lease = options.lease;
    try {
      lease?.assertOwned();
      if (record.state === 'compensating') {
        return await this.resumeCompensation(definition, record, options);
      }

      record.state = 'running';
      const firstIncomplete = record.steps.findIndex((step) => step?.state !== 'completed');
      const completed = record.steps.filter((step) => step?.state === 'completed').length;
      record.currentStep = firstIncomplete === -1 ? completed : firstIncomplete;

      for (let index = record.currentStep; index < definition.steps.length; index++) {
        lease?.assertOwned();
        const step = definition.steps[index];
        const previous = record.steps[index] || {};
        const stepRecord = {
          name: step.name,
          index,
          state: 'running',
          attempts: Number(previous.attempts || 0),
          recoveries: Number(previous.recoveries || 0) + (options.recovery ? 1 : 0),
          startedAt: previous.startedAt || Date.now(),
          completedAt: null,
          result: previous.result ?? null,
          error: null,
          compensationState: previous.compensationState || null,
        };
        record.steps[index] = stepRecord;
        record.currentStep = index;
        await this.persist(record, lease);

        let result;
        let lastError = null;
        const maxAttempts = step.retries + 1;
        for (let attempt = stepRecord.attempts + 1; attempt <= maxAttempts; attempt++) {
          lease?.assertOwned();
          stepRecord.attempts = attempt;
          await this.persist(record, lease);
          try {
            result = await withTimeout(
              (timeoutSignal) => step.execute(
                record.input,
                this.context(record, definition, step, {
                  ...options,
                  signal: timeoutSignal,
                }),
              ),
              step.timeoutMs,
              {
                label: `Workflow step ${step.name}`,
                code: 'MICROSERVICE_WORKFLOW_STEP_TIMEOUT',
                signal: options.signal,
              },
            );
            lease?.assertOwned();
            lastError = null;
            break;
          } catch (error) {
            if (isLeaseLoss(error, lease)) throw error;
            lastError = error;
            stepRecord.error = errorRecord(error);
            await this.persist(record, lease);
            if (attempt < maxAttempts) {
              await sleep(step.retryDelayMs * attempt, {
                signal: options.signal,
                ref: options.ref !== false,
              });
            }
          }
        }

        if (lastError) {
          throw Object.assign(lastError, {
            workflowStep: step.name,
            workflowId: record.id,
          });
        }

        stepRecord.state = 'completed';
        stepRecord.result = result;
        stepRecord.error = null;
        stepRecord.completedAt = Date.now();
        record.currentStep = index + 1;
        await this.persist(record, lease);
      }

      lease?.assertOwned();
      record.state = 'completed';
      record.result = record.steps.at(-1)?.result ?? null;
      record.completedAt = Date.now();
      await this.persist(record, lease);
      this.stats.completed++;
      emit(this.events, 'microservice:workflow:completed', {
        id: record.id,
        name: record.name,
        correlationId: record.correlationId,
        fencingToken: record.fencingToken,
      });
      return record.result;
    } catch (error) {
      if (isLeaseLoss(error, lease)) throw error;

      record.state = 'compensating';
      record.error = errorRecord(error);
      await this.persist(record, lease);
      const compensation = await this.compensate(definition, record, options);
      record.state = compensation.ok ? 'failed' : 'compensation-failed';
      record.failedAt = Date.now();
      record.compensation = compensation;
      await this.persist(record, lease);
      this.stats.failed++;
      emit(this.events, 'microservice:workflow:failed', {
        id: record.id,
        name: record.name,
        error: record.error,
        compensation,
        fencingToken: record.fencingToken,
      });
      throw error;
    }
  }

  async resumeCompensation(definition, record, options = {}) {
    const compensation = await this.compensate(definition, record, options);
    record.state = compensation.ok ? 'failed' : 'compensation-failed';
    record.failedAt ||= Date.now();
    record.compensation = compensation;
    await this.persist(record, options.lease);
    this.stats.failed++;
    return {
      id: record.id,
      state: record.state,
      recovered: true,
      compensation,
      error: record.error,
    };
  }

  async compensate(definition, record, options = {}) {
    const failures = [];
    const lease = options.lease;
    for (
      let index = Math.min(record.currentStep - 1, definition.steps.length - 1);
      index >= 0;
      index--
    ) {
      lease?.assertOwned();
      const step = definition.steps[index];
      if (record.steps[index]?.state !== 'completed' || !step.compensate) continue;
      if (record.steps[index].compensationState === 'completed') continue;

      record.steps[index].compensationState = 'running';
      await this.persist(record, lease);
      try {
        await withTimeout(
          (timeoutSignal) => step.compensate(
            record.steps[index].result,
            record.input,
            this.context(record, definition, step, {
              ...options,
              signal: timeoutSignal,
            }),
          ),
          step.timeoutMs,
          {
            label: `Workflow compensation ${step.name}`,
            code: 'MICROSERVICE_WORKFLOW_COMPENSATION_TIMEOUT',
            signal: options.signal,
          },
        );
        lease?.assertOwned();
        record.steps[index].compensationState = 'completed';
        record.steps[index].compensatedAt = Date.now();
        this.stats.compensated++;
      } catch (error) {
        if (isLeaseLoss(error, lease)) throw error;
        record.steps[index].compensationState = 'failed';
        record.steps[index].compensationError = errorRecord(error);
        failures.push({
          step: step.name,
          error: record.steps[index].compensationError,
        });
        this.stats.compensationFailed++;
      }
      await this.persist(record, lease);
    }
    return { ok: failures.length === 0, failures };
  }

  context(record, definition, step, options) {
    return {
      workflow: record,
      definition,
      step,
      client: (service) => this.clientFactory?.client?.(service),
      signal: options.signal,
      events: this.events,
      metadata: options.metadata || {},
      owner: this.owner,
      fencingToken: record.fencingToken || null,
      correlationId: record.correlationId || null,
      deadlineAt: record.deadlineAt || null,
      idempotencyKey: (suffix = step.name) => `${record.id}:${step.name}:${String(suffix)}`,
    };
  }

  async persist(record, lease = null) {
    lease?.assertOwned();
    const current = await this.store.update(record.id, record, {
      expectedRevision: record.revision,
      owner: record.leaseOwner ? this.owner : undefined,
      fencingToken: record.leaseOwner ? record.fencingToken : undefined,
    });
    if (!current) throw workflowMissing(record.id);
    // The caller owns the mutable in-memory workflow aggregate while this
    // worker holds the fencing token. Replacing nested arrays with the store's
    // cloned response would invalidate active step references and could cause a
    // just-completed step to appear unfinished during compensation. Only copy
    // persistence-controlled fields back into the aggregate.
    record.revision = Number(current.revision);
    record.updatedAt = Number(current.updatedAt || Date.now());
    record.leaseOwner = current.leaseOwner ?? record.leaseOwner ?? null;
    record.leaseUntil = current.leaseUntil ?? record.leaseUntil ?? null;
    record.fencingToken = Number(current.fencingToken ?? record.fencingToken ?? 0);
    lease?.assertOwned();
    return record;
  }

  async recoverNow(options = {}) {
    if (
      this.closed
      || this.recovering
      || typeof this.store.recoverable !== 'function'
    ) return { recovered: 0, failed: 0, skipped: true };

    this.recovering = true;
    let recovered = 0;
    let failed = 0;
    try {
      const records = await this.store.recoverable({
        limit: options.limit || this.recovery.batchSize,
        states: ['running', 'compensating'],
      });
      const jobs = [];
      for (const record of records) {
        if (this.running.size + jobs.length >= this.maxConcurrent) break;
        const definition = this.definitions.get(record.name);
        if (!definition) {
          failed++;
          this.stats.recoveryFailures++;
          emit(this.events, 'microservice:workflow:recovery-failed', {
            id: record.id,
            name: record.name,
            code: 'MICROSERVICE_SAGA_MISSING',
          });
          continue;
        }
        jobs.push(this.execute(definition, record, {
          recovery: true,
          metadata: { recovery: true },
        }).then(() => {
          recovered++;
          this.stats.recovered++;
        }).catch((error) => {
          if (error?.code !== 'MICROSERVICE_WORKFLOW_ALREADY_CLAIMED') {
            failed++;
            this.stats.recoveryFailures++;
          }
        }));
      }
      await Promise.allSettled(jobs);
      return { recovered, failed, scanned: records.length };
    } finally {
      this.recovering = false;
    }
  }

  definition(name) {
    const definition = this.definitions.get(String(name));
    if (!definition) {
      throw Object.assign(new Error(`Saga '${name}' is not registered.`), {
        code: 'MICROSERVICE_SAGA_MISSING',
      });
    }
    return definition;
  }

  assertDefinitionVersion(record, definition, options = {}) {
    if (record.version === definition.version || options.allowVersionMismatch === true) return;
    const policy = options.versionPolicy || 'exact';
    if (versionsCompatible(record.version, definition.version, policy)) return;
    throw Object.assign(
      new Error(`Workflow '${record.id}' was created with saga ${record.version}, but ${definition.version} is registered.`),
      {
        code: 'MICROSERVICE_WORKFLOW_VERSION_MISMATCH',
        details: {
          id: record.id,
          expected: record.version,
          actual: definition.version,
          policy,
        },
      },
    );
  }

  assertCapacity() {
    if (this.running.size < this.maxConcurrent) return;
    throw Object.assign(new Error('Workflow concurrency limit exceeded.'), {
      code: 'MICROSERVICE_WORKFLOW_CONCURRENCY',
      retryable: true,
    });
  }

  assertOpen() {
    if (!this.closed) return;
    throw Object.assign(new Error('Workflow engine is closed.'), {
      code: 'MICROSERVICE_WORKFLOW_ENGINE_CLOSED',
    });
  }

  get(id) { return this.store.get(id); }
  list(options) { return this.store.list(options); }

  snapshot() {
    return {
      definitions: [...this.definitions.keys()],
      running: this.running.size,
      owner: this.owner,
      maxConcurrent: this.maxConcurrent,
      leaseTtlMs: this.leaseTtlMs,
      renewEveryMs: this.renewEveryMs,
      recovery: {
        ...this.recovery,
        active: Boolean(this.recoveryTimer),
        recovering: this.recovering,
      },
      stats: { ...this.stats },
      store: this.store.snapshot?.() || null,
    };
  }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = null;
    const error = Object.assign(new Error('Workflow engine is closing.'), {
      code: 'MICROSERVICE_WORKFLOW_ENGINE_CLOSING',
      retryable: true,
    });
    for (const controller of this.controllers.values()) controller.abort(error);

    const timeoutMs = Number(options.timeoutMs ?? this.closeTimeoutMs);
    try {
      await withTimeout(
        () => Promise.allSettled([...this.running.values()]),
        timeoutMs,
        {
          label: 'Workflow shutdown',
          code: 'MICROSERVICE_WORKFLOW_SHUTDOWN_TIMEOUT',
        },
      );
    } finally {
      this.running.clear();
      this.controllers.clear();
      await this.store.close?.();
    }
  }
}

function isLeaseLoss(error, lease) {
  return error?.code === 'MICROSERVICE_WORKFLOW_LEASE_LOST'
    || lease?.signal?.reason?.code === 'MICROSERVICE_WORKFLOW_LEASE_LOST';
}
function workflowMissing(id) {
  return Object.assign(new Error(`Workflow '${id}' was not found.`), {
    code: 'MICROSERVICE_WORKFLOW_MISSING',
  });
}
function workflowLeaseLost(id, cause = null) {
  return Object.assign(new Error(`Workflow '${id}' ownership lease was lost.`), {
    code: 'MICROSERVICE_WORKFLOW_LEASE_LOST',
    retryable: true,
    cause,
    details: { id },
  });
}
function workflowTimeout(record, definition) {
  return Object.assign(
    new Error(`Workflow '${record.id}' exceeded the ${definition.timeoutMs}ms saga deadline.`),
    {
      code: 'MICROSERVICE_WORKFLOW_TIMEOUT',
      retryable: true,
      details: { id: record.id, deadlineAt: record.deadlineAt },
    },
  );
}
function emit(events, name, payload) {
  try {
    if (typeof events?.dispatch === 'function') events.dispatch(name, payload);
    else events?.emit?.(name, payload);
  } catch {}
}

export default WorkflowEngine;
