'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../../index.cjs');

async function createLab() {
  const manager = new api.ValidatorManager({ profile: 'strict' });
  const universal = new api.UniversalRuntimeLoader({ profile: 'strict' });
  const lab = new api.ValidatorCompatibilityLab({ api, manager, universal, root: process.cwd() });
  return { manager, universal, lab };
}

test('public surface remains backward compatible', async (t) => {
  const { manager, universal, lab } = await createLab();
  t.after(async () => { await universal.close(); await manager.close(); });
  const report = lab.surface();
  assert.equal(report.ok, true);
  assert.deepEqual(report.missing, []);
});

test('v2 behavioral baseline is unchanged', async (t) => {
  const { manager, universal, lab } = await createLab();
  t.after(async () => { await universal.close(); await manager.close(); });
  const report = await lab.compareBehavior({ required: true });
  assert.equal(report.missing, false);
  assert.equal(report.ok, true);
  assert.equal(report.comparison.ok, true);
  assert.equal(report.comparison.changed.length, 0);
});

test('portable differential corpus retains semantic parity', async (t) => {
  const { manager, universal, lab } = await createLab();
  t.after(async () => { await universal.close(); await manager.close(); });
  const report = await lab.parity();
  assert.equal(report.ok, true);
  assert.equal(report.cases.length, 8);
  assert.equal(report.cases.filter((entry) => !entry.ok).length, 0);
});
