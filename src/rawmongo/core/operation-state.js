'use strict';

import { StateMachine, RawMongoStateTransitionError } from './state-machine.js';
import { DeliveryState } from '../operation/delivery.js';

export const OperationPhase = Object.freeze({
  CREATED: 'created',
  PRE_ADMISSION: 'preAdmission',
  SERVER_SELECTION: 'serverSelection',
  POOL_CHECKOUT: 'poolCheckout',
  WIRE_DELIVERY: 'wireDelivery',
  SERVER_RESULT: 'serverResult',
  DELIVERED: 'delivered',
  ACKNOWLEDGED: 'acknowledged',
  RETRY_WAIT: 'retryWait',
  POST_ACK: 'postAck',
  COMPLETED: 'completed',
  FAILED: 'failed',
});

const TRANSITIONS = Object.freeze({
  [OperationPhase.CREATED]: [OperationPhase.PRE_ADMISSION, OperationPhase.FAILED],
  [OperationPhase.PRE_ADMISSION]: [OperationPhase.SERVER_SELECTION, OperationPhase.FAILED],
  [OperationPhase.SERVER_SELECTION]: [OperationPhase.POOL_CHECKOUT, OperationPhase.RETRY_WAIT, OperationPhase.FAILED],
  [OperationPhase.POOL_CHECKOUT]: [OperationPhase.WIRE_DELIVERY, OperationPhase.RETRY_WAIT, OperationPhase.FAILED],
  [OperationPhase.WIRE_DELIVERY]: [OperationPhase.SERVER_RESULT, OperationPhase.DELIVERED, OperationPhase.RETRY_WAIT, OperationPhase.FAILED],
  [OperationPhase.SERVER_RESULT]: [OperationPhase.ACKNOWLEDGED, OperationPhase.RETRY_WAIT, OperationPhase.FAILED],
  [OperationPhase.DELIVERED]: [OperationPhase.POST_ACK, OperationPhase.COMPLETED, OperationPhase.FAILED],
  [OperationPhase.ACKNOWLEDGED]: [OperationPhase.POST_ACK, OperationPhase.COMPLETED, OperationPhase.FAILED],
  [OperationPhase.RETRY_WAIT]: [OperationPhase.SERVER_SELECTION, OperationPhase.FAILED],
  [OperationPhase.POST_ACK]: [OperationPhase.COMPLETED, OperationPhase.FAILED],
  [OperationPhase.COMPLETED]: [],
  [OperationPhase.FAILED]: [],
});

function publicError(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    delivery: error.delivery || null,
    committed: error.committed === true,
  });
}

/**
 * Per-operation execution ledger. The ledger survives retries and prevents a
 * database command from moving backwards across the acknowledged/delivered
 * boundary. It is intentionally independent of observability exporters.
 */
export class OperationExecutionRecord {
  constructor(context, options = {}) {
    this.context = context;
    this.machine = new StateMachine({
      name: `operation:${context.operationId}`,
      initial: OperationPhase.CREATED,
      transitions: TRANSITIONS,
      terminal: [OperationPhase.COMPLETED, OperationPhase.FAILED],
      historyLimit: options.historyLimit ?? 64,
    });
    this.delivery = DeliveryState.NOT_ADMITTED;
    this.committed = false;
    this.outcomeUnknown = false;
    this.attempt = 0;
    this.server = null;
    this.connectionId = null;
    this.postAckFailures = [];
    this.attempts = [];
    this.startedAt = Date.now();
    this.completedAt = null;
  }

  get phaseName() { return this.machine.state; }
  get currentPhase() { return this.machine.state; }
  get terminal() { return this.machine.terminalState; }
  get retryProhibited() {
    return this.committed
      || this.delivery === DeliveryState.ACKNOWLEDGED
      || this.delivery === DeliveryState.POSSIBLY_EXECUTED
      || this.delivery === DeliveryState.OUTCOME_UNKNOWN;
  }

  phase(next, metadata = null) {
    this.machine.transition(next, metadata);
    this.context.phase = next;
    return this;
  }

  transition(next, metadata = null) { return this.phase(next, metadata); }

  begin() {
    if (this.machine.state === OperationPhase.CREATED) this.phase(OperationPhase.PRE_ADMISSION);
    return this;
  }

  beginAttempt(attempt = 0) {
    this.attempt = Math.max(0, Number(attempt) || 0);
    if (this.machine.state === OperationPhase.PRE_ADMISSION || this.machine.state === OperationPhase.RETRY_WAIT) {
      this.phase(OperationPhase.SERVER_SELECTION, { attempt: this.attempt });
    }
    return this;
  }

