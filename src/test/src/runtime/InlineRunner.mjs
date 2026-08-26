'use strict';

import { performance } from 'node:perf_hooks';
import { ConfigLoader, mergeConfig } from '../config/ConfigLoader.mjs';
import { RunContext } from './RunContext.mjs';
import { ReporterBus } from '../reporters/ReporterBus.mjs';
import { SnapshotClient } from '../snapshots/SnapshotClient.mjs';
import { SnapshotManager } from '../snapshots/SnapshotManager.mjs';
import { TestExecutor } from './TestExecutor.mjs';
import { createSummary, mergeFileResult, finalizeSummary } from './summary.mjs';
import { getRegistry } from '../dsl/registry.mjs';
import { expect } from '../assertions/expect.mjs';
import { createMockFacade } from '../workers/mockFacade.mjs';
import { MockSandbox } from '../mocking/MockSandbox.mjs';
import { EXPECT_SYMBOL, MOCK_FACADE_SYMBOL } from '../dsl/symbols.mjs';
import { registerBuiltinFixtures } from '../fixtures/builtins.mjs';
import { registerConfiguredFixtures, registerRawNodeFixtures } from '../fixtures/configured.mjs';

function inlineOverrides(options) {
  const {
    registry: _registry,
    cwd: _cwd,
    config: _config,
    configFile: _configFile,
    overrides,
    ...legacy
  } = options || {};
  return mergeConfig(Object.create(null), legacy, overrides || {});
}

export async function runRegistered(options = {}) {
  const registry = options.registry || getRegistry({ create: false });
  if (!registry) throw new Error('No tests have been registered in the current process.');
  const cwd = options.cwd || process.cwd();
  const config = await new ConfigLoader({ cwd }).load({
    config: options.config,
    configFile: options.configFile,
    overrides: inlineOverrides(options),
  });
  registry.config = config;
  registerBuiltinFixtures(registry);
  await registerConfiguredFixtures(registry, config);
  await registerRawNodeFixtures(registry, config);
  const context = new RunContext(config);
  const reporters = await ReporterBus.create(config);
  reporters.attach(context.events);
  const fileSandbox = new MockSandbox();
  const mock = createMockFacade(fileSandbox);
  const previousExpect = globalThis[EXPECT_SYMBOL];
  const previousMock = globalThis[MOCK_FACADE_SYMBOL];
  globalThis[EXPECT_SYMBOL] = expect;
  globalThis[MOCK_FACADE_SYMBOL] = mock;

  const persistentFile = registry.file && !String(registry.file).startsWith('<') ? registry.file : null;
  const snapshotManager = new SnapshotManager(config);
  const prepared = persistentFile
    ? await snapshotManager.prepare(persistentFile)
    : { records: {}, update: config.snapshots.update, file: null, maxBytes: config.security.maxSnapshotBytes };
  const snapshots = new SnapshotClient(prepared);
  const startedAt = performance.now();

  try {
    await context.emit('run:start', { totalFiles: 1, concurrency: 1, seed: config.seed, inline: true });
    const executor = new TestExecutor({
      registry,
      config,
      snapshots,
      workerId: 0,
      fileId: registry.file || '<inline>',
      emit: (type, payload, eventContext) => context.emit(type, payload, eventContext),
    });
    const result = await executor.run();
    if (persistentFile) await snapshotManager.commit(snapshots.transaction());
    const summary = createSummary();
    summary.seed = config.seed;
    summary.workers.started = 1;
    mergeFileResult(summary, { ...result, durationMs: performance.now() - startedAt });
    summary.durationMs = performance.now() - startedAt;
    Object.assign(summary.snapshots, persistentFile ? snapshotManager.stats : snapshots.stats);
    finalizeSummary(summary, { failOnFlaky: config.failOnFlaky });
    await context.emit('run:complete', summary);
    return summary;
  } finally {
    fileSandbox.dispose();
    if (previousExpect === undefined) delete globalThis[EXPECT_SYMBOL]; else globalThis[EXPECT_SYMBOL] = previousExpect;
    if (previousMock === undefined) delete globalThis[MOCK_FACADE_SYMBOL]; else globalThis[MOCK_FACADE_SYMBOL] = previousMock;
    await reporters.dispose();
    await context.dispose();
  }
}
