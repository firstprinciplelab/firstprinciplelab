'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_EDITORIAL_TRANSITIONS, EditorialWorkflow } from '../_support/enterprise-source.js';

test('workflow follows only the current transition graph', async () => {
  const workflow = new EditorialWorkflow({ authorize: async () => true });
  const draft = { id: 'doc', version: 0, workflow: { state: 'draft', history: [] } };
  assert.deepEqual(DEFAULT_EDITORIAL_TRANSITIONS.draft, ['in_review', 'archived']);
  assert.equal(workflow.canTransition('draft', 'in_review'), true);
  assert.equal(workflow.canTransition('draft', 'published'), false);
  const review = await workflow.transition(draft, {
    to: 'in_review',
    actor: { id: 'reviewer' },
    expectedVersion: 0,
    reason: 'Ready for review',
  });
  assert.equal(review.workflow.state, 'in_review');
  assert.equal(review.workflow.history.length, 1);
  assert.equal(review.version, 0);
  await assert.rejects(
    workflow.transition(draft, { to: 'published', actor: { id: 'reviewer' } }),
    (error) => error?.code === 'ERR_EDITOR_WORKFLOW_TRANSITION',
  );
});
