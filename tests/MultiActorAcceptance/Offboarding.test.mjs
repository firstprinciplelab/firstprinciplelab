

'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import InstitutionalIdentityService from '../../app/Identity/Services/InstitutionalIdentityService.js';
import MemoryIdentityRepository from '../../app/Identity/Persistence/MemoryIdentityRepository.js';
import MemoryOnboardingRepository from '../../app/Onboarding/Persistence/MemoryOnboardingRepository.js';
import MembershipLifecycleService from '../../app/Onboarding/Services/MembershipLifecycleService.js';

const hash = { async hash(value) { return `hash:${value}`; }, async verify(value, digest) { return digest === `hash:${value}`; } };
const session = { async rotate() { return 's'; }, async set() {}, async get() { return null; }, async remove() {}, async destroy() {} };
const auth = { async login() {}, async logout() {}, async user() { return null; } };
const access = { async synchronize() {}, async can() { return true; } };
const audit = { async append() {} };
const config = { organization: { id: 'org', name: 'Org', slug: 'org' }, security: { minimumPasswordLength: 14, allowOwnerGovernanceException: false }, session: { absoluteSeconds: 3600, inactivitySeconds: 1800, recentAuthenticationSeconds: 600, key: 'identity' }, bootstrap: { allowOwnerBootstrap: true } };

test('offboarding requires exact step-up and revokes membership, active sessions, and assignments', async () => {
  const identityRepository = new MemoryIdentityRepository();
  const identity = new InstitutionalIdentityService({ repository: identityRepository, hash, session, auth, access, audit, config });
  const owner = await identity.createOwner({ email: 'owner@example.test', name: 'Owner', password: 'owner-password-long' });
  const member = await identity.provisionInvitedMember({ invitationId: 'inv', organizationId: 'org', email: 'r@example.test', name: 'R', roles: ['reviewer'], password: 'reviewer-password-long' });
  const now = new Date().toISOString();
  await identityRepository.createSession({ id: 'session-owner', accountId: owner.accountId, organizationId: 'org', status: 'ACTIVE', authenticatedAt: now, lastStepUpAt: now, absoluteExpiresAt: new Date(Date.now() + 3600000).toISOString(), inactivityExpiresAt: new Date(Date.now() + 1800000).toISOString(), createdAt: now });
  await identityRepository.createSession({ id: 'session-r', accountId: member.account.id, organizationId: 'org', status: 'ACTIVE', createdAt: now });
  const onboarding = new MemoryOnboardingRepository({ assignments: [{ id: 'a1', organizationId: 'org', reviewerMembershipId: member.membership.id, reviewerAccountId: member.account.id, status: 'ACTIVE', version: 1, createdAt: now }] });
  const assertions = [];
  const stepUp = { async assert(input, actor) { assertions.push([input, actor]); return { ok: true }; } };
  const lifecycle = new MembershipLifecycleService({ identity, onboarding, stepUp });
  const ownerIdentity = await identityRepository.findIdentityByAccountId(owner.accountId);
  const ownerSession = await identityRepository.getSession('session-owner');
  const ownerActor = identity.actorFrom(ownerIdentity, ownerSession);
  await lifecycle.offboard({ membershipId: member.membership.id, reason: 'Controlled offboarding verification for the multi-actor acceptance suite.' }, ownerActor);
  assert.equal(assertions[0][0].action, 'identity:member.offboard');
  assert.equal(assertions[0][0].subjectRevision, String(member.membership.version));
  assert.equal((await identityRepository.findMembership({ id: member.membership.id })).status, 'REVOKED');
  assert.equal((await identityRepository.getSession('session-r')).status, 'REVOKED');
  assert.equal((await onboarding.findAssignment('a1')).status, 'REVOKED');
});
