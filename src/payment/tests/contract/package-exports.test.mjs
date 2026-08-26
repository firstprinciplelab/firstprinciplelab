'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as esm from '../../index.mjs';

const require = createRequire(import.meta.url);

test('ESM and CommonJS entry points expose their intended compatibility surfaces', () => {
  const cjs = require('../../index.cjs');
  assert.equal(typeof cjs, 'function');
  assert.equal(typeof cjs.loadEnterprise, 'function');
  assert.equal(typeof esm.PaymentManager, 'function');
  assert.equal(typeof esm.Money, 'function');
  assert.equal(typeof esm.FakePaymentProvider, 'function');
  assert.equal(esm.default, esm.PaymentManager);
});

test('published configuration entry points load in both module systems', async () => {
  const cjsConfig = require('../../config/payment.cjs');
  const esmConfig = await import('../../config/payment.mjs');
  assert.equal(typeof cjsConfig, 'object');
  assert.equal(typeof esmConfig.paymentDefaults, 'function');
  assert.equal(typeof esmConfig.default, 'object');
});
