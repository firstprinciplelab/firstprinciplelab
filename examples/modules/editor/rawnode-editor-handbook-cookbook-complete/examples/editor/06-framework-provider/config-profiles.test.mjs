'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_CONFIG_PROFILES, createEditorConfig } from 'rawnode/editor';

test('documented Core profiles match the current source', () => {
  assert.deepEqual(Array.from(EDITOR_CONFIG_PROFILES).sort(), ['collaborative', 'compat', 'production', 'readonly', 'testing']);
  const production = createEditorConfig({ profile: 'production' });
  assert.equal(production.security.requireAuthentication, true);
  assert.equal(production.security.defaultAuthorization, 'deny');
  assert.equal(production.outbox.worker, true);
});
