'use strict';

import {
  StudioConflictError, StudioValidationError,
} from '../Errors/StudioErrors.js';

const ACTIONS = Object.freeze({
  message: Object.freeze({
    type: 'CLIENT_MESSAGE',
    event: 'studio:client-message-created',
    allowedStates: null,
  }),
  review: Object.freeze({
    type: 'CLIENT_REVIEW',
    event: 'studio:client-review-recorded',
    allowedStates: Object.freeze(['CLIENT_REVIEW']),
    decisions: Object.freeze(['COMMENT', 'CHANGES_REQUESTED', 'ACCEPTED']),
  }),
  approval: Object.freeze({
    type: 'CLIENT_APPROVAL',
    event: 'studio:client-approval-recorded',
    allowedStates: Object.freeze(['CLIENT_REVIEW', 'PRODUCTION_APPROVAL']),
    decisions: Object.freeze(['APPROVED', 'CHANGES_REQUESTED']),
  }),
  support: Object.freeze({
    type: 'SUPPORT_CASE',
    event: 'studio:support-case-created',
    allowedStates: Object.freeze(['DELIVERY', 'SUPPORT', 'CLOSED']),
  }),
});

export class ClientActionPolicy {
  describe(action) {
    return ACTIONS[String(action || '')] || null;
  }

  assert({ action, engagement, actor, expectedVersion, idempotencyKey, input = {} }) {
    const definition = this.describe(action);
    if (!definition) throw new StudioValidationError('Unsupported Client Portal action.');

    const key = String(idempotencyKey || '').trim();
    if (key.length < 16 || key.length > 256) {
      throw new StudioValidationError('A bounded idempotency key is required.');
    }

    const version = Number(expectedVersion);
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new StudioValidationError('A valid expected engagement version is required.');
    }
    if (Number(engagement.version) !== version) {
      throw new StudioConflictError('The engagement changed before the client action completed.', {
        details: { expectedVersion: version, actualVersion: Number(engagement.version) },
      });
    }

    if (actor.organizationId !== engagement.clientOrganizationId) {
      throw new StudioValidationError('The client action does not belong to this organization.');
    }

    if (definition.allowedStates && !definition.allowedStates.includes(engagement.state)) {
      throw new StudioValidationError(
        `Client action [${action}] is unavailable while the engagement is [${engagement.state}].`,
      );
    }

    const decision = String(input.decision || '').trim().toUpperCase();
    if (definition.decisions && !definition.decisions.includes(decision)) {
      throw new StudioValidationError(
        `Client action [${action}] requires one of: ${definition.decisions.join(', ')}.`,
      );
    }

    if (action === 'message' && ['CANCELLED'].includes(engagement.state)) {
      throw new StudioValidationError('Messages cannot be added to a cancelled engagement.');
    }

    return Object.freeze({ ...definition, action, idempotencyKey: key, decision: decision || null });
  }
}

export default ClientActionPolicy;
