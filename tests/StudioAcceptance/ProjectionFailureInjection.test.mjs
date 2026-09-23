import test from 'node:test';
import assert from 'node:assert/strict';
import ClientProjectionFailureInjector from '../../app/Studio/Security/ClientProjectionFailureInjector.js';
import ClientIsolationGuard from '../../app/Studio/Security/ClientIsolationGuard.js';

test('failure injection proves recursive projection rejection', () => {
  const guard = new ClientIsolationGuard();
  const injector = new ClientProjectionFailureInjector();
  const projection = { engagement: { id: 'eng-1' }, deliverables: [] };
  for (const mode of ['reviewer-comments', 'credential', 'internal']) {
    assert.throws(() => guard.assertProjection(injector.inject(projection, mode)));
  }
});
