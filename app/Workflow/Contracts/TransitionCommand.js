'use strict';

import { deepFreeze, requiredString } from '../Support/canonical.js';

export class TransitionCommand {
  constructor(input = {}) {
    this.instanceId = requiredString(input.instanceId, 'transition instanceId');
    this.transitionId = requiredString(input.transitionId, 'transition transitionId');
    this.expectedVersion = Number(input.expectedVersion);

    if (!Number.isSafeInteger(this.expectedVersion) || this.expectedVersion < 1) {
      throw new TypeError(
        'transition expectedVersion must be a positive safe integer.',
      );
    }

    this.idempotencyKey = requiredString(
      input.idempotencyKey,
      'transition idempotencyKey',
    );
    this.actor = input.actor || null;
    this.reason = String(input.reason || '').trim();
    this.payload = deepFreeze({ ...(input.payload || {}) });
    this.requestId = input.requestId == null ? null : String(input.requestId);
    this.correlationId = input.correlationId == null
      ? this.requestId
      : String(input.correlationId);
    this.occurredAt = new Date(input.occurredAt || Date.now()).toISOString();

    deepFreeze(this);
  }
}

export default TransitionCommand;
