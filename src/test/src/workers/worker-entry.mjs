'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { parentPort, workerData, threadId } from 'node:worker_threads';
import { DSLRegistry } from '../dsl/DSLRegistry.mjs';
import { setRegistry } from '../dsl/registry.mjs';
import { installGlobals } from '../dsl/GlobalInstaller.mjs';
import { expect } from '../assertions/expect.mjs';
import { MockSandbox } from '../mocking/MockSandbox.mjs';
import { SnapshotClient } from '../snapshots/SnapshotClient.mjs';
import { V8CoverageSession } from '../coverage/V8CoverageSession.mjs';
import { TestExecutor } from '../runtime/TestExecutor.mjs';
import { serializeError } from '../runtime/errors.mjs';
import { createMockFacade } from './mockFacade.mjs';
import { SyncIoGuard } from './SyncIoGuard.mjs';
import { registerBuiltinFixtures } from '../fixtures/builtins.mjs';
import { registerConfiguredFixtures, registerRawNodeFixtures } from '../fixtures/configured.mjs';
import { EXPECT_SYMBOL, MOCK_FACADE_SYMBOL } from '../dsl/symbols.mjs';

const PROTOCOL_VERSION = 1;
const require = createRequire(import.meta.url);
let sequence = 0;

function send(kind, payload = {}) {
  parentPort.postMessage({ protocolVersion: PROTOCOL_VERSION, sequence: ++sequence, kind, ...payload });
}

async function loadModule(file) {
  const absolute = path.resolve(file);
  if (absolute.endsWith('.cjs')) return require(absolute);
  if (absolute.endsWith('.mjs')) return import(`${pathToFileURL(absolute).href}?rnt=${workerData.runNonce}`);
  try { return require(absolute); }
  catch (error) {
    if (!['ERR_REQUIRE_ESM', 'ERR_REQUIRE_ASYNC_MODULE'].includes(error?.code)) throw error;
    return import(`${pathToFileURL(absolute).href}?rnt=${workerData.runNonce}`);
  }
}

async function main() {
  if (workerData.protocolVersion !== PROTOCOL_VERSION) throw Object.assign(new Error('Worker protocol version mismatch.'), { code: 'RNT_PROTOCOL_VERSION' });
  process.setSourceMapsEnabled?.(true);
  const config = workerData.config;
  const registry = new DSLRegistry({ file: workerData.file, config });
  registerBuiltinFixtures(registry);
  await registerConfiguredFixtures(registry, config);
  await registerRawNodeFixtures(registry, config);
  const restoreRegistry = setRegistry(registry);
  const fileSandbox = new MockSandbox();
  if (config.strictNonBlocking.realNetwork === true) fileSandbox.guardNetwork({ allowLoopback: true });
  const mock = createMockFacade(fileSandbox);
  const previousExpect = globalThis[EXPECT_SYMBOL];
  const previousMockFacade = globalThis[MOCK_FACADE_SYMBOL];
  globalThis[EXPECT_SYMBOL] = expect;
  globalThis[MOCK_FACADE_SYMBOL] = mock;
  const restoreGlobals = installGlobals({ expect, mock });
  const snapshots = new SnapshotClient(workerData.snapshots);
  const coverage = config.coverage.enabled ? new V8CoverageSession() : null;
  const syncViolations = [];
  const syncGuard = new SyncIoGuard({
    mode: config.strictNonBlocking.syncIo === false ? 'off' : config.strictNonBlocking.mode,
    onViolation: (violation) => {
      syncViolations.push(violation);
      send('event', { event: { type: 'diagnostic', payload: violation, context: { workerId: threadId, fileId: workerData.file } } });
    },
  }).install();
  const unhandled = [];
  const onUnhandledRejection = (reason) => unhandled.push(reason instanceof Error ? reason : new Error(String(reason)));
  const onUncaught = (error) => unhandled.push(error);
  process.on('unhandledRejection', onUnhandledRejection);
  process.on('uncaughtExceptionMonitor', onUncaught);

  try {
    await coverage?.start();
    for (const setupFile of config.setupFiles || []) await loadModule(path.resolve(config.rootDir, setupFile));
    await loadModule(workerData.file);
    registry.seal();
    if (workerData.mode === 'collect') {
      send('manifest', { manifest: registry.manifest() });
      return;
    }
    const executor = new TestExecutor({
      registry,
      config,
      snapshots,
      workerId: threadId,
      fileId: workerData.file,
      emit: async (type, payload, context) => send('event', { event: { type, payload, context } }),
    });
    const result = await executor.run();
    if (unhandled.length) {
      result.infrastructureError = serializeError(new AggregateError(unhandled, 'Unhandled asynchronous errors occurred in the test worker.'));
      result.failed += unhandled.length;
    }
    result.snapshotTransaction = snapshots.transaction();
    result.syncViolations = syncViolations;
    result.coverage = await coverage?.stop() || null;
    send('result', { result });
  } finally {
    if (coverage?.started) {
      try { await coverage.stop(); } catch {}
    }
    process.removeListener('unhandledRejection', onUnhandledRejection);
    process.removeListener('uncaughtExceptionMonitor', onUncaught);
    syncGuard.restore();
    fileSandbox.dispose();
    restoreGlobals();
    if (previousExpect === undefined) delete globalThis[EXPECT_SYMBOL]; else globalThis[EXPECT_SYMBOL] = previousExpect;
    if (previousMockFacade === undefined) delete globalThis[MOCK_FACADE_SYMBOL]; else globalThis[MOCK_FACADE_SYMBOL] = previousMockFacade;
    restoreRegistry();
  }
}

main().catch((error) => {
  send('fatal', { error: serializeError(error) });
  process.exitCode = 1;
}).finally(async () => {
  try { parentPort.close(); } catch {}
  // A file worker is intentionally disposable. Force its event loop closed so
  // leaked user timers/sockets cannot hold the parent process indefinitely.
  await new Promise((resolve) => setImmediate(resolve));
  process.exit(process.exitCode || 0);
});
