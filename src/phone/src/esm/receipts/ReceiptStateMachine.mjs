
'use strict';

import { DELIVERY_STATUS } from '../message/MessageResult.mjs';

const TRANSITIONS = Object.freeze({
  [DELIVERY_STATUS.CREATED]: new Set([DELIVERY_STATUS.QUEUED, DELIVERY_STATUS.SENDING, DELIVERY_STATUS.ACCEPTED, DELIVERY_STATUS.FAILED, DELIVERY_STATUS.CANCELLED]),
  [DELIVERY_STATUS.QUEUED]: new Set([DELIVERY_STATUS.SENDING, DELIVERY_STATUS.CANCELLED, DELIVERY_STATUS.EXPIRED, DELIVERY_STATUS.FAILED]),
  [DELIVERY_STATUS.SENDING]: new Set([DELIVERY_STATUS.ACCEPTED, DELIVERY_STATUS.SENT, DELIVERY_STATUS.FAILED, DELIVERY_STATUS.AMBIGUOUS]),
  [DELIVERY_STATUS.ACCEPTED]: new Set([DELIVERY_STATUS.SENT, DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.UNDELIVERED, DELIVERY_STATUS.FAILED]),
  [DELIVERY_STATUS.SENT]: new Set([DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.UNDELIVERED, DELIVERY_STATUS.FAILED]),
  [DELIVERY_STATUS.AMBIGUOUS]: new Set([DELIVERY_STATUS.ACCEPTED, DELIVERY_STATUS.SENT, DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.UNDELIVERED, DELIVERY_STATUS.FAILED]),
  [DELIVERY_STATUS.DELIVERED]: new Set(), [DELIVERY_STATUS.UNDELIVERED]: new Set(), [DELIVERY_STATUS.FAILED]: new Set(), [DELIVERY_STATUS.CANCELLED]: new Set(), [DELIVERY_STATUS.EXPIRED]: new Set(), [DELIVERY_STATUS.SKIPPED]: new Set(),
});

export class ReceiptStateMachine {
  canTransition(from, to) { return from === to || TRANSITIONS[from]?.has(to) === true; }
  transition(record, status, metadata = {}) {
    const current = record?.status || DELIVERY_STATUS.CREATED;
    if (!this.canTransition(current, status)) return { applied: false, reason: 'invalid_transition', current, requested: status, record };
    const next = { ...(record || {}), status, updatedAt: new Date().toISOString(), history: [...(record?.history || []), { from: current, to: status, at: new Date().toISOString(), ...metadata }] };
    return { applied: true, record: next };
  }
}

export default ReceiptStateMachine;
