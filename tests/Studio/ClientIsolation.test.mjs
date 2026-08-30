import test from 'node:test';
import assert from 'node:assert/strict';
import ClientIsolationGuard from '../../app/Studio/Security/ClientIsolationGuard.js';

const engagement = {
  id: 'eng-1',
  clientOrganizationId: 'client-a',
};

test('Client isolation denies another organization', () => {
  const guard = new ClientIsolationGuard();
  assert.throws(() => guard.assertActor({
    id: 'user-b',
    authenticated: true,
    organizationId: 'client-b',
    roles: ['client.owner'],
    permissions: [],
  }, engagement));
});

test('Client isolation rejects restricted projection keys recursively', () => {
  const guard = new ClientIsolationGuard();
  assert.throws(() => guard.assertProjection({
    engagement: { id: 'eng-1' },
    nested: { reviewerComments: 'private' },
  }));
});
