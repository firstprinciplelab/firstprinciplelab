import test from 'node:test';
import assert from 'node:assert/strict';
import FileAccessPolicy from '../../app/Files/Authorization/FileAccessPolicy.js';

const asset = { organizationId: 'fpl-main', clientOrganizationId: 'client-a' };
const version = { id: 'version-1', state: 'CLIENT_AVAILABLE' };

test('client file access requires same organization, permission, state, and active grant', async () => {
  const policy = new FileAccessPolicy();
  const repository = {
    findActiveGrant: async (query) => query.subjectId === 'client-a' ? { id: 'grant-1' } : null,
  };
  const actor = {
    id: 'client-user', authenticated: true, organizationId: 'client-a',
    roles: ['client.member'], permissions: ['client.files.read'],
  };
  assert.equal((await policy.assertClient(actor, asset, version, repository)).id, 'grant-1');
  await assert.rejects(policy.assertClient({ ...actor, organizationId: 'client-b' }, asset, version, repository));
});
