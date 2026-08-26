'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ColorsServiceProvider,
  createColorsFrameworkCommands,
} from '../../index.js';

class FakeApp {
  constructor() {
    this.factories = new Map();
    this.instances = new Map();
    this.commandEntries = [];
    this.events = [];
    this.singleton('config', () => ({
      get: (key) => key === 'colors'
        ? { profile: 'safe', forcedLevel: 0, legacy: false, terminal: { manageSignals: false } }
        : undefined,
    }));
    this.singleton('console.registry', () => ({ add: (command) => this.commandEntries.push(command) }));
    this.singleton('events', () => ({ dispatch: (name, payload) => this.events.push({ name, payload }) }));
  }

  singleton(name, factory) {
    this.factories.set(name, factory);
    return this;
  }

  resolve(name) {
    if (this.instances.has(name)) return this.instances.get(name);
    const factory = this.factories.get(name);
    if (!factory) throw new Error(`Unknown binding ${name}`);
    const value = factory();
    this.instances.set(name, value);
    return value;
  }

  basePath() { return process.cwd(); }
}

test('ColorsServiceProvider binds one scoped runtime and framework commands', async () => {
  const app = new FakeApp();
  const provider = new ColorsServiceProvider(app);
  provider.register();
  await provider.boot();

  const colors = app.resolve('colors');
  assert.equal(colors.profile, 'safe');
  assert.equal(colors.red('plain'), 'plain');
  assert.equal(app.colors(), colors);
  assert.equal(app.resolve('colors.runtime'), colors.runtime);
  assert.equal(app.resolve('colors.metrics'), colors.runtime.metrics);
  assert.equal(app.resolve('colors.security'), colors.runtime.security);
  assert.equal(app.resolve('colors.commands').length, 6);
  assert.equal(app.commandEntries.length, 6);
  assert.ok(app.commandEntries.every((command) => command.namespace === 'colors'));
  assert.ok(app.events.some((entry) => entry.name === 'colors:ready'));

  const doctor = app.commandEntries.find((command) => command.signature.startsWith('colors:doctor'));
  const report = await doctor.handle({ imports: false });
  assert.equal(report.package, 'rawnode-colors');

  await provider.teardown();
  assert.equal(colors.runtime.disposed, true);
});

test('framework command factory stays independent of a framework base class', async () => {
  const app = new FakeApp();
  const provider = new ColorsServiceProvider(app);
  provider.register();
  const colors = app.resolve('colors');
  const commands = createColorsFrameworkCommands(colors, { root: process.cwd() });
  try {
    assert.deepEqual(commands.map((command) => command.signature.split(/\s+/)[0]), [
      'colors:doctor',
      'colors:capabilities',
      'colors:demo',
      'colors:inspect',
      'colors:theme:validate',
      'colors:benchmark',
    ]);
    const inspect = commands.find((command) => command.signature.startsWith('colors:inspect'));
    const result = await inspect.handle({ args: ['hello'] });
    assert.equal(result.plain, 'hello');
  } finally {
    await provider.teardown();
  }
});
