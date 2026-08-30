'use strict';
import { randomUUID } from 'node:crypto';
export const invitationId = () => `fpl-inv-${randomUUID()}`;
export const assignmentId = () => `fpl-review-assignment-${randomUUID()}`;
export const conflictId = () => `fpl-conflict-${randomUUID()}`;
export const challengeId = () => `fpl-step-up-${randomUUID()}`;
export const receiptId = () => `fpl-step-up-receipt-${randomUUID()}`;
export const auditId = () => `fpl-onboarding-audit-${randomUUID()}`;
export const outboxId = () => `fpl-onboarding-outbox-${randomUUID()}`;
