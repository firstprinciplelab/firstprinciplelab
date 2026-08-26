'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CommandRegistry } from '../../src/console/CommandRegistry.js';

class ACommand {
  constructor(app) { this.app = app; this.signature = 'demo:run {name}'; this.description = 'demo'; }
  parse() { return true; }
  async handle() { return { ok: true }; }
}

class PrefixCommand {
  constructor(app) { this.app = app; this.signature = 'demo {name}'; this.description = 'prefix'; }
  parse() { return true; }
  async handle() { return { ok: true }; }
}

test('CommandRegistry uses exact command names, not prefix matching', () => {
  const registry = new CommandRegistry(null);
  registry.add(ACommand);
  registry.add(PrefixCommand);
  assert.equal(registry.resolveName('demo'), 'demo');
  assert.equal(registry.resolveName('demo:run'), 'demo:run');
  assert.equal(registry.resolveName('demo:r'), null);
});

test('CommandRegistry dedupes by signature token', () => {
  const registry = new CommandRegistry(null);
  registry.add(ACommand);
  registry.add(ACommand);
  assert.equal(registry.list().filter((x) => x.name === 'demo:run').length, 1);
});