'use strict';

import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';

export const RESULT_PROTOCOL_VERSION = 1;

export const EVENT_TYPES = Object.freeze(new Set([
  'run:start', 'run:complete', 'run:interrupted',
  'file:queued', 'file:start', 'file:complete', 'file:retry',
  'suite:start', 'suite:complete',
  'hook:start', 'hook:complete', 'hook:fail',
  'fixture:start', 'fixture:complete', 'fixture:fail',
  'test:start', 'test:retry', 'test:pass', 'test:fail', 'test:skip', 'test:todo',
  'step:start', 'step:complete', 'step:fail',
  'worker:start', 'worker:crash', 'worker:exit',
  'snapshot:match', 'snapshot:add', 'snapshot:update', 'snapshot:fail', 'snapshot:prune',
  'coverage:collected', 'coverage:complete',
  'resource:leak', 'diagnostic', 'output', 'attachment',
]));

export function createRunId() {
  try { return randomUUID(); } catch { return `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

export class EventFactory {
  constructor({ runId = createRunId(), projectId = 'default' } = {}) {
    this.runId = runId;
    this.projectId = projectId;
    this.sequence = 0;
    this.startedAt = performance.now();
  }

  create(type, payload = {}, context = {}) {
    if (!EVENT_TYPES.has(type)) {
      const error = new TypeError(`Unknown RawNode Test protocol event: ${type}`);
      error.code = 'RNT_PROTOCOL_EVENT_UNKNOWN';
      throw error;
    }
    return Object.freeze({
      schemaVersion: RESULT_PROTOCOL_VERSION,
      runId: this.runId,
      projectId: context.projectId || this.projectId,
      workerId: context.workerId ?? null,
      fileId: context.fileId ?? null,
      suiteId: context.suiteId ?? null,
      testId: context.testId ?? null,
      attempt: context.attempt ?? null,
      seed: context.seed ?? null,
      sequence: ++this.sequence,
      timestamp: new Date().toISOString(),
      monotonicTime: performance.now() - this.startedAt,
      type,
      payload,
    });
  }
}

export function isProtocolMessage(value) {
  return Boolean(
    value && typeof value === 'object' &&
    value.schemaVersion === RESULT_PROTOCOL_VERSION &&
    typeof value.type === 'string' && EVENT_TYPES.has(value.type) &&
    Number.isInteger(value.sequence),
  );
}
