'use strict';

// Command redaction is catalogue-driven. Unknown commands fail closed: the
// command name remains visible while every argument is replaced.

import { Buffer } from 'node:buffer';
import {
  REDACTION_SPECS,
  applyRedactionSpec,
  commandArgumentBytes,
  getCommandCatalogueEntry,
} from '../commands/catalog/index.js';

export function redactRedisCommand(args, options = {}) {
  if (!Array.isArray(args)) return [];
  const entry = getCommandCatalogueEntry(args);
  const spec = entry?.redaction || REDACTION_SPECS.all();
  const output = applyRedactionSpec(args, spec, options);
  const maxArguments = Number.isSafeInteger(Number(options.maxArguments))
    ? Math.max(1, Number(options.maxArguments))
    : 0;
  const maxArgumentBytes = Number.isSafeInteger(Number(options.maxArgumentBytes))
    ? Math.max(1, Number(options.maxArgumentBytes))
    : 0;

  if (maxArgumentBytes > 0) {
    for (let index = 1; index < output.length; index++) {
      const bytes = commandArgumentBytes(output[index]);
      if (bytes > maxArgumentBytes) output[index] = `[redacted:${bytes}b]`;
    }
  }

  if (maxArguments > 0 && output.length > maxArguments + 1) {
    return [
      ...output.slice(0, maxArguments + 1),
      `[${output.length - maxArguments - 1} arguments omitted]`,
    ];
  }
  return output;
}

export function redactError(error) {
  if (!error || typeof error !== 'object') return error;
  const message = redactErrorMessage(error.message || error);
  const out = {
    name: error.name,
    code: error.code,
    message,
  };
  if (error.command) out.command = error.command;
  if (error.delivery) out.delivery = error.delivery;
  if (error.ambiguous != null) out.ambiguous = !!error.ambiguous;
  return out;
}

export function redactErrorMessage(value) {
  return String(value || '')
    .replace(/\b(AUTH\s+)(\S+)(?:\s+(\S+))?/gi, '$1[redacted]')
    .replace(/\b(HELLO\s+\d+\s+AUTH\s+)(\S+)\s+(\S+)/gi, '$1[redacted] [redacted]')
    .replace(/\b(rediss?:\/\/)([^\s/@:]+)(?::[^\s/@]*)?@/gi, '$1[redacted]@')
    .replace(/\b(AUTH2?\s+)(\S+)(?:\s+(\S+))?/gi, '$1[redacted]');
}

export function hashKeyForTelemetry(key) {
  let hash = 2166136261;
  const value = Buffer.isBuffer(key) ? key : Buffer.from(String(key));
  for (let index = 0; index < value.length; index++) {
    hash ^= value[index];
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
