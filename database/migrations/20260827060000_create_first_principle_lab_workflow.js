'use strict';

const COLLECTIONS = Object.freeze([
  'workflow_definitions',
  'workflow_instances',
  'workflow_transitions',
  'workflow_tasks',
  'workflow_reviews',
  'workflow_decisions',
  'workflow_approvals',
  'workflow_audit',
  'workflow_outbox',
  'workflow_public_projections',
  'workflow_idempotency',
]);

export default class CreateFirstPrincipleLabWorkflow {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);

    for (const name of COLLECTIONS) {
      if (typeof Schema.ensureCollection === 'function') {
        await Schema.ensureCollection(name);
      } else {
        try { await Schema.create(name, () => {}); }
        catch (error) {
          if (!/exist|namespace/i.test(String(error?.message || ''))) throw error;
        }
      }
    }

    await Schema.table('workflow_definitions', (collection) => {
      collection.index(
        { id: 1, version: 1 },
        { unique: true, name: 'workflow_definition_identity' },
      );
      collection.index({ domain: 1, version: -1 }, { name: 'workflow_definition_domain' });
      collection.index({ fingerprint: 1 }, { name: 'workflow_definition_fingerprint' });
    }, { failFast: true });

    await Schema.table('workflow_instances', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_instance_identity' });
      collection.index(
        { subjectType: 1, subjectId: 1 },
        { unique: true, name: 'workflow_instance_subject' },
      );
      collection.index(
        { organizationId: 1, state: 1, updatedAt: -1 },
        { name: 'workflow_instance_organization_state' },
      );
      collection.index({ definitionId: 1, definitionVersion: 1 }, { name: 'workflow_instance_definition' });
      collection.index({ subjectRevision: 1 }, { name: 'workflow_instance_revision' });
    }, { failFast: true });

    await Schema.table('workflow_transitions', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_transition_identity' });
      collection.index(
        { instanceId: 1, sequence: 1 },
        { unique: true, name: 'workflow_transition_sequence' },
      );
      collection.index({ instanceId: 1, occurredAt: 1 }, { name: 'workflow_transition_timeline' });
      collection.index({ actorId: 1, occurredAt: -1 }, { name: 'workflow_transition_actor' });
      collection.index({ correlationId: 1 }, { sparse: true, name: 'workflow_transition_correlation' });
    }, { failFast: true });

    await Schema.table('workflow_tasks', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_task_identity' });
      collection.index(
        { organizationId: 1, status: 1, role: 1, createdAt: 1 },
        { name: 'workflow_task_role_queue' },
      );
      collection.index(
        { assigneeId: 1, status: 1, createdAt: 1 },
        { sparse: true, name: 'workflow_task_assignee_queue' },
      );
      collection.index({ instanceId: 1, status: 1 }, { name: 'workflow_task_instance' });
    }, { failFast: true });

    await Schema.table('workflow_reviews', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_review_identity' });
      collection.index({ instanceId: 1, stage: 1, createdAt: 1 }, { name: 'workflow_review_stage' });
      collection.index({ actorId: 1, createdAt: -1 }, { name: 'workflow_review_actor' });
      collection.index({ subjectRevision: 1 }, { name: 'workflow_review_revision' });
    }, { failFast: true });

    await Schema.table('workflow_decisions', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_decision_identity' });
      collection.index({ instanceId: 1, kind: 1, createdAt: 1 }, { name: 'workflow_decision_kind' });
      collection.index({ actorId: 1, createdAt: -1 }, { name: 'workflow_decision_actor' });
      collection.index({ subjectRevision: 1 }, { name: 'workflow_decision_revision' });
    }, { failFast: true });

    await Schema.table('workflow_approvals', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_approval_identity' });
      collection.index({ instanceId: 1, kind: 1, createdAt: 1 }, { name: 'workflow_approval_kind' });
      collection.index({ actorId: 1, createdAt: -1 }, { name: 'workflow_approval_actor' });
      collection.index({ subjectRevision: 1 }, { name: 'workflow_approval_revision' });
    }, { failFast: true });

    await Schema.table('workflow_audit', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_audit_identity' });
      collection.index(
        { instanceId: 1, sequence: 1 },
        { unique: true, name: 'workflow_audit_sequence' },
      );
      collection.index({ instanceId: 1, occurredAt: 1 }, { name: 'workflow_audit_timeline' });
      collection.index({ hash: 1 }, { unique: true, name: 'workflow_audit_hash' });
      collection.index({ requestId: 1 }, { sparse: true, name: 'workflow_audit_request' });
      collection.index({ correlationId: 1 }, { sparse: true, name: 'workflow_audit_correlation' });
    }, { failFast: true });

    await Schema.table('workflow_outbox', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_outbox_identity' });
      collection.index(
        { status: 1, nextAttemptAt: 1, leaseExpiresAt: 1, createdAt: 1 },
        { name: 'workflow_outbox_claim' },
      );
      collection.index({ instanceId: 1, createdAt: 1 }, { name: 'workflow_outbox_instance' });
      collection.index({ correlationId: 1 }, { sparse: true, name: 'workflow_outbox_correlation' });
    }, { failFast: true });

    await Schema.table('workflow_public_projections', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_projection_identity' });
      collection.index(
        { subjectType: 1, subjectId: 1, subjectRevision: 1 },
        { unique: true, name: 'workflow_projection_subject_revision' },
      );
      collection.index({ canonicalPath: 1 }, { unique: true, name: 'workflow_projection_path' });
      collection.index({ publishedAt: -1 }, { name: 'workflow_projection_published' });
    }, { failFast: true });

    await Schema.table('workflow_idempotency', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'workflow_idempotency_identity' });
      collection.index(
        { instanceId: 1, idempotencyKey: 1 },
        { unique: true, name: 'workflow_idempotency_key' },
      );
      collection.index(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, sparse: true, name: 'workflow_idempotency_expiry' },
      );
      collection.index({ createdAt: -1 }, { name: 'workflow_idempotency_created' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of [...COLLECTIONS].reverse()) await Schema.drop(name);
  }
}

function resolveSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema =
    instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;

  if (!schema || (typeof schema.ensureCollection !== 'function' && typeof schema.create !== 'function')) {
    throw new TypeError(
      'RawNode Schema is required for the First Principle Lab workflow migration.',
    );
  }
  return schema;
}

function safeResolve(app, key) {
  try {
    return app?.resolve?.(key)
      ?? app?.container?.resolve?.(key)
      ?? null;
  } catch {
    return null;
  }
}
