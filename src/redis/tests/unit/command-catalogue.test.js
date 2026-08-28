'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  commandCatalogueSnapshot,
  getCommandCatalogueEntry,
  hasCommandCatalogueEntry,
  validateCommandCatalogue,
} from '../../commands/catalog/index.js';
import { SIMPLE_METHODS, commandNameForMethod } from '../../commands/methods.js';
import { getCommandMetadata } from '../../commands/metadata.js';
import {
  RedisKeySpecError,
  getCommandKeyIndexes,
  getCommandKeys,
  getCommandSlot,
} from '../../utils/keyspec.js';

const KEY_CASES = [
  {
    command: ['XREAD', 'COUNT', 10, 'STREAMS', 'stream:{a}:1', 'stream:{a}:2', '0', '0'],
    indexes: [4, 5],
  },
  {
    command: ['XREADGROUP', 'GROUP', 'workers', 'one', 'COUNT', 2, 'STREAMS', 'stream:{a}:1', 'stream:{a}:2', '>', '>'],
    indexes: [7, 8],
  },
  { command: ['LMPOP', 2, 'list:{a}:1', 'list:{a}:2', 'LEFT'], indexes: [2, 3] },
  { command: ['BLMPOP', 1, 2, 'list:{a}:1', 'list:{a}:2', 'LEFT'], indexes: [3, 4] },
  { command: ['ZMPOP', 2, 'z:{a}:1', 'z:{a}:2', 'MIN'], indexes: [2, 3] },
  { command: ['BZMPOP', 1, 2, 'z:{a}:1', 'z:{a}:2', 'MIN'], indexes: [3, 4] },
  { command: ['SDIFF', 'set:{a}:1', 'set:{a}:2'], indexes: [1, 2] },
  { command: ['SINTER', 'set:{a}:1', 'set:{a}:2'], indexes: [1, 2] },
  { command: ['SUNION', 'set:{a}:1', 'set:{a}:2'], indexes: [1, 2] },
  { command: ['SDIFFSTORE', 'set:{a}:out', 'set:{a}:1', 'set:{a}:2'], indexes: [1, 2, 3] },
  { command: ['UNLINK', 'key:{a}:1', 'key:{a}:2'], indexes: [1, 2] },
  {
    command: ['JSON.MSET', 'doc:{a}:1', '$.secret', 'one', 'doc:{a}:2', '$.secret', 'two'],
    indexes: [1, 4],
  },
  { command: ['JSON.MGET', 'doc:{a}:1', 'doc:{a}:2', '$.name'], indexes: [1, 2] },
  {
    command: ['TS.MADD', 'series:{a}:1', '*', 1, 'series:{a}:2', '*', 2],
    indexes: [1, 4],
  },
  {
    command: ['GEORADIUS', 'geo:{a}:source', 0, 0, 5, 'km', 'STORE', 'geo:{a}:out'],
    indexes: [1, 7],
  },
  { command: ['SSUBSCRIBE', 'shard:{a}:1', 'shard:{a}:2'], indexes: [1, 2] },
];

test('canonical command catalogue validates and covers every generated command method', () => {
  const report = validateCommandCatalogue({ throw: false });
  assert.equal(report.ok, true);
  assert.ok(report.commandCount >= 250);

  const missing = SIMPLE_METHODS
    .map(commandNameForMethod)
    .filter((name) => !hasCommandCatalogueEntry(name));
  assert.deepEqual(missing, []);

  const snapshot = commandCatalogueSnapshot();
  assert.equal(snapshot.count, report.commandCount);
  assert.equal(Object.isFrozen(snapshot.commands), true);
  assert.equal(getCommandCatalogueEntry('GET')?.keySpec?.type, 'fixed');
});

test('table-driven key extraction handles movable, counted, store, and module commands', () => {
  for (const current of KEY_CASES) {
    assert.deepEqual(getCommandKeyIndexes(current.command), current.indexes, current.command[0]);
    assert.deepEqual(getCommandKeys(current.command), current.indexes.map((index) => current.command[index]), current.command[0]);
    assert.equal(typeof getCommandSlot(current.command), 'number', current.command[0]);
  }
});

test('unknown key specifications preserve compatibility fallback and reject in hardened mode', () => {
  assert.deepEqual(getCommandKeyIndexes(['CUSTOM', 'key']), [1]);
  assert.deepEqual(getCommandKeyIndexes(['CUSTOM', 'key'], { unknown: 'none' }), []);
  assert.throws(
    () => getCommandKeyIndexes(['CUSTOM', 'key'], { unknown: 'reject' }),
    (error) => error instanceof RedisKeySpecError && error.code === 'REDIS_KEYSPEC_UNKNOWN',
  );
});

test('metadata is derived from the same catalogue and classifies modern blocking commands', () => {
  const blmpop = getCommandMetadata(['BLMPOP', 1, 1, 'list', 'LEFT']);
  const bzmpop = getCommandMetadata(['BZMPOP', 1, 1, 'zset', 'MIN']);
  const xread = getCommandMetadata(['XREAD', 'STREAMS', 'stream', '0']);
  const blockingXread = getCommandMetadata(['XREAD', 'BLOCK', 1000, 'STREAMS', 'stream', '0']);

  assert.equal(blmpop.blocking, true);
  assert.equal(blmpop.executionDomain, 'blocking');
  assert.equal(bzmpop.blocking, true);
  assert.equal(xread.blocking, false);
  assert.equal(xread.executionDomain, 'shared');
  assert.equal(blockingXread.blocking, true);
  assert.equal(blockingXread.executionDomain, 'blocking');
  assert.equal(getCommandMetadata(['WATCH', 'key']).executionDomain, 'transaction');
  assert.equal(getCommandMetadata(['SUBSCRIBE', 'channel']).executionDomain, 'subscriber');
});
