'use strict';

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import ServiceContainer from '../../../src/foundation/ServiceContainer.js';
import ReadinessRegistry from '../../../src/foundation/diagnostics/ReadinessRegistry.js';
import ConfigServiceProvider from '../../../src/foundation/providers/ConfigServiceProvider.js';

const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-config-provider-foundation-'));
const previousGlobal = globalThis.config;

try {
  await mkdir(path.join(root, 'config'), { recursive: true });
  await writeFile(path.join(root, 'config', 'app.js'), `export default { name: 'Foundation Integration', nested: { enabled: true } };\n`, 'utf8');

  const logger = {
    debug() {}, info() {}, warn() {}, error() {}, log() {},
  };
  const container = new ServiceContainer({ profile: 'v1', logger });
  const events = new EventEmitter();
  const readiness = new ReadinessRegistry();

  const app = {
    rootPath: root,
    container,
    logger,
    _configReal: null,
    instance(key, value) { container.instance(key, value); return this; },
    bind(key, concrete, scope) { container.bind(key, concrete, scope); return this; },
    singleton(key, concrete) { container.singleton(key, concrete); return this; },
    transient(key, concrete) { container.transient(key, concrete); return this; },
    resolve(key) { return container.resolve(key); },
    bound(key) { return container.bound(key); },
    has(key) { return container.has(key); },
    tag(key, ...tags) { container.tag(key, ...tags); return this; },
  };

  const proxy = {
    get(key, fallback) { return app._configReal?.get?.(key, fallback) ?? fallback; },
    has(key) { return app._configReal?.has?.(key) ?? false; },
    snapshot() { return app._configReal?.snapshot?.() ?? {}; },
    toJSON() { return app._configReal?.toJSON?.() ?? {}; },
  };
  app.config = proxy;

  container.instance('app', app);
  container.instance('config', proxy);
  container.instance('events', events);
  container.instance('app.readiness', readiness);

  const provider = new ConfigServiceProvider(app, {
    cwd: root,
    environment: 'development',
    profile: 'compat',
    watch: false,
    allowJSConfig: true,
    envAudit: { enabled: false },
    boot: { policyMode: 'off', healthCheckOnBoot: true, summary: false },
    global: { enabled: true, replace: true },
    commands: { enabled: true, allowReveal: false },
    readiness: { enabled: true, critical: true, timeoutMs: 2_000 },
    observability: { logReloads: false },
  });

  await provider.register();
  assert.equal(app._configReal, provider.config);
  assert.equal(container.resolve('config'), provider.config);
  assert.equal(proxy.get('app.name'), 'Foundation Integration');
  assert.equal(globalThis.config('app.name'), 'Foundation Integration');
  assert.equal(container.resolve('config.provider'), provider);
  assert.equal(typeof container.resolve('config.health'), 'function');
  assert.ok(container.keysTagged('console.command').length >= 5);

  await provider.boot();
  const providerHealth = await provider.health({ policy: false });
  assert.equal(providerHealth.ok, true);
  const aggregateReadiness = await readiness.ready();
  assert.equal(aggregateReadiness.ok, true);
  assert.ok(aggregateReadiness.checks.some((entry) => entry.name === 'config'));

  await provider.teardown();
  assert.equal(provider.state, 'closed');
  assert.equal(app._configReal, null);
  assert.equal(container.resolve('config'), proxy);
  assert.equal(globalThis.config, previousGlobal);

  process.stdout.write('actual-foundation-container-integration-ok\n');
} finally {
  if (globalThis.config !== previousGlobal) {
    if (previousGlobal === undefined) delete globalThis.config;
    else globalThis.config = previousGlobal;
  }
  await rm(root, { recursive: true, force: true });
}
