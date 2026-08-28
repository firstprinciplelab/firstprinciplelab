'use strict';
// src/redis/utils/keyspec.js
import { Buffer } from 'node:buffer';
import { assertSameSlot, calculateSlot, RedisSlotError } from './crc16.js';

export class RedisKeySpecError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RedisKeySpecError';
    this.code = options.code || 'REDIS_KEYSPEC_ERROR';
    this.command = options.command;
    this.details = options.details;
  }
}

const NO_KEYS = new Set([
  'PING', 'ECHO', 'AUTH', 'HELLO', 'SELECT', 'QUIT', 'INFO', 'DBSIZE', 'TIME',
  'CLIENT', 'COMMAND', 'CONFIG', 'ACL', 'SCRIPT', 'FUNCTION', 'CLUSTER', 'SENTINEL',
  'ROLE', 'MONITOR', 'MULTI', 'EXEC', 'DISCARD', 'UNWATCH', 'READONLY', 'READWRITE',
  'ASKING', 'PUBSUB', 'PUBLISH', 'SUBSCRIBE', 'UNSUBSCRIBE', 'PSUBSCRIBE',
  'PUNSUBSCRIBE', 'SAVE', 'BGSAVE', 'BGREWRITEAOF', 'LASTSAVE', 'SHUTDOWN',
  'FLUSHALL', 'FLUSHDB', 'SWAPDB', 'WAIT', 'WAITAOF', 'REPLICAOF', 'SLAVEOF',
]);

const SINGLE_KEY = new Set([
  'APPEND', 'BITCOUNT', 'BITFIELD', 'BITFIELD_RO', 'BITPOS', 'DECR', 'DECRBY',
  'DUMP', 'EXPIRE', 'EXPIREAT', 'EXPIRETIME', 'GET', 'GETDEL', 'GETEX', 'GETRANGE',
  'GETSET', 'INCR', 'INCRBY', 'INCRBYFLOAT', 'PERSIST', 'PEXPIRE', 'PEXPIREAT',
  'PEXPIRETIME', 'PTTL', 'RESTORE', 'SET', 'SETBIT', 'SETEX', 'SETNX', 'SETRANGE',
  'STRLEN', 'SUBSTR', 'TTL', 'TYPE', 'UNLINK',
  'HDEL', 'HEXISTS', 'HEXPIRE', 'HEXPIREAT', 'HEXPIRETIME', 'HGET', 'HGETALL',
  'HINCRBY', 'HINCRBYFLOAT', 'HKEYS', 'HLEN', 'HMGET', 'HMSET', 'HPERSIST',
  'HPEXPIRE', 'HPEXPIREAT', 'HPEXPIRETIME', 'HPTTL', 'HRANDFIELD', 'HSCAN', 'HSET',
  'HSETNX', 'HSTRLEN', 'HTTL', 'HVALS',
  'BLPOP', 'BRPOP', 'LINDEX', 'LINSERT', 'LLEN', 'LMPOP', 'LPOP', 'LPOS', 'LPUSH',
  'LPUSHX', 'LRANGE', 'LREM', 'LSET', 'LTRIM', 'RPOP', 'RPUSH', 'RPUSHX',
  'SADD', 'SCARD', 'SDIFF', 'SINTER', 'SISMEMBER', 'SMEMBERS', 'SMISMEMBER',
  'SPOP', 'SRANDMEMBER', 'SREM', 'SSCAN', 'SUNION',
  'ZADD', 'ZCARD', 'ZCOUNT', 'ZINCRBY', 'ZLEXCOUNT', 'ZMPOP', 'ZMSCORE', 'ZPOPMAX',
  'ZPOPMIN', 'ZRANDMEMBER', 'ZRANGE', 'ZRANGEBYLEX', 'ZRANGEBYSCORE', 'ZRANK',
  'ZREM', 'ZREMRANGEBYLEX', 'ZREMRANGEBYRANK', 'ZREMRANGEBYSCORE', 'ZREVRANGE',
  'ZREVRANGEBYLEX', 'ZREVRANGEBYSCORE', 'ZREVRANK', 'ZSCAN', 'ZSCORE',
  'GEOADD', 'GEODIST', 'GEOHASH', 'GEOPOS', 'GEORADIUS', 'GEORADIUSBYMEMBER',
  'GEOSEARCH',
  'PFADD', 'XACK', 'XADD', 'XAUTOCLAIM', 'XCLAIM', 'XDEL', 'XLEN', 'XPENDING',
  'XRANGE', 'XREAD', 'XREADGROUP', 'XREVRANGE', 'XSETID', 'XTRIM',
  'JSON.ARRAPPEND', 'JSON.ARRINDEX', 'JSON.ARRINSERT', 'JSON.ARRLEN', 'JSON.ARRPOP',
  'JSON.ARRTRIM', 'JSON.CLEAR', 'JSON.DEBUG', 'JSON.DEL', 'JSON.FORGET', 'JSON.GET',
  'JSON.MERGE', 'JSON.MSET', 'JSON.NUMINCRBY', 'JSON.NUMMULTBY', 'JSON.OBJKEYS',
  'JSON.OBJLEN', 'JSON.RESP', 'JSON.SET', 'JSON.STRAPPEND', 'JSON.STRLEN', 'JSON.TOGGLE',
  'JSON.TYPE', 'FT.SEARCH', 'TS.ADD', 'TS.ALTER', 'TS.CREATERULE', 'TS.DECRBY',
  'TS.DEL', 'TS.DELETERULE', 'TS.GET', 'TS.INCRBY', 'TS.INFO', 'TS.MADD', 'TS.RANGE',
  'TS.REVRANGE',
]);

