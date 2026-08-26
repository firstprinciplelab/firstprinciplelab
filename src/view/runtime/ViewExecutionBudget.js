'use strict';

export class ViewBudgetError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = 'ViewBudgetError';
    this.code = options.code || 'VIEW_BUDGET_EXCEEDED';
    this.limit = options.limit ?? null;
    this.actual = options.actual ?? null;
    this.resource = options.resource || null;
    this.phase = options.phase || null;
    this.details = options.details || null;
  }
}

export class ViewOperationAbortedError extends ViewBudgetError {
  constructor(message = 'RawNode View operation was aborted.', options = {}) {
    super(message, { ...options, code: options.code || 'VIEW_OPERATION_ABORTED' });
    this.name = 'ViewOperationAbortedError';
  }
}

const RESOURCE_LIMITS = Object.freeze({
  sourceBytes: 'maxSourceBytes',
  markdownBytes: 'maxMarkdownBytes',
  outputBytes: 'maxOutputBytes',
  iterations: 'maxIterations',
  callbacks: 'maxCallbacks',
  sections: 'maxSections',
  stacks: 'maxStacks',
  onceKeys: 'maxOnceKeys',
  props: 'maxProps',
});

export class ViewExecutionBudget {
  constructor(limits = {}, options = {}) {
    this.enabled = true;
    this.limits = Object.isFrozen(limits) ? limits : Object.freeze({ ...limits });
    this.signal = options.signal || null;
    this.clock = options.clock || Date.now;
    this.startedAt = this.clock();
    const deadlineMs = Number(options.deadlineMs ?? limits.deadlineMs ?? 0);
    this.deadlineAt = deadlineMs > 0 ? this.startedAt + deadlineMs : Infinity;
    this.phase = options.phase || 'render';
    this.counters = null;
    this.stacks = {
      include: null,
      component: null,
      layout: null,
    };
    this.highWater = { include: 0, component: 0, layout: 0 };
  }

  checkpoint(phase = this.phase) {
    this.phase = phase || this.phase;
    if (this.signal?.aborted) {
      throw new ViewOperationAbortedError('RawNode View rendering was aborted.', {
        phase: this.phase,
        details: { reason: this.signal.reason ?? null },
        cause: this.signal.reason instanceof Error ? this.signal.reason : undefined,
      });
    }
    const now = this.clock();
    if (now > this.deadlineAt) {
      throw new ViewBudgetError('RawNode View rendering exceeded its deadline.', {
        code: 'VIEW_DEADLINE_EXCEEDED',
        phase: this.phase,
        limit: this.deadlineAt - this.startedAt,
        actual: now - this.startedAt,
        resource: 'deadlineMs',
      });
    }
    return this;
  }

  consume(resource, amount = 1, details = null) {
    this.checkpoint();
    const value = Math.max(0, Number(amount) || 0);
    const counters = this.counters || (this.counters = Object.create(null));
    const actual = (counters[resource] || 0) + value;
    counters[resource] = actual;
    const limitName = RESOURCE_LIMITS[resource];
    const limit = Number(this.limits[limitName]);
    if (Number.isFinite(limit) && limit >= 0 && actual > limit) {
      throw new ViewBudgetError(`RawNode View ${resource} limit exceeded.`, {
        code: 'VIEW_RESOURCE_LIMIT_EXCEEDED',
        phase: this.phase,
        resource,
        limit,
        actual,
        details,
      });
    }
    return actual;
  }

  measureOutput(value, details = null) {
    const bytes = Buffer.byteLength(String(value ?? ''), 'utf8');
    this.consume('outputBytes', bytes, details);
    return bytes;
  }

  enter(kind, identity = null) {
    this.checkpoint(kind);
    if (!Object.prototype.hasOwnProperty.call(this.stacks, kind)) return { kind, identity, close: () => {} };
    const stack = this.stacks[kind] || (this.stacks[kind] = []);
    const key = identity == null ? null : String(identity);
    if (key && stack.includes(key)) {
      throw new ViewBudgetError(`RawNode View ${kind} cycle detected: ${[...stack, key].join(' -> ')}`, {
        code: 'VIEW_RENDER_CYCLE_DETECTED',
        phase: kind,
        resource: `${kind}Depth`,
        details: { stack: [...stack, key] },
      });
    }
    stack.push(key || `<${kind}>`);
    this.highWater[kind] = Math.max(this.highWater[kind], stack.length);
    const limitName = `max${kind[0].toUpperCase()}${kind.slice(1)}Depth`;
    const limit = Number(this.limits[limitName]);
    if (Number.isFinite(limit) && stack.length > limit) {
      stack.pop();
      throw new ViewBudgetError(`RawNode View ${kind} depth limit exceeded.`, {
        code: 'VIEW_DEPTH_LIMIT_EXCEEDED',
        phase: kind,
        resource: `${kind}Depth`,
        limit,
        actual: stack.length + 1,
      });
    }
    let closed = false;
    return {
      kind,
      identity: key,
      close: () => {
        if (closed) return false;
        closed = true;
        stack.pop();
        return true;
      },
    };
  }

  snapshot() {
    return Object.freeze({
      phase: this.phase,
      startedAt: this.startedAt,
      deadlineAt: Number.isFinite(this.deadlineAt) ? this.deadlineAt : null,
      elapsedMs: this.clock() - this.startedAt,
      counters: Object.freeze({ ...(this.counters || {}) }),
      highWater: Object.freeze({ ...this.highWater }),
      active: Object.freeze(Object.fromEntries(Object.entries(this.stacks).map(([key, value]) => [key, value ? [...value] : []]))),
    });
  }
}


const NOOP_LEASE = Object.freeze({
  kind: null,
  identity: null,
  close: () => false,
});

const NOOP_SNAPSHOT = Object.freeze({
  enabled: false,
  phase: null,
  startedAt: null,
  deadlineAt: null,
  elapsedMs: 0,
  counters: Object.freeze({}),
  highWater: Object.freeze({ include: 0, component: 0, layout: 0 }),
  active: Object.freeze({ include: Object.freeze([]), component: Object.freeze([]), layout: Object.freeze([]) }),
});

/**
 * Compatibility fast path used when the active profile does not request render
 * admission controls. Explicit AbortSignal/deadline/limit options still select
 * the full ViewExecutionBudget.
 */
export class NoopViewExecutionBudget {
  constructor() {
    this.enabled = false;
    this.limits = Object.freeze({});
    this.signal = null;
    this.phase = null;
  }

  checkpoint() { return this; }
  consume() { return 0; }
  measureOutput(value) { return Buffer.byteLength(String(value ?? ''), 'utf8'); }
  enter() { return NOOP_LEASE; }
  snapshot() { return NOOP_SNAPSHOT; }
}

export const NOOP_VIEW_EXECUTION_BUDGET = Object.freeze(new NoopViewExecutionBudget());

export function isViewExecutionBudget(value) {
  return !!(
    value
    && typeof value === 'object'
    && typeof value.checkpoint === 'function'
    && typeof value.consume === 'function'
    && typeof value.measureOutput === 'function'
    && typeof value.enter === 'function'
    && typeof value.snapshot === 'function'
  );
}

export function createViewExecutionBudget(limits = {}, options = {}, enabled = true) {
  return enabled ? new ViewExecutionBudget(limits, options) : NOOP_VIEW_EXECUTION_BUDGET;
}

export default ViewExecutionBudget;
