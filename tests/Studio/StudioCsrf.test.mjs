import test from 'node:test';
import assert from 'node:assert/strict';
import StudioCsrf from '../../app/Studio/Security/StudioCsrf.js';

test('Studio CSRF is purpose, actor, organization, resource, and version bound', () => {
  const csrf = new StudioCsrf('a-development-secret-long-enough');
  const token = csrf.issue({
    purpose: 'client:approval',
    actorId: 'actor-1',
    sessionId: 'session-1',
    organizationId: 'client-a',
    resourceId: 'eng-1',
    version: 4,
  });
  assert.equal(csrf.verify(token, {
    purpose: 'client:approval',
    actorId: 'actor-1',
    sessionId: 'session-1',
    organizationId: 'client-a',
    resourceId: 'eng-1',
    version: 4,
  }).version, 4);
  assert.throws(() => csrf.verify(token, {
    purpose: 'client:approval',
    actorId: 'actor-1',
    sessionId: 'session-1',
    organizationId: 'client-b',
    resourceId: 'eng-1',
    version: 4,
  }));
});
