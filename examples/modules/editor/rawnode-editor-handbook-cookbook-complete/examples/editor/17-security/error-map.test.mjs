'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorConflictError, EditorValidationError } from 'rawnode/editor';

test('transport-safe errors expose stable status and retryability', () => {
  const conflict = new EditorConflictError('Stale', { serverVersion: 7 });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.retryable, true);
  assert.equal(conflict.toJSON().serverVersion, 7);
  const validation = new EditorValidationError('Invalid');
  assert.equal(validation.statusCode, 422);
  assert.equal(validation.retryable, false);
});
