

'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryOnboardingRepository from '../../app/Onboarding/Persistence/MemoryOnboardingRepository.js';
import StepUpService from '../../app/Onboarding/Services/StepUpService.js';

const passkeys = { async authenticationOptions() { return { challengeId: 'factor-1' }; }, async verifyAuthentication() { return { status: 'authenticated', metadata: { credentialId: 'cred-1' } }; } };
const mfa = { async challenge() { return {}; }, async verifyChallenge() { return { ok: true }; } };

test('step-up receipt cannot cross organizations, actions, or revisions', async () => {
  const repository = new MemoryOnboardingRepository();
  const service = new StepUpService({ repository, passkeys, mfa, secret: 's'.repeat(32) });
  const actor = { id: 'reviewer', sessionId: 'session', organizationId: 'org' };
  const started = await service.begin({ factor: 'passkey', action: 'workflow:approve', subjectId: 'subject', subjectRevision: 'r1' }, actor);
  await service.verify({ challengeId: started.challenge.id, factorChallengeId: 'factor-1', response: {}, action: 'workflow:approve', subjectId: 'subject', subjectRevision: 'r1' }, actor);
  assert.ok(await service.assert({ action: 'workflow:approve', subjectId: 'subject', subjectRevision: 'r1' }, actor));
  await assert.rejects(() => service.assert({ action: 'workflow:approve', subjectId: 'subject', subjectRevision: 'r1' }, { ...actor, organizationId: 'other' }));
  await assert.rejects(() => service.assert({ action: 'workflow:approve', subjectId: 'subject', subjectRevision: 'r2' }, actor));
  await assert.rejects(() => service.assert({ action: 'workflow:publish', subjectId: 'subject', subjectRevision: 'r1' }, actor));
});
