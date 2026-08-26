'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('./20260714000000_upgrade_editor_enterprise.js', import.meta.url), 'utf8');

test('enterprise migration defines the required collections and unique identities', () => {
  for (const name of ['editor_documents', 'editor_operations', 'editor_revisions', 'editor_outbox']) assert.match(source, new RegExp(name));
  assert.match(source, /editor_operations_unique_identity/);
  assert.match(source, /editor_revisions_unique_version/);
  assert.match(source, /editor_outbox_operation_event/);
});
