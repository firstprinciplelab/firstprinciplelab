"use strict";

const { canTransition } = require('./DeliveryStatus.cjs');

class ReceiptStateMachine {
  apply(current, incoming) {
    const from = current?.status || 'unknown';
    const to = incoming?.status || 'unknown';
    if (!canTransition(from, to)) return { applied: false, reason: 'non_monotonic', current, incoming };
    return {
      applied: true,
      state: {
        ...(current || {}),
        ...incoming,
        status: to,
        previousStatus: from,
        updatedAt: Date.now(),
        history: [...(current?.history || []), { status: to, at: Date.now(), eventId: incoming.eventId || null }].slice(-50),
      },
    };
  }
}

module.exports = { ReceiptStateMachine };
