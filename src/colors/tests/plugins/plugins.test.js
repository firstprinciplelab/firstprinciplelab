'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors, HookBus } from '../../index.js';

test('hook bus is prioritized, disposable, and failure-isolated', () => {
  const events = [];
  const hooks = new HookBus();
  const offLow = hooks.on('render', () => events.push('low'), { priority: 1 });
  hooks.on('render', () => events.push('high'), { priority: 10 });
  hooks.on('render', () => { throw new Error('isolated'); }, { priority: 5 });
  hooks.emitSync('render');
  assert.deepEqual(events, ['high', 'low']);
  assert.equal(offLow(), true);
  assert.equal(hooks.listenerCount('render'), 2);
});

test('plugins can extend one runtime without leaking into another', async () => {
  const one = createColors({ legacy: false });
  const two = createColors({ legacy: false });
  let disposed = 0;
  try {
    const handle = one.use(({ colors, onDispose }) => {
      colors.alias('pluginBrand', ['bold', 'cyan']);
      onDispose(() => { disposed++; });
    }, { name: 'brand-plugin' });
    await handle.ready;
    assert.equal(typeof one.pluginBrand, 'function');
    assert.equal(Object.prototype.hasOwnProperty.call(two, 'pluginBrand'), false);

    assert.throws(() => one.use(() => {}, { name: 'brand-plugin' }), /already registered/i);
    handle.dispose();
    assert.equal(disposed, 1);
  } finally {
    await one.dispose();
    await two.dispose();
  }
});

test('object plugins receive a callable compatibility-safe enterprise context', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 0 });
  let callable = false;
  let disposed = 0;
  try {
    const handle = colors.use({
      name: 'object-context',
      register(ctx) {
        callable = typeof ctx === 'function' && ctx('plain') === 'plain';
        assert.equal(typeof ctx.red, 'function');
        assert.equal(ctx.colors, colors);
        assert.equal(typeof ctx.onDispose, 'function');
        assert.doesNotThrow(() => Reflect.ownKeys(ctx));
        ctx.alias('temporaryAlias', ['bold', 'cyan']);
        ctx.defineTheme('temporary-theme', {
          extends: 'default',
          roles: { temporary: 'temporaryAlias' },
        });
        ctx.registerRenderer('temporary-renderer', { render: () => 'temporary' });
        ctx.registerDataSource('temporary-source', {
          async read() { return 1; },
          async close() { disposed++; },
        });
        ctx.onDispose(() => { disposed++; });
      },
    });

    await handle.ready;
    assert.equal(callable, true);
    assert.equal(typeof colors.temporaryAlias, 'function');
    assert.equal(colors.runtime.themes.has('temporary-theme'), true);
    assert.equal(colors.runtime.renderers.has('temporary-renderer'), true);
    assert.equal(colors.dataSources.has('temporary-source'), true);

    await handle.dispose();
    assert.equal(colors.runtime.aliases.has('temporaryAlias'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(colors, 'temporaryAlias'), false);
    assert.equal(colors.runtime.themes.has('temporary-theme'), false);
    assert.equal(colors.runtime.renderers.has('temporary-renderer'), false);
    assert.equal(colors.dataSources.has('temporary-source'), false);
    assert.equal(disposed, 2);
  } finally {
    await colors.dispose();
  }
});

test('replacement plugin disposal cannot delete the replacement record', async () => {
  const colors = createColors({ legacy: false });
  let releaseOld;
  try {
    const first = colors.use({
      name: 'replaceable',
      register(ctx) {
        ctx.onDispose(() => new Promise((resolve) => { releaseOld = resolve; }));
      },
    });
    await first.ready;

    const second = colors.use({
      name: 'replaceable',
      register(ctx) { ctx.alias('replacementStyle', 'green'); },
    }, { duplicate: 'replace' });
    await second.ready;
    assert.equal(colors.runtime.plugins.get('replaceable'), second);

    releaseOld();
    await first.dispose();
    assert.equal(colors.runtime.plugins.get('replaceable'), second);
    assert.equal(typeof colors.replacementStyle, 'function');
  } finally {
    await colors.dispose();
  }
});

test('plugin batches honor dependencies, before/after constraints, and priority', async () => {
  const colors = createColors({ legacy: false });
  const order = [];
  try {
    const plugins = [
      { name: 'telemetry', after: 'theme', requires: 'core', register() { order.push('telemetry'); } },
      { name: 'theme', before: 'telemetry', priority: 100, register() { order.push('theme'); } },
      { name: 'core', priority: 10, register() { order.push('core'); } },
    ];

    const plan = colors.runtime.plugins.plan(plugins);
    assert.deepEqual(plan.order, ['core', 'theme', 'telemetry']);
    const handles = await colors.runtime.plugins.useAll(plugins);
    assert.deepEqual(order, ['core', 'theme', 'telemetry']);
    assert.equal(handles.length, 3);
  } finally {
    await colors.dispose();
  }
});

test('plugin batch cycles are rejected before registration starts', async () => {
  const colors = createColors({ legacy: false });
  let registered = 0;
  try {
    const plugins = [
      { name: 'a', after: 'b', register() { registered++; } },
      { name: 'b', after: 'a', register() { registered++; } },
    ];
    assert.throws(() => colors.runtime.plugins.plan(plugins), /cycle/i);
    await assert.rejects(() => colors.runtime.plugins.useAll(plugins), /cycle/i);
    assert.equal(registered, 0);
  } finally {
    await colors.dispose();
  }
});

test('plugin batch failure rolls back only resources installed by the batch', async () => {
  const colors = createColors({ legacy: false });
  const events = [];
  try {
    await colors.useAsync({ name: 'existing', register() { events.push('existing'); } });
    await assert.rejects(() => colors.runtime.plugins.useAll([
      { name: 'first', register(ctx) { events.push('first'); ctx.onDispose(() => events.push('first:disposed')); } },
      { name: 'broken', after: 'first', register() { throw new Error('broken plugin'); } },
    ]), /broken plugin/);

    assert.deepEqual(events, ['existing', 'first', 'first:disposed']);
    assert.equal(colors.runtime.plugins.has('existing'), true);
    assert.equal(colors.runtime.plugins.has('first'), false);
    assert.equal(colors.runtime.plugins.has('broken'), false);
  } finally {
    await colors.dispose();
  }
});
