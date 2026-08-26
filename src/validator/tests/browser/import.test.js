'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('browser runtime imports without DOM or Node polyfills', async () => {
  const module = await import('../../src/runtime/browser/index.mjs');
  assert.equal(typeof module.BrowserValidationRuntime, 'function');
  assert.equal(typeof module.installBrowserValidator, 'function');
  const runtime = new module.BrowserValidationRuntime({ remote: false, crossTab: false });
  assert.equal(runtime.started, false);
  await runtime.start(null);
  assert.equal(runtime.started, false);
  await runtime.close();
});

test('browser entry does not auto-install globals', async () => {
  const before = globalThis.RawNode?.validator;
  await import('../../src/runtime/browser/index.mjs');
  assert.equal(globalThis.RawNode?.validator, before);
});

test('remote browser validation preserves authoritative envelope metadata and validity', async () => {
  const { RemoteValidationClient } = await import('../../src/runtime/browser/index.mjs');
  const client = new RemoteValidationClient({
    transport: async (request) => ({
      protocolVersion: 1,
      operationId: request.operationId,
      schemaId: request.schemaId,
      schemaBuildId: 'server-build',
      revision: request.revision,
      authority: 'authoritative',
      valid: true,
      serverTiming: { totalMs: 1.25 },
      result: { isValid: true, issues: [], errors: {}, validatedData: { name: 'RawNode' } },
    }),
  });
  const result = await client.validate({ schemaId: 'users.create', schemaBuildId: 'client-build', revision: 7, data: { name: 'RawNode' } });
  assert.equal(result.valid, true);
  assert.equal(result.isValid, true);
  assert.equal(result.authority, 'authoritative');
  assert.equal(result.schemaBuildId, 'server-build');
  assert.equal(result.revision, 7);
  assert.deepEqual(result.serverTiming, { totalMs: 1.25 });
  client.close();
});
