'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryIdentityRepository from '../../app/Identity/Persistence/MemoryIdentityRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import WorkflowOutboxSource from '../../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import OutboxWorker from '../../app/Notifications/Outbox/OutboxWorker.js';
import NotificationRecipientResolver from '../../app/Notifications/Recipients/NotificationRecipientResolver.js';
import createDefaultNotificationPolicies from '../../app/Notifications/Policies/DefaultNotificationPolicies.js';
import NotificationChannelRegistry from '../../app/Notifications/Channels/NotificationChannelRegistry.js';
import InAppNotificationChannel from '../../app/Notifications/Channels/InAppNotificationChannel.js';
import NotificationDeliveryService from '../../app/Notifications/Services/NotificationDeliveryService.js';

test('worker claims, delivers, and completes a workflow outbox message', async () => {
  const workflow = new MemoryWorkflowRepository();
  await workflow.createInstance({ id: 'instance-1', definitionId: 'publication-approval', definitionVersion: '1.0.0', subjectType: 'publication', subjectId: 'fpl-tr-1', organizationId: 'first-principle-lab', state: 'TECHNICAL_REVIEW', version: 1, createdAt: '2026-08-28T00:00:00.000Z', updatedAt: '2026-08-28T00:00:00.000Z' });
  await workflow.appendOutbox({ id: 'outbox-1', instanceId: 'instance-1', aggregateType: 'workflow-task', aggregateId: 'task-1', event: 'workflow:task-created', payload: { id: 'task-1', role: 'publication.technical-reviewer', label: 'Technical review required', organizationId: 'first-principle-lab' }, status: 'pending', attempts: 0, createdAt: '2026-08-28T00:00:00.000Z' });
  const identity = new MemoryIdentityRepository();
  await identity.createOwnerBundle({
    person: { id: 'person-1', displayName: 'Reviewer' },
    account: { id: 'account-1', personId: 'person-1', email: 'reviewer@example.test', normalizedEmail: 'reviewer@example.test', status: 'ACTIVE' },
    organization: { id: 'first-principle-lab', slug: 'first-principle-lab' },
    membership: { id: 'membership-1', accountId: 'account-1', organizationId: 'first-principle-lab', status: 'ACTIVE', roles: ['publication.technical-reviewer'], permissions: ['publication.review.technical'] },
  });
  const notifications = new MemoryNotificationRepository();
  const channels = new NotificationChannelRegistry();
  channels.register(new InAppNotificationChannel({ repository: notifications }));
  const delivery = new NotificationDeliveryService({ repository: notifications, policies: createDefaultNotificationPolicies(), recipients: new NotificationRecipientResolver({ identityRepository: identity }), channels, config: { channels: { mail: { enabled: false }, events: { enabled: false } } } });
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow', repository: workflow, leaseMs: 10_000 }));
  const worker = new OutboxWorker({ sources, delivery, owner: 'worker-1', config: { batchSize: 10, concurrency: 2, leaseMs: 10_000, heartbeatMs: 0, retry: { jitter: 0 } } });
  const result = await worker.runOnce();
  assert.equal(result.claimed, 1);
  const [outbox] = await workflow.listOutbox();
  assert.equal(outbox.status, 'delivered');
  assert.equal((await notifications.listNotifications({ accountId: 'account-1' })).length, 1);
});
