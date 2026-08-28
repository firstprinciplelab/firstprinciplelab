'use strict';

import { Buffer } from 'node:buffer';
import { commandToken } from './key-specs.js';

function freeze(type, values = {}) {
  return Object.freeze({ type, ...values });
}

export const REDACTION_SPECS = Object.freeze({
  none: () => freeze('none'),
  all: () => freeze('all'),
  indexes: (...indexes) => freeze('indexes', { indexes: Object.freeze(indexes.map(Number)) }),
  from: (start) => freeze('from', { start: Number(start) }),
  stride: (start, step) => freeze('stride', { start: Number(start), step: Number(step) }),
  helloAuth: () => freeze('hello-auth'),
  xadd: () => freeze('xadd'),
  evalArguments: () => freeze('eval-arguments'),
  fcallArguments: () => freeze('fcall-arguments'),
  script: () => freeze('script'),
  functions: () => freeze('function'),
  migrateAuth: () => freeze('migrate-auth'),
  zaddMembers: () => freeze('zadd-members'),
});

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

function redactIndexes(output, indexes, replacement) {
  for (const index of normalizeIndexes(indexes, output.length)) output[index] = replacement;
}

function range(start, endExclusive, step = 1) {
  const output = [];
  for (let index = start; index < endExclusive; index += step) output.push(index);
  return output;
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function helloAuthIndexes(args) {
  const output = [];
  for (let index = 1; index < args.length; index++) {
    if (commandToken(args[index]) !== 'AUTH') continue;
    if (index + 1 < args.length) output.push(index + 1);
    if (index + 2 < args.length) output.push(index + 2);
    index += 2;
  }
  return output;
}

function xaddValueIndexes(args) {
  let index = 2;
  while (index < args.length) {
    const token = commandToken(args[index]);
    if (token === 'NOMKSTREAM') {
      index++;
      continue;
    }
    if (token === 'MAXLEN' || token === 'MINID') {
      index++;
      if (['=', '~'].includes(commandToken(args[index]))) index++;
      if (index < args.length) index++;
      if (commandToken(args[index]) === 'LIMIT') index += 2;
      continue;
    }
    break;
  }
  if (index >= args.length) return [];
  const firstField = index + 1;
  return range(firstField + 1, args.length, 2);
}

function evalArgumentIndexes(args) {
  const keyCount = positiveInteger(args[2]);
  return range(Math.min(args.length, 3 + keyCount), args.length);
}

function fcallArgumentIndexes(args) {
  const keyCount = positiveInteger(args[2]);
  return range(Math.min(args.length, 3 + keyCount), args.length);
}

function scriptIndexes(args) {
  const subcommand = commandToken(args[1]);
  if (subcommand === 'LOAD') return args[2] === undefined ? [] : [2];
  if (subcommand === 'DEBUG') return range(2, args.length);
  return [];
}

function functionIndexes(args) {
  const subcommand = commandToken(args[1]);
  if (subcommand === 'LOAD') {
    const codeIndex = commandToken(args[2]) === 'REPLACE' ? 3 : 2;
    return args[codeIndex] === undefined ? [] : [codeIndex];
  }
  if (subcommand === 'RESTORE') return args[2] === undefined ? [] : [2];
  return [];
}

function migrateAuthIndexes(args) {
  const output = [];
  for (let index = 6; index < args.length; index++) {
    const token = commandToken(args[index]);
    if (token === 'AUTH') {
      if (index + 1 < args.length) output.push(index + 1);
      index += 1;
    } else if (token === 'AUTH2') {
      if (index + 1 < args.length) output.push(index + 1);
      if (index + 2 < args.length) output.push(index + 2);
      index += 2;
    }
  }
  return output;
}

function zaddMemberIndexes(args) {
  let index = 2;
  const options = new Set(['NX', 'XX', 'GT', 'LT', 'CH', 'INCR']);
  while (index < args.length && options.has(commandToken(args[index]))) index++;
  const output = [];
  for (let cursor = index + 1; cursor < args.length; cursor += 2) output.push(cursor);
  return output;
}

export function applyRedactionSpec(args, spec, options = {}) {
  if (!Array.isArray(args)) return [];
  const output = args.slice();
  const replacement = options.replacement ?? '[redacted]';
  if (!spec || typeof spec !== 'object') {
    redactIndexes(output, range(1, output.length), replacement);
    return output;
  }

  let indexes = [];
  switch (spec.type) {
    case 'none':
      return output;
    case 'all':
      indexes = range(1, output.length);
      break;
    case 'indexes':
      indexes = spec.indexes || [];
      break;
    case 'from':
      indexes = range(Math.max(1, Number(spec.start) || 1), output.length);
      break;
    case 'stride':
      indexes = range(Math.max(1, Number(spec.start) || 1), output.length, Math.max(1, Number(spec.step) || 1));
      break;
    case 'hello-auth':
      indexes = helloAuthIndexes(output);
      break;
    case 'xadd':
      indexes = xaddValueIndexes(output);
      break;
    case 'eval-arguments':
      if (output[1] !== undefined) output[1] = options.scriptReplacement || '[lua]';
      indexes = evalArgumentIndexes(output);
      break;
    case 'fcall-arguments':
      indexes = fcallArgumentIndexes(output);
      break;
    case 'script':
      indexes = scriptIndexes(output);
      break;
    case 'function':
      indexes = functionIndexes(output);
      break;
    case 'migrate-auth':
      indexes = migrateAuthIndexes(output);
      break;
    case 'zadd-members':
      indexes = zaddMemberIndexes(output);
      break;
    default:
      indexes = range(1, output.length);
      break;
  }

  redactIndexes(output, indexes, replacement);
  return output;
}

export function validateRedactionSpec(spec) {
  if (!spec || typeof spec !== 'object') {
    return [{ code: 'REDIS_CATALOGUE_REDACTION_MISSING', message: 'Command redaction specification is missing.' }];
  }
  const supported = new Set([
    'none', 'all', 'indexes', 'from', 'stride', 'hello-auth', 'xadd',
    'eval-arguments', 'fcall-arguments', 'script', 'function', 'migrate-auth',
    'zadd-members',
  ]);
  return supported.has(spec.type)
    ? []
    : [{ code: 'REDIS_CATALOGUE_REDACTION_TYPE_INVALID', type: spec.type }];
}

export function commandArgumentBytes(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value));
}

export default REDACTION_SPECS;
