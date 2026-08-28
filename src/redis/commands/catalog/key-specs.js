'use strict';

import { Buffer } from 'node:buffer';

function freeze(type, values = {}) {
  return Object.freeze({ type, ...values });
}

export const KEY_SPECS = Object.freeze({
  none: () => freeze('none'),
  fixed: (...indexes) => freeze('fixed', { indexes: Object.freeze(indexes.map(Number)) }),
  allFrom: (start = 1, endOffset = 0) => freeze('range', { start, endOffset }),
  stride: (start, step, endOffset = 0) => freeze('stride', { start, step, endOffset }),
  numKeys: (countIndex, firstKeyIndex) => freeze('numkeys', { countIndex, firstKeyIndex }),
  numKeysWithPrefix: (prefixIndexes, countIndex, firstKeyIndex) => freeze('numkeys-with-prefix', {
    prefixIndexes: Object.freeze(prefixIndexes.map(Number)),
    countIndex,
    firstKeyIndex,
  }),
  streams: () => freeze('streams'),
  sortStore: () => freeze('sort-store'),
  geoRadiusStore: () => freeze('georadius-store'),
  streamSubcommand: () => freeze('stream-subcommand'),
  objectSubcommand: () => freeze('object-subcommand'),
  memoryUsage: () => freeze('memory-usage'),
  migrate: () => freeze('migrate'),
  jsonDebug: () => freeze('json-debug'),
});

export function commandToken(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8').trim().toUpperCase();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('utf8').trim().toUpperCase();
  return String(value ?? '').trim().toUpperCase();
}

export function commandName(args) {
  if (!Array.isArray(args) || args.length === 0) return '';
  return commandToken(args[0]);
}

function nonNegativeInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function range(start, endExclusive, step = 1) {
  const output = [];
  for (let index = start; index < endExclusive; index += step) output.push(index);
  return output;
}

function normalizeIndexes(indexes, length) {
  const output = [];
  const seen = new Set();
  for (const value of indexes || []) {
    const index = Number(value);
    if (!Number.isSafeInteger(index) || index <= 0 || index >= length || seen.has(index)) continue;
    seen.add(index);
    output.push(index);
  }
  return output;
}

function counted(args, countIndex, firstKeyIndex) {
  const count = nonNegativeInteger(args[countIndex]);
  if (count === 0) return [];
  return range(firstKeyIndex, Math.min(args.length, firstKeyIndex + count));
}

function streamKeys(args) {
  const marker = args.findIndex((value, index) => index > 0 && commandToken(value) === 'STREAMS');
  if (marker === -1) return [];
  const remaining = args.length - marker - 1;
  if (remaining < 2) return [];
  const count = Math.floor(remaining / 2);
  return range(marker + 1, marker + 1 + count);
}

function sortKeys(args) {
  const output = args[1] === undefined ? [] : [1];
  for (let index = 2; index < args.length - 1; index++) {
    if (commandToken(args[index]) === 'STORE') output.push(index + 1);
  }
  return output;
}

function geoRadiusKeys(args) {
  const output = args[1] === undefined ? [] : [1];
  for (let index = 2; index < args.length - 1; index++) {
    const token = commandToken(args[index]);
    if (token === 'STORE' || token === 'STOREDIST') output.push(index + 1);
  }
  return output;
}

function streamSubcommandKey(args) {
  const subcommand = commandToken(args[1]);
  if (['CREATE', 'DESTROY', 'SETID', 'CREATECONSUMER', 'DELCONSUMER', 'CONSUMERS', 'GROUPS', 'STREAM'].includes(subcommand)) {
    return args[2] === undefined ? [] : [2];
  }
  return [];
}

function objectSubcommandKey(args) {
  const subcommand = commandToken(args[1]);
  if (['ENCODING', 'FREQ', 'IDLETIME', 'REFCOUNT'].includes(subcommand)) {
    return args[2] === undefined ? [] : [2];
  }
  return [];
}

function memoryUsageKey(args) {
  return commandToken(args[1]) === 'USAGE' && args[2] !== undefined ? [2] : [];
}

function migrateKeys(args) {
  const marker = args.findIndex((value, index) => index > 5 && commandToken(value) === 'KEYS');
  if (marker !== -1) return range(marker + 1, args.length);
  const key = args[3];
  return key === undefined || String(key) === '' ? [] : [3];
}

function jsonDebugKey(args) {
  const subcommand = commandToken(args[1]);
  if (subcommand === 'MEMORY' || subcommand === 'FIELDS') return args[2] === undefined ? [] : [2];
  return [];
}

export function extractKeyIndexes(spec, args) {
  if (!Array.isArray(args) || args.length === 0) return [];
  if (!spec || typeof spec !== 'object') return null;

  let indexes;
  switch (spec.type) {
    case 'none':
      indexes = [];
      break;
    case 'fixed':
      indexes = spec.indexes || [];
      break;
    case 'range': {
      const start = Number(spec.start) || 1;
      const end = Math.max(start, args.length - (Number(spec.endOffset) || 0));
      indexes = range(start, end);
      break;
    }
    case 'stride': {
      const start = Number(spec.start) || 1;
      const step = Math.max(1, Number(spec.step) || 1);
      const end = Math.max(start, args.length - (Number(spec.endOffset) || 0));
      indexes = range(start, end, step);
      break;
    }
    case 'numkeys':
      indexes = counted(args, spec.countIndex, spec.firstKeyIndex);
      break;
    case 'numkeys-with-prefix':
      indexes = [
        ...(spec.prefixIndexes || []),
        ...counted(args, spec.countIndex, spec.firstKeyIndex),
      ];
      break;
    case 'streams':
      indexes = streamKeys(args);
      break;
    case 'sort-store':
      indexes = sortKeys(args);
      break;
    case 'georadius-store':
      indexes = geoRadiusKeys(args);
      break;
    case 'stream-subcommand':
      indexes = streamSubcommandKey(args);
      break;
    case 'object-subcommand':
      indexes = objectSubcommandKey(args);
      break;
    case 'memory-usage':
      indexes = memoryUsageKey(args);
      break;
    case 'migrate':
      indexes = migrateKeys(args);
      break;
    case 'json-debug':
      indexes = jsonDebugKey(args);
      break;
    default:
      return null;
  }

  return normalizeIndexes(indexes, args.length);
}

export function describeKeySpec(spec) {
  if (!spec || typeof spec !== 'object') return null;
  const output = { ...spec };
  if (Array.isArray(output.indexes)) output.indexes = [...output.indexes];
  if (Array.isArray(output.prefixIndexes)) output.prefixIndexes = [...output.prefixIndexes];
  return Object.freeze(output);
}

export function validateKeySpec(spec) {
  const issues = [];
  if (!spec || typeof spec !== 'object') {
    issues.push({ code: 'REDIS_CATALOGUE_KEYSPEC_MISSING', message: 'Command key specification is missing.' });
    return issues;
  }
  const supported = new Set([
    'none', 'fixed', 'range', 'stride', 'numkeys', 'numkeys-with-prefix', 'streams',
    'sort-store', 'georadius-store', 'stream-subcommand', 'object-subcommand',
    'memory-usage', 'migrate', 'json-debug',
  ]);
  if (!supported.has(spec.type)) issues.push({ code: 'REDIS_CATALOGUE_KEYSPEC_TYPE_INVALID', type: spec.type });
  return issues;
}

export default KEY_SPECS;
