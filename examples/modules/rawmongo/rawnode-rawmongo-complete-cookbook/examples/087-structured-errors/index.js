'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoConnectionError, RawMongoTimeoutError, RawMongoValidationError, RawMongoPostCommitError } from '#rawmongo';

export async function main() {
    const errors = [
  new RawMongoConnectionError('connect failed', { phase: 'connect', delivery: 'notAdmitted' }),
  new RawMongoTimeoutError('deadline expired', { phase: 'serverSelection' }),
  new RawMongoValidationError('invalid model', { errors: [{ path: 'email', code: 'required' }] }),
  new RawMongoPostCommitError('cache publication failed', { committed: true, delivery: 'acknowledged' }),
];
for (const error of errors) assert.equal(typeof error.code, 'string');
print('structured-errors', errors.map((error) => ({ name: error.name, code: error.code, phase: error.phase, delivery: error.delivery, committed: error.committed })));
  }

  if (isMain(import.meta.url)) await main();
