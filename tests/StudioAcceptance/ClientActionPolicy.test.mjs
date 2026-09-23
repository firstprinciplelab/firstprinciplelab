import test from 'node:test';
import assert from 'node:assert/strict';
import ClientActionPolicy from '../../app/Studio/Authorization/ClientActionPolicy.js';

const actor = { id: 'client-user', organizationId: 'client-a' };
const engagement = { id: 'eng-1', clientOrganizationId: 'client-a', state: 'CLIENT_REVIEW', version: 4 };

test('client action policy binds approval to state, version, organization, and decision', () => {
  const policy = new ClientActionPolicy();
  const result = policy.assert({
    action: 'approval', engagement, actor, expectedVersion: 4,
    idempotencyKey: 'commissioning-idempotency-key-1', input: { decision: 'APPROVED' },
  });
  assert.equal(result.type, 'CLIENT_APPROVAL');
  assert.equal(result.decision, 'APPROVED');
  assert.throws(() => policy.assert({
    action: 'approval', engagement, actor, expectedVersion: 3,
    idempotencyKey: 'commissioning-idempotency-key-2', input: { decision: 'APPROVED' },
  }));
  assert.throws(() => policy.assert({
    action: 'approval', engagement, actor: { ...actor, organizationId: 'client-b' },
    expectedVersion: 4, idempotencyKey: 'commissioning-idempotency-key-3',
    input: { decision: 'APPROVED' },
  }));
});
