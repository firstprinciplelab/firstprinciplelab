'use strict';

import {
  RawMongoCacheInvalidationError,
  RawMongoObserverError,
  RawMongoPostCommitAggregateError,
  RawMongoPostCommitError,
  RawMongoPostDeliveryError,
  RawMongoResultCodecError,
} from '../errors.js';

function errorFor(kind, error, context, result) {
  const committed = context.execution?.committed === true || context.delivery === 'acknowledged';
  const delivery = context.delivery || (committed ? 'acknowledged' : 'possiblyExecuted');
  const options = {
    cause: error,
    result,
    operationId: context.operationId,
    correlationId: context.correlationId,
    traceId: context.traceId,
    spanId: context.spanId,
    tenantId: context.tenantId,
    commandName: context.commandName,
    dbName: context.dbName,
    server: context.selectedServer,
    retryHistory: context.retryHistory,
    delivery,
    committed,
    postCommit: committed,
    outcomeUnknown: !committed,
    details: {
      kind,
      originalCode: error?.code || null,
      originalMessage: error?.message || String(error),
      databaseOutcome: committed ? 'committed' : 'unknown',
    },
  };
  if (!committed) return new RawMongoPostDeliveryError(error?.message || 'Post-delivery action failed.', options);
  if (kind === 'cache') return new RawMongoCacheInvalidationError(error?.message || 'Cache invalidation failed after commit.', options);
  if (kind === 'codec') return new RawMongoResultCodecError(error?.message || 'Result codec failed after commit.', options);
  if (kind === 'observer' || kind === 'metrics') return new RawMongoObserverError(error?.message || 'Observer failed after commit.', options);
  return new RawMongoPostCommitError(error?.message || 'Post-commit action failed.', options);
}

function normalizePolicy(value, fallback = 'propagate') {
  const policy = String(value || fallback);
  return ['isolate', 'collect', 'propagate'].includes(policy) ? policy : fallback;
}

/**
 * Executes post-acknowledgement/post-delivery actions outside the database
 * retry loop. Each action may strengthen or relax the coordinator policy.
 */
export class PostAcknowledgementCoordinator {
  constructor(options = {}) {
    this.policy = normalizePolicy(options.policy, 'propagate');
    this.events = options.events || null;
    this.metrics = options.metrics || null;
    this.recorder = options.recorder || null;
  }

  async run(result, context, actions = [], options = {}) {
    const policy = normalizePolicy(options.policy, this.policy);
    const failures = [];
    const failurePolicies = [];
    let output = result;
    for (const action of actions) {
      if (!action || typeof action.run !== 'function') continue;
      const actionPolicy = normalizePolicy(action.policy, policy);
      try {
        const value = await action.run(output, context);
        if (action.replaceResult === true && value !== undefined) output = value;
      } catch (error) {
        const failure = errorFor(action.kind || 'postCommit', error, context, result);
        failures.push(failure);
        failurePolicies.push(actionPolicy);
        context.execution?.postAckFailures?.push?.(Object.freeze({
          kind: action.kind || 'postCommit',
          code: failure.code,
          message: failure.message,
          policy: actionPolicy,
        }));
        try { this.metrics?.recordEvent?.('postCommitFailed', { commandName: context.commandName, kind: action.kind || 'postCommit' }); } catch {}
        try {
          this.recorder?.record?.('postCommitFailed', {
            operationId: context.operationId,
            commandName: context.commandName,
            kind: action.kind || 'postCommit',
            code: failure.code,
            committed: context.execution?.committed === true,
          });
        } catch {}
        try { this.events?.emit?.('postCommitFailed', { context, action, error: failure, committed: context.execution?.committed === true }); } catch {}
        if (actionPolicy === 'propagate') throw failure;
      }
    }

    if (!failures.length) return output;
    if (policy === 'collect') {
      return Object.freeze({
        result: output,
        committed: context.execution?.committed === true,
        delivery: context.delivery,
        postCommit: Object.freeze({ ok: false, failures: Object.freeze(failures) }),
      });
    }
    if (policy === 'isolate' || failurePolicies.every((value) => value === 'isolate')) return output;
    throw new RawMongoPostCommitAggregateError('One or more RawMongo post-commit actions failed.', {
      failures,
      result: output,
      operationId: context.operationId,
      commandName: context.commandName,
      dbName: context.dbName,
      server: context.selectedServer,
    });
  }
}

export default PostAcknowledgementCoordinator;
