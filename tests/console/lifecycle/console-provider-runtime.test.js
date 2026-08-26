'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ConsoleProviderRuntime } from '../../../src/console/execution/ConsoleProviderRuntime.js';
import { runWithConsoleBootIntent } from '../../../src/console/execution/ConsoleBootContext.js';
import { CommandDescriptor } from '../../../src/console/contracts/CommandDescriptor.js';

function createFixture() {
  const events = [];
  const states = new Map();
  const bindings = new Map();
  const owners = new Map([
    ['live', 'LiveServiceProvider'],
    ['unified.manager', 'UnifiedServerServiceProvider'],
  ]);
  let app;

  const makeProvider = (name) => class {
    static dependencies = ['app'];
    constructor(value) { this.app = value; this.name = name; }
    register(context) { events.push([name, 'register', context.startTransports, context.startBackground]); }
    async init(context) { events.push([name, 'init', context.startTransports, context.startBackground]); }
    async boot(context) { events.push([name, 'boot', context.startTransports, context.startBackground]); }
    async teardown() { events.push([name, 'teardown']); }
  };

  const names = [
    'FoundationServiceProvider', 'DotenvServiceProvider', 'ConfigServiceProvider',
    'LoggerServiceProvider', 'ColorServiceProvider', 'LiveServiceProvider',
    'UnifiedServerServiceProvider', 'UnrelatedServiceProvider',
  ];
  const classes = new Map(names.map((name) => [name, makeProvider(name)]));
  const definitions = names.map((name) => ({
    id: name,
    name,
    provider: classes.get(name),
    instance: null,
    deferred: false,
    dependsOn: name === 'LiveServiceProvider' ? ['ConfigServiceProvider'] : [],
    optionalDependsOn: [],
    state: 'declared',
  }));

  const container = {
    has: (key) => key === 'app' || bindings.has(key),
    bound: (key) => key === 'app' || bindings.has(key),
    resolve: (key) => key === 'app' ? app : bindings.get(key),
    resolveAsync: async (key) => key === 'app' ? app : bindings.get(key),
    bindingOwner: (key) => owners.get(key) || null,
    snapshotRegistry: () => ({ bindings: new Map(bindings) }),
    restoreRegistry: () => {},
    providerCount: () => 0,
    registrationTransaction: async (_id, callback) => await callback(),
    registerProvider: (instance, options) => states.set(instance, { state: options.initialState }),
    rollbackProviders: async () => {},
    providerState: (instance) => states.get(instance) || null,
    markProviderState: (instance, state, error = null) => states.set(instance, { state, error }),
    disposeSingletons: async () => [],
  };

  const manager = {
    getProviders: () => definitions,
    autoDiscoverProviders: async () => {},
    resolveDefinition: (reference) => {
      const needle = typeof reference === 'function' ? reference.name : String(reference);
      return definitions.find((item) => item.id === needle || item.name === needle || item.provider === reference) || null;
    },
    markProviderState: (definition, state, _error = null, instance = undefined) => {
      definition.state = state;
      if (instance !== undefined) definition.instance = instance;
    },
  };

  app = {
    container,
    providerManager: manager,
    options: { discoverProviders: false },
    rootPath: process.cwd(),
    isBooted: false,
    state: 'created',
    resolve: container.resolve,
    resolveAsync: container.resolveAsync,
    async boot() { events.push(['application', 'native-boot']); this.isBooted = true; return this; },
  };
  bindings.set('live', { ok: true });
  bindings.set('unified.manager', { start() {} });
  return { app, events, definitions, states };
}

function phases(events, phase) {
  return events.filter((entry) => entry[1] === phase).map((entry) => entry[0]);
}

test('registration is global but init/boot is selective and transport-free', async () => {
  const fixture = createFixture();
  const runtime = new ConsoleProviderRuntime({ application: fixture.app, suppressLifecycleOutput: false, discoverProviders: false });
  const descriptor = new CommandDescriptor({ signature: 'live:doctor', requires: ['live'] });

  await runWithConsoleBootIntent({
    command: 'live:doctor', profile: 'application',
    allowTransportStart: false, allowTransportAutoStart: false,
    allowBackgroundStart: false, allowBackgroundAutoStart: false,
  }, async () => runtime.boot(descriptor));

  assert.equal(phases(fixture.events, 'register').length, fixture.definitions.length);
  assert.ok(phases(fixture.events, 'boot').includes('LiveServiceProvider'));
  assert.equal(phases(fixture.events, 'boot').includes('UnrelatedServiceProvider'), false);
  for (const entry of fixture.events.filter((item) => item[1] === 'init' || item[1] === 'boot')) {
    assert.equal(entry[2], false, `${entry[0]} ${entry[1]} transport`);
    assert.equal(entry[3], false, `${entry[0]} ${entry[1]} background`);
  }

  await runtime.shutdown();
  assert.equal(phases(fixture.events, 'teardown').includes('UnrelatedServiceProvider'), false);
});

test('full serve boot initializes every provider under transport embargo', async () => {
  const fixture = createFixture();
  const runtime = new ConsoleProviderRuntime({ application: fixture.app, suppressLifecycleOutput: false, discoverProviders: false });
  const descriptor = new CommandDescriptor({ signature: 'serve {port}' });

  await runWithConsoleBootIntent({
    command: 'serve', profile: 'full', processMode: 'long-running',
    allowTransportStart: true, allowTransportAutoStart: false,
    allowBackgroundStart: true, allowBackgroundAutoStart: true,
  }, async () => runtime.boot(descriptor));

  assert.equal(phases(fixture.events, 'boot').length, fixture.definitions.length);
  for (const entry of fixture.events.filter((item) => item[1] === 'boot')) {
    assert.equal(entry[2], false, `${entry[0]} must not auto-start a transport`);
    assert.equal(entry[3], true, `${entry[0]} may initialize serve-owned background runtime`);
  }
  await runtime.shutdown();
});
