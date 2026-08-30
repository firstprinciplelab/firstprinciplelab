

'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RawNodePasskeyBridge from '../../app/Onboarding/Adapters/RawNodePasskeyBridge.js';

test('passkey bridge preserves RawNode Auth signatures and flattens registration response data', async () => {
  const calls = [];
  const api = {
    async registrationOptions(user, options) { calls.push(['registration', user, options]); return { challengeId: 'reg-1' }; },
    async verifyRegistration(user, response, options) { calls.push(['verify-registration', user, response, options]); return { ok: true }; },
    async authenticationOptions(options) { calls.push(['authentication', options]); return { challengeId: 'auth-1' }; },
    async authenticate(response, options) { calls.push(['authenticate', response, options]); return { status: 'authenticated', metadata: { credentialId: 'cred-1' } }; },
    repository: { async listForUser(user) { return [{ credentialId: `cred:${user.id}` }]; } },
  };
  const bridge = new RawNodePasskeyBridge({ passkeys: api }, { rpId: 'example.test', origin: 'https://example.test' });
  const actor = { id: 'account-1', email: 'a@example.test', displayName: 'A', organizationId: 'org-1' };
  await bridge.registrationOptions({ actor });
  await bridge.verifyRegistration({ actor, response: { id: 'cred', response: { clientDataJSON: 'client', attestationObject: 'attestation' } }, challengeId: 'reg-1' });
  await bridge.authenticationOptions({ actor });
  await bridge.verifyAuthentication({ actor, response: { id: 'cred' }, factorChallengeId: 'auth-1' });
  assert.equal(calls[0][1], actor);
  assert.equal(calls[1][2].clientDataJSON, 'client');
  assert.equal(calls[1][2].attestationObject, 'attestation');
  assert.equal(calls[1][3].challengeId, 'reg-1');
  assert.equal(calls[3][2].challengeId, 'auth-1');
  assert.equal((await bridge.list({ actor }))[0].credentialId, 'cred:account-1');
});
