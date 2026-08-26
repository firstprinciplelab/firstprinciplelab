'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import ProductionSecurityBaseline from '../../app/Security/Baselines/ProductionSecurityBaseline.js';
test('ProductionSecurityBaseline is stable', () => {
  const contract = ProductionSecurityBaseline.describe();
  assert.equal(contract.kind, 'baseline');
  assert.equal(contract.id, 'production');
});
