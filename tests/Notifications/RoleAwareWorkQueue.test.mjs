'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RoleAwareWorkQueueService from '../../app/Notifications/Services/RoleAwareWorkQueueService.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';

function actor(input = {}) {
  const roles = new Set(input.roles || []);
  const permissions = new Set(input.permissions || []);
  return {
    id: input.id || 'actor-1', organizationId: 'first-principle-lab', roles: [...roles], isOwner: false,
    assertAuthenticated() {}, hasRole: (role) => roles.has(role), can: (permission) => permissions.has(permission),
  };
}
function runtime(domain) {
  return { service: { async workQueue() { return { tasks: [{ id: `${domain}-task`, instanceId: `${domain}-instance`, subjectId: `${domain}-subject`, role: `${domain}.reviewer`, label: `${domain} review`, status: 'open', createdAt: '2026-08-28T00:00:00.000Z' }], instances: [{ id: `${domain}-instance`, subjectId: `${domain}-subject`, state: 'REVIEW', version: 1, updatedAt: '2026-08-28T00:00:00.000Z' }] }; } } };
}

test('unified queue omits unauthorized domains and counts', async () => {
  const service = new RoleAwareWorkQueueService({ publication: runtime('publication'), research: runtime('research'), rawnode: runtime('rawnode'), notifications: new MemoryNotificationRepository() });
  const queue = await service.queue(actor({ roles: ['research.researcher'], permissions: ['research.workspace.access'] }));
  assert.deepEqual(queue.domains.map((entry) => entry.key), ['research']);
  assert.equal(queue.tasks.length, 1);
  assert.equal(queue.tasks[0].domain, 'research');
});
