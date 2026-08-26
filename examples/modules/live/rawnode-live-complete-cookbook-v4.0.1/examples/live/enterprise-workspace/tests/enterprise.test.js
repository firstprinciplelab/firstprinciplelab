'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import IncidentBoard from '../app/Http/Live/IncidentBoard.js';
import SupportRoom from '../app/Http/Live/SupportRoom.js';
import EnforceWorkspacePolicy from '../app/Http/Live/Middleware/EnforceWorkspacePolicy.js';

test('enterprise components isolate room and persistence identities per tenant', async () => {
  const a = new IncidentBoard({ tenantId: 'a' }); await a.mount();
  const b = new IncidentBoard({ tenantId: 'b' }); await b.mount();
  assert.notEqual(a.getBroadcastRoom(), b.getBroadcastRoom());
  assert.notEqual(a._persistBaseKey(), b._persistBaseKey());
  const support = new SupportRoom({ tenantId: 'a', userHash: 'u1' }); await support.mount();
  support.send('Need help');
  assert.equal(support.state.messages.length, 1);
});

test('workspace middleware fails closed for missing authentication and ability', async () => {
  const middleware = new EnforceWorkspacePolicy();
  await assert.rejects(() => middleware.handle({ identity: { tenantId: 'a' }, component: { constructor: { actions: {} }, ctx: { tenantId: 'a' } }, action: 'view', app: null }, async () => true), /Authentication required/);
  const denied = { resolve: (key) => key === 'access' ? { can: async () => false } : null };
  await assert.rejects(() => middleware.handle({ identity: { tenantId: 'a', user: { id: 'u1' } }, component: { constructor: { actions: { update: { ability: 'incidents.update' } } }, ctx: { tenantId: 'a' } }, action: 'update', app: denied }, async () => true), /Ability denied/);
});
