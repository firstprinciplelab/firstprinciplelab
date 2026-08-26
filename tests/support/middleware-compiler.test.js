'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MiddlewareCompiler } from '../../src/support/MiddlewareCompiler.js';
import { createSupportTestApplication } from '../../src/support/testing/index.js';

function response() {
  return {
    headersSent: false,
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; this.headersSent = true; return value; },
  };
}

test('compat middleware compiler preserves legacy 500 rendering', async () => {
  const fixture = createSupportTestApplication({ logger: { error() {} } }, { profile: 'compat' });
  await fixture.manager.start();
  try {
    const compiler = new MiddlewareCompiler(fixture.container);
    const run = compiler.compile([async () => { throw new Error('boom'); }], async () => 'never');
    const res = response();
    const output = await run({}, res);
    assert.equal(output, undefined);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: 'Internal Server Error' });
  } finally { await fixture.manager.close(); }
});

test('strict middleware compiler propagates unhandled errors', async () => {
  const fixture = createSupportTestApplication({ logger: { error() {} } }, { profile: 'strict' });
  await fixture.manager.start();
  try {
    const compiler = new MiddlewareCompiler(fixture.container);
    const run = compiler.compile([async () => { throw new Error('boom'); }], async () => 'never');
    await assert.rejects(() => run({}, response()), /Middleware/);
  } finally { await fixture.manager.close(); }
});
