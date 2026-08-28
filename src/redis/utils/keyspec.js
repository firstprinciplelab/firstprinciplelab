'use strict';

// Compatibility facade over the canonical command catalogue.

import { assertSameSlot, calculateSlot, RedisSlotError } from './crc16.js';
import {
  commandName,
  extractKeyIndexes,
  getCommandCatalogueEntry,
} from '../commands/catalog/index.js';

export class RedisKeySpecError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RedisKeySpecError';
    this.code = options.code || 'REDIS_KEYSPEC_ERROR';
    this.command = options.command;
    this.details = options.details;
  }
}

function unknownPolicy(options = {}) {
  return options.unknown || options.unknownClusterKeys || 'fallback';
}

function unknownIndexes(args, options = {}) {
  const unknown = unknownPolicy(options);
  if (unknown === 'none') return [];
  if (unknown === 'reject') {
    const command = commandName(args);
    throw new RedisKeySpecError(
      `No canonical Redis key specification is available for command ${command}. Supply routeBy(key) or use compatibility fallback mode.`,
      { code: 'REDIS_KEYSPEC_UNKNOWN', command },
    );
  }
  return args[1] === undefined ? [] : [1];
}

/**
 * Return the argument indexes containing Redis keys.
 *
 * unknown: "fallback" preserves RawNode v1 behavior (args[1]); "reject" is
 * required by enterprise/production Cluster profiles; "none" treats the
 * command as keyless.
 */
export function getCommandKeyIndexes(args, options = {}) {
  if (!Array.isArray(args) || args.length === 0) return [];
  const entry = getCommandCatalogueEntry(args);
  if (!entry) return unknownIndexes(args, options);

  const indexes = extractKeyIndexes(entry.keySpec, args);
  if (indexes === null) {
    throw new RedisKeySpecError(`Redis command ${entry.name} has an invalid canonical key specification.`, {
      code: 'REDIS_KEYSPEC_INVALID',
      command: entry.name,
    });
  }
  return indexes;
}

export function getCommandKeys(args, options = {}) {
  return getCommandKeyIndexes(args, options)
    .map((index) => args[index])
    .filter((value) => value !== undefined);
}

export function getCommandSlot(args, options = {}) {
  const keys = getCommandKeys(args, options);
  if (keys.length === 0) return undefined;
  if (keys.length === 1) return calculateSlot(keys[0], options);
  return assertSameSlot(keys, options);
}

export function assertCommandSameSlot(args, options = {}) {
  return getCommandSlot(args, options);
}

export function commandSlotInfo(args, options = {}) {
  const command = commandName(args);
  const entry = getCommandCatalogueEntry(args);
  let keys = [];
  try {
    keys = getCommandKeys(args, options);
    const slot = keys.length === 0
      ? undefined
      : (keys.length === 1 ? calculateSlot(keys[0], options) : assertSameSlot(keys, options));
    return { command, keys, slot, known: entry !== null, keySpec: entry?.keySpec?.type || null };
  } catch (error) {
    if (error instanceof RedisSlotError || error instanceof RedisKeySpecError) {
      return {
        command,
        keys,
        slot: undefined,
        known: entry !== null && !(error instanceof RedisKeySpecError && error.code === 'REDIS_KEYSPEC_UNKNOWN'),
        keySpec: entry?.keySpec?.type || null,
        error: {
          code: error.code,
          message: error.message,
          expectedSlot: error.expectedSlot,
          actualSlot: error.actualSlot,
          keyIndex: error.keyIndex,
        },
      };
    }
    throw error;
  }
}

export function hasKnownKeySpec(args) {
  return getCommandCatalogueEntry(args) !== null;
}

export { commandName as getCommandName };
