'use strict';

import assert from 'node:assert/strict';

export function assertResult(condition, message) {
  assert.equal(Boolean(condition), true, message);
}

export function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}
