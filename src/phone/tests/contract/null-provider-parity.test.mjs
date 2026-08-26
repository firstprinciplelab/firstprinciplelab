'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Phone from '../../index.mjs';

const require = createRequire(import.meta.url);
const CommonJsPhone = require('../../index.cjs');

test('Null provider is a successful no-op in both CommonJS and native ESM', async () => {
  const common = new CommonJsPhone({
    defaultProvider: 'null',
    providers: { null: {} },
    retryOptions: { attempts: 1, delay: 0 },
    logging: { enabled: false },
  });
  const native = new Phone({
    profile: 'v1',
    defaultProvider: 'null',
    providers: { null: {} },
    retryOptions: { attempts: 1, delay: 0 },
    logging: { enabled: false },
  });

  try {
    const raw = await common.sendSMS({
      to: '+15555550191',
      message: 'null commonjs',
      idempotencyKey: 'null:commonjs',
    });
    assert.equal(raw.status, 'accepted');

    const result = await native.sendDetailed({
      to: '+15555550192',
      text: 'null esm',
      idempotencyKey: 'null:esm',
    });
    assert.equal(result.ok, true);
    assert.equal(result.accepted, true);
    assert.equal(result.status, 'accepted');
    assert.equal(result.raw.null, true);
  } finally {
    await common.close();
    await native.close();
  }
});
