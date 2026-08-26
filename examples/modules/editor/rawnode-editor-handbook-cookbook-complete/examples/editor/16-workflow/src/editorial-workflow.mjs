'use strict';

import { EditorialWorkflow } from '../../_support/enterprise-source.js';

const events = [];
const workflow = new EditorialWorkflow({
  authorize: async (ability, actor) => actor?.roles?.includes('editor') && ability.startsWith('workflow.'),
  events: { emit: (event, payload) => events.push({ event, payload }) },
});
let document = {
  id: 'workflow-doc',
  version: 0,
  tenantId: 'tenant-a',
  workspaceId: 'docs',
  workflow: { state: 'draft', history: [] },
};
const actor = { id: 'editor-1', roles: ['editor'] };
for (const state of ['in_review', 'approved', 'published', 'archived']) {
  document = await workflow.transition(document, {
    to: state,
    actor,
    expectedVersion: document.version,
    reason: `Move to ${state}`,
  });
}
process.stdout.write(`${JSON.stringify({ document, events: events.map((row) => row.event) }, null, 2)}\n`);