  checkedOut(server, connectionId) {
    if (this.machine.state === OperationPhase.SERVER_SELECTION) {
      this.phase(OperationPhase.POOL_CHECKOUT, { attempt: this.attempt, server, connectionId });
    }
    this.server = server || this.server;
    this.connectionId = connectionId ?? this.connectionId;
    return this;
  }

  writing() {
    if (this.machine.state === OperationPhase.POOL_CHECKOUT) {
      this.phase(OperationPhase.WIRE_DELIVERY, { attempt: this.attempt });
    }
    return this;
  }

  serverResult() {
    if (this.machine.state === OperationPhase.WIRE_DELIVERY) {
      this.phase(OperationPhase.SERVER_RESULT, { attempt: this.attempt });
    }
    return this;
  }

  setDelivery(delivery) {
    if (delivery) {
      this.delivery = delivery;
      this.context.delivery = delivery;
    }
    return this;
  }

  markDelivery(delivery) { return this.setDelivery(delivery); }

  acknowledge(metadata = null) {
    if (this.machine.state === OperationPhase.WIRE_DELIVERY) this.serverResult();
    if (this.machine.state === OperationPhase.SERVER_RESULT) this.phase(OperationPhase.ACKNOWLEDGED, metadata);
    this.committed = true;
    this.outcomeUnknown = false;
    this.setDelivery(DeliveryState.ACKNOWLEDGED);
    return this;
  }

  markAcknowledged(metadata = null) { return this.acknowledge(metadata); }

  deliveredUnknown(metadata = null) {
    if (this.machine.state === OperationPhase.WIRE_DELIVERY) this.phase(OperationPhase.DELIVERED, metadata);
    this.committed = false;
    this.outcomeUnknown = true;
    this.setDelivery(DeliveryState.POSSIBLY_EXECUTED);
    return this;
  }

  canRetry() { return !this.retryProhibited && !this.machine.terminalState; }

  assertRetryAllowed() {
    if (!this.canRetry()) {
      throw new RawMongoStateTransitionError('RawMongo operation retry is prohibited after delivery or acknowledgement.', {
        details: { operationId: this.context.operationId, phase: this.machine.state, delivery: this.delivery, committed: this.committed },
      });
    }
    return true;
  }

  retry(error, metadata = null) {
    if (this.retryProhibited) return false;
    const state = this.machine.state;
    if (![OperationPhase.SERVER_SELECTION, OperationPhase.POOL_CHECKOUT, OperationPhase.WIRE_DELIVERY, OperationPhase.SERVER_RESULT].includes(state)) return false;
    this.attempts.push(Object.freeze({
      attempt: this.attempt,
      failedAt: Date.now(),
      phase: state,
      error: publicError(error),
      metadata: metadata ? Object.freeze({ ...metadata }) : null,
    }));
    this.phase(OperationPhase.RETRY_WAIT, { attempt: this.attempt, error: error?.code || error?.message || String(error), ...metadata });
    return true;
  }

  startPostAck(metadata = null) {
    if (this.machine.state === OperationPhase.ACKNOWLEDGED || this.machine.state === OperationPhase.DELIVERED) {
      this.phase(OperationPhase.POST_ACK, metadata);
    }
    return this;
  }

  complete(metadata = null) {
    if ([OperationPhase.ACKNOWLEDGED, OperationPhase.DELIVERED, OperationPhase.POST_ACK].includes(this.machine.state)) {
      this.phase(OperationPhase.COMPLETED, metadata);
    }
    this.completedAt = Date.now();
    return this;
  }

  fail(error, metadata = null) {
    if (!this.machine.terminalState) {
      this.machine.transition(OperationPhase.FAILED, {
        error: error?.code || error?.message || String(error),
        committed: this.committed,
        delivery: this.delivery,
        ...metadata,
      });
      this.context.phase = OperationPhase.FAILED;
    }
    this.completedAt = Date.now();
    return this;
  }

  snapshot() {
    return Object.freeze({
      operationId: this.context.operationId,
      commandName: this.context.commandName,
      phase: this.machine.state,
      delivery: this.delivery,
      committed: this.committed,
      outcomeUnknown: this.outcomeUnknown,
      retryProhibited: this.retryProhibited,
      attempt: this.attempt,
      server: this.server,
      connectionId: this.connectionId,
      startedAt: this.startedAt,
      completedAt: this.completedAt,
      durationMS: (this.completedAt || Date.now()) - this.startedAt,
      postAckFailures: Object.freeze(this.postAckFailures.slice()),
      attempts: Object.freeze(this.attempts.slice()),
      history: this.machine.snapshot().history,
    });
  }
}

export default OperationExecutionRecord;
