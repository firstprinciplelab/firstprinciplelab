'use strict';

// src/redis/commands/metadata.js

import { Buffer } from 'node:buffer';
import { RedisCommandPolicyError } from '../public/errors.js';

const READ_ONLY = new Set([
  'GET', 'MGET', 'HGET', 'HMGET', 'HGETALL', 'HEXISTS', 'HLEN', 'HKEYS', 'HVALS',
  'LRANGE', 'LINDEX', 'LLEN', 'SCARD', 'SISMEMBER', 'SMEMBERS', 'SRANDMEMBER',
  'ZCARD', 'ZCOUNT', 'ZRANGE', 'ZRANGEBYSCORE', 'ZRANK', 'ZSCORE', 'ZMSCORE',
  'EXISTS', 'TYPE', 'TTL', 'PTTL', 'STRLEN', 'GETRANGE', 'BITCOUNT', 'PFCOUNT',
  'XREAD', 'XRANGE', 'XREVRANGE', 'XLEN', 'XPENDING', 'XINFO',
  'PING', 'ECHO', 'INFO', 'TIME', 'DBSIZE', 'SCAN', 'SSCAN', 'HSCAN', 'ZSCAN',
  'COMMAND', 'ROLE', 'CLUSTER', 'SENTINEL', 'SCRIPT', 'FUNCTION',
]);

const BLOCKING = new Set([
  'BLPOP', 'BRPOP', 'BRPOPLPUSH', 'BLMOVE', 'BZPOPMIN', 'BZPOPMAX',
  'XREAD', 'XREADGROUP', 'WAIT', 'WAITAOF', 'MONITOR',
]);

const CONNECTION_SCOPED = new Set([
  'AUTH', 'HELLO', 'SELECT', 'CLIENT', 'READONLY', 'READWRITE', 'ASKING',
  'WATCH', 'UNWATCH', 'MULTI', 'EXEC', 'DISCARD',
  'SUBSCRIBE', 'UNSUBSCRIBE', 'PSUBSCRIBE', 'PUNSUBSCRIBE', 'SSUBSCRIBE', 'SUNSUBSCRIBE',
  'MONITOR', 'QUIT',
]);

const DANGEROUS = new Set([
  'FLUSHALL', 'FLUSHDB', 'SHUTDOWN', 'DEBUG', 'MODULE', 'MIGRATE',
  'REPLICAOF', 'SLAVEOF', 'SWAPDB', 'ACL',
]);

const IDEMPOTENT_WRITES = new Set([
  'SET', 'MSET', 'DEL', 'UNLINK', 'EXPIRE', 'PEXPIRE', 'EXPIREAT', 'PEXPIREAT',
  'PERSIST', 'HSET', 'HMSET', 'HDEL', 'SADD', 'SREM', 'ZADD', 'ZREM', 'LTRIM',
  'RENAME', 'RENAMENX', 'XACK', 'XDEL', 'XTRIM', 'SCRIPT', 'FUNCTION',
]);

const NON_IDEMPOTENT_WRITES = new Set([
  'INCR', 'INCRBY', 'INCRBYFLOAT', 'DECR', 'DECRBY', 'APPEND', 'LPUSH', 'RPUSH',
  'LPOP', 'RPOP', 'LINSERT', 'SPOP', 'SMOVE', 'ZINCRBY', 'XADD', 'PUBLISH', 'SPUBLISH',
  'EVAL', 'EVALSHA', 'FCALL',
]);

export function normalizeCommandName(input) {
  const value = Array.isArray(input) ? input[0] : input;
  if (Buffer.isBuffer(value)) return value.toString('utf8').toUpperCase();
  return String(value || '').trim().toUpperCase();
}

export function getCommandMetadata(input) {
  const name = normalizeCommandName(input);
  const readOnly = READ_ONLY.has(name) && !['SCRIPT', 'FUNCTION', 'CLUSTER', 'SENTINEL'].includes(name);
  const blocking = BLOCKING.has(name) && commandActuallyBlocks(input);
  const dangerous = DANGEROUS.has(name) || isDangerousSubcommand(input);
  const connectionScoped = CONNECTION_SCOPED.has(name);
  const idempotent = readOnly || IDEMPOTENT_WRITES.has(name);
  const nonIdempotent = NON_IDEMPOTENT_WRITES.has(name);

  return Object.freeze({
    name,
    readOnly,
    write: !readOnly && !['PING', 'ECHO', 'INFO', 'TIME', 'COMMAND', 'ROLE'].includes(name),
    blocking,
    dangerous,
    connectionScoped,
    idempotent,
    nonIdempotent,
    retryClass: readOnly ? 'read' : (idempotent ? 'idempotent-write' : 'non-idempotent-write'),
  });
}

function commandActuallyBlocks(input) {
  if (!Array.isArray(input)) return true;
  const name = normalizeCommandName(input);
  if (name === 'XREAD' || name === 'XREADGROUP') {
    return input.some((value) => String(value).toUpperCase() === 'BLOCK');
  }
  return true;
}

function isDangerousSubcommand(input) {
  if (!Array.isArray(input)) return false;
  const name = normalizeCommandName(input);
  const sub = String(input[1] || '').toUpperCase();
  if (name === 'CONFIG') return ['SET', 'REWRITE', 'RESETSTAT'].includes(sub);
  if (name === 'SCRIPT') return sub === 'FLUSH' || sub === 'KILL';
  if (name === 'FUNCTION') return ['FLUSH', 'DELETE', 'RESTORE', 'KILL'].includes(sub);
  if (name === 'CLUSTER') return ['RESET', 'FAILOVER', 'FORGET', 'MEET', 'REPLICATE', 'SETSLOT'].includes(sub);
  return false;
}

export function assertCommandAllowed(args, policy = {}) {
  const meta = getCommandMetadata(args);
  const dangerousPolicy = policy.dangerous || (policy.mode === 'strict' ? 'deny' : 'allow');
  if (meta.dangerous && dangerousPolicy !== 'allow') {
    throw new RedisCommandPolicyError(`Redis command ${meta.name} is denied by the active command policy.`, {
      code: 'REDIS_COMMAND_DENIED',
      command: meta.name,
      delivery: 'not_admitted',
      details: { policy: dangerousPolicy },
    });
  }
  return meta;
}

export function canRetryAfter(error, metadata) {
  if (!metadata) return false;
  if (error?.ambiguous) return metadata.readOnly;
  return metadata.readOnly || metadata.idempotent;
}

export const commandSets = Object.freeze({
  readOnly: READ_ONLY,
  blocking: BLOCKING,
  connectionScoped: CONNECTION_SCOPED,
  dangerous: DANGEROUS,
});
