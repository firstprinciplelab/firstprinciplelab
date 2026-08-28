'use strict';
// src/redis/security/redaction.js
import { Buffer } from 'node:buffer';

const SECRET_COMMANDS = new Set(['AUTH', 'HELLO']);
const VALUE_COMMANDS = new Set(['SET', 'SETEX', 'PSETEX', 'GETSET', 'APPEND', 'PUBLISH', 'SPUBLISH']);
const PAIR_COMMANDS = new Set(['MSET', 'MSETNX', 'HSET', 'HMSET']);

function commandName(args) {
  if (!Array.isArray(args) || args.length === 0) return '';
  const value = args[0];
  return Buffer.isBuffer(value) ? value.toString('utf8').toUpperCase() : String(value).toUpperCase();
}

export function redactRedisCommand(args, options = {}) {
  if (!Array.isArray(args)) return [];
  const out = args.slice();
  const command = commandName(out);
  const replacement = options.replacement || '[redacted]';

  if (SECRET_COMMANDS.has(command)) {
    if (command === 'AUTH') {
      for (let i = 1; i < out.length; i++) out[i] = replacement;
    } else {
      for (let i = 1; i < out.length; i++) {
        if (String(out[i]).toUpperCase() === 'AUTH') {
          if (i + 1 < out.length) out[i + 1] = replacement;
          if (i + 2 < out.length) out[i + 2] = replacement;
        }
      }
    }
    return out;
  }

  if (VALUE_COMMANDS.has(command) && out.length > 2) out[2] = replacement;

  if (command === 'MSET' || command === 'MSETNX') {
    for (let i = 2; i < out.length; i += 2) out[i] = replacement;
  }

  if (command === 'HSET' || command === 'HMSET') {
    for (let i = 3; i < out.length; i += 2) out[i] = replacement;
  }

  if (command === 'XADD') {
    let start = 3;
    while (start < out.length && ['NOMKSTREAM', 'MAXLEN', 'MINID', '~', '='].includes(String(out[start]).toUpperCase())) start++;
    for (let i = start + 1; i < out.length; i += 2) out[i] = replacement;
  }

  if (command === 'EVAL' || command === 'EVAL_RO') out[1] = '[lua]';
  if (command === 'FUNCTION' && String(out[1]).toUpperCase() === 'LOAD') out[2] = '[function-library]';
  if (command === 'CONFIG' && String(out[1]).toUpperCase() === 'SET' && out.length > 3) out[3] = replacement;

  return out;
}

export function redactError(error) {
  if (!error || typeof error !== 'object') return error;
  const out = {
    name: error.name,
    code: error.code,
    message: String(error.message || error).replace(/(AUTH\s+)(\S+)(?:\s+(\S+))?/gi, '$1[redacted]'),
  };
  if (error.command) out.command = error.command;
  if (error.delivery) out.delivery = error.delivery;
  if (error.ambiguous != null) out.ambiguous = !!error.ambiguous;
  return out;
}

export function hashKeyForTelemetry(key) {
  let h = 2166136261;
  const value = Buffer.isBuffer(key) ? key : Buffer.from(String(key));
  for (let i = 0; i < value.length; i++) {
    h ^= value[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
