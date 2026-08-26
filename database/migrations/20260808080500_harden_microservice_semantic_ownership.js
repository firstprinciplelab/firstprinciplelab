'use strict';

import {
  resolveMicroserviceSchema,
  ensureCollection,
  dropIndexes,
} from './_resolve-microservice-schema.js';

/**
 * Additive indexes for v1.1 renewable ownership, recovery scanning, and
 * fencing-token compare-and-set operations. No application records are
 * rewritten and rollback removes only indexes introduced by this migration.
 */
export default class HardenMicroserviceSemanticOwnership {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveMicroserviceSchema(context, this);

    await ensureCollection(Schema, 'microservice_workflows');
    await Schema.table('microservice_workflows', (collection) => {
      collection.index(
        { state: 1, leaseUntil: 1, updatedAt: 1 },
        { name: 'microservice_workflow_recovery_claim' },
      );
      collection.index(
        { id: 1, leaseOwner: 1, fencingToken: 1 },
        { name: 'microservice_workflow_owner_fence' },
      );
      collection.index(
        { deadlineAt: 1, state: 1 },
        { sparse: true, name: 'microservice_workflow_deadline' },
      );
    }, { failFast: true });

    await ensureCollection(Schema, 'microservice_idempotency');
    await Schema.table('microservice_idempotency', (collection) => {
      collection.index(
        { state: 1, lease_expires_at: 1, updated_at: 1 },
        { name: 'microservice_idempotency_recovery_claim' },
      );
      collection.index(
        { key: 1, owner: 1, fence: 1, state: 1 },
        { name: 'microservice_idempotency_owner_fence' },
      );
    }, { failFast: true });

    await ensureCollection(Schema, 'microservice_inbox');
    await Schema.table('microservice_inbox', (collection) => {
      collection.index(
        { state: 1, lease_expires_at: 1, updated_at: 1 },
        { name: 'microservice_inbox_recovery_claim' },
      );
      collection.index(
        { message_id: 1, owner: 1, fence: 1, state: 1 },
        { name: 'microservice_inbox_owner_fence' },
      );
      collection.index(
        { state: 1, updated_at: 1 },
        { name: 'microservice_inbox_state_timeline' },
      );
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveMicroserviceSchema(context, this);
    await dropIndexes(Schema, 'microservice_workflows', [
      'microservice_workflow_recovery_claim',
      'microservice_workflow_owner_fence',
      'microservice_workflow_deadline',
    ]);
    await dropIndexes(Schema, 'microservice_idempotency', [
      'microservice_idempotency_recovery_claim',
      'microservice_idempotency_owner_fence',
    ]);
    await dropIndexes(Schema, 'microservice_inbox', [
      'microservice_inbox_recovery_claim',
      'microservice_inbox_owner_fence',
      'microservice_inbox_state_timeline',
    ]);
  }
}
