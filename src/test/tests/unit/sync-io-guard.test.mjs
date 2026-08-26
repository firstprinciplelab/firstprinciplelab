'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SyncIoGuard } from '../../src/workers/SyncIoGuard.mjs';
import { runWithExecutionContext } from '../../src/runtime/ExecutionContext.mjs';

function execute(mode, callback = () => fs.statSync(import.meta.filename)) {
  const violations = [];
  const guard = new SyncIoGuard({ mode, onViolation: (value) => violations.push(value) }).install();
  try {
    const result = runWithExecutionContext({ testId: `sync-${mode}` }, callback);
    return { result, violations };
  } finally {
    guard.restore();
  }
}

test('sync I/O audit records user operations without blocking them', () => {
  const { result, violations } = execute('audit');
  assert.equal(result.isFile(), true);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].operation, 'fs.statSync');
  assert.equal(violations[0].origin, 'user');
});

test('sync I/O enforcement modes distinguish user and framework policies', () => {
  assert.throws(() => execute('enforce'), (error) => error?.code === 'RNT_SYNC_IO_BLOCKED' && error?.origin === 'user');
  assert.doesNotThrow(() => execute('framework-only'));
  assert.throws(() => execute('all'), (error) => error?.code === 'RNT_SYNC_IO_BLOCKED');
});
