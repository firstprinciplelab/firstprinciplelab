'use strict';

import { Schema } from '../../index.js';

/**
 * Additive control-plane collections used by RawMongo enterprise runtime.
 * Existing application collections and records are never modified.
 */
export default class UpgradeRawMongoEnterpriseControlPlane {
  async up() {
    for (const name of [
      'rawmongo_audit',
      'rawmongo_audit_heads',
      'rawmongo_outbox',
      '_rawmongo_deployments',
      '_rawmongo_online_migrations',
      '_rawmongo_backfills',
    ]) await Schema.ensureCollection(name);

    await Schema.table('rawmongo_audit', (collection) => {
      collection.index(
        { 'integrity.stream': 1, 'integrity.sequence': 1 },
        { unique: true, name: 'rawmongo_audit_stream_sequence' },
      );
      collection.index(
        { 'integrity.stream': 1, created_at: 1 },
        { name: 'rawmongo_audit_stream_timeline' },
      );
      collection.index({ tenant_id: 1, created_at: -1 }, { sparse: true, name: 'rawmongo_audit_tenant_timeline' });
      collection.index({ operation_id: 1 }, { sparse: true, name: 'rawmongo_audit_operation' });
      collection.index({ aggregate_type: 1, aggregate_id: 1, created_at: -1 }, { sparse: true, name: 'rawmongo_audit_aggregate' });
    }, { failFast: true });

    await Schema.table('rawmongo_audit_heads', (collection) => {
      collection.index({ key_id: 1, updated_at: -1 }, { name: 'rawmongo_audit_heads_key_timeline' });
      collection.index({ algorithm: 1, updated_at: -1 }, { name: 'rawmongo_audit_heads_algorithm' });
    }, { failFast: true });

    await Schema.table('rawmongo_outbox', (collection) => {
      collection.index(
        { status: 1, next_attempt_at: 1, lease_expires_at: 1, created_at: 1 },
        { name: 'rawmongo_outbox_claim' },
      );
      collection.index({ status: 1, lease_expires_at: 1 }, { name: 'rawmongo_outbox_lease' });
      collection.index({ tenant_id: 1, event: 1, created_at: -1 }, { sparse: true, name: 'rawmongo_outbox_tenant_event' });
      collection.index({ aggregate_type: 1, aggregate_id: 1, created_at: -1 }, { sparse: true, name: 'rawmongo_outbox_aggregate' });
      collection.index({ correlation_id: 1 }, { sparse: true, name: 'rawmongo_outbox_correlation' });
      collection.index({ status: 1, updated_at: -1 }, { name: 'rawmongo_outbox_status_timeline' });
    }, { failFast: true });

    await Schema.table('_rawmongo_deployments', (collection) => {
      collection.index(
        { application: 1, instance_id: 1 },
        { unique: true, name: 'rawmongo_deployment_instance' },
      );
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'rawmongo_deployment_expiry' });
      collection.index({ application: 1, state: 1, expires_at: 1 }, { name: 'rawmongo_deployment_live' });
      collection.index({ application: 1, build_id: 1 }, { name: 'rawmongo_deployment_build' });
    }, { failFast: true });

    await Schema.table('_rawmongo_online_migrations', (collection) => {
      collection.index({ migration_id: 1 }, { unique: true, name: 'rawmongo_online_migration_identity' });
      collection.index({ state: 1, updated_at: -1 }, { name: 'rawmongo_online_migration_state' });
      collection.index({ current_phase: 1, updated_at: -1 }, { sparse: true, name: 'rawmongo_online_migration_phase' });
      collection.index({ owner: 1, fence: 1 }, { sparse: true, name: 'rawmongo_online_migration_owner_fence' });
    }, { failFast: true });

    await Schema.table('_rawmongo_backfills', (collection) => {
      collection.index({ backfill_id: 1 }, { unique: true, name: 'rawmongo_backfill_identity' });
      collection.index({ state: 1, updated_at: -1 }, { name: 'rawmongo_backfill_state' });
      collection.index({ owner: 1, fence: 1 }, { sparse: true, name: 'rawmongo_backfill_owner_fence' });
      collection.index({ state: 1, paused_at: -1 }, { sparse: true, name: 'rawmongo_backfill_paused' });
      collection.index({ state: 1, failed_at: -1 }, { sparse: true, name: 'rawmongo_backfill_failed' });
    }, { failFast: true });
  }

  /**
   * Rollback is intentionally non-destructive: only indexes introduced here are
   * removed; control-plane records remain available for audit and recovery.
   */
  async down() {
    const indexes = {
      rawmongo_audit: [
        'rawmongo_audit_stream_sequence',
        'rawmongo_audit_stream_timeline',
        'rawmongo_audit_tenant_timeline',
        'rawmongo_audit_operation',
        'rawmongo_audit_aggregate',
      ],
      rawmongo_audit_heads: [
        'rawmongo_audit_heads_key_timeline',
        'rawmongo_audit_heads_algorithm',
      ],
      rawmongo_outbox: [
        'rawmongo_outbox_claim',
        'rawmongo_outbox_lease',
        'rawmongo_outbox_tenant_event',
        'rawmongo_outbox_aggregate',
        'rawmongo_outbox_correlation',
        'rawmongo_outbox_status_timeline',
      ],
      _rawmongo_deployments: [
        'rawmongo_deployment_instance',
        'rawmongo_deployment_expiry',
        'rawmongo_deployment_live',
        'rawmongo_deployment_build',
      ],
      _rawmongo_online_migrations: [
        'rawmongo_online_migration_identity',
        'rawmongo_online_migration_state',
        'rawmongo_online_migration_phase',
        'rawmongo_online_migration_owner_fence',
      ],
      _rawmongo_backfills: [
        'rawmongo_backfill_identity',
        'rawmongo_backfill_state',
        'rawmongo_backfill_owner_fence',
        'rawmongo_backfill_paused',
        'rawmongo_backfill_failed',
      ],
    };

    for (const [collection, names] of Object.entries(indexes)) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
