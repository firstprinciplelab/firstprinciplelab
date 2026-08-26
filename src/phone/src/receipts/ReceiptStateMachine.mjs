'use strict';

import { STATUS_RANK, TERMINAL_STATUS, normalizeDeliveryStatus } from './DeliveryStatus.mjs';

export class ReceiptStateMachine {
  transition(previous, next) {
    const from = normalizeDeliveryStatus(previous); const to = normalizeDeliveryStatus(next);
    if (from === to) return { allowed: true, changed: false, status: from };
    if (TERMINAL_STATUS.has(from)) return { allowed: false, changed: false, status: from, reason: 'terminal' };
    if ((STATUS_RANK[to] || 0) < (STATUS_RANK[from] || 0)) return { allowed: false, changed: false, status: from, reason: 'regression' };
    return { allowed: true, changed: true, status: to };
  }
}
export default ReceiptStateMachine;
