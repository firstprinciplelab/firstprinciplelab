'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import definition from '../../app/Research/Definitions/ResearchFindingVerificationWorkflowV1.js';

test('research workflow preserves verified, inconclusive, and refuted outcomes', () => {
  assert.equal(definition.id, 'research-finding-verification');
  for (const state of ['VERIFIED', 'INCONCLUSIVE', 'REFUTED']) assert.ok(definition.state(state));
  assert.equal(definition.transition('classify_verified').to, 'VERIFIED');
  assert.equal(definition.transition('classify_inconclusive').to, 'INCONCLUSIVE');
  assert.equal(definition.transition('classify_refuted').to, 'REFUTED');
});
