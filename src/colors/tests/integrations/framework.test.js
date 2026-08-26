'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ColorsServiceProvider, ColorLogFormatter } from '../../index.js';
import { MemoryTTY } from '../../src/testing/MemoryTTY.js';

class FakeApp {
  constructor(config = {}) {
    this.bindings = new Map();
    this.instances = new Map();
    this.tags = new Map();
    this.singleton('config', () => ({ get: (key) => key === 'colors' ? config : undefined }));
    this.singleton('events', () => ({ events: [], async dispatch(name, payload) { this.events.push([name, payload]); } }));
    this.container = this;
  }
  singleton(key, factory) { this.bindings.set(key, factory); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    if (!this.bindings.has(key)) throw new Error(`Missing binding ${key}`);
    const value = this.bindings.get(key)();
    this.instances.set(key, value);
    return value;
  }
  tag(binding, tag) {
    const list = this.tags.get(tag) || [];
    list.push(binding);
    this.tags.set(tag, list);
  }
  basePath() { return process.cwd(); }
}

test('RawNode service provider binds one scoped colors runtime and tears it down', async () => {
  const stream = new MemoryTTY({ isTTY: true, colorDepth: 24 });
  const app = new FakeApp({ profile: 'safe', stream, legacy: true });
  const provider = new ColorsServiceProvider(app).register();

  const colors = app.resolve('colors');
  assert.equal(app.colors(), colors);
  assert.equal(app.color(), colors);
  assert.equal(app.resolve('colors.runtime'), colors.runtime);
  assert.equal(app.resolve('colors.terminal'), colors.terminal());
  assert.deepEqual(app.tags.get('console.command'), [
    'command.colors.doctor',
    'command.colors.capabilities',
    'command.colors.demo',
    'command.colors.inspect',
    'command.colors.theme.validate',
    'command.colors.benchmark',
  ]);

  await provider.boot();
  assert.equal(app.resolve('events').events[0][0], 'internal:colors:ready');

  await provider.teardown();
  assert.equal(colors.runtime.disposed, true);
  assert.equal(Object.prototype.hasOwnProperty.call(app, 'colors'), false);
});

test('logger formatter styles TTY output and redacts sensitive values', async () => {
  const stream = new MemoryTTY({ isTTY: true, colorDepth: 24 });
  const app = new FakeApp({ profile: 'safe', stream, forcedLevel: 3 });
  const provider = new ColorsServiceProvider(app).register();
  const colors = app.resolve('colors');

  const formatter = new ColorLogFormatter(colors, { stream, timestamp: false });
  const output = formatter.format({ level: 'error', message: 'failed', token: 'secret-value', id: 7 });
  assert.match(output, /ERROR/);
  assert.match(colors.strip(output), /failed/);
  assert.match(colors.strip(output), /\[redacted\]/);
  assert.doesNotMatch(output, /secret-value/);

  const json = new ColorLogFormatter(colors, { mode: 'json', timestamp: false }).format({ level: 'info', message: 'ok', password: 'nope' });
  assert.deepEqual(JSON.parse(json).password, '[redacted]');
  await provider.teardown();
});
