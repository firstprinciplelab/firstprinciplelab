'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryIdentityRepository from '../../app/Identity/Persistence/MemoryIdentityRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import IdentityOutboxSource from '../../app/Notifications/Outbox/IdentityOutboxSource.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import OutboxWorker from '../../app/Notifications/Outbox/OutboxWorker.js';
import NotificationRecipientResolver from '../../app/Notifications/Recipients/NotificationRecipientResolver.js';
import createDefaultNotificationPolicies from '../../app/Notifications/Policies/DefaultNotificationPolicies.js';
import NotificationChannelRegistry from '../../app/Notifications/Channels/NotificationChannelRegistry.js';
import InAppNotificationChannel from '../../app/Notifications/Channels/InAppNotificationChannel.js';
import NotificationDeliveryService from '../../app/Notifications/Services/NotificationDeliveryService.js';

test('identity outbox records with uppercase status are delivered once', async () => {
  const identity = new MemoryIdentityRepository();
  await identity.createOwnerBundle({
    person: { id: 'person-1', displayName: 'Owner' },
    account: { id: 'account-1', personId: 'person-1', email: 'owner@example.test', normalizedEmail: 'owner@example.test', status: 'ACTIVE' },
    organization: { id: 'first-principle-lab', slug: 'first-principle-lab' },
    membership: { id: 'membership-1', accountId: 'account-1', organizationId: 'first-principle-lab', status: 'ACTIVE', roles: ['institution.owner'], permissions: ['workspace.access'] },
  });
  await identity.appendOutbox({ id: 'identity-outbox-1', type: 'InstitutionOwnerCreated', status: 'PENDING', aggregateId: 'account-1', payload: { accountId: 'account-1', organizationId: 'first-principle-lab' }, attempts: 0, createdAt: '2026-08-28T00:00:00.000Z' });
  const notifications = new MemoryNotificationRepository();
  const channels = new NotificationChannelRegistry();
  channels.register(new InAppNotificationChannel({ repository: notifications }));
  const delivery = new NotificationDeliveryService({ repository: notifications, policies: createDefaultNotificationPolicies(), recipients: new NotificationRecipientResolver({ identityRepository: identity }), channels, config: { channels: { mail: { enabled: false }, events: { enabled: false } } } });
  const sources = new OutboxSourceRegistry();
  sources.register(new IdentityOutboxSource({ id: 'identity', repository: identity, leaseMs: 10_000 }));
  const worker = new OutboxWorker({ sources, delivery, owner: 'worker-1', config: { batchSize: 10, concurrency: 2, leaseMs: 10_000, heartbeatMs: 0, retry: { jitter: 0 } } });
  const result = await worker.runOnce();
  assert.equal(result.claimed, 1);
  const [record] = await identity.listOutbox();
  assert.equal(record.status, 'DELIVERED');
  assert.equal((await notifications.listNotifications({ accountId: 'account-1' })).length, 1);
});
