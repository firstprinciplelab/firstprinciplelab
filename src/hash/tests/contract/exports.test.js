'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import hash, * as module from '../../index.js';

test('historical and enterprise package surfaces are exported', async () => {
  const historical = ['Hash', 'instance', 'core', 'password', 'sum', 'sumStream', 'sumFile', 'hmac', 'b64url', 'hex', 'stableStringify', 'ctEqual', 'randomBytesSafe', 'hooks', 'use', 'supportedAlgos', 'stats', 'setPepper', 'getPepper', 'setFIPSOnly', 'getFIPSOnly'];
  for (const name of historical) assert.ok(name in hash, `default facade should expose ${name}`);
  const enterprise = ['Hash', 'HashManager', 'LegacyHash', 'HashRuntime', 'KdfScheduler', 'KdfExecutor', 'KdfWorkerPool', 'HashPolicy', 'PolicyRegistry', 'PepperKeyring', 'HashMetrics', 'HashHealth'];
  for (const name of enterprise) assert.ok(name in module, `module should export ${name}`);
  assert.equal(typeof hash, 'function');
  await hash.dispose();
});
