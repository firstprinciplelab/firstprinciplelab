"use strict";

const DELIVERY_STATUS = Object.freeze({
  UNKNOWN: 'unknown',
  QUEUED: 'queued',
  SENT: 'sent',
  DELIVERED: 'delivered',
  FAILED: 'failed',
});

const TRANSITIONS = Object.freeze({
  unknown: new Set(['unknown', 'queued', 'sent', 'delivered', 'failed']),
  queued: new Set(['queued', 'sent', 'delivered', 'failed']),
  sent: new Set(['sent', 'delivered', 'failed']),
  delivered: new Set(['delivered']),
  failed: new Set(['failed']),
});

function canTransition(from = 'unknown', to = 'unknown') {
  return (TRANSITIONS[from] || TRANSITIONS.unknown).has(to);
}

module.exports = { DELIVERY_STATUS, TRANSITIONS, canTransition };
