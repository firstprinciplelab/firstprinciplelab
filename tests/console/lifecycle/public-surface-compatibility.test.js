'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Command } from '../../../src/console/Command.js';
import { CommandRegistry } from '../../../src/console/CommandRegistry.js';
import { ConsoleManager } from '../../../src/console/foundation/ConsoleManager.js';
import { CommandDefinitionBuilder } from '../../../src/console/contracts/CommandDefinitionBuilder.js';
import { BootProfileResolver } from '../../../src/console/execution/BootProfileResolver.js';

const BASELINE = Object.freeze({
  Command: Object.freeze([
    '_doneTimer', '_startTimer', '_style', 'argument', 'ask', 'bgBlue', 'bgCyan',
    'bgGreen', 'bgMagenta', 'bgRed', 'bgWhite', 'bgYellow', 'blue', 'bold',
    'confirm', 'critical', 'cyan', 'debug', 'error', 'gray', 'green', 'handle',
    'highlight', 'info', 'inverse', 'italic', 'line', 'magenta', 'parse',
    'progress', 'red', 'section', 'select', 'setVerbosity', 'success', 'table',
    'underline', 'verbose', 'warning', 'white', 'yellow',
  ]),
  CommandRegistry: Object.freeze([
    '_set', 'add', 'addBinding', 'addMany', 'discover', 'get', 'groups', 'has',
    'list', 'parse', 'remove', 'resolve', 'resolveName', 'setApplication', 'size',
    'syncFromContainer',
  ]),
  ConsoleManager: Object.freeze([
    '_argumentTokens', '_loadManifest', '_optionTokens', 'add', 'cacheManifest',
    'check', 'close', 'command', 'commandBinding', 'commands', 'discover',
    'ensureReady', 'finalize', 'graph', 'groups', 'has', 'health', 'inspect',
    'kernel', 'list', 'refresh', 'register', 'resolve', 'resolveAsync', 'run',
    'runCommand', 'suggest', 'use', 'why',
  ]),
  CommandDefinitionBuilder: Object.freeze([
    'alias', 'aliases', 'binding', 'boot', 'build', 'deprecated', 'describe',
    'description', 'destructive', 'environments', 'example', 'examples',
    'formats', 'handler', 'hidden', 'input', 'invocation', 'lock', 'meta',
    'middleware', 'module', 'name', 'namespace', 'optional', 'owner', 'priority',
    'remote', 'require', 'requires', 'sensitive', 'signature', 'tags', 'through',
    'timeout', 'toJSON',
  ]),
  BootProfileResolver: Object.freeze([
    'applicationInstance', 'boot', 'intentFor', 'profileFor', 'requirementsFor',
    'run', 'shutdown',
  ]),
});

function methods(Class) {
  return new Set(Object.getOwnPropertyNames(Class.prototype));
}

for (const [name, Class] of Object.entries({
  Command,
  CommandRegistry,
  ConsoleManager,
  CommandDefinitionBuilder,
  BootProfileResolver,
})) {
  test(`${name} preserves the complete pre-repair public prototype surface`, () => {
    const actual = methods(Class);
    const missing = BASELINE[name].filter((method) => !actual.has(method));
    assert.deepEqual(missing, []);
  });
}
