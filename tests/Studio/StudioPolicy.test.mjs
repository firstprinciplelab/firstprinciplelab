import test from 'node:test';
import assert from 'node:assert/strict';
import StudioWorkflowPolicy from '../../app/Studio/Authorization/StudioWorkflowPolicy.js';

test('Client approval requires the actor to belong to the engagement client organization', () => {
  const policy = new StudioWorkflowPolicy();
  const transition = {
    id: 'client_approve',
    permission: 'client.approvals.create',
    actorSide: 'CLIENT',
  };
  assert.doesNotThrow(() => policy.assert({
    id: 'client-user',
    authenticated: true,
    organizationId: 'client-a',
    roles: ['client.owner'],
    permissions: [],
  }, transition, {
    organizationId: 'fpl-main',
    clientOrganizationId: 'client-a',
  }));
  assert.throws(() => policy.assert({
    id: 'other-user',
    authenticated: true,
    organizationId: 'client-b',
    roles: ['client.owner'],
    permissions: [],
  }, transition, {
    organizationId: 'fpl-main',
    clientOrganizationId: 'client-a',
  }));
});