const ALL_KEYS_FROM_ONE = new Set([
  'DEL', 'EXISTS', 'MGET', 'TOUCH', 'WATCH', 'SUNION', 'SINTER', 'SDIFF',
]);

const PAIR_KEYS_FROM_ONE = new Set(['MSET', 'MSETNX', 'JSON.MSET']);
const TWO_KEYS = new Set([
  'COPY', 'RENAME', 'RENAMENX', 'SMOVE', 'RPOPLPUSH', 'BRPOPLPUSH', 'LMOVE',
  'BLMOVE', 'LCS',
]);

function commandName(args) {
  if (!Array.isArray(args) || args.length === 0) return '';
  const raw = args[0];
  return Buffer.isBuffer(raw) ? raw.toString('utf8').toUpperCase() : String(raw).trim().toUpperCase();
}

function upper(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8').toUpperCase() : String(value ?? '').toUpperCase();
}

function integer(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function range(start, endExclusive, step = 1) {
  const out = [];
  for (let i = start; i < endExclusive; i += step) out.push(i);
  return out;
}

function indexesForNumKeys(args, countIndex, firstKeyIndex) {
  const count = integer(args[countIndex]);
  return count > 0 ? range(firstKeyIndex, Math.min(args.length, firstKeyIndex + count)) : [];
}

function indexesForStreams(args) {
  const streams = args.findIndex((value) => upper(value) === 'STREAMS');
  if (streams === -1) return [];
  const count = Math.floor((args.length - streams - 1) / 2);
  return range(streams + 1, streams + 1 + count);
}

function indexesForSort(args) {
  const out = args[1] === undefined ? [] : [1];
  for (let i = 2; i < args.length - 1; i++) {
    if (upper(args[i]) === 'STORE') out.push(i + 1);
  }
  return out;
}

function indexesForGeoRadius(args) {
  const out = args[1] === undefined ? [] : [1];
  for (let i = 2; i < args.length - 1; i++) {
    const token = upper(args[i]);
    if (token === 'STORE' || token === 'STOREDIST') out.push(i + 1);
  }
  return out;
}

function indexesForCommand(args) {
  const cmd = commandName(args);
  if (!cmd) return [];
  if (NO_KEYS.has(cmd)) return [];
  if (SINGLE_KEY.has(cmd)) return args[1] === undefined ? [] : [1];
  if (ALL_KEYS_FROM_ONE.has(cmd)) return range(1, args.length);
  if (PAIR_KEYS_FROM_ONE.has(cmd)) return range(1, args.length, 2);
  if (TWO_KEYS.has(cmd)) return [1, 2].filter((index) => args[index] !== undefined);

  switch (cmd) {
    case 'EVAL':
    case 'EVALSHA':
    case 'EVAL_RO':
    case 'EVALSHA_RO':
    case 'FCALL':
    case 'FCALL_RO':
      return indexesForNumKeys(args, 2, 3);

    case 'BITOP':
      return range(2, args.length); // destination then source keys

    case 'BLPOP':
    case 'BRPOP':
    case 'BZPOPMIN':
    case 'BZPOPMAX':
      return range(1, Math.max(1, args.length - 1));

    case 'BLMPOP':
    case 'BZMPOP':
      return indexesForNumKeys(args, 2, 3); // timeout, numkeys, keys...

    case 'LMPOP':
    case 'ZMPOP':
      return indexesForNumKeys(args, 1, 2);

    case 'ZUNION':
    case 'ZINTER':
    case 'ZDIFF':
    case 'ZINTERCARD':
    case 'SINTERCARD':
      return indexesForNumKeys(args, 1, 2);

    case 'ZUNIONSTORE':
    case 'ZINTERSTORE':
    case 'ZDIFFSTORE':
    case 'SUNIONSTORE':
    case 'SINTERSTORE':
    case 'SDIFFSTORE': {
      const sources = indexesForNumKeys(args, 2, 3);
      return args[1] === undefined ? sources : [1, ...sources];
    }

    case 'PFCOUNT':
      return range(1, args.length);
    case 'PFMERGE':
      return range(1, args.length);

    case 'SORT':
    case 'SORT_RO':
      return indexesForSort(args);

    case 'XREAD':
    case 'XREADGROUP':
      return indexesForStreams(args);

    case 'XGROUP':
    case 'XINFO':
      return args[2] === undefined ? [] : [2];

    case 'OBJECT':
      return args[2] === undefined ? [] : [2];
    case 'MEMORY':
      return upper(args[1]) === 'USAGE' && args[2] !== undefined ? [2] : [];

    case 'GEORADIUS':
    case 'GEORADIUSBYMEMBER':
      return indexesForGeoRadius(args);
    case 'GEOSEARCHSTORE':
    case 'ZRANGESTORE':
      return [1, 2].filter((index) => args[index] !== undefined);

    case 'SPUBLISH':
    case 'SSUBSCRIBE':
    case 'SUNSUBSCRIBE':
      return args[1] === undefined ? [] : [1];

    case 'MIGRATE': {
      // MIGRATE host port key db timeout [COPY] [REPLACE] [AUTH ...] [KEYS key ...]
      const keysIndex = args.findIndex((value) => upper(value) === 'KEYS');
      if (keysIndex !== -1) return range(keysIndex + 1, args.length);
      return args[3] === undefined || String(args[3]) === '' ? [] : [3];
    }

    default:
      return null;
  }
}

/**
 * Return the argument indexes containing Redis keys.
 *
 * unknown: "fallback" preserves RawNode v1 behavior (args[1]); "reject" is
 * recommended for Cluster enterprise mode; "none" treats the command as keyless.
 */
export function getCommandKeyIndexes(args, options = {}) {
  if (!Array.isArray(args) || args.length === 0) return [];
  const indexes = indexesForCommand(args);
  if (indexes !== null) return indexes.filter((index) => index > 0 && index < args.length);

  const unknown = options.unknown || options.unknownClusterKeys || 'fallback';
  if (unknown === 'none') return [];
  if (unknown === 'reject') {
    const command = commandName(args);
    throw new RedisKeySpecError(
      `No embedded Redis key specification is available for command ${command}. Supply routeBy(key) or use compatibility fallback mode.`,
      { code: 'REDIS_KEYSPEC_UNKNOWN', command },
    );
  }
  return args[1] === undefined ? [] : [1];
}

export function getCommandKeys(args, options = {}) {
  return getCommandKeyIndexes(args, options).map((index) => args[index]).filter((value) => value !== undefined);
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
  let keys = [];
  try {
    keys = getCommandKeys(args, options);
    const slot = keys.length === 0 ? undefined : (keys.length === 1 ? calculateSlot(keys[0], options) : assertSameSlot(keys, options));
    return { command, keys, slot, known: indexesForCommand(args) !== null };
  } catch (error) {
    if (error instanceof RedisSlotError || error instanceof RedisKeySpecError) {
      return {
        command,
        keys,
        slot: undefined,
        known: !(error instanceof RedisKeySpecError),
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
  return indexesForCommand(args) !== null;
}

export { commandName as getCommandName };
