'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'conflict' });
try {
  const document = await harness.create({ id: 'conflict-doc', text: 'Original' });
  const first = harness.operation('set_title', { id: 'op-first', baseVersion: document.version, title: 'First writer' });
  const stale = harness.operation('set_title', { id: 'op-stale', baseVersion: document.version, title: 'Stale writer' });

  const committed = await harness.apply(document.id, first);
  let conflict = null;
  try {
    await harness.apply(document.id, stale);
  } catch (error) {
    conflict = error.toJSON ? error.toJSON({ includeDetails: true }) : {
      name: error.name,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  process.stdout.write(`${JSON.stringify({
    committedVersion: committed.document.version,
    conflict,
    recovery: 'Reload the canonical document, transform or rebuild the intent, then submit a new operation id.',
  }, null, 2)}\n`);
} finally {
  await harness.close();
}
