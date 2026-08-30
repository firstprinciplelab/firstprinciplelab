'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../../app/Notifications/Outbox/WorkflowOutboxSource.js';
import NotificationCsrf from '../../app/Notifications/Security/NotificationCsrf.js';
import NotificationOperationsService from '../../app/Notifications/Operations/NotificationOperationsService.js';

function actor() {
  return {
    id: 'operator-1',
    sessionId: 'session-1',
    organizationId: 'first-principle-lab',
    isOwner: false,
    assertAuthenticated() {},
    hasRole: () => false,
    can: (permission) => ['notifications.dead-letter.read', 'notifications.dead-letter.replay'].includes(permission),
  };
}

test('governed dead-letter replay resets delivery state, increments replay count, and audits the operation', async () => {
  const workflow = new MemoryWorkflowRepository();
  await workflow.appendOutbox({
    id: 'outbox-dead-1', event: 'workflow:task-created', status: 'dead-letter', attempts: 8,
    payload: { taskId: 'task-1', secretToken: 'must-not-be-projected' },
    lastError: { name: 'Error', code: 'DELIVERY_FAILED', message: 'Delivery failed.' },
    deadLetteredAt: '2026-08-28T10:00:00.000Z',
    createdAt: '2026-08-28T09:00:00.000Z',
    updatedAt: '2026-08-28T10:00:00.000Z',
  });
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow', repository: workflow }));
  const notifications = new MemoryNotificationRepository();
  const csrf = new NotificationCsrf({ secret: 'development-notification-operations-csrf-secret' });
  const service = new NotificationOperationsService({ sources, repository: notifications, csrf, worker: null, config: { replay: { minReasonChars: 30, maxReplays: 3 } } });
  const operator = actor();

  const detail = await service.deadLetter(operator, 'workflow', 'outbox-dead-1');
  assert.deepEqual(detail.record.payloadKeys, ['taskId']);
  const replayed = await service.replay(operator, {
    source: 'workflow',
    recordId: 'outbox-dead-1',
    expectedUpdatedAt: detail.record.updatedAt,
    reason: 'The transport configuration was corrected and verified before this governed replay.',
    csrf: detail.csrf.replay,
    requestId: 'request-1',
    correlationId: 'correlation-1',
  });

  assert.equal(replayed.status, 'retry');
  assert.equal(replayed.replayCount, 1);
  assert.equal(replayed.attempts, 0);
  const [audit] = await notifications.listOperationsAudit({ limit: 10 });
  assert.equal(audit.operation, 'outbox.dead-letter.replay');
  assert.equal(audit.beforeStatus, 'dead-letter');
  assert.equal(audit.afterStatus, 'retry');

  await assert.rejects(
    service.replay(operator, {
      source: 'workflow', recordId: 'outbox-dead-1', reason: 'A second replay must not bypass the dead-letter-only governance boundary.',
      csrf: detail.csrf.replay,
    }),
    (error) => error.code === 'NOTIFICATION_REPLAY_STATUS_INVALID',
  );
});
