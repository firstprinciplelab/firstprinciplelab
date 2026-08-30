'use strict';

import { NotificationValidationError, NotificationConflictError } from '../Errors/NotificationErrors.js';
import { normalizeOutboxStatus } from '../Support/canonical.js';

export class DeadLetterReplayPolicy {
  constructor(options = {}) {
    this.minReasonChars = Math.max(10, Number(options.minReasonChars) || 30);
    this.maxReplays = Math.max(1, Number(options.maxReplays) || 3);
  }

  validate(record, input = {}) {
    if (!record) throw new NotificationValidationError('The dead-letter record was not found.');
    if (normalizeOutboxStatus(record.status) !== 'dead-letter') {
      throw new NotificationConflictError('Only dead-letter records may be replayed.', {
        code: 'NOTIFICATION_REPLAY_STATUS_INVALID',
        details: { status: record.status },
      });
    }
    const reason = String(input.reason || '').trim();
    if (reason.length < this.minReasonChars) {
      throw new NotificationValidationError(`Replay reason must contain at least ${this.minReasonChars} characters.`);
    }
    if (Math.max(0, Number(record.replayCount) || 0) >= this.maxReplays) {
      throw new NotificationConflictError('The governed replay limit has been reached.', {
        code: 'NOTIFICATION_REPLAY_LIMIT_REACHED',
        details: { maxReplays: this.maxReplays },
      });
    }
    if (input.expectedUpdatedAt && String(record.updatedAt || '') !== String(input.expectedUpdatedAt)) {
      throw new NotificationConflictError('The dead-letter record changed after it was loaded.', {
        code: 'NOTIFICATION_REPLAY_STALE_RECORD',
      });
    }
    return Object.freeze({ reason, expectedUpdatedAt: input.expectedUpdatedAt || null });
  }
}

export default DeadLetterReplayPolicy;
