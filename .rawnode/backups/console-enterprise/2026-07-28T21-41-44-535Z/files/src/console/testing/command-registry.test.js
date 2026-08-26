'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CommandRegistry } from '../CommandRegistry.js';
import { Command } from '../Command.js';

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


class ContextAwareCommand extends Command {
  signature = 'demo:diagnostics';
  description = 'Uses Command#invocation() as a runtime context accessor.';
  async handle() { return this.invocation(); }
}

class ReplacementContextAwareCommand extends Command {
  signature = 'demo:diagnostics';
  description = 'Creates a deliberate duplicate registration.';
  async handle() { return this.invocation(); }
}

test('CommandRegistry does not confuse Command#invocation() with adapter metadata', () => {
  const registry = new CommandRegistry(null, { duplicatePolicy: 'replace' });
  registry.add(ContextAwareCommand, { owner: 'first' });
  const entry = registry.list({ includeHidden: true, detailed: true })
    .find((item) => item.name === 'demo:diagnostics');

  assert.equal(entry.invocation, 'auto');
  assert.equal(typeof entry.invocation, 'string');
});

test('CommandRegistry diagnostics safely clone duplicate records containing executable metadata', () => {
  const middleware = function RequireConsoleAccess() {};
  const registry = new CommandRegistry(null, { duplicatePolicy: 'replace' });

  registry.add(ContextAwareCommand, { owner: 'first', middleware: [middleware] });
  registry.add(ReplacementContextAwareCommand, { owner: 'second', middleware: [middleware] });

  assert.doesNotThrow(() => registry.check());
  assert.doesNotThrow(() => registry.conflicts());
  assert.doesNotThrow(() => registry.history());

  const [conflict] = registry.conflicts();
  assert.equal(conflict.name, 'demo:diagnostics');
  assert.equal(conflict.existing.invocation, 'auto');
  assert.equal(conflict.existing.middleware[0], '[Function:RequireConsoleAccess]');
});

test('CommandRegistry preserves explicit string invocation metadata', () => {
  class ExplicitInvocationCommand extends Command {
    signature = 'demo:explicit-invocation';
    invocation = 'context';
    async handle(context) { return context; }
  }

  const registry = new CommandRegistry(null);
  registry.add(ExplicitInvocationCommand);
  const entry = registry.list({ detailed: true })
    .find((item) => item.name === 'demo:explicit-invocation');

  assert.equal(entry.invocation, 'context');
});
