'use strict';

import { createId } from '../support/utilities.mjs';

export class PhoneJob {
  constructor(data = {}) {
    this.id = data.id || createId('job');
    this.type = data.type || 'phone:send';
    this.payload = data.payload || {};
    this.status = data.status || 'pending';
    this.priority = Number(data.priority || 0);
    this.availableAt = data.availableAt instanceof Date ? data.availableAt : new Date(data.availableAt || Date.now());
    this.attempts = Number(data.attempts || 0);
    this.maxAttempts = Math.max(1, Number(data.maxAttempts) || 5);
    this.leaseUntil = data.leaseUntil ? new Date(data.leaseUntil) : null;
    this.workerId = data.workerId || null;
    this.lastError = data.lastError || null;
    this.createdAt = data.createdAt instanceof Date ? data.createdAt : new Date(data.createdAt || Date.now());
    this.updatedAt = data.updatedAt instanceof Date ? data.updatedAt : new Date(data.updatedAt || Date.now());
  }
  toJSON() { return { id: this.id, type: this.type, payload: this.payload, status: this.status, priority: this.priority, availableAt: this.availableAt, attempts: this.attempts, maxAttempts: this.maxAttempts, leaseUntil: this.leaseUntil, workerId: this.workerId, lastError: this.lastError, createdAt: this.createdAt, updatedAt: this.updatedAt }; }
}
export default PhoneJob;
