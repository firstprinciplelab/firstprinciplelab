'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryIdentityRepository from '../../app/Identity/Persistence/MemoryIdentityRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import NotificationRecipientResolver from '../../app/Notifications/Recipients/NotificationRecipientResolver.js';
import createDefaultNotificationPolicies from '../../app/Notifications/Policies/DefaultNotificationPolicies.js';
import NotificationChannelRegistry from '../../app/Notifications/Channels/NotificationChannelRegistry.js';
import InAppNotificationChannel from '../../app/Notifications/Channels/InAppNotificationChannel.js';
import NotificationDeliveryService from '../../app/Notifications/Services/NotificationDeliveryService.js';
import OutboxMessage from '../../app/Notifications/Contracts/OutboxMessage.js';

test('committed workflow task produces one deduplicated in-app notification', async () => {
  const identity = new MemoryIdentityRepository();
  await identity.createOwnerBundle({
    person: { id: 'person-1', displayName: 'Owner' },
    account: { id: 'account-1', personId: 'person-1', email: 'owner@example.test', normalizedEmail: 'owner@example.test', status: 'ACTIVE' },
    organization: { id: 'first-principle-lab', slug: 'first-principle-lab' },
    membership: { id: 'membership-1', accountId: 'account-1', organizationId: 'first-principle-lab', status: 'ACTIVE', roles: ['publication.technical-reviewer'], permissions: ['publication.review.technical'] },
  });
  const repository = new MemoryNotificationRepository();
  const channels = new NotificationChannelRegistry();
  channels.register(new InAppNotificationChannel({ repository }));
  const service = new NotificationDeliveryService({
    repository,
    policies: createDefaultNotificationPolicies(),
    recipients: new NotificationRecipientResolver({ identityRepository: identity }),
    channels,
    config: { channels: { mail: { enabled: false }, events: { enabled: false } } },
  });
  const message = new OutboxMessage({
    id: 'workflow:outbox-1', source: 'workflow', sourceRecordId: 'outbox-1',
    event: 'workflow:task-created', organizationId: 'first-principle-lab',
    payload: { id: 'task-1', role: 'publication.technical-reviewer', label: 'Technical review required', organizationId: 'first-principle-lab' },
    status: 'processing', attempts: 0, fence: 1,
  });
  const first = await service.handle(message);
  const second = await service.handle(message);
  assert.equal(first.status, 'DELIVERED');
  assert.equal(second.status, 'DELIVERED');
  const notifications = await repository.listNotifications({ accountId: 'account-1', organizationId: 'first-principle-lab' });
  assert.equal(notifications.length, 1);
  assert.equal(await repository.countUnread('account-1', 'first-principle-lab'), 1);
});
