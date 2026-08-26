'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors, MemoryTTY, Spinner, ProgressBar } from '../../index.js';

test('tables and boxes use visible-width-aware layout', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 0, stream: new MemoryTTY(), terminal: { manageSignals: false } });
  try {
    const table = colors.table([
      ['Name', 'Value'],
      ['Emoji 🙂', 0],
      ['Enabled', false],
    ], { maxWidth: 40 }).render();
    assert.match(table, /Emoji 🙂/);
    assert.match(table, /false/);
    assert.match(table, /0/);

    const box = colors.box('Hello 🙂', { title: 'Status', width: 20 }).render();
    assert.match(box, /Status/);
    assert.match(box, /Hello 🙂/);
  } finally {
    await colors.dispose();
  }
});

test('spinner serializes an in-flight frame before its final status', async () => {
  let releaseFrame;
  let frameStartedResolve;
  const frameStarted = new Promise((resolve) => { frameStartedResolve = resolve; });
  const writes = [];
  const session = {
    profile: { isTTY: true, colorLevel: 0 },
    runtime: { resolveStyle: () => null, role: () => null },
    metrics: { recordError() {} },
    register: () => () => true,
    render: async (_id, value) => {
      if (!releaseFrame) {
        frameStartedResolve();
        await new Promise((resolve) => { releaseFrame = resolve; });
      }
      writes.push(value);
      return { written: true };
    },
    writeln: async (value = '') => { writes.push(`${value}\n`); },
    emit() {},
  };

  const spinner = new Spinner(session, { text: 'working', intervalMs: 60_000, unref: true });
  spinner.start();
  await frameStarted;
  const stopping = spinner.stop('done');
  releaseFrame();
  await stopping;

  assert.equal(writes.at(-2), '\rdone');
  assert.equal(writes.at(-1), '\n');
  await spinner.dispose();
});

test('fire-and-forget component rendering reports failures without unhandled rejections', async () => {
  const errors = [];
  const session = {
    profile: { isTTY: true, colorLevel: 0 },
    runtime: { resolveStyle: () => null },
    metrics: { recordError(error, where) { errors.push({ error, where }); } },
    register: () => () => true,
    render: async () => { throw new Error('stream failed'); },
    emit() {},
  };

  const progress = new ProgressBar(session, { total: 1 });
  progress.start();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(errors.length, 1);
  assert.equal(progress.snapshot().lastError.message, 'stream failed');
  await progress.dispose();
});
