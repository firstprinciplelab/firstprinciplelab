'use strict';

import { performance } from 'node:perf_hooks';
import { AuthenticationResult } from '../results/AuthenticationResult.js';
import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { AuthExecutionContext } from '../context/AuthExecutionContext.js';
import { deepFreeze, throwIfAborted } from '../support.js';

export class AuthenticationPipeline {
  constructor(options = {}) {
    this.name = options.name || 'auth-pipeline';
    this.stages = [];
    this.metrics = options.metrics || null;
    this.tracer = options.tracer || null;
    this.events = options.events || null;
    this.errorPolicy = options.errorPolicy || 'result';
    this.frozen = false;
    for (const stage of options.stages || []) this.use(stage.stage || stage, stage);
  }

  use(stage, options = {}) {
    if (this.frozen) throw new Error('Authentication pipeline is frozen.');
    if (!stage || typeof (stage.handle || stage) !== 'function') throw new TypeError('Authentication pipeline stage must be a function or expose handle().');
    const entry = {
      name: String(options.name || stage.name || stage.constructor?.name || `stage-${this.stages.length}`),
      priority: Number(options.priority ?? stage.priority ?? 0),
      stage,
      terminal: options.terminal === true || stage.terminal === true,
    };
    this.stages.push(entry);
    this.stages.sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
    return this;
  }

  freeze() { this.frozen = true; Object.freeze(this.stages); return this; }

  async run(operation = {}) {
    const context = AuthExecutionContext.from(operation.context || operation, { timeoutMs: operation.timeoutMs, guard: operation.guard });
    const state = {
      ...operation,
      context,
      timings: Object.create(null),
      startedAt: performance.now(),
      result: operation.result || null,
      data: operation.data || Object.create(null),
    };

    try {
      for (const entry of this.stages) {
        context.throwIfAborted();
        const started = performance.now();
        const stop = this.tracer?.start?.(`auth.${entry.name}`, { operation: operation.type || this.name, context });
        try {
          const handler = typeof entry.stage === 'function' ? entry.stage : entry.stage.handle.bind(entry.stage);
          const output = await handler(state, context, this);
          if (output instanceof AuthenticationResult) state.result = output;
          else if (output && typeof output === 'object') Object.assign(state, output);
          if (state.result && (entry.terminal || state.result.authenticated || state.result.challengeRequired || state.result.status !== AuthenticationStatus.GUEST)) break;
          stop?.({ ok: true });
        } catch (error) {
          stop?.({ ok: false, error });
          throw error;
        } finally {
          const duration = performance.now() - started;
          state.timings[entry.name] = duration;
          this.metrics?.observe?.('pipeline_stage_ms', duration, { pipeline: this.name, stage: entry.name });
        }
      }
      if (!state.result) state.result = AuthenticationResult.guest({ guard: operation.guard, timings: state.timings });
      return withTimings(state.result, state.timings, performance.now() - state.startedAt);
    } catch (error) {
      if (this.errorPolicy === 'throw') throw error;
      const status = error?.code === 'AUTH_DEADLINE_EXCEEDED' ? AuthenticationStatus.TIMEOUT
        : error?.code === 'AUTH_OPERATION_ABORTED' ? AuthenticationStatus.ABORTED
          : error?.code?.includes?.('CONFIG') ? AuthenticationStatus.CONFIGURATION_ERROR
            : AuthenticationStatus.DEPENDENCY_ERROR;
      return AuthenticationResult.failure(status, { error, guard: operation.guard, timings: { ...state.timings, total: performance.now() - state.startedAt } });
    }
  }

  snapshot() { return deepFreeze({ name: this.name, frozen: this.frozen, errorPolicy: this.errorPolicy, stages: this.stages.map((entry) => ({ name: entry.name, priority: entry.priority, terminal: entry.terminal })) }); }
}

function withTimings(result, timings, total) {
  return new AuthenticationResult({ ...result, principal: result.principal, timings: { ...(result.timings || {}), ...timings, total } });
}

export default AuthenticationPipeline;
