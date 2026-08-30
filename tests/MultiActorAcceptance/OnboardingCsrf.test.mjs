

'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import OnboardingCsrf from '../../app/Onboarding/Security/OnboardingCsrf.js';

test('onboarding CSRF proof is purpose-, actor-, session-, organization-, resource-, and revision-bound', () => {
  let now = 1_000;
  const csrf = new OnboardingCsrf({ secret: 'x'.repeat(32), ttlMs: 60_000, clock: { now: () => now } });
  const input = { purpose: 'step-up.verify', actorId: 'a', sessionId: 's', organizationId: 'org', resourceId: 'r', revision: 'v1' };
  const token = csrf.issue(input);
  assert.equal(csrf.verify(token, input).actorId, 'a');
  assert.throws(() => csrf.verify(token, { ...input, organizationId: 'other' }));
  assert.throws(() => csrf.verify(token, { ...input, revision: 'v2' }));
  now += 61_000;
  assert.throws(() => csrf.verify(token, input));
});
