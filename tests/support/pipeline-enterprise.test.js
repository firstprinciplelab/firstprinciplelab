'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PipelineExecutor } from '../../src/support/pipeline/PipelineExecutor.js';
import { PipelineResolver } from '../../src/support/pipeline/PipelineResolver.js';
import { safeResolveAsync } from '../../src/support/safe.js';

test('compiled pipeline can preserve an existing route context by identity', async () => {
  const resolver = new PipelineResolver();
  const executor = new PipelineExecutor({ resolver });
  const context = { protocol: 'http', request: {}, response: {}, touched: false };
  const descriptors = resolver.prepare([
    async (received, next) => {
      assert.equal(received, context);
      received.touched = true;
      return await next();
    },
  ], { protocol: 'http' });
  const compiled = executor.compile(descriptors, async (received) => {
    assert.equal(received, context);
    return received.touched;
  }, { preserveInput: true });

  assert.equal(await compiled(context), true);
});

test('route-compatible abort policy wraps AbortSignal reasons through the error factory', async () => {
  const resolver = new PipelineResolver();
  const executor = new PipelineExecutor({
    resolver,
    propagateAbortReason: false,
    errorFactory(kind, message, details) {
      return Object.assign(new Error(message), {
        code: `TEST_${kind.toUpperCase()}`,
        cause: details.cause,
      });
    },
  });
  const controller = new AbortController();
  const reason = new Error('closed by peer');
  controller.abort(reason);
  const descriptors = resolver.prepare([async (_context, next) => await next()]);

  await assert.rejects(
    executor.compile(descriptors, async () => true)({ signal: controller.signal }),
    (error) => error.code === 'TEST_ABORTED' && error.cause === reason,
  );
});

test('safeResolveAsync preserves RawNode tryResolveAsync fallback and options positions', async () => {
  const seen = [];
  const target = {
    async tryResolveAsync(key, fallback, options) {
      seen.push({ key, fallback, options });
      return key === 'service' ? { ok: true } : fallback;
    },
  };
  const options = { signal: new AbortController().signal };
  assert.deepEqual(await safeResolveAsync(target, 'service', null, options), { ok: true });
  assert.equal(seen[0].key, 'service');
  assert.equal(seen[0].fallback, null);
  assert.equal(seen[0].options, options);
});
