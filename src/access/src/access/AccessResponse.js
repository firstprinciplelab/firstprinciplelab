'use strict';

import { AccessDeniedError } from './AccessError.js';

export class AccessResponse {
  constructor(decision) {
    this.decision = decision;
  }

  allowed() { return this.decision?.allowed === true; }
  denied() { return !this.allowed(); }
  reason() { return this.decision?.reason || 'unknown'; }
  json() { return this.decision?.toJSON?.() || { allowed: false, reason: this.reason() }; }

  authorize(message = 'This action is unauthorized.') {
    if (this.allowed()) return true;
    throw new AccessDeniedError(message, { details: this.json() });
  }

  static from(decision) {
    return new AccessResponse(decision);
  }
}

export default AccessResponse;
