'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('same document id is isolated by tenant and workspace', async () => {
  const harness = createEditorTestHarness({ seed: 'tenancy' });
  try {
    const a = harness.context({ actorId: 'a', tenantId: 'tenant-a', workspaceId: 'docs' });
    const b = harness.context({ actorId: 'b', tenantId: 'tenant-b', workspaceId: 'docs' });
    await harness.engine.create(harness.document({ id: 'shared', title: 'Tenant A', tenantId: 'tenant-a', workspaceId: 'docs' }), a);
    await harness.engine.create(harness.document({ id: 'shared', title: 'Tenant B', tenantId: 'tenant-b', workspaceId: 'docs' }), b);
    assert.equal((await harness.engine.get('shared', { context: a })).title, 'Tenant A');
    assert.equal((await harness.engine.get('shared', { context: b })).title, 'Tenant B');
    assert.equal(await harness.engine.get('shared', { context: harness.context({ tenantId: 'tenant-c', workspaceId: 'docs' }), create: false }), null);
  } finally {
    await harness.close();
  }
});
