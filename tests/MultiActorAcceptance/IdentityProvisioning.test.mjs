

'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import InstitutionalIdentityService from '../../app/Identity/Services/InstitutionalIdentityService.js';
import MemoryIdentityRepository from '../../app/Identity/Persistence/MemoryIdentityRepository.js';

const hash = { async hash(value) { return `hash:${value}`; }, async verify(value, digest) { return digest === `hash:${value}`; } };
const session = { async rotate() { return 'session-1'; }, async set() {}, async get() { return null; }, async remove() {}, async destroy() {} };
const auth = { async login() {}, async logout() {}, async user() { return null; } };
const synchronized = [];
const access = { async synchronize(value) { synchronized.push(value); }, async can() { return true; } };
const audit = { async append() {} };
const config = { organization: { id: 'fpl-main', name: 'First Principle Lab', slug: 'first-principle-lab' }, security: { minimumPasswordLength: 14, allowOwnerGovernanceException: false }, session: { absoluteSeconds: 3600, inactivitySeconds: 1800, recentAuthenticationSeconds: 600, key: 'identity' }, bootstrap: { allowOwnerBootstrap: true } };

test('invited members are credentialed, permissioned, Access-synchronized, and idempotent by invitation', async () => {
  const repository = new MemoryIdentityRepository();
  const service = new InstitutionalIdentityService({ repository, hash, session, auth, access, audit, config });
  await service.createOwner({ email: 'owner@example.test', name: 'Owner', password: 'owner-password-long', createdBy: 'test' });
  const input = { invitationId: 'inv-1', organizationId: 'fpl-main', email: 'reviewer@example.test', name: 'Reviewer', roles: ['reviewer'], password: 'reviewer-password-long' };
  const first = await service.provisionInvitedMember(input);
  const second = await service.provisionInvitedMember(input);
  assert.equal(await hash.verify('reviewer-password-long', first.account.passwordHash), true);
  assert.equal(first.membership.status, 'ACTIVE');
  assert.ok(first.membership.permissions.includes('workspace.access'));
  assert.equal(second.account.id, first.account.id);
  assert.equal(second.membership.id, first.membership.id);
  assert.equal(second.created, false);
  assert.equal(second.recovered, true);
  assert.ok(synchronized.some((entry) => entry.actorId === first.account.id));
  assert.equal((await repository.listMemberships({ invitationId: 'inv-1' })).length, 1);
});
