

'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('onboarding routes precede fallback, use governed controllers, and mark mutations as CSRF-protected', async () => {
  const source = await readFile(new URL('../../routes/web.js', import.meta.url), 'utf8');
  const invitation = source.indexOf("Router.get('/invitations/:token'");
  const fallback = source.indexOf("Router.get('*'");
  assert.ok(invitation >= 0 && fallback > invitation);
  assert.match(source, /GovernedPublicationWorkflowController/);
  assert.match(source, /GovernedResearchWorkflowController/);
  assert.match(source, /GovernedRawNodeReleaseWorkflowController/);
  assert.match(source, /workspace\.governance\.members\.offboard'[\s\S]*csrf: true[\s\S]*recentAuth: true/);
  assert.match(source, /workspace\.security\.passkeys\.register'[\s\S]*csrf: true/);
});
