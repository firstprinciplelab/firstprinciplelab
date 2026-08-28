'use strict';

import { KEY_SPECS } from './key-specs.js';
import { REDACTION_SPECS } from './redaction-specs.js';
import { COMMAND_ACCESS, IDEMPOTENCY, createCommandDefinition } from './definition.js';

function definition(name, input) {
  return createCommandDefinition(name, { module: input.module, ...input });
}

const JSON_SINGLE = [
  'JSON.ARRAPPEND', 'JSON.ARRINDEX', 'JSON.ARRINSERT', 'JSON.ARRLEN', 'JSON.ARRPOP',
  'JSON.ARRTRIM', 'JSON.CLEAR', 'JSON.DEL', 'JSON.FORGET', 'JSON.GET', 'JSON.MERGE',
  'JSON.NUMINCRBY', 'JSON.NUMMULTBY', 'JSON.OBJKEYS', 'JSON.OBJLEN', 'JSON.RESP',
  'JSON.SET', 'JSON.STRAPPEND', 'JSON.STRLEN', 'JSON.TOGGLE', 'JSON.TYPE',
];

const JSON_READ = new Set([
  'JSON.ARRINDEX', 'JSON.ARRLEN', 'JSON.GET', 'JSON.OBJKEYS', 'JSON.OBJLEN',
  'JSON.RESP', 'JSON.STRLEN', 'JSON.TYPE',
]);

const definitions = JSON_SINGLE.map((name) => definition(name, {
  module: 'redisjson',
  keySpec: KEY_SPECS.fixed(1),
  access: JSON_READ.has(name) ? COMMAND_ACCESS.READ : COMMAND_ACCESS.WRITE,
  idempotency: JSON_READ.has(name) ? IDEMPOTENCY.READ : IDEMPOTENCY.UNKNOWN,
  redaction: REDACTION_SPECS.none(),
}));

definitions.push(
  definition('JSON.MGET', {
    module: 'redisjson',
    keySpec: KEY_SPECS.allFrom(1, 1),
    access: COMMAND_ACCESS.READ,
    idempotency: IDEMPOTENCY.READ,
    redaction: REDACTION_SPECS.none(),
  }),
  definition('JSON.MSET', {
    module: 'redisjson',
    keySpec: KEY_SPECS.stride(1, 3),
    access: COMMAND_ACCESS.WRITE,
    idempotency: IDEMPOTENCY.IDEMPOTENT_WRITE,
    redaction: REDACTION_SPECS.stride(3, 3),
  }),
  definition('JSON.DEBUG', {
    module: 'redisjson',
    keySpec: KEY_SPECS.jsonDebug(),
    access: COMMAND_ACCESS.READ,
    idempotency: IDEMPOTENCY.READ,
    redaction: REDACTION_SPECS.none(),
  }),
);

const replace = new Map([
  ['JSON.SET', REDACTION_SPECS.indexes(3)],
  ['JSON.MERGE', REDACTION_SPECS.indexes(3)],
  ['JSON.ARRAPPEND', REDACTION_SPECS.from(3)],
  ['JSON.ARRINSERT', REDACTION_SPECS.from(4)],
  ['JSON.NUMINCRBY', REDACTION_SPECS.indexes(3)],
  ['JSON.NUMMULTBY', REDACTION_SPECS.indexes(3)],
  ['JSON.STRAPPEND', REDACTION_SPECS.indexes(3)],
]);
for (let index = 0; index < definitions.length; index++) {
  const current = definitions[index];
  const redaction = replace.get(current.name);
  if (redaction) definitions[index] = definition(current.name, { ...current, redaction });
}

const TS_SINGLE = [
  'TS.ADD', 'TS.ALTER', 'TS.DECRBY', 'TS.DEL', 'TS.GET', 'TS.INCRBY',
  'TS.INFO', 'TS.RANGE', 'TS.REVRANGE',
];
const TS_READ = new Set(['TS.GET', 'TS.INFO', 'TS.RANGE', 'TS.REVRANGE']);
for (const name of TS_SINGLE) {
  let redaction = REDACTION_SPECS.none();
  if (name === 'TS.ADD') redaction = REDACTION_SPECS.indexes(3);
  if (name === 'TS.INCRBY' || name === 'TS.DECRBY') redaction = REDACTION_SPECS.indexes(2);
  definitions.push(definition(name, {
    module: 'redistimeseries',
    keySpec: KEY_SPECS.fixed(1),
    access: TS_READ.has(name) ? COMMAND_ACCESS.READ : COMMAND_ACCESS.WRITE,
    idempotency: TS_READ.has(name) ? IDEMPOTENCY.READ : IDEMPOTENCY.UNKNOWN,
    redaction,
  }));
}
definitions.push(
  definition('TS.MADD', {
    module: 'redistimeseries',
    keySpec: KEY_SPECS.stride(1, 3),
    access: COMMAND_ACCESS.WRITE,
    idempotency: IDEMPOTENCY.NON_IDEMPOTENT_WRITE,
    redaction: REDACTION_SPECS.stride(3, 3),
  }),
  definition('TS.CREATERULE', {
    module: 'redistimeseries',
    keySpec: KEY_SPECS.fixed(1, 2),
    access: COMMAND_ACCESS.WRITE,
    idempotency: IDEMPOTENCY.IDEMPOTENT_WRITE,
    redaction: REDACTION_SPECS.none(),
  }),
  definition('TS.DELETERULE', {
    module: 'redistimeseries',
    keySpec: KEY_SPECS.fixed(1, 2),
    access: COMMAND_ACCESS.WRITE,
    idempotency: IDEMPOTENCY.IDEMPOTENT_WRITE,
    redaction: REDACTION_SPECS.none(),
  }),
  definition('FT.SEARCH', {
    module: 'redisearch',
    keySpec: KEY_SPECS.fixed(1),
    access: COMMAND_ACCESS.READ,
    idempotency: IDEMPOTENCY.READ,
    redaction: REDACTION_SPECS.from(2),
  }),
);

export const MODULE_COMMAND_DEFINITIONS = Object.freeze(
  definitions.sort((left, right) => left.name.localeCompare(right.name)),
);

export default MODULE_COMMAND_DEFINITIONS;
