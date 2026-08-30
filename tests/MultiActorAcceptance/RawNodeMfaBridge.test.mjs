
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RawNodeMfaBridge from '../../app/Onboarding/Adapters/RawNodeMfaBridge.js';

test('MFA bridge passes the institutional actor and code to RawNode Auth', async () => {
  const calls = [];
  const api = {
    async enroll(user) { calls.push(['enroll', user]); return { provisioningUri: 'otpauth://test' }; },
    async confirm(user, code) { calls.push(['confirm', user, code]); return true; },
    async challenge(user) { calls.push(['challenge', user]); return { id: 'mfa-challenge' }; },
    async verifyDetailed(user, code) { calls.push(['verify', user, code]); return { ok: true, assurance: 2 }; },
    async status() { return { enabled: true }; },
  };
  const bridge = new RawNodeMfaBridge({ mfa: () => api });
  const actor = { id: 'account-1' };
  await bridge.beginEnrollment({ actor });
  await bridge.verifyEnrollment({ actor, response: { code: '123456' } });
  await bridge.challenge({ actor });
  await bridge.verifyChallenge({ actor, response: { code: '654321' } });
  assert.equal(calls[0][1], actor);
  assert.equal(calls[1][2], '123456');
  assert.equal(calls[3][2], '654321');
});
