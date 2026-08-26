'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Facade } from '../../src/support/Facade.js';
import { Auth } from '../../src/support/Facades/Auth.js';
import { Hash } from '../../src/support/Hash.js';
import { Jwt } from '../../src/support/Jwt.js';
import { FacadeRegistry } from '../../src/support/registries/FacadeRegistry.js';
import { SupportContextManager } from '../../src/support/context/SupportContext.js';
import { SupportMetrics } from '../../src/support/observability/SupportMetrics.js';
import { SupportHookBus } from '../../src/support/observability/SupportHookBus.js';
import { PipelineExecutor } from '../../src/support/pipeline/PipelineExecutor.js';
import { PipelineResolver } from '../../src/support/pipeline/PipelineResolver.js';
import { dataSet, withTimeout } from '../../src/support/helpers/index.js';
import { createSupportTestApplication } from '../../src/support/testing/index.js';

test('production facades require an explicit application context', async () => {
  const fixture = createSupportTestApplication({ auth: { user() { return 'user'; } } }, { profile: 'production' });
  await fixture.manager.start();
  try {
    assert.throws(() => Auth.user(), (error) => error.code === 'SUPPORT_FACADE_APPLICATION_UNAVAILABLE');
    assert.equal(await Facade.runWithApplication(fixture.app, async () => Auth.user()), 'user');
  } finally { await fixture.manager.close(); }
});

test('compat facade fallback restores the previously active application', async () => {
  const first = createSupportTestApplication({ auth: { user() { return 'first'; } } }, { profile: 'compat' });
  const second = createSupportTestApplication({ auth: { user() { return 'second'; } } }, { profile: 'compat' });
  await first.manager.start();
  await second.manager.start();
  try {
    assert.equal(Auth.user(), 'second');
    await second.manager.close();
    assert.equal(Auth.user(), 'first');
  } finally {
    await first.manager.close();
    if (!second.manager.closed) await second.manager.close();
  }
  assert.throws(() => Auth.user(), (error) => error.code === 'SUPPORT_FACADE_APPLICATION_UNAVAILABLE');
});

test('legacy Hash and Jwt cleanup removes every application-local override', async () => {
  const app = {};
  const marker = { marker: true };
  Hash.configure({ enabled: false }, { app });
  Hash.setManager(marker, { app });
  Hash.setRuntime(marker, { app });
  Jwt.configure({ enabled: false }, { app });
  Jwt.setRuntime(marker, { app });
  Jwt.setSupportRuntime(marker, { app });
  Jwt.setSecret('application-only-secret', { app });

  assert.equal(Hash.clearApplication(app), true);
  assert.equal(Jwt.clearApplication(app), true);
  assert.equal(Hash.manager({ app }), null);
  assert.equal(Jwt.runtime({ app }), null);
  assert.equal(Jwt.status({ app }).source, 'static');
  assert.match(await Hash.make('clean', { app }), /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.equal(typeof Jwt.sign({ clean: true }, { app, secret: 'explicit-clean-secret' }), 'string');
});

test('wildcard once hooks are removed from their owning registry', async () => {
  const hooks = new SupportHookBus();
  let calls = 0;
  hooks.on('*', () => { calls++; }, { once: true });
  await hooks.dispatch('first', {});
  await hooks.dispatch('second', {});
  assert.equal(calls, 1);
  assert.equal(hooks.snapshot().listeners, 0);
});

test('support contexts track duplicate ids independently and record rejections', async () => {
  const metrics = new SupportMetrics({ historyLimit: 0 });
  const contexts = new SupportContextManager({ metrics });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const first = contexts.run({ id: 'same' }, async () => await gate);
  const second = contexts.run({ id: 'same' }, async () => await gate);
  assert.equal(contexts.snapshot().active, 2);
  release('done');
  assert.deepEqual(await Promise.all([first, second]), ['done', 'done']);
  await assert.rejects(contexts.run({ id: 'failure' }, async () => { throw new Error('boom'); }), /boom/);
  const failed = metrics.snapshot().counters.find((entry) => entry.name === 'contexts_completed_total' && entry.labels.result === 'error');
  assert.equal(failed?.value, 1);
  contexts.close();
});

test('support helpers reject prototype-polluting paths and propagate upstream aborts', async () => {
  const target = {};
  assert.throws(() => dataSet(target, '__proto__.polluted', true), /Unsafe data path/);
  assert.equal(Object.prototype.polluted, undefined);

  const controller = new AbortController();
  const pending = withTimeout(new Promise(() => {}), 0, { signal: controller.signal });
  controller.abort(new Error('cancelled'));
  await assert.rejects(pending, /cancelled/);
});

test('facade registry replacement removes stale aliases and protects collisions', () => {
  const registry = new FacadeRegistry({ duplicatePolicy: 'replace' });
  registry.register('Alpha', { accessor: 'alpha', aliases: ['OldAlpha'] });
  registry.register('Alpha', { accessor: 'alpha.v2', aliases: ['NewAlpha'] });
  assert.equal(registry.has('OldAlpha'), false);
  assert.equal(registry.get('NewAlpha')?.accessors[0], 'alpha.v2');
  registry.register('Beta', { accessor: 'beta', aliases: ['Shared'] });
  assert.throws(() => registry.register('Gamma', { accessor: 'gamma', aliases: ['Shared'] }), (error) => error.code === 'SUPPORT_FACADE_ALIAS_COLLISION');
});

test('pipeline resolver supports alias chains, detects cycles, and executor is standalone', async () => {
  const middleware = async (context, next) => { context.value++; return await next(); };
  const container = { tryResolveAsync(key, fallback) { return key === 'final-middleware' ? middleware : fallback; } };
  const resolver = new PipelineResolver({ container });
  resolver.alias('first', 'second').alias('second', 'final-middleware');
  const descriptors = resolver.prepare(['first']);
  const executor = new PipelineExecutor({ resolver });
  assert.equal(await executor.compile(descriptors, async (context) => context.value)({ value: 1 }), 2);

  resolver.alias('cycle-a', 'cycle-b').alias('cycle-b', 'cycle-a');
  await assert.rejects(() => resolver.resolve(resolver.prepare(['cycle-a'])[0], {}), (error) => error.code === 'SUPPORT_PIPELINE_ALIAS_CYCLE');

  const standalone = new PipelineExecutor();
  const direct = standalone.resolver.prepare([async (context, next) => { context.ok = true; return await next(); }]);
  assert.equal(await standalone.compile(direct, async (context) => context.ok)({}), true);
});
