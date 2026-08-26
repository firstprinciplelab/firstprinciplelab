'use strict';

import { Schema } from '../../src/index.js';

export default class UpgradePhoneQueueAndOutbox {
  async up() {
    await Schema.ensureCollection('phone_queue');
    await Schema.ensureCollection('phone_outbox');

    await Schema.table('phone_queue', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'phone_queue_unique_id' });
      collection.index(
        { status: 1, available_at: 1, priority: -1, created_at: 1 },
        { name: 'phone_queue_ready_snake_case' },
      );
      collection.index(
        { status: 1, availableAt: 1, priority: -1, createdAt: 1 },
        { name: 'phone_queue_ready_camel_case' },
      );
      collection.index(
        { status: 1, lease_until: 1 },
        { name: 'phone_queue_expired_leases_snake_case' },
      );
      collection.index(
        { status: 1, leaseUntil: 1 },
        { name: 'phone_queue_expired_leases_camel_case' },
      );
      collection.index({ tenant_id: 1, status: 1, created_at: -1 }, { name: 'phone_queue_tenant_status' });
      collection.index({ completed_at: 1 }, { name: 'phone_queue_completed_at', sparse: true });
    }, { failFast: true });

    await Schema.table('phone_outbox', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'phone_outbox_unique_id' });
      collection.index(
        { status: 1, availableAt: 1, createdAt: 1 },
        { name: 'phone_outbox_publish_ready' },
      );
      collection.index(
        { status: 1, leaseUntil: 1 },
        { name: 'phone_outbox_expired_leases' },
      );
      collection.index(
        { tenantId: 1, 'message.id': 1 },
        { name: 'phone_outbox_tenant_message', sparse: true },
      );
      collection.index(
        { 'message.idempotencyKey': 1 },
        { unique: true, sparse: true, name: 'phone_outbox_idempotency' },
      );
      collection.index({ publishedAt: 1 }, { name: 'phone_outbox_published_at', sparse: true });
    }, { failFast: true });
  }

  async down() {
    for (const [collection, names] of Object.entries({
      phone_queue: [
        'phone_queue_unique_id',
        'phone_queue_ready_snake_case',
        'phone_queue_ready_camel_case',
        'phone_queue_expired_leases_snake_case',
        'phone_queue_expired_leases_camel_case',
        'phone_queue_tenant_status',
        'phone_queue_completed_at',
      ],
      phone_outbox: [
        'phone_outbox_unique_id',
        'phone_outbox_publish_ready',
        'phone_outbox_expired_leases',
        'phone_outbox_tenant_message',
        'phone_outbox_idempotency',
        'phone_outbox_published_at',
      ],
    })) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
