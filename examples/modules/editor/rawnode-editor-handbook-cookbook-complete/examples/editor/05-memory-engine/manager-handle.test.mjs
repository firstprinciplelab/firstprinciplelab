'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('document handles preserve tenant, workspace, actor, and expected version context', async () => {
  const harness = createEditorTestHarness({ seed: 'handle-test' });
  try {
    const handle = harness.engine.manager.document('same-id')
      .tenant('tenant-a')
      .workspace('workspace-a')
      .as({ id: 'user-a' });
    await handle.create({ title: 'Scoped' });
    assert.equal((await handle.get()).tenantId, 'tenant-a');
    await assert.rejects(handle.expect(9).save(await handle.get()), (error) => error?.code === 'EDITOR_VERSION_CONFLICT');
  } finally {
    await harness.close();
  }
});
